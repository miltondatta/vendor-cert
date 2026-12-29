import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  NotificationEvent,
  OrganizationApplication,
  OrganizationApplicationStatus,
  Prisma,
} from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { personName } from '../identity/invitations.service';
import { RoleAssignmentService } from '../identity/role-assignment.service';
import { WebhooksDispatchService } from '../integrations/webhooks-dispatch.service';
import { STATUS_LABEL, DETAIL_FIELDS } from './application-policy';
import { ApplicationDocuments, type DownloadedDocument } from './application-documents.service';
import { ApplicationNotifier } from './application-notifier.service';
import {
  type Application,
  ApplicationRecords,
  type Move,
  tenantOf,
  type Tx,
} from './application-records.service';
import type {
  ListApplicationsQueryDto,
  ReviewDocumentDto,
} from './dto/organization-applications.dto';
import { OrganizationActivationService } from './organization-activation.service';

const PERSON = { select: { id: true, email: true, firstName: true, lastName: true } } as const;
type Person = Prisma.UserGetPayload<typeof PERSON>;
const person = (user: Person | null) =>
  user && { id: user.id, name: personName(user), email: user.email };

/** Drafts are the applicant's own business; reviewers see an application from its first submission. */
const SUBMITTED = { submittedAt: { not: null } } satisfies Prisma.OrganizationApplicationWhereInput;

/**
 * The reviewers' side. Reading needs `academy.approve`; every change also
 * passes SuperAdminGuard on the route and `assertSuperAdmin` here, so no
 * other caller of this service can decide either.
 */
@Injectable()
export class ApplicationReviewService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly roleAssignment: RoleAssignmentService,
    private readonly records: ApplicationRecords,
    private readonly documents: ApplicationDocuments,
    private readonly notifier: ApplicationNotifier,
    private readonly activation: OrganizationActivationService,
    private readonly webhooks: WebhooksDispatchService,
  ) {}

  async list(query: ListApplicationsQueryDto) {
    const contains = query.search
      ? { contains: query.search, mode: 'insensitive' as const }
      : undefined;
    const from = query.submittedFrom ? new Date(`${query.submittedFrom}T00:00:00Z`) : undefined;
    const before = query.submittedTo
      ? new Date(new Date(`${query.submittedTo}T00:00:00Z`).getTime() + 86_400_000)
      : undefined;
    const where: Prisma.OrganizationApplicationWhereInput = {
      submittedAt: { not: null, gte: from, lt: before },
      kind: query.kind,
      status: query.status,
      ...(contains
        ? {
            OR: [
              { organizationName: contains },
              { reference: contains },
              { contactName: contains },
              {
                applicant: {
                  OR: [{ email: contains }, { firstName: contains }, { lastName: contains }],
                },
              },
            ],
          }
        : {}),
    };
    const { skip, take } = paginationArgs(query);
    const [rows, total] = await Promise.all([
      this.admin.organizationApplication.findMany({
        where,
        skip,
        take,
        orderBy: [{ [query.sort ?? 'submittedAt']: query.order ?? 'desc' }, { id: 'asc' }],
        include: { applicant: PERSON, reviewer: PERSON },
      }),
      this.admin.organizationApplication.count({ where }),
    ]);
    return paginate(rows.map(listItem), total, query);
  }

  /** How many there are in each status, and how many approved ones are not open yet. */
  async summary() {
    const [groups, waitingForActivation] = await Promise.all([
      this.admin.organizationApplication.groupBy({
        by: ['status'],
        where: SUBMITTED,
        _count: { _all: true },
      }),
      this.admin.organizationApplication.count({ where: { activationStatus: 'pending' } }),
    ]);
    return {
      byStatus: Object.fromEntries(groups.map(({ status, _count }) => [status, _count._all])),
      waitingForActivation,
    };
  }

  async get(viewer: { id: string; isSuperAdmin: boolean }, id: string) {
    const application = await this.admin.organizationApplication.findFirst({
      where: { id, ...SUBMITTED },
      include: {
        applicant: {
          select: { ...PERSON.select, status: true, emailVerifiedAt: true, createdAt: true },
        },
        reviewer: PERSON,
        decidedBy: PERSON,
        academy: { select: { id: true, status: true } },
        corporate: { select: { id: true, status: true } },
        documents: { orderBy: { createdAt: 'asc' } },
        submissions: { orderBy: { version: 'desc' } },
      },
    });
    if (!application) throw new NotFoundException('Application not found.');
    const conflict = await this.conflictOfInterest(this.admin, application, viewer.id);
    const open = application.status === 'under_review';
    return {
      ...listItem(application),
      details: Object.fromEntries(DETAIL_FIELDS.map((field) => [field, application[field]])),
      applicant: application.applicant && {
        ...person(application.applicant),
        status: application.applicant.status,
        emailVerified: application.applicant.emailVerifiedAt !== null,
        registeredAt: application.applicant.createdAt,
      },
      organization: application.academy ?? application.corporate,
      reviewStartedAt: application.reviewStartedAt,
      decidedAt: application.decidedAt,
      decidedBy: person(application.decidedBy),
      decisionReason: application.decisionReason,
      documents: application.documents.map((d) => ({
        id: d.id,
        name: d.name,
        category: d.category,
        contentType: d.contentType,
        sizeBytes: d.sizeBytes,
        uploadedAt: d.createdAt,
        status: d.status,
        reviewNote: d.reviewNote,
        submittedInVersion: d.submittedInVersion,
        superseded: d.supersededAt !== null,
      })),
      submissions: application.submissions.map(
        ({ version, submittedAt, message, data, documents }) => ({
          version,
          submittedAt,
          message,
          data,
          documents,
        }),
      ),
      activation: activationOf(application),
      approvalBlockers: open ? await this.records.approvalBlockers(this.admin, application) : [],
      conflictOfInterest: conflict,
      canDecide: viewer.isSuperAdmin && !conflict,
    };
  }

  async history(viewer: { isSuperAdmin: boolean }, id: string) {
    await this.submittedOrThrow(id);
    const [events, audit] = await Promise.all([
      this.admin.organizationApplicationEvent.findMany({
        where: { applicationId: id, ...(viewer.isSuperAdmin ? {} : { internal: false }) },
        orderBy: { at: 'desc' },
        include: { actor: PERSON },
      }),
      viewer.isSuperAdmin
        ? this.admin.auditLog.findMany({
            where: { targetType: 'organization_application', targetId: id },
            orderBy: { createdAt: 'desc' },
            take: 200,
          })
        : [],
    ]);
    const actors = await this.admin.user.findMany({
      where: { id: { in: audit.flatMap(({ actorUserId }) => actorUserId ?? []) } },
      ...PERSON,
    });
    return {
      events: events.map(({ actor, applicationId: _, actorUserId: __, ...event }) => ({
        ...event,
        actor: person(actor),
      })),
      audit: audit.map(({ id: entryId, action, createdAt, metadata, actorUserId }) => ({
        id: entryId,
        action,
        at: createdAt,
        actor: person(actors.find((a) => a.id === actorUserId) ?? null),
        metadata,
      })),
    };
  }

  async activationStatus(id: string) {
    return activationOf(await this.submittedOrThrow(id));
  }

  startReview(actorUserId: string, id: string) {
    return this.change(actorUserId, id, 'start_review', (tx, application) =>
      this.step(tx, application, 'under_review', {
        to: 'under_review',
        actorUserId,
        kind: 'review_started',
        data: { reviewerUserId: actorUserId, reviewStartedAt: new Date() },
      }),
    );
  }

  requestInformation(actorUserId: string, id: string, version: number, reason: string) {
    return this.change(actorUserId, id, 'request_information', (tx, application) => {
      assertVersion(application, version);
      return this.step(tx, application, 'information_requested', {
        to: 'more_info_required',
        actorUserId,
        kind: 'information_requested',
        text: reason,
      });
    });
  }

  async reject(actorUserId: string, id: string, version: number, reason: string): Promise<void> {
    await this.change(actorUserId, id, 'reject', async (tx, application) => {
      assertVersion(application, version);
      const events = await this.step(tx, application, 'rejected', {
        to: 'rejected',
        actorUserId,
        kind: 'rejected',
        text: reason,
        data: { decidedByUserId: actorUserId, decidedAt: new Date(), decisionReason: reason },
      });
      await this.records.closeOrganization(tx, application, 'rejected');
      return events;
    });
    await this.tellSubscribers(id, 'rejected');
  }

  /** Returns whether the organization is already open; if not, activation continues by itself. */
  async approve(actorUserId: string, id: string, version: number): Promise<boolean> {
    await this.change(actorUserId, id, 'approve', async (tx, application) => {
      assertVersion(application, version);
      // Two applications for the same organization must not be approved side by side.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('vcs:applications:approve', 0))`;
      // The state first, so a decided application is reported as decided.
      if (application.status === 'under_review') {
        const blockers = await this.records.approvalBlockers(tx, application);
        if (blockers.length > 0) {
          throw new ConflictException({
            message: `This application cannot be approved yet. ${blockers.join(' ')}`,
            blockers,
          });
        }
      }
      const events = await this.step(tx, application, 'approved', {
        to: 'approved',
        actorUserId,
        kind: 'approved',
        data: {
          decidedByUserId: actorUserId,
          decidedAt: new Date(),
          decisionReason: null,
          activationStatus: 'pending',
        },
      });
      await this.activation.recordOwner(
        tx,
        tenantOf(application),
        application.applicantUserId as string,
      );
      return events;
    });
    const open = await this.activation.activate(id, actorUserId);
    await this.tellSubscribers(id, 'approved');
    return open;
  }

  async retryActivation(actorUserId: string, id: string): Promise<boolean> {
    await this.roleAssignment.assertSuperAdmin(actorUserId);
    const application = await this.submittedOrThrow(id);
    if (application.activationStatus !== 'pending') {
      throw new ConflictException('This application is not waiting for activation.');
    }
    await this.audit.record({
      actorUserId,
      action: 'application.activation_retried',
      targetType: 'organization_application',
      targetId: id,
      metadata: { reference: application.reference },
    });
    return this.activation.activate(id, actorUserId);
  }

  addNote(actorUserId: string, id: string, text: string) {
    return this.change(actorUserId, id, 'note', async (tx, application) => {
      await tx.organizationApplicationEvent.create({
        data: { applicationId: id, actorUserId, kind: 'note', text, internal: true },
      });
      // The text stays with the application; the audit trail only says that a note was added.
      await this.records.recordAudit(tx, application, 'note_added', actorUserId);
      return [];
    });
  }

  reviewDocument(actorUserId: string, id: string, documentId: string, dto: ReviewDocumentDto) {
    if (dto.status === 'needs_replacement' && !dto.note) {
      throw new BadRequestException('Say what is wrong with the document.');
    }
    return this.change(actorUserId, id, 'review_document', async (tx, application) => {
      if (application.status !== 'under_review') {
        throw new ConflictException(
          `Documents are checked during the review. This application is "${STATUS_LABEL[application.status]}".`,
        );
      }
      const document = application.documents.find((d) => d.id === documentId && !d.supersededAt);
      if (!document) throw new NotFoundException('Document not found.');
      await tx.organizationApplicationDocument.update({
        where: { id: documentId },
        data: {
          status: dto.status,
          reviewNote: dto.note ?? null,
          reviewedByUserId: actorUserId,
          reviewedAt: new Date(),
        },
      });
      await this.records.recordAudit(tx, application, 'document_reviewed', actorUserId, {
        documentId,
        previousStatus: document.status,
        newStatus: dto.status,
      });
      return [];
    });
  }

  async readDocument(
    actorUserId: string,
    id: string,
    documentId: string,
  ): Promise<DownloadedDocument> {
    await this.roleAssignment.assertSuperAdmin(actorUserId);
    const document = await this.admin.organizationApplicationDocument.findFirst({
      where: { id: documentId, submittedInVersion: { not: null }, application: { id } },
    });
    if (!document) throw new NotFoundException('Document not found.');
    const file = await this.documents.read(document);
    await this.audit.record({
      actorUserId,
      action: 'application.document_opened',
      targetType: 'organization_application',
      targetId: id,
      metadata: { documentId },
    });
    return file;
  }

  /** Super Admin, no conflict of interest, one change at a time; refusals are audited. */
  private async change(
    actorUserId: string,
    id: string,
    action: string,
    apply: (tx: Tx, application: Application) => Promise<NotificationEvent[]>,
  ): Promise<void> {
    const events = await this.audit.recordingRefusal(
      {
        actorUserId,
        action: `application.${action}`,
        targetType: 'organization_application',
        targetId: id,
      },
      async () => {
        await this.roleAssignment.assertSuperAdmin(actorUserId);
        return this.admin.$transaction(
          async (tx) => {
            const application = await this.records.lock(tx, id);
            if (!application.submittedAt) throw new NotFoundException('Application not found.');
            if (await this.conflictOfInterest(tx, application, actorUserId)) {
              throw new ForbiddenException(
                'You cannot review an application for an organization you are part of.',
              );
            }
            return apply(tx, application);
          },
          { timeout: 15_000 },
        );
      },
    );
    await this.notifier.deliver(events);
  }

  private async step(
    tx: Tx,
    application: Application,
    notice: Parameters<ApplicationNotifier['applicant']>[2],
    move: Move,
  ): Promise<NotificationEvent[]> {
    const moved = await this.records.move(tx, application, move);
    return this.notifier.applicant(tx, moved, notice);
  }

  /** The applicant, the named contact, or anyone with a role in the organization. */
  private async conflictOfInterest(
    tx: Tx,
    application: OrganizationApplication,
    userId: string,
  ): Promise<boolean> {
    if (application.applicantUserId === userId) return true;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (user && application.contactEmail?.toLowerCase() === user.email.toLowerCase()) return true;
    return (
      (await tx.userRole.count({
        where: { userId, ...tenantOf(application), status: 'active', deletedAt: null },
      })) > 0
    );
  }

  private async submittedOrThrow(id: string): Promise<OrganizationApplication> {
    const application = await this.admin.organizationApplication.findFirst({
      where: { id, ...SUBMITTED },
    });
    if (!application) throw new NotFoundException('Application not found.');
    return application;
  }

  /** `academy.approved`, `corporate.rejected` and so on. A webhook problem never undoes a decision. */
  private async tellSubscribers(id: string, outcome: 'approved' | 'rejected'): Promise<void> {
    try {
      const application = await this.submittedOrThrow(id);
      await this.webhooks.dispatch({
        ...tenantOf(application),
        eventType: `${application.kind}.${outcome}`,
        payload: {
          ...tenantOf(application),
          applicationId: id,
          reason: application.decisionReason,
        },
      });
    } catch {
      await this.audit.record({
        action: 'application.webhook_failed',
        targetType: 'organization_application',
        targetId: id,
      });
    }
  }
}

function assertVersion(application: OrganizationApplication, seen: number): void {
  if (application.version !== seen) {
    throw new ConflictException(
      'The applicant has sent a newer version. Reload the application and look at it again.',
    );
  }
}

const listItem = (
  a: OrganizationApplication & { applicant: Person | null; reviewer: Person | null },
) => ({
  id: a.id,
  reference: a.reference,
  kind: a.kind,
  organizationName: a.organizationName,
  status: a.status satisfies OrganizationApplicationStatus,
  version: a.version,
  submittedAt: a.submittedAt,
  updatedAt: a.updatedAt,
  applicant: person(a.applicant),
  reviewer: person(a.reviewer),
  activationStatus: a.activationStatus,
});

const activationOf = (a: OrganizationApplication) => ({
  status: a.activationStatus,
  attempts: a.activationAttempts,
  error: a.activationError,
  activatedAt: a.activatedAt,
});
