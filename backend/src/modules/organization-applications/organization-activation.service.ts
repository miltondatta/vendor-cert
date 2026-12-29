import { Injectable, Logger } from '@nestjs/common';
import type { NotificationEvent, OrganizationApplication } from '@prisma/client';
import type { Tenant } from '../../common/security/keycloak-target';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { requestProvisioning } from '../identity/active-members';
import { AssignmentAuthorityService, ownerRole } from '../identity/assignment-authority.service';
import { IdentitySyncService } from '../identity/identity-sync.service';
import { KeycloakProvisioningService } from '../identity/keycloak-provisioning.service';
import { ApplicationNotifier } from './application-notifier.service';
import { ApplicationRecords, tenantOf, type Tx } from './application-records.service';

/** Stored on the application and shown to reviewers in words. */
export type ActivationError =
  'keycloak_unavailable' | 'owner_not_active' | 'membership_missing' | 'unexpected';

/**
 * Opens an approved organization. The approval itself records the Owner;
 * the organization stays closed until Keycloak has confirmed that Owner's
 * group. PostgreSQL holds the state between the two, so this can stop
 * anywhere and be repeated: by a Super Admin, or by the worker each minute.
 */
@Injectable()
export class OrganizationActivationService {
  private readonly logger = new Logger(OrganizationActivationService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly authority: AssignmentAuthorityService,
    private readonly keycloak: KeycloakProvisioningService,
    private readonly sync: IdentitySyncService,
    private readonly records: ApplicationRecords,
    private readonly notifier: ApplicationNotifier,
  ) {}

  /** In the approval's transaction: one membership and one Owner role, whatever was there before. */
  async recordOwner(tx: Tx, tenant: Tenant, userId: string): Promise<void> {
    await this.authority.lock(tx, tenant);
    const role = await tx.role.findFirstOrThrow({
      where: {
        scope: tenant.academyId ? 'academy' : 'corporate',
        name: ownerRole(tenant),
        type: 'system',
        academyId: null,
        corporateId: null,
      },
    });
    const now = new Date();
    const member = {
      status: 'active' as const,
      invitationStatus: 'not_applicable' as const,
      deletedAt: null,
      joinedAt: now,
      activatedAt: now,
    };
    if (tenant.academyId) {
      const { academyId } = tenant;
      await tx.academyMember.upsert({
        where: { userId_academyId_memberKind: { userId, academyId, memberKind: 'staff' } },
        create: { ...member, userId, academyId },
        update: member,
      });
    } else {
      const corporateId = tenant.corporateId as string;
      await tx.corporateEmployee.upsert({
        where: { corporateId_userId: { corporateId, userId } },
        create: { ...member, userId, corporateId },
        update: member,
      });
    }
    const held = await tx.userRole.findFirst({
      where: { userId, roleId: role.id, academyId: null, corporateId: null, ...tenant },
    });
    if (!held) await tx.userRole.create({ data: { userId, roleId: role.id, ...tenant } });
    else if (held.status !== 'active' || held.deletedAt) {
      await tx.userRole.update({
        where: { id: held.id },
        data: { status: 'active', deletedAt: null },
      });
    }
    await requestProvisioning(tx, tenant, userId, this.keycloak.enabled);
  }

  /** True once the organization is open. Safe to repeat and to run twice at the same time. */
  async activate(applicationId: string, requestedByUserId?: string): Promise<boolean> {
    const approved = await this.admin.organizationApplication.findUnique({
      where: { id: applicationId },
    });
    if (approved?.activationStatus === 'completed') return true;
    if (approved?.activationStatus !== 'pending' || !approved.applicantUserId) return false;

    const tenant = tenantOf(approved);
    // Repeats the group change if it is still open; never throws.
    await this.sync.push({
      userId: approved.applicantUserId,
      roles: [{ ...tenant, roleName: ownerRole(tenant) }],
    });
    let result: { open: boolean; events: NotificationEvent[] };
    try {
      result = await this.admin.$transaction((tx) =>
        this.settle(tx, applicationId, requestedByUserId),
      );
    } catch (error) {
      this.logger.error({
        event: 'organization.activation.failed',
        applicationId,
        reason: error instanceof Error ? error.name : 'unknown',
      });
      result = await this.admin.$transaction(async (tx) => ({
        open: false,
        events: await this.fail(tx, await this.records.lock(tx, applicationId), 'unexpected'),
      }));
    }
    await this.notifier.deliver(result.events);
    return result.open;
  }

  /** Worker process, every minute: approved organizations that are not open yet. */
  async reconcile(now = new Date()): Promise<number> {
    const waiting = await this.admin.organizationApplication.findMany({
      where: {
        status: 'approved',
        activationStatus: 'pending',
        // Leave the approval itself time to finish.
        decidedAt: { lte: new Date(now.getTime() - 60_000) },
      },
      orderBy: { activationAttempts: 'asc' },
      take: 20,
      select: { id: true },
    });
    for (const { id } of waiting) {
      try {
        await this.activate(id);
      } catch {
        this.logger.error({ event: 'organization.activation.not_recorded', applicationId: id });
      }
    }
    return waiting.length;
  }

  private async settle(tx: Tx, applicationId: string, requestedByUserId?: string) {
    const application = await this.records.lock(tx, applicationId);
    if (application.activationStatus === 'completed') return { open: true, events: [] };
    const error = await this.obstacle(tx, application);
    if (error) return { open: false, events: await this.fail(tx, application, error) };

    const { academyId, corporateId } = application;
    if (academyId) {
      await tx.academy.updateMany({
        where: { id: academyId, status: 'pending' },
        data: { status: 'active' },
      });
    } else if (corporateId) {
      await tx.corporateAccount.updateMany({
        where: { id: corporateId, status: 'pending_approval' },
        data: { status: 'active' },
      });
    }
    const opened = await tx.organizationApplication.update({
      where: { id: applicationId },
      data: { activationStatus: 'completed', activatedAt: new Date(), activationError: null },
    });
    await tx.organizationApplicationEvent.create({
      data: { applicationId, actorUserId: requestedByUserId, kind: 'activated' },
    });
    await this.records.recordAudit(tx, opened, 'activated', requestedByUserId, {
      attempts: opened.activationAttempts + 1,
    });
    return { open: true, events: await this.notifier.applicant(tx, opened, 'activated') };
  }

  private async obstacle(
    tx: Tx,
    { academyId, corporateId, applicantUserId }: OrganizationApplication,
  ): Promise<ActivationError | null> {
    const userId = applicantUserId as string;
    const owner = await tx.user.findUnique({ where: { id: userId } });
    if (!owner || owner.status !== 'active' || owner.deletedAt) return 'owner_not_active';
    const membership = academyId
      ? await tx.academyMember.findFirst({
          where: { userId, academyId, memberKind: 'staff', status: 'active', deletedAt: null },
        })
      : await tx.corporateEmployee.findFirst({
          where: { userId, corporateId: corporateId as string, status: 'active', deletedAt: null },
        });
    if (!membership) return 'membership_missing';
    return membership.provisioningStatus === 'pending' ? 'keycloak_unavailable' : null;
  }

  /** Super Admins hear about the first failure only; the application shows the rest. */
  private async fail(
    tx: Tx,
    application: OrganizationApplication,
    error: ActivationError,
  ): Promise<NotificationEvent[]> {
    const failed = await tx.organizationApplication.update({
      where: { id: application.id },
      data: { activationAttempts: { increment: 1 }, activationError: error },
    });
    if (application.activationError === error) return [];
    await tx.organizationApplicationEvent.create({
      data: { applicationId: failed.id, kind: 'activation_delayed', text: error, internal: true },
    });
    await this.records.recordAudit(tx, failed, 'activation_failed', undefined, {
      result: 'failed',
      reason: error,
    });
    return application.activationError
      ? []
      : this.notifier.superAdmins(tx, failed, 'activation_failed');
  }
}
