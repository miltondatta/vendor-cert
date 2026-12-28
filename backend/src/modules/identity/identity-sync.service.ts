import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { keycloakTarget, tenantScope } from '../../common/security/keycloak-target';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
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
  async run({ userId, roles, account, name, endSessions }: IdentitySyncJobData): Promise<boolean> {
    return this.admin.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`vcs:sync:${userId}`}, 0))`;
        const user = await tx.user.findUnique({ where: { id: userId } });
        // Not signed in yet: pushAll runs when they do.
        if (!user?.authProviderId) return false;
        const subject = user.authProviderId;

        for (const { roleName, ...tenant } of roles) {
          const target = keycloakTarget(tenant, roleName);
          if (!target) continue;
          const recorded = await tx.userRole.count({
            where: {
              userId,
              academyId: tenant.academyId ?? null,
              corporateId: tenant.corporateId ?? null,
              status: 'active',
              deletedAt: null,
              role: { scope: tenantScope(tenant), name: roleName, type: 'system' },
            },
          });
          if (recorded > 0) await this.keycloak.ensure(subject, target);
          else await this.keycloak.remove(subject, target);
        }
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
}

const isUsable = (status: string): boolean => status === 'active' || status === 'pending';
