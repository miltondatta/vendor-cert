import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Prisma } from '@prisma/client';
import {
  isCatalogueGroup,
  keycloakTarget,
  tenantScope,
  type Tenant,
} from '../../common/security/keycloak-target';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { activeMembers, updateMemberships } from './active-members';
import {
  IDENTITY_SYNC_QUEUE,
  type IdentityProviderOutcome,
  type IdentitySyncJobData,
} from './identity-sync.constants';
import { KeycloakProvisioningService } from './keycloak-provisioning.service';

/**
 * Brings Keycloak into line with a change VCS has already committed.
 *
 * PostgreSQL and Keycloak share no transaction, so safety comes from the
 * access rule instead: access needs both. A removal is therefore effective
 * the moment VCS commits, and a grant does nothing until Keycloak has it.
 * A failure here can only leave someone with too little access. It is
 * audited and retried from the queue.
 */
@Injectable()
export class IdentitySyncService {
  private readonly logger = new Logger(IdentitySyncService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly keycloak: KeycloakProvisioningService,
    private readonly audit: AuditService,
    @InjectQueue(IDENTITY_SYNC_QUEUE) private readonly queue: Queue<IdentitySyncJobData>,
  ) {}

  /** Call after commit. Never throws: the VCS change stands either way. */
  async push(data: IdentitySyncJobData): Promise<IdentityProviderOutcome> {
    if (!this.keycloak.enabled) return 'not_connected';
    try {
      return (await this.run(data)) ? 'confirmed' : 'no_identity';
    } catch (error) {
      await this.countFailure(data);
      await this.audit.record({
        action: 'identity.sync.deferred',
        targetType: 'user',
        targetId: data.userId,
        metadata: { reason: error instanceof Error ? error.name : 'unknown' },
      });
      try {
        await this.queue.add('sync', data);
      } catch {
        this.logger.error({ event: 'identity.sync.not_queued', userId: data.userId });
      }
      return 'pending';
    }
  }

  /** Everything recorded for someone, for the moment their Keycloak identity first becomes known. */
  async pushAll(userId: string): Promise<void> {
    if (!this.keycloak.enabled) return;
    const rows = await this.admin.userRole.findMany({
      where: { userId, status: 'active', deletedAt: null, role: { scope: { not: 'candidate' } } },
      select: { academyId: true, corporateId: true, role: { select: { name: true } } },
    });
    await this.push({
      userId,
      roles: rows.map(({ academyId, corporateId, role }) => ({
        academyId: academyId ?? undefined,
        corporateId: corporateId ?? undefined,
        roleName: role.name,
      })),
    });
  }

  /**
   * Idempotent. One run per person at a time, so two changes cannot
   * interleave their Keycloak calls. False when there is no identity yet.
   */
  async run(data: IdentitySyncJobData): Promise<boolean> {
    const { userId, roles, account, name, endSessions } = data;
    return this.admin.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`vcs:sync:${userId}`}, 0))`;
        const user = await tx.user.findUnique({ where: { id: userId } });
        // Not signed in yet: pushAll runs when they do.
        if (!user?.authProviderId) return false;
        const subject = user.authProviderId;

        for (const { roleName, ...tenant } of roles) {
          if (tenant.academyId || tenant.corporateId) continue;
          const target = keycloakTarget({}, roleName);
          if (!target) continue;
          const recorded = (await this.recordedRoles(tx, userId, {})).includes(roleName);
          if (recorded) await this.keycloak.ensure(subject, target);
          else await this.keycloak.remove(subject, target);
        }
        await this.syncOrganizations(tx, userId, subject, organizationsOf(data));
        if (account) {
          await this.keycloak.setEnabled(subject, !user.deletedAt && isUsable(user.status));
        }
        if (name) {
          await this.keycloak.setName(subject, {
            ...(user.firstName ? { firstName: user.firstName } : {}),
            ...(user.lastName ? { lastName: user.lastName } : {}),
          });
        }
        if (endSessions) await this.keycloak.endSessions(subject);
        if (account || endSessions) {
          await this.audit.record({
            action: 'identity.sync.confirmed',
            targetType: 'user',
            targetId: userId,
            metadata: {
              result: 'success',
              ...(account ? { signInEnabled: !user.deletedAt && isUsable(user.status) } : {}),
              ...(endSessions ? { sessionsEnded: true } : {}),
            },
          });
        }
        return true;
      },
      { timeout: 30_000, maxWait: 5_000 },
    );
  }

  /** Worker process, every minute: memberships Keycloak has not confirmed yet, fewest failures first. */
  async reconcileMemberships(now = new Date()): Promise<number> {
    if (!this.keycloak.enabled) return 0;
    const due = {
      where: {
        provisioningStatus: 'pending' as const,
        // Leave the request that made the change time to finish by itself.
        provisioningRequestedAt: { lte: new Date(now.getTime() - 60_000) },
        user: { authProviderId: { not: null } },
      },
      orderBy: { provisioningAttempts: 'asc' as const },
      take: 20,
    };
    const rows: (Tenant & { userId: string })[] = [
      ...(await this.admin.academyMember.findMany({
        ...due,
        where: { ...due.where, memberKind: 'staff' },
        select: { userId: true, academyId: true },
      })),
      ...(await this.admin.corporateEmployee.findMany({
        ...due,
        select: { userId: true, corporateId: true },
      })),
    ];
    for (const { userId, ...organization } of rows) {
      const data = { userId, roles: [], organizations: [organization] };
      try {
        await this.run(data);
      } catch (error) {
        await this.countFailure(data);
        this.logger.warn({
          event: 'membership.provisioning.failed',
          userId,
          reason: error instanceof Error ? error.name : 'unknown',
        });
      }
    }
    return rows.length;
  }

  /**
   * Makes someone's groups in each organization exactly what VCS calls for:
   * their recorded roles while they are an active member, otherwise none.
   * Then confirms the membership, unless it was changed again meanwhile;
   * that change brings its own run.
   */
  private async syncOrganizations(
    tx: Prisma.TransactionClient,
    userId: string,
    subject: string,
    organizations: Tenant[],
  ): Promise<void> {
    if (organizations.length === 0) return;
    const held = await this.keycloak.groupPaths(subject);
    for (const tenant of organizations) {
      const requestedAt = await this.requestedAt(tx, userId, tenant);
      const member = await activeMembers(tx, tenant, [userId], { includeUnprovisioned: true });
      const roles = member.size > 0 ? await this.recordedRoles(tx, userId, tenant) : [];
      const wanted = new Set(
        roles.flatMap((roleName) => {
          const target = keycloakTarget(tenant, roleName);
          return target && 'groupPath' in target ? [target.groupPath] : [];
        }),
      );
      // Additions first, so a changed role never leaves a gap in Keycloak.
      for (const groupPath of wanted) {
        if (!held.includes(groupPath)) await this.keycloak.ensure(subject, { groupPath });
      }
      for (const groupPath of held) {
        if (isCatalogueGroup(tenant, groupPath) && !wanted.has(groupPath)) {
          await this.keycloak.remove(subject, { groupPath });
        }
      }
      if (requestedAt) {
        await updateMemberships(
          tx,
          tenant,
          userId,
          { provisioningStatus: 'confirmed' },
          requestedAt,
        );
      }
    }
  }

  private async requestedAt(
    tx: Prisma.TransactionClient,
    userId: string,
    { academyId, corporateId }: Tenant,
  ): Promise<Date | null> {
    const pending = { userId, provisioningStatus: 'pending' as const };
    const select = { provisioningRequestedAt: true };
    const row = academyId
      ? await tx.academyMember.findFirst({
          where: { ...pending, academyId, memberKind: 'staff' },
          select,
        })
      : await tx.corporateEmployee.findFirst({ where: { ...pending, corporateId }, select });
    return row?.provisioningRequestedAt ?? null;
  }

  private async recordedRoles(
    tx: Prisma.TransactionClient,
    userId: string,
    tenant: Tenant,
  ): Promise<string[]> {
    const rows = await tx.userRole.findMany({
      where: {
        userId,
        academyId: tenant.academyId ?? null,
        corporateId: tenant.corporateId ?? null,
        status: 'active',
        deletedAt: null,
        role: { scope: tenantScope(tenant), type: 'system' },
      },
      select: { role: { select: { name: true } } },
    });
    return rows.map(({ role }) => role.name);
  }

  private async countFailure(data: IdentitySyncJobData): Promise<void> {
    try {
      for (const tenant of organizationsOf(data)) {
        const requestedAt = await this.requestedAt(this.admin, data.userId, tenant);
        if (!requestedAt) continue;
        await updateMemberships(
          this.admin,
          tenant,
          data.userId,
          { provisioningAttempts: { increment: 1 } },
          requestedAt,
        );
      }
    } catch {
      this.logger.error({ event: 'membership.provisioning.not_counted', userId: data.userId });
    }
  }
}

/** Each organization once. */
function organizationsOf({ roles, organizations = [] }: IdentitySyncJobData): Tenant[] {
  const all = [...organizations, ...roles].filter((t) => t.academyId || t.corporateId);
  return [
    ...new Map(
      all.map(({ academyId, corporateId }): [string, Tenant] => [
        academyId ?? (corporateId as string),
        academyId ? { academyId } : { corporateId },
      ]),
    ).values(),
  ];
}

const isUsable = (status: string): boolean => status === 'active' || status === 'pending';
