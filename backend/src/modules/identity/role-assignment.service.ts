import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, Role } from '@prisma/client';
import { keycloakTarget, tenantScope, type Tenant } from '../../common/security/keycloak-target';
import { ACADEMY_OWNER, canGrant, SUPER_ADMIN } from '../../common/security/role-policy';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { type AuditEntry, AuditService } from '../audit/audit.service';
import { activeMembers, requestProvisioning } from './active-members';
import { AssignmentAuthorityService, ownerRole } from './assignment-authority.service';
import { newInvitationExpiry } from './invitation.constants';
import type { IdentityProviderOutcome } from './identity-sync.constants';
import { IdentitySyncService } from './identity-sync.service';
import { KeycloakProvisioningService } from './keycloak-provisioning.service';

type Tx = Prisma.TransactionClient;

interface AssignRoleInput extends Tenant {
  actorUserId: string;
  targetUserId: string;
  roleId: string;
  /** Bulk import only: record an invitation when the person has no membership yet. */
  inviteIfMissing?: boolean;
}

/**
 * The single entry point for granting, revoking and transferring roles.
 * Whether a change is allowed is decided by AssignmentAuthorityService and
 * the explicit table in role-policy.ts, under a lock, in the transaction
 * that makes the change.
 *
 * Platform roles go through `AdminPrismaService`, because they have no
 * academy/corporate context to satisfy `user_roles`' RLS `WITH CHECK`
 * (docs/backend/DATABASE_DESIGN.md §11.5). Academy/Corporate roles go
 * through the ordinary tenant-scoped connection.
 */
@Injectable()
export class RoleAssignmentService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly authority: AssignmentAuthorityService,
    private readonly sync: IdentitySyncService,
    private readonly keycloak: KeycloakProvisioningService,
  ) {}

  async assignPlatformRole(
    actorUserId: string,
    targetUserId: string,
    roleId: string,
    reason?: string,
  ): Promise<IdentityProviderOutcome | null> {
    const role = await this.admin.role.findUnique({ where: { id: roleId } });
    if (!role || role.scope !== 'platform') {
      throw new BadRequestException('roleId does not refer to a platform-scope role.');
    }
    if (!role.active) {
      throw new BadRequestException('This role is inactive and cannot be newly assigned.');
    }

    const entry = platformEntry(actorUserId, 'role.assign', targetUserId, role, reason);
    const grant = (): Promise<boolean> =>
      this.admin.$transaction(async (tx) => {
        await this.authority.lock(tx);
        const target = await tx.user.findUnique({ where: { id: targetUserId } });
        if (!target || target.deletedAt) throw new NotFoundException('Target user not found.');
        const { actorRoles, targetRoles } = await this.authority.assertCanManage(
          tx,
          actorUserId,
          targetUserId,
        );
        this.assertCanGrant({}, actorRoles, role.name);
        if (targetRoles.has(role.name)) return false;
        if (['suspended', 'inactive'].includes(target.status)) {
          throw new ConflictException('Reactivate this account before giving it a role.');
        }
        if (role.name === SUPER_ADMIN && (target.status !== 'active' || !target.authProviderId)) {
          throw new ConflictException(
            'Super Admin can only be given to someone who has already signed in.',
          );
        }

        await tx.userRole.create({ data: { userId: targetUserId, roleId, status: 'active' } });
        await this.audit.recordIn(tx, entry);
        return true;
      });
    // Null: they already had it, so nothing changed.
    if (!(await this.audit.recordingRefusal(entry, grant))) return null;
    return this.sync.push({ userId: targetUserId, roles: [{ roleName: role.name }] });
  }

  async revokePlatformRole(
    actorUserId: string,
    targetUserId: string,
    userRoleId: string,
    reason?: string,
  ): Promise<IdentityProviderOutcome> {
    const assignment = {
      where: { id: userRoleId, userId: targetUserId, academyId: null, corporateId: null },
      include: { role: true },
    };
    const found = await this.admin.userRole.findFirst(assignment);
    if (!found || found.role.scope !== 'platform') {
      throw new NotFoundException('Platform role assignment not found.');
    }
    const entry = platformEntry(actorUserId, 'role.revoke', targetUserId, found.role, reason);
    const revoke = () =>
      this.admin.$transaction(async (tx) => {
        await this.authority.lock(tx);
        const { actorRoles } = await this.authority.assertCanManage(tx, actorUserId, targetUserId);
        // Read again now that nobody else can be changing it.
        const row = await tx.userRole.findFirst(assignment);
        if (!row) throw new NotFoundException('Platform role assignment not found.');
        this.assertCanGrant({}, actorRoles, row.role.name);
        if (row.role.name === SUPER_ADMIN) {
          await this.authority.assertAnotherSuperAdmin(tx, targetUserId);
        }

        // Every copy: a duplicate row left behind would keep the role alive.
        await tx.userRole.deleteMany({
          where: { userId: targetUserId, roleId: row.roleId, academyId: null, corporateId: null },
        });
        await this.audit.recordIn(tx, entry);
      });
    await this.audit.recordingRefusal(entry, revoke);
    return this.sync.push({ userId: targetUserId, roles: [{ roleName: found.role.name }] });
  }

  async listPlatformRoles(
    targetUserId: string,
  ): Promise<{ id: string; roleId: string; roleName: string }[]> {
    const rows = await this.admin.userRole.findMany({
      where: {
        userId: targetUserId,
        academyId: null,
        corporateId: null,
        role: { scope: 'platform' },
      },
      include: { role: true },
    });
    return rows.map((r) => ({ id: r.id, roleId: r.roleId, roleName: r.role.name }));
  }

  async assignTenantRole(input: AssignRoleInput): Promise<void> {
    const { actorUserId, targetUserId, roleId } = input;
    const tenant = this.tenantOf(input);
    const role = await this.requireTenantRole(tenant, roleId);

    const granted = await this.inTenant(actorUserId, tenant, async (tx) => {
      await this.authority.lock(tx, tenant);
      const { actorRoles, targetRoles } = await this.authority.assertCanManage(
        tx,
        actorUserId,
        targetUserId,
        tenant,
      );
      this.assertCanGrant(tenant, actorRoles, role.name);
      await this.assertMembership(tx, input, tenant);
      if (targetRoles.has(role.name)) return false;
      await tx.userRole.create({
        data: { userId: targetUserId, roleId, ...tenant, status: 'active' },
      });
      await requestProvisioning(tx, tenant, targetUserId, this.keycloak.enabled);
      return true;
    });
    if (!granted) return;

    await this.audit.record({
      actorUserId,
      action: 'role.assign',
      targetType: 'user',
      targetId: targetUserId,
      ...tenant,
      metadata: { roleId, roleName: role.name, scope: role.scope },
    });
    await this.sync.push({ userId: targetUserId, roles: [{ ...tenant, roleName: role.name }] });
  }

  async revokeTenantRole(
    actorUserId: string,
    targetUserId: string,
    userRoleId: string,
    scope: Tenant,
  ): Promise<void> {
    const tenant = this.tenantOf(scope);
    const row = await this.inTenant(actorUserId, tenant, async (tx) => {
      await this.authority.lock(tx, tenant);
      const { actorRoles } = await this.authority.assertCanManage(
        tx,
        actorUserId,
        targetUserId,
        tenant,
      );
      const found = await tx.userRole.findFirst({
        where: {
          id: userRoleId,
          userId: targetUserId,
          academyId: tenant.academyId ?? null,
          corporateId: tenant.corporateId ?? null,
        },
        include: { role: true },
      });
      if (!found) throw new NotFoundException('Role assignment not found.');
      this.assertCanGrant(tenant, actorRoles, found.role.name);
      if (found.role.name === ownerRole(tenant)) {
        await this.authority.assertAnotherOwner(tx, targetUserId, tenant);
      }
      await tx.userRole.deleteMany({
        where: { userId: targetUserId, roleId: found.roleId, ...tenant },
      });
      await requestProvisioning(tx, tenant, targetUserId, this.keycloak.enabled);
      return found;
    });

    await this.audit.record({
      actorUserId,
      action: 'role.revoke',
      targetType: 'user',
      targetId: targetUserId,
      ...tenant,
      metadata: { roleId: row.roleId, roleName: row.role.name },
    });
    await this.sync.push({ userId: targetUserId, roles: [{ ...tenant, roleName: row.role.name }] });
  }

  /**
   * For member lifecycle services: call first, in the transaction that
   * changes the membership. Refuses acting on oneself or a superior and,
   * when access is being taken away, removing the last Owner. Also asks for
   * the person's Keycloak groups to follow; call `pushMembership` (or
   * `reportRemoved`) after commit.
   */
  async assertCanChangeMember(
    tx: Tx,
    actorUserId: string,
    targetUserId: string,
    scope: Tenant,
    losesAccess: boolean,
  ): Promise<void> {
    const tenant = this.tenantOf(scope);
    await this.authority.lock(tx, tenant);
    const { targetRoles } = await this.authority.assertCanManage(
      tx,
      actorUserId,
      targetUserId,
      tenant,
    );
    if (losesAccess && targetRoles.has(ownerRole(tenant))) {
      await this.authority.assertAnotherOwner(tx, targetUserId, tenant);
    }
    await requestProvisioning(tx, tenant, targetUserId, this.keycloak.enabled);
  }

  /** For changes to a membership that do not affect access. One's own details are fine. */
  async assertCanEditMember(
    tx: Tx,
    actorUserId: string,
    targetUserId: string,
    scope: Tenant,
  ): Promise<void> {
    if (actorUserId === targetUserId) return;
    await this.authority.assertCanManage(tx, actorUserId, targetUserId, this.tenantOf(scope));
  }

  /** Brings someone's groups in one organization into line, after the change has committed. */
  pushMembership(targetUserId: string, scope: Tenant): Promise<IdentityProviderOutcome> {
    return this.sync.push({
      userId: targetUserId,
      roles: [],
      organizations: [this.tenantOf(scope)],
    });
  }

  /** Removes every role in one organization, inside the transaction that ends the membership. Call `reportRemoved` after commit. */
  async removeAllTenantRoles(tx: Tx, targetUserId: string, scope: Tenant): Promise<string[]> {
    const where = {
      userId: targetUserId,
      academyId: scope.academyId ?? null,
      corporateId: scope.corporateId ?? null,
    };
    const rows = await tx.userRole.findMany({ where, include: { role: true } });
    await tx.userRole.deleteMany({ where: { id: { in: rows.map(({ id }) => id) } } });
    return rows.map(({ role }) => role.name);
  }

  async reportRemoved(
    actorUserId: string,
    targetUserId: string,
    scope: Tenant,
    roleNames: string[],
  ): Promise<void> {
    const tenant = this.tenantOf(scope);
    for (const roleName of roleNames) {
      await this.audit.record({
        actorUserId,
        action: 'role.revoke',
        targetType: 'user',
        targetId: targetUserId,
        ...tenant,
        metadata: { roleName, reason: 'membership ended' },
      });
    }
    await this.sync.push({
      userId: targetUserId,
      roles: roleNames.map((roleName) => ({ ...tenant, roleName })),
      organizations: [tenant],
    });
  }

  /**
   * Moves ownership from the caller to another active member; the caller
   * becomes an administrator. One transaction under the organization's
   * lock, so of two simultaneous transfers only one can succeed and there
   * is an Owner at every moment. Where Keycloak is provisioned, the new
   * Owner is confirmed there *before* the commit: if that fails, nothing
   * changes. `alongside` runs in the same transaction, so what it writes
   * stands or falls with the transfer.
   */
  async transferOwnership(
    actorUserId: string,
    newOwnerUserId: string,
    scope: Tenant,
    alongside?: (tx: Tx) => Promise<void>,
  ): Promise<void> {
    const tenant = this.tenantOf(scope);
    const owner = ownerRole(tenant);
    const formerOwnerRole = tenant.academyId ? 'Academy Administrator' : 'Admin';
    if (actorUserId === newOwnerUserId) {
      throw new BadRequestException('Choose another member to transfer ownership to.');
    }
    const roles = await this.admin.role.findMany({
      where: {
        scope: tenantScope(tenant),
        type: 'system',
        academyId: null,
        corporateId: null,
        name: { in: [owner, formerOwnerRole] },
      },
    });
    const roleIdOf = (name: string): string => {
      const role = roles.find((candidate) => candidate.name === name);
      if (!role) throw new ConflictException('The role catalogue is incomplete.');
      return role.id;
    };
    const ownerRoleId = roleIdOf(owner);
    const formerRoleId = roleIdOf(formerOwnerRole);
    const changed = { userId: newOwnerUserId, roles: [{ ...tenant, roleName: owner }] };

    let confirmedInKeycloak = false;
    try {
      await this.inTenant(actorUserId, tenant, async (tx) => {
        await this.authority.lock(tx, tenant);
        const actorRoles = await this.authority.activeRoles(tx, actorUserId, tenant);
        if (!actorRoles.has(owner)) {
          throw new ForbiddenException('Only a current Owner may transfer ownership.');
        }
        const subject = await this.requireSuitableOwner(tx, newOwnerUserId, tenant);

        const add = async (userId: string, roleId: string): Promise<void> => {
          const held = await tx.userRole.findFirst({ where: { userId, roleId, ...tenant } });
          if (!held) await tx.userRole.create({ data: { userId, roleId, ...tenant } });
          else await tx.userRole.update({ where: { id: held.id }, data: { status: 'active' } });
        };
        await add(newOwnerUserId, ownerRoleId);
        await tx.userRole.deleteMany({
          where: { userId: actorUserId, roleId: ownerRoleId, ...tenant },
        });
        await add(actorUserId, formerRoleId);
        await requestProvisioning(tx, tenant, actorUserId, this.keycloak.enabled);
        await alongside?.(tx);

        const keycloakRole = keycloakTarget(tenant, owner);
        if (this.keycloak.enabled && keycloakRole) {
          if (!(await this.keycloak.isEnabled(subject))) {
            throw new BadRequestException('The new Owner must have an active account.');
          }
          confirmedInKeycloak = true;
          await this.keycloak.ensure(subject, keycloakRole);
        }
      });
    } catch (error) {
      // Rolled back in VCS, so the Keycloak half gives no access. Tidy it up.
      if (confirmedInKeycloak) await this.sync.push(changed);
      throw error;
    }

    await this.audit.record({
      actorUserId,
      action: 'ownership.transfer',
      targetType: 'user',
      targetId: newOwnerUserId,
      ...tenant,
      metadata: { formerOwnerUserId: actorUserId, formerOwnerRole },
    });
    await this.sync.push({
      userId: actorUserId,
      roles: [
        { ...tenant, roleName: owner },
        { ...tenant, roleName: formerOwnerRole },
      ],
    });
  }

  /** The Keycloak subject of someone who could own this organization right now, or a refusal. */
  async requireSuitableOwner(tx: Tx, userId: string, tenant: Tenant): Promise<string> {
    const user = await tx.user.findUnique({ where: { id: userId } });
    const members = await activeMembers(tx, tenant, [userId]);
    if (!user || !members.has(userId)) {
      throw new BadRequestException('The new Owner must be an active member.');
    }
    if (user.status !== 'active' || user.deletedAt || !user.authProviderId) {
      throw new BadRequestException('The new Owner must have an active account.');
    }
    return user.authProviderId;
  }

  async listTenantRoles(
    actorUserId: string,
    targetUserId: string,
    tenant: Tenant,
  ): Promise<{ id: string; roleId: string; roleName: string }[]> {
    return this.inTenant(actorUserId, tenant, async (tx) => {
      const rows = await tx.userRole.findMany({
        where: {
          userId: targetUserId,
          academyId: tenant.academyId ?? null,
          corporateId: tenant.corporateId ?? null,
        },
        include: { role: true },
      });
      return rows.map((r) => ({ id: r.id, roleId: r.roleId, roleName: r.role.name }));
    });
  }

  /** For import validation: would granting this role be allowed? The grant itself checks again. */
  async mayGrant(actorUserId: string, role: Role, tenant: Tenant = {}): Promise<boolean> {
    const actorRoles =
      role.scope === 'platform'
        ? await this.admin.$transaction((tx) => this.authority.activeRoles(tx, actorUserId))
        : await this.inTenant(actorUserId, tenant, (tx) =>
            this.authority.activeRoles(tx, actorUserId, tenant),
          );
    return role.type === 'system' && canGrant(role.scope, actorRoles, role.name);
  }

  /** Call before creating a membership that comes with a role, so a refused role leaves no membership behind. */
  async assertMayGrant(actorUserId: string, roleId: string | undefined, scope: Tenant) {
    if (!roleId) return;
    const tenant = this.tenantOf(scope);
    const role = await this.requireTenantRole(tenant, roleId);
    const actorRoles = await this.inTenant(actorUserId, tenant, (tx) =>
      this.authority.activeRoles(tx, actorUserId, tenant),
    );
    this.assertCanGrant(tenant, actorRoles, role.name);
  }

  /** Organization applications are decided by Super Admin alone, whatever permission let the caller in. */
  async assertSuperAdmin(userId: string): Promise<void> {
    const roles = await this.admin.$transaction((tx) => this.authority.activeRoles(tx, userId));
    if (!roles.has(SUPER_ADMIN)) {
      throw new ForbiddenException('Only a Super Admin may decide organization applications.');
    }
  }

  assertCanGrant(tenant: Tenant, actorRoles: Set<string>, roleName: string): void {
    if (canGrant(tenantScope(tenant), actorRoles, roleName)) return;
    if (roleName === ownerRole(tenant) && tenantScope(tenant) !== 'platform') {
      const label = tenant.academyId ? ACADEMY_OWNER : 'Corporate Owner';
      throw new ForbiddenException(`Only an existing ${label} may grant or revoke that role.`);
    }
    throw new ForbiddenException(`Your role does not allow you to grant or revoke "${roleName}".`);
  }

  async requireTenantRole(tenant: Tenant, roleId: string): Promise<Role> {
    const scope = tenantScope(tenant);
    const role = await this.admin.role.findUnique({ where: { id: roleId } });
    if (!role || role.scope !== scope) {
      throw new BadRequestException(`roleId does not refer to a ${scope}-scope role.`);
    }
    if (role.type !== 'system') {
      throw new BadRequestException('Custom roles cannot be assigned.');
    }
    return role;
  }

  /** A role without a membership would be invisible in every member list, so there is no such thing. */
  private async assertMembership(tx: Tx, input: AssignRoleInput, tenant: Tenant): Promise<void> {
    const { actorUserId, targetUserId: userId, inviteIfMissing } = input;
    const invitation = {
      invitationStatus: 'invited' as const,
      invitedByUserId: actorUserId,
      invitationExpiresAt: newInvitationExpiry(),
    };
    if (tenant.academyId) {
      const { academyId } = tenant;
      const member = await tx.academyMember.findUnique({
        where: { userId_academyId_memberKind: { userId, academyId, memberKind: 'staff' } },
      });
      if (member?.memberKind === 'staff' && member.status !== 'removed' && !member.deletedAt)
        return;
      if (!member && inviteIfMissing) {
        await tx.academyMember.create({ data: { userId, academyId, ...invitation } });
        return;
      }
    } else {
      const corporateId = tenant.corporateId as string;
      const employee = await tx.corporateEmployee.findUnique({
        where: { corporateId_userId: { corporateId, userId } },
      });
      if (employee && employee.status !== 'terminated' && !employee.deletedAt) return;
      if (!employee && inviteIfMissing) {
        await tx.corporateEmployee.create({
          data: { userId, corporateId, status: 'invited', ...invitation },
        });
        return;
      }
    }
    throw new BadRequestException('Only a member of this organization can be given a role in it.');
  }

  /** Exactly one organization, or a programming error. */
  private tenantOf({ academyId, corporateId }: Tenant): Tenant {
    if (Boolean(academyId) === Boolean(corporateId)) {
      throw new BadRequestException('Exactly one organization is required.');
    }
    return academyId ? { academyId } : { corporateId };
  }

  private inTenant<T>(userId: string, tenant: Tenant, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.tenantContext.withTenantContext({ userId, ...tenant }, fn);
  }
}

/** `scope: 'platform'` is what the role history looks for. */
const platformEntry = (
  actorUserId: string,
  action: 'role.assign' | 'role.revoke',
  targetId: string,
  role: Role,
  reason?: string,
): AuditEntry => ({
  actorUserId,
  action,
  targetType: 'user',
  targetId,
  metadata: {
    roleId: role.id,
    roleName: role.name,
    scope: 'platform',
    privileged: true,
    ...(reason ? { reason } : {}),
  },
});
