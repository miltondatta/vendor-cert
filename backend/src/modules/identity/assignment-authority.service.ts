import {
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { keycloakTarget, tenantScope, type Tenant } from '../../common/security/keycloak-target';
import {
  ACADEMY_OWNER,
  canManage,
  CORPORATE_OWNER,
  SUPER_ADMIN,
} from '../../common/security/role-policy';
import { activeMembers } from './active-members';
import { KeycloakProvisioningService } from './keycloak-provisioning.service';

type Tx = Prisma.TransactionClient;

export const ownerRole = (tenant: Tenant): string =>
  tenant.academyId ? ACADEMY_OWNER : CORPORATE_OWNER;

/**
 * Decides whether a privileged change may happen, for every path that makes
 * one: endpoints, imports, member lifecycle and ownership transfer.
 *
 * Every method runs inside the caller's transaction and after `lock`, so
 * all privileged changes to one organization (or to the platform) happen
 * one at a time and each sees the result of the previous one.
 */
@Injectable()
export class AssignmentAuthorityService {
  private readonly keycloakDecides: boolean;

  constructor(
    config: ConfigService,
    private readonly keycloak: KeycloakProvisioningService,
  ) {
    this.keycloakDecides = config.get<string>('auth.authorizationSource') === 'keycloak';
  }

  /** Released at commit or rollback. protect_last_super_admin() uses the same platform key. */
  async lock(tx: Tx, tenant: Tenant = {}): Promise<void> {
    const key = `vcs:roles:${tenantScope(tenant)}${tenant.academyId ?? tenant.corporateId ?? ''}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  /**
   * Every role recorded for someone, whether or not it currently gives
   * access. Used for the *target* of a change. Includes `custom` roles
   * (Milestone 02) — `canGrant`/`canManage` decide those by consulting the
   * custom-role registry, not by this query excluding them.
   */
  async recordedRoles(tx: Tx, userId: string, tenant: Tenant = {}): Promise<Set<string>> {
    const rows = await tx.userRole.findMany({
      where: {
        userId,
        academyId: tenant.academyId ?? null,
        corporateId: tenant.corporateId ?? null,
        status: 'active',
        deletedAt: null,
        role: { scope: tenantScope(tenant) },
      },
      select: { role: { select: { name: true } } },
    });
    return new Set(rows.map(({ role }) => role.name));
  }

  /**
   * Roles someone can act with right now: recorded, on a usable account,
   * with an active membership and, once Keycloak is the source, held in
   * Keycloak at this moment rather than in a token issued earlier.
   */
  async activeRoles(tx: Tx, userId: string, tenant: Tenant = {}): Promise<Set<string>> {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'active' || user.deletedAt) return new Set();
    if (tenant.academyId || tenant.corporateId) {
      if ((await activeMembers(tx, tenant, [userId])).size === 0) return new Set();
    }
    const recorded = await this.recordedRoles(tx, userId, tenant);
    if (!this.keycloakDecides) return recorded;

    const held = new Set<string>();
    for (const role of recorded) {
      if (await this.heldInKeycloak(user.authProviderId, tenant, role)) held.add(role);
    }
    return held;
  }

  /** Refuses acting on oneself, a peer or a superior. */
  async assertCanManage(
    tx: Tx,
    actorUserId: string,
    targetUserId: string,
    tenant: Tenant = {},
  ): Promise<{ actorRoles: Set<string>; targetRoles: Set<string> }> {
    if (actorUserId === targetUserId) {
      throw new ForbiddenException('You cannot make this change to your own account.');
    }
    const actorRoles = await this.activeRoles(tx, actorUserId, tenant);
    const targetRoles = await this.recordedRoles(tx, targetUserId, tenant);
    if (!canManage(tenantScope(tenant), actorRoles, targetRoles)) {
      throw new ForbiddenException('Your role does not allow you to manage this person.');
    }
    return { actorRoles, targetRoles };
  }

  /** Call before anything that would stop `userId` from being an active Super Admin. */
  async assertAnotherSuperAdmin(tx: Tx, userId: string): Promise<void> {
    if (!(await this.anotherHolder(tx, userId, {}, SUPER_ADMIN))) {
      throw new ConflictException('At least one active Super Admin must remain.');
    }
  }

  /** Call before anything that would stop `userId` from being an active Owner. */
  async assertAnotherOwner(tx: Tx, userId: string, tenant: Tenant): Promise<void> {
    if (!(await this.anotherHolder(tx, userId, tenant, ownerRole(tenant)))) {
      throw new ConflictException(
        'At least one active Owner must remain. Transfer ownership first.',
      );
    }
  }

  /** Other people recorded with this role whose account can sign in. */
  async otherHolders(
    tx: Tx,
    userId: string,
    tenant: Tenant,
    roleName: string,
  ): Promise<{ id: string; authProviderId: string | null }[]> {
    const rows = await tx.userRole.findMany({
      where: {
        userId: { not: userId },
        academyId: tenant.academyId ?? null,
        corporateId: tenant.corporateId ?? null,
        status: 'active',
        deletedAt: null,
        role: { scope: tenantScope(tenant), name: roleName, type: 'system' },
        user: { status: 'active', deletedAt: null, authProviderId: { not: null } },
      },
      select: { user: { select: { id: true, authProviderId: true } } },
    });
    return rows.map(({ user }) => user);
  }

  private async anotherHolder(
    tx: Tx,
    userId: string,
    tenant: Tenant,
    roleName: string,
  ): Promise<boolean> {
    let holders = await this.otherHolders(tx, userId, tenant, roleName);
    if (tenant.academyId || tenant.corporateId) {
      const members = await activeMembers(
        tx,
        tenant,
        holders.map(({ id }) => id),
      );
      holders = holders.filter(({ id }) => members.has(id));
    }
    if (!this.keycloakDecides) return holders.length > 0;
    // Someone recorded in VCS but not provisioned, or disabled in Keycloak,
    // could not actually take over. An unreachable Keycloak refuses (503).
    for (const { authProviderId } of holders) {
      if (
        (await this.heldInKeycloak(authProviderId, tenant, roleName)) &&
        (await this.keycloak.isEnabled(authProviderId as string))
      ) {
        return true;
      }
    }
    return false;
  }

  private async heldInKeycloak(
    subject: string | null,
    tenant: Tenant,
    roleName: string,
  ): Promise<boolean> {
    if (!this.keycloak.enabled) throw new ServiceUnavailableException();
    const target = keycloakTarget(tenant, roleName);
    return Boolean(subject && target && (await this.keycloak.holds(subject, target)));
  }
}
