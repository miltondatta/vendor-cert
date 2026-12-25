import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Academy, AcademyApplication } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { AcademiesAdminService } from '../platform-administration/academies-admin.service';
import type { OnboardingUpdateDto } from './dto/onboarding-update.dto';

const REOPEN_STATUSES = ['pending_review', 'under_review', 'more_info_required'] as const;
const EDITABLE_STATUSES = REOPEN_STATUSES;
const MISSING_FIELD_KEYS = [
  'contactName',
  'contactEmail',
  'contactPhone',
  'addressLine',
  'country',
] as const;

/**
 * Brief §12: "Use the existing onboarding/application/approval workflow
 * from Milestone 04." `academy_applications` carries no RLS and no
 * `app_user` grant at all (Milestone 04's migration comment: "Platform-
 * Admin-only administrative tooling ... app_user gets none at all") — the
 * *only* way to reach this table, for anyone, is `AdminPrismaService`,
 * already permission-gated by `PermissionGuard`/`TenantGuard` before this
 * service is reached. Every query below explicitly filters by the URL's
 * `academyId` (no reliance on RLS, since none exists for this table),
 * exactly as Platform Administration's own `AcademiesAdminService` does.
 */
@Injectable()
export class OnboardingService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly academiesAdmin: AcademiesAdminService,
    private readonly audit: AuditService,
  ) {}

  async status(academyId: string) {
    const academy = await this.academyOrThrow(academyId);
    const application = await this.latestApplication(academyId);
    return {
      academyStatus: academy.status,
      application: application && {
        id: application.id,
        status: application.status,
        submittedAt: application.submittedAt,
        decidedAt: application.decidedAt,
        decisionReason: application.decisionReason,
      },
    };
  }

  async missingFields(academyId: string) {
    const application = await this.latestApplicationOrThrow(academyId);
    const missing = MISSING_FIELD_KEYS.filter((key) => {
      const value = application[key as keyof AcademyApplication];
      return !(typeof value === 'string' && value.trim().length > 0);
    });
    return { missingFields: missing, complete: missing.length === 0 };
  }

  async update(
    actorUserId: string,
    academyId: string,
    dto: OnboardingUpdateDto,
  ): Promise<AcademyApplication> {
    const application = await this.latestApplicationOrThrow(academyId);
    if (!EDITABLE_STATUSES.includes(application.status as (typeof EDITABLE_STATUSES)[number])) {
      throw new BadRequestException(
        `Cannot update onboarding information once the application is "${application.status}".`,
      );
    }

    const updated = await this.admin.academyApplication.update({
      where: { id: application.id },
      data: { ...dto },
    });

    await this.audit.record({
      actorUserId,
      action: 'academy.application.update',
      targetType: 'academy',
      targetId: academyId,
      academyId,
      metadata: { applicationId: application.id, fields: Object.keys(dto) },
    });

    return updated;
  }

  /** Re-submits after a "more information required" reviewer request — moves the application back into the review queue. */
  async submit(actorUserId: string, academyId: string): Promise<AcademyApplication> {
    const application = await this.latestApplicationOrThrow(academyId);
    if (application.status !== 'more_info_required') {
      throw new BadRequestException(
        `Cannot submit an application whose current status is "${application.status}".`,
      );
    }

    const updated = await this.admin.$transaction(async (tx) => {
      const result = await tx.academyApplication.update({
        where: { id: application.id },
        data: { status: 'pending_review' },
      });
      await tx.academyApplicationEvent.create({
        data: { applicationId: application.id, actorUserId, kind: 'resubmitted' },
      });
      return result;
    });

    await this.audit.record({
      actorUserId,
      action: 'academy.application.resubmit',
      targetType: 'academy',
      targetId: academyId,
      academyId,
      metadata: { applicationId: application.id },
    });

    return updated;
  }

  /**
   * Brief §12: self-service activation after approval. Deliberately
   * narrower than `AcademiesAdminService.setAcademyStatus`'s own
   * `assertApprovedOrSuspended` (which also allows a suspended academy to
   * re-activate): lifting a suspension is a punitive/administrative
   * decision, so self-service here is only ever offered for the first
   * activation of a newly approved ("pending") academy, never to undo a
   * suspension — that still requires Platform Administration.
   */
  async activate(actorUserId: string, academyId: string) {
    const academy = await this.academyOrThrow(academyId);
    if (academy.status === 'suspended') {
      throw new BadRequestException(
        'A suspended academy cannot be self-activated. Contact Platform Administration.',
      );
    }
    return this.academiesAdmin.setAcademyStatus(actorUserId, academyId, 'activate');
  }

  private async academyOrThrow(academyId: string): Promise<Academy> {
    const academy = await this.admin.academy.findUnique({ where: { id: academyId } });
    if (!academy) throw new NotFoundException('Academy not found.');
    return academy;
  }

  private async latestApplication(academyId: string): Promise<AcademyApplication | null> {
    return this.admin.academyApplication.findFirst({
      where: { academyId },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async latestApplicationOrThrow(academyId: string): Promise<AcademyApplication> {
    const application = await this.latestApplication(academyId);
    if (!application) throw new NotFoundException('This academy has no application on file.');
    return application;
  }
}
