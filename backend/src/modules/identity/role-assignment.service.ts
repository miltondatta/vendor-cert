import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RoleScope } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';

const SUPER_ADMIN_ROLE_NAME = 'Super Admin';
const ACADEMY_OWNER_ROLE_NAME = 'Academy Owner';

interface AssignRoleInput {
  actorUserId: string;
  targetUserId: string;
  roleId: string;
  academyId?: string;
  corporateId?: string;
}

/**
 * Assign/revoke/list only (Milestone 03 §19 scope restriction — no broader
 * membership/governance workflow). Platform-role assignment is the one
 * case that cannot run through the ordinary RLS-bound `app_user`
 * connection, because it has no academy/corporate tenant context to
 * satisfy `user_roles`' own RLS `WITH CHECK` — it is a deliberately
 * cross-tenant, already permission-gated operation, so it goes through
 * `AdminPrismaService` (see docs/backend/DATABASE_DESIGN.md §11.5).
 * Academy/Corporate assignment goes through the ordinary tenant-scoped
 * connection, inside the matching tenant's transaction context.
 */
@Injectable()
export class RoleAssignmentService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async assignPlatformRole(
    actorUserId: string,
    targetUserId: string,
    roleId: string,
  ): Promise<void> {
    const role = await this.admin.role.findUnique({ where: { id: roleId } });
    if (!role || role.scope !== RoleScope.platform) {
      throw new BadRequestException('roleId does not refer to a platform-scope role.');
    }

    const actorIsSuperAdmin = await this.actorHoldsPlatformRole(actorUserId, SUPER_ADMIN_ROLE_NAME);
    if (!actorIsSuperAdmin) {
      // Platform Admin holds role.manage (passes PermissionGuard) but
      // RBAC_DESIGN.md §1.1 is explicit: it "cannot assign Super Admin or
      // reassign its own role" — in practice, Platform Admin cannot assign
      // *any* platform role at all; only Super Admin can.
      throw new ForbiddenException('Only Super Admin may assign a platform-scope role.');
    }

    const target = await this.admin.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw new NotFoundException('Target user not found.');
    }

    await this.admin.userRole.create({
      data: { userId: targetUserId, roleId, status: 'active' },
    });

    await this.audit.record({
      actorUserId,
      action: 'role.assign',
      targetType: 'user',
      targetId: targetUserId,
      metadata: { roleId, roleName: role.name, scope: 'platform', privileged: true },
    });
  }

  async revokePlatformRole(
    actorUserId: string,
    targetUserId: string,
    userRoleId: string,
  ): Promise<void> {
    const actorIsSuperAdmin = await this.actorHoldsPlatformRole(actorUserId, SUPER_ADMIN_ROLE_NAME);
    if (!actorIsSuperAdmin) {
      throw new ForbiddenException('Only Super Admin may revoke a platform-scope role.');
    }

    const userRole = await this.admin.userRole.findFirst({
      where: { id: userRoleId, userId: targetUserId, academyId: null, corporateId: null },
      include: { role: true },
    });
    if (!userRole || userRole.role.scope !== RoleScope.platform) {
      throw new NotFoundException('Platform role assignment not found.');
    }

    await this.admin.userRole.delete({ where: { id: userRoleId } });

    await this.audit.record({
      actorUserId,
      action: 'role.revoke',
      targetType: 'user',
      targetId: targetUserId,
      metadata: {
        roleId: userRole.roleId,
        roleName: userRole.role.name,
        scope: 'platform',
        privileged: true,
      },
    });
  }

  async listPlatformRoles(
    targetUserId: string,
  ): Promise<{ id: string; roleId: string; roleName: string }[]> {
    const rows = await this.admin.userRole.findMany({
      where: {
        userId: targetUserId,
        academyId: null,
        corporateId: null,
        role: { scope: RoleScope.platform },
      },
      include: { role: true },
    });
    return rows.map((r) => ({ id: r.id, roleId: r.roleId, roleName: r.role.name }));
  }

  async assignTenantRole(input: AssignRoleInput): Promise<void> {
    // Milestone 05 §9: "Users must not be able to escalate their own
    // privileges" — nobody may grant themselves a tenant role, full stop,
    // regardless of which permission got them past PermissionGuard.
    if (input.actorUserId === input.targetUserId) {
      throw new ForbiddenException('You cannot assign a role to yourself.');
    }

    const scope = input.academyId ? RoleScope.academy : RoleScope.corporate;
    const role = await this.admin.role.findUnique({ where: { id: input.roleId } });
    if (!role || role.scope !== scope) {
      throw new BadRequestException(`roleId does not refer to a ${scope}-scope role.`);
    }
    if (role.type === 'custom') {
      const roleTenantId = input.academyId ? role.academyId : role.corporateId;
      if (roleTenantId && roleTenantId !== (input.academyId ?? input.corporateId)) {
        throw new BadRequestException('Custom role belongs to a different tenant.');
      }
    }

    // Milestone 05 §9: "Academy Owner assignment and transfer must follow
    // controlled authorization rules" — mirrors the Super-Admin-by-name
    // check above: holding `team.manage` (which passed PermissionGuard)
    // is not enough to grant Academy Owner itself; only an existing Owner
    // may do that.
    if (scope === RoleScope.academy && role.name === ACADEMY_OWNER_ROLE_NAME) {
      const actorIsOwner = await this.actorHoldsTenantRole(
        input.actorUserId,
        ACADEMY_OWNER_ROLE_NAME,
        {
          academyId: input.academyId,
        },
      );
      if (!actorIsOwner) {
        throw new ForbiddenException(
          'Only an existing Academy Owner may assign the Academy Owner role.',
        );
      }
    }

    await this.tenantContext.withTenantContext(
      { userId: input.actorUserId, academyId: input.academyId, corporateId: input.corporateId },
      (tx) =>
        tx.userRole.create({
          data: {
            userId: input.targetUserId,
            roleId: input.roleId,
            academyId: input.academyId,
            corporateId: input.corporateId,
            status: 'active',
          },
        }),
    );

    await this.audit.record({
      actorUserId: input.actorUserId,
      action: 'role.assign',
      targetType: 'user',
      targetId: input.targetUserId,
      academyId: input.academyId,
      corporateId: input.corporateId,
      metadata: { roleId: input.roleId, roleName: role.name, scope },
    });
  }

  async revokeTenantRole(
    actorUserId: string,
    targetUserId: string,
    userRoleId: string,
    tenant: { academyId?: string; corporateId?: string },
  ): Promise<void> {
    const userRole = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId: tenant.academyId, corporateId: tenant.corporateId },
      async (tx) => {
        const row = await tx.userRole.findFirst({
          where: {
            id: userRoleId,
            userId: targetUserId,
            academyId: tenant.academyId ?? null,
            corporateId: tenant.corporateId ?? null,
          },
          include: { role: true },
        });
        if (!row) return null;
        // Milestone 05 §9 — same Owner-transfer control as
        // assignTenantRole: stripping someone else's Academy Owner role
        // needs the same authority as granting it would. Checked inside
        // the same transaction as the lookup, before the delete, so there
        // is no window between the check and the mutation.
        if (
          tenant.academyId &&
          row.role.scope === RoleScope.academy &&
          row.role.name === ACADEMY_OWNER_ROLE_NAME &&
          actorUserId !== targetUserId
        ) {
          const actorIsOwner = await tx.userRole.count({
            where: {
              userId: actorUserId,
              status: 'active',
              academyId: tenant.academyId,
              role: { name: ACADEMY_OWNER_ROLE_NAME },
            },
          });
          if (actorIsOwner === 0) {
            throw new ForbiddenException(
              'Only an existing Academy Owner may revoke the Academy Owner role.',
            );
          }
        }
        await tx.userRole.delete({ where: { id: userRoleId } });
        return row;
      },
    );

    if (!userRole) {
      throw new NotFoundException('Role assignment not found.');
    }

    await this.audit.record({
      actorUserId,
      action: 'role.revoke',
      targetType: 'user',
      targetId: targetUserId,
      academyId: tenant.academyId,
      corporateId: tenant.corporateId,
      metadata: { roleId: userRole.roleId, roleName: userRole.role.name },
    });
  }

  async listTenantRoles(
    actorUserId: string,
    targetUserId: string,
    tenant: { academyId?: string; corporateId?: string },
  ): Promise<{ id: string; roleId: string; roleName: string }[]> {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId: tenant.academyId, corporateId: tenant.corporateId },
      async (tx) => {
        const rows = await tx.userRole.findMany({
          where: {
            userId: targetUserId,
            academyId: tenant.academyId ?? null,
            corporateId: tenant.corporateId ?? null,
          },
          include: { role: true },
        });
        return rows.map((r) => ({ id: r.id, roleId: r.roleId, roleName: r.role.name }));
      },
    );
  }

  /** Exposed for Milestone 04's bulk-import validation, which must run the exact same "is this actor Super Admin" check a direct platform-role assignment would, outside of any one HTTP request. */
  async isSuperAdmin(userId: string): Promise<boolean> {
    return this.actorHoldsPlatformRole(userId, SUPER_ADMIN_ROLE_NAME);
  }

  private async actorHoldsTenantRole(
    userId: string,
    roleName: string,
    tenant: { academyId?: string; corporateId?: string },
  ): Promise<boolean> {
    return this.tenantContext.withTenantContext(
      { userId, academyId: tenant.academyId, corporateId: tenant.corporateId },
      async (tx) => {
        const count = await tx.userRole.count({
          where: {
            userId,
            status: 'active',
            academyId: tenant.academyId ?? null,
            corporateId: tenant.corporateId ?? null,
            role: { name: roleName },
          },
        });
        return count > 0;
      },
    );
  }

  private async actorHoldsPlatformRole(userId: string, roleName: string): Promise<boolean> {
    const count = await this.admin.userRole.count({
      where: {
        userId,
        status: 'active',
        academyId: null,
        corporateId: null,
        role: { scope: RoleScope.platform, name: roleName },
      },
    });
    return count > 0;
  }
}
