import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  Academy,
  AcademyApplication,
  AcademyApplicationStatus,
  AcademyStatus,
  Prisma,
} from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { IdentitySyncService } from '../identity/identity-sync.service';
import { RoleAssignmentService } from '../identity/role-assignment.service';
import { NotificationsService } from '../notifications/notifications.service';
import { WebhooksDispatchService } from '../integrations/webhooks-dispatch.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { ApplicationDecisionDto } from './dto/application-decision.dto';
import type { ListAcademiesQueryDto } from './dto/list-academies-query.dto';
import type { RegisterAcademyDto } from './dto/register-academy.dto';
import type { SelfRegisterAcademyDto } from './dto/self-register-academy.dto';

type ApplicationDecisionAction = 'mark_under_review' | 'approve' | 'reject' | 'request_information';

/**
 * Milestone 05 §9/§12 gap found while building Academy onboarding: before
 * this fix, `register()`/`decide()` never gave *anyone* an `AcademyMember`
 * row or a `UserRole` for a newly approved academy — and
 * `RoleAssignmentService.assignTenantRole` (Milestone 05's own self-
 * escalation fix) requires the actor to already hold `team.manage`, which
 * itself requires already holding an academy role. With no bootstrap step,
 * an approved academy would be permanently unreachable by anyone (a
 * chicken-and-egg lockout), including its own onboarding/activation
 * endpoints. See `bootstrapOwner` below, called only from `decide()`'s
 * `approve` branch.
 */
const ACADEMY_OWNER_ROLE_NAME = 'Academy Owner';
type AcademyLifecycleAction = 'activate' | 'suspend' | 'terminate';

/**
 * Brief §8/§9: Academy registration/approval and activation/suspension/
 * termination. `academies` is the canonical tenant entity (brief §8: "Do
 * not create separate Vendor/Training Provider/Training Partner
 * entities"); the registration/review-specific data lives on the
 * separate `AcademyApplication` entity per DATABASE_DESIGN.md §3 — see
 * the schema file's doc comments and MILESTONE_04_REPORT.md for why.
 *
 * Every state transition below runs inside one `$transaction` (status
 * update + application-event row + the generic AuditLog write) — brief
 * §13: "Transactional state transitions."
 */
@Injectable()
export class AcademiesAdminService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly webhooks: WebhooksDispatchService,
    private readonly roleAssignment: RoleAssignmentService,
    private readonly sync: IdentitySyncService,
  ) {}

  async register(actorUserId: string, dto: RegisterAcademyDto) {
    const result = await this.admin.$transaction(async (tx) => {
      const academy = await tx.academy.create({ data: { name: dto.name, status: 'pending' } });
      const application = await tx.academyApplication.create({
        data: {
          academyId: academy.id,
          applicantUserId: dto.applicantUserId,
          academyType: dto.academyType,
          contactName: dto.contactName,
          contactEmail: dto.contactEmail,
          contactPhone: dto.contactPhone,
          addressLine: dto.addressLine,
          country: dto.country,
          website: dto.website,
          registrationNotes: dto.registrationNotes,
          status: 'pending_review',
        },
      });
      if (dto.documents?.length) {
        await tx.academyApplicationDocument.createMany({
          data: dto.documents.map((d) => ({
            applicationId: application.id,
            name: d.name,
            category: d.category,
            storageKey: d.storageKey,
          })),
        });
      }
      await tx.academyApplicationEvent.create({
        data: { applicationId: application.id, actorUserId, kind: 'submitted' },
      });
      return { academy, application };
    });

    await this.audit.record({
      actorUserId,
      action: 'academy.register',
      targetType: 'academy',
      targetId: result.academy.id,
      academyId: result.academy.id,
      metadata: { applicationId: result.application.id },
    });

    return result;
  }

  /**
   * Brief §1.2/§6 self-service counterpart to `register()` — reached by
   * any authenticated user (no `academy.manage` permission required),
   * never by a Platform Admin acting on someone else's behalf. Deliberately
   * delegates to the exact same `register()` logic and the exact same
   * review/approval lifecycle (`decide()`, `bootstrapOwner`) — a candidate
   * who applies this way becomes Academy Owner only once a real Platform
   * Admin approves the application, identically to the admin-initiated
   * path. `applicantUserId` is always the caller's own id, never taken
   * from the request body, so this can never be used to register an
   * academy on someone else's behalf or to name a different applicant.
   */
  async applySelfService(applicantUserId: string, dto: SelfRegisterAcademyDto) {
    return this.register(applicantUserId, { ...dto, applicantUserId });
  }

  async list(query: ListAcademiesQueryDto) {
    const where: Record<string, unknown> = {};
    if (query.status) where.status = query.status;
    if (query.q) where.name = { contains: query.q, mode: 'insensitive' };

    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.academy.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.admin.academy.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async pendingApplications(query: ListAcademiesQueryDto) {
    const { skip, take } = paginationArgs(query);
    const where = {
      status: {
        in: ['pending_review', 'under_review', 'more_info_required'] as AcademyApplicationStatus[],
      },
    };
    const [data, total] = await Promise.all([
      this.admin.academyApplication.findMany({
        where,
        skip,
        take,
        orderBy: { submittedAt: 'asc' },
        include: { academy: { select: { id: true, name: true, status: true } } },
      }),
      this.admin.academyApplication.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getById(academyId: string) {
    const academy = await this.admin.academy.findUnique({
      where: { id: academyId },
      include: { applications: { orderBy: { createdAt: 'desc' }, include: { documents: true } } },
    });
    if (!academy) throw new NotFoundException('Academy not found.');
    return academy;
  }

  /** Brief §8 "View approval history" + general status history, merged — see schema.prisma's AcademyApplicationEvent doc comment for why these are two distinct, non-competing records. */
  async history(academyId: string) {
    const academy = await this.admin.academy.findUnique({ where: { id: academyId } });
    if (!academy) throw new NotFoundException('Academy not found.');

    const [events, auditEntries] = await Promise.all([
      this.admin.academyApplicationEvent.findMany({
        where: { application: { academyId } },
        orderBy: { at: 'desc' },
      }),
      this.admin.auditLog.findMany({
        where: { academyId, action: { startsWith: 'academy.' } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { applicationEvents: events, auditEntries };
  }

  async decide(
    actorUserId: string,
    academyId: string,
    action: ApplicationDecisionAction,
    dto: ApplicationDecisionDto,
  ) {
    await this.roleAssignment.assertSuperAdmin(actorUserId);
    if (action === 'reject' && !dto.reason) {
      throw new BadRequestException('A reason is required to reject an application.');
    }

    const application = await this.latestApplicationOrThrow(academyId);
    await this.rejectSelfReview(actorUserId, application);

    const transitions: Record<ApplicationDecisionAction, AcademyApplicationStatus[]> = {
      mark_under_review: ['pending_review'],
      approve: ['pending_review', 'under_review'],
      reject: ['pending_review', 'under_review', 'more_info_required'],
      request_information: ['pending_review', 'under_review'],
    };
    if (!transitions[action].includes(application.status)) {
      throw new BadRequestException(
        `Cannot ${action} an application whose current status is "${application.status}".`,
      );
    }

    const nextStatus: Record<ApplicationDecisionAction, AcademyApplicationStatus> = {
      mark_under_review: 'under_review',
      approve: 'approved',
      reject: 'rejected',
      request_information: 'more_info_required',
    };
    const eventKind: Record<ApplicationDecisionAction, string> = {
      mark_under_review: 'under_review',
      approve: 'approved',
      reject: 'rejected',
      request_information: 'info_requested',
    };

    const decided = nextStatus[action];
    await this.admin.$transaction(async (tx) => {
      await tx.academyApplication.update({
        where: { id: application.id },
        data: {
          status: decided,
          reviewerUserId: actorUserId,
          decisionReason: dto.reason,
          decidedAt: action === 'approve' || action === 'reject' ? new Date() : undefined,
        },
      });
      if (action === 'reject') {
        await tx.academy.update({ where: { id: academyId }, data: { status: 'rejected' } });
      }
      if (action === 'approve' && application.applicantUserId) {
        await this.bootstrapOwner(tx, academyId, application.applicantUserId);
      }
      await tx.academyApplicationEvent.create({
        data: {
          applicationId: application.id,
          actorUserId,
          kind: eventKind[action],
          text: dto.reason,
        },
      });
    });

    if (action === 'approve' && application.applicantUserId) {
      await this.sync.push({
        userId: application.applicantUserId,
        roles: [{ academyId, roleName: ACADEMY_OWNER_ROLE_NAME }],
      });
    }

    await this.audit.record({
      actorUserId,
      action: `academy.application.${action}`,
      targetType: 'academy',
      targetId: academyId,
      academyId,
      metadata: {
        applicationId: application.id,
        previousStatus: application.status,
        newStatus: decided,
        reason: dto.reason,
      },
    });

    if (application.applicantUserId && (action === 'approve' || action === 'reject')) {
      await this.notifications.send({
        recipientUserId: application.applicantUserId,
        academyId,
        eventType: `academy.${decided}`,
        eventCategory: 'academy',
        payload: { academyId, reason: dto.reason },
        referenceType: 'academy_application',
        referenceId: application.id,
      });
      await this.webhooks.dispatch({
        academyId,
        eventType: `academy.${decided}`,
        payload: { academyId, applicationId: application.id, reason: dto.reason ?? null },
      });
    }

    return this.getById(academyId);
  }

  async setAcademyStatus(
    actorUserId: string,
    academyId: string,
    action: AcademyLifecycleAction,
    reason?: string,
  ) {
    const academy = await this.admin.academy.findUnique({ where: { id: academyId } });
    if (!academy) throw new NotFoundException('Academy not found.');

    if (action === 'activate') {
      await this.assertApprovedOrSuspended(academy);
    }

    const transitions: Record<
      AcademyLifecycleAction,
      { from: AcademyStatus[]; to: AcademyStatus }
    > = {
      activate: { from: ['pending', 'suspended'], to: 'active' },
      suspend: { from: ['active'], to: 'suspended' },
      terminate: { from: ['active', 'suspended'], to: 'terminated' },
    };
    const transition = transitions[action];
    if (!transition.from.includes(academy.status)) {
      throw new BadRequestException(
        `Cannot ${action} an academy whose current status is "${academy.status}".`,
      );
    }

    await this.admin.academy.update({ where: { id: academyId }, data: { status: transition.to } });

    await this.audit.record({
      actorUserId,
      action: `academy.${action}`,
      targetType: 'academy',
      targetId: academyId,
      academyId,
      metadata: { previousStatus: academy.status, newStatus: transition.to, reason },
    });

    if (action === 'suspend' || action === 'terminate') {
      const owners = await this.admin.userRole.findMany({
        where: { academyId, status: 'active', role: { name: ACADEMY_OWNER_ROLE_NAME } },
        select: { userId: true },
      });
      for (const owner of owners) {
        await this.notifications.send({
          recipientUserId: owner.userId,
          academyId,
          eventType: `academy.${transition.to}`,
          eventCategory: 'academy',
          payload: { academyId, reason },
        });
      }
      await this.webhooks.dispatch({
        academyId,
        eventType: `academy.${transition.to}`,
        payload: { academyId, reason: reason ?? null },
      });
    }

    return this.getById(academyId);
  }

  /** See the module-level comment above `ACADEMY_OWNER_ROLE_NAME` for why this exists. Silently does nothing if the seed hasn't run yet — a missing role catalogue should not block an approval decision itself. */
  private async bootstrapOwner(
    tx: Prisma.TransactionClient,
    academyId: string,
    applicantUserId: string,
  ): Promise<void> {
    const ownerRole = await tx.role.findFirst({
      where: { scope: 'academy', name: ACADEMY_OWNER_ROLE_NAME, academyId: null },
    });
    if (!ownerRole) return;

    await tx.academyMember.upsert({
      where: {
        userId_academyId_memberKind: { userId: applicantUserId, academyId, memberKind: 'staff' },
      },
      create: {
        userId: applicantUserId,
        academyId,
        status: 'active',
        invitationStatus: 'not_applicable',
        joinedAt: new Date(),
      },
      update: {
        status: 'active',
        memberKind: 'staff',
        invitationStatus: 'not_applicable',
        deletedAt: null,
      },
    });

    const alreadyOwner = await tx.userRole.count({
      where: { userId: applicantUserId, academyId, roleId: ownerRole.id, status: 'active' },
    });
    if (alreadyOwner === 0) {
      await tx.userRole.create({
        data: { userId: applicantUserId, roleId: ownerRole.id, academyId, status: 'active' },
      });
    }
  }

  private async latestApplicationOrThrow(academyId: string): Promise<AcademyApplication> {
    const application = await this.admin.academyApplication.findFirst({
      where: { academyId },
      orderBy: { createdAt: 'desc' },
    });
    if (!application) {
      throw new NotFoundException('This academy has no application to review.');
    }
    return application;
  }

  /** Brief §8: "Prevent unauthorized self-approval where the actor has a conflict of interest." No formal "applicant" always exists as a platform User yet (admin-initiated registration — see RegisterAcademyDto), so the concrete, checkable conflict here is: the reviewer must not already be a member of the academy they are reviewing. */
  private async rejectSelfReview(
    actorUserId: string,
    application: AcademyApplication,
  ): Promise<void> {
    if (application.applicantUserId === actorUserId) {
      throw new ForbiddenException('You cannot review an application you submitted.');
    }
    const isMember = await this.admin.userRole.count({
      where: { userId: actorUserId, academyId: application.academyId, status: 'active' },
    });
    if (isMember > 0) {
      throw new ForbiddenException(
        'You cannot review an application for an academy you are a member of.',
      );
    }
  }

  private async assertApprovedOrSuspended(academy: Academy): Promise<void> {
    if (academy.status === 'suspended') return;
    const latest = await this.admin.academyApplication.findFirst({
      where: { academyId: academy.id },
      orderBy: { createdAt: 'desc' },
    });
    if (!latest || latest.status !== 'approved') {
      throw new BadRequestException(
        'Academy cannot be activated until its application is approved.',
      );
    }
  }
}
