import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, type Role, RoleScope } from '@prisma/client';
import {
  registerCustomRole,
  unregisterCustomRole,
} from '../../common/security/custom-role-registry';
import { isCustomPermission } from '../../common/security/permission-registry';
import { PERMISSIONS } from '../../common/security/permissions.catalogue';
import { PROTECTED_PLATFORM_ROLES } from '../../common/security/role-policy';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateCustomRoleDto } from './dto/create-custom-role.dto';
import type { UpdateCustomRoleDto } from './dto/update-custom-role.dto';

const PLATFORM_PERMISSION_IDS: ReadonlySet<string> = new Set(
  PERMISSIONS.filter(({ scope }) => scope === RoleScope.platform).map(({ id }) => id),
);

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * Milestone 02 §3-5, §8 — platform-scope custom roles. Holds the one piece
 * of write access to the custom-role registry
 * (`common/security/custom-role-registry.ts`): every create, permission
 * change, rename or delete refreshes it in the same call that commits the
 * database change, and `onModuleInit` hydrates it at boot so a restart does
 * not silently strip every custom role down to zero permissions.
 *
 * A system role's meaning is fixed in `roles.catalogue.ts` and is never
 * editable here — only `active` may be toggled on a system role, and only
 * through `setSystemRoleActive`, never its name/permissions.
 */
@Injectable()
export class CustomRolesService implements OnModuleInit {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    const rows = await this.admin.role.findMany({
      where: { scope: RoleScope.platform, type: 'custom', deletedAt: null },
      include: { rolePermissions: { select: { permissionId: true } } },
    });
    for (const row of rows) {
      registerCustomRole(
        RoleScope.platform,
        row.name,
        new Set(row.rolePermissions.map(({ permissionId }) => permissionId)),
      );
    }
  }

  list(): Promise<Role[]> {
    return this.admin.role.findMany({
      where: { scope: RoleScope.platform, type: 'custom', deletedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  async detail(roleId: string): Promise<{ role: Role; permissionIds: string[] }> {
    const role = await this.require(roleId);
    const rows = await this.admin.rolePermission.findMany({
      where: { roleId },
      select: { permissionId: true },
    });
    return { role, permissionIds: rows.map(({ permissionId }) => permissionId) };
  }

  async create(actorUserId: string, dto: CreateCustomRoleDto): Promise<Role> {
    this.validatePermissionIds(dto.permissionIds);
    let role: Role;
    try {
      role = await this.admin.$transaction(async (tx) => {
        const created = await tx.role.create({
          data: {
            scope: RoleScope.platform,
            name: dto.name,
            type: 'custom',
            code: dto.code,
            description: dto.description ?? null,
            category: dto.category ?? null,
            active: dto.active ?? true,
          },
        });
        await tx.rolePermission.createMany({
          data: dto.permissionIds.map((permissionId) => ({ roleId: created.id, permissionId })),
        });
        await this.audit.recordIn(tx, {
          actorUserId,
          action: 'role.create',
          targetType: 'role',
          targetId: created.id,
          metadata: { roleName: created.name, code: created.code, permissionIds: dto.permissionIds },
        });
        return created;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A role with this name or code already exists.');
      }
      throw error;
    }
    registerCustomRole(RoleScope.platform, role.name, new Set(dto.permissionIds));
    return role;
  }

  async update(actorUserId: string, roleId: string, dto: UpdateCustomRoleDto): Promise<Role> {
    if (dto.permissionIds) this.validatePermissionIds(dto.permissionIds);
    const before = await this.require(roleId);
    let next: Role;
    try {
      next = await this.admin.$transaction(async (tx) => {
        const updated = await tx.role.update({
          where: { id: roleId },
          data: {
            name: dto.name,
            description: dto.description,
            category: dto.category,
            active: dto.active,
          },
        });
        if (dto.permissionIds) {
          await tx.rolePermission.deleteMany({ where: { roleId } });
          await tx.rolePermission.createMany({
            data: dto.permissionIds.map((permissionId) => ({ roleId, permissionId })),
          });
        }
        await this.audit.recordIn(tx, {
          actorUserId,
          action: 'role.update',
          targetType: 'role',
          targetId: roleId,
          metadata: { roleName: updated.name, changes: dto },
        });
        return updated;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A role with this name already exists.');
      }
      throw error;
    }
    const permissionIds = dto.permissionIds ?? (await this.currentPermissionIds(roleId));
    if (before.name !== next.name) unregisterCustomRole(RoleScope.platform, before.name);
    registerCustomRole(RoleScope.platform, next.name, new Set(permissionIds));
    return next;
  }

  /**
   * Refuses when anyone currently holds it (§8): safe reassignment happens
   * in Role & Permission Management's existing assign/revoke screen first,
   * the same screen this role's holders list already comes from.
   */
  async remove(actorUserId: string, roleId: string): Promise<void> {
    const role = await this.require(roleId);
    const holders = await this.admin.userRole.count({
      where: { roleId, status: 'active', deletedAt: null },
    });
    if (holders > 0) {
      throw new ConflictException(
        `${holders} account${holders === 1 ? '' : 's'} still hold this role. Revoke or reassign it first.`,
      );
    }
    await this.admin.$transaction(async (tx) => {
      await tx.role.update({ where: { id: roleId }, data: { deletedAt: new Date() } });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'role.delete',
        targetType: 'role',
        targetId: roleId,
        metadata: { roleName: role.name, code: role.code },
      });
    });
    unregisterCustomRole(RoleScope.platform, role.name);
  }

  /**
   * §5 — "Activate or deactivate roles," for a system role as much as a
   * custom one, without editing a system role's fixed catalogue meaning:
   * only `active` changes here, never a system role's name/permissions.
   * Protected roles (Super Admin, Platform Admin, Finance Administrator)
   * may not be deactivated — "protect critical system roles from
   * accidental modification" (§5). Deactivating never revokes an existing
   * holder; it only stops new assignment (§5, §8).
   */
  async setActive(actorUserId: string, roleId: string, active: boolean): Promise<Role> {
    const role = await this.admin.role.findUnique({ where: { id: roleId } });
    if (!role || role.deletedAt) throw new NotFoundException('Role not found.');
    if (!active && PROTECTED_PLATFORM_ROLES.has(role.name)) {
      throw new ForbiddenException('Protected roles cannot be deactivated.');
    }
    return this.admin.$transaction(async (tx) => {
      const updated = await tx.role.update({ where: { id: roleId }, data: { active } });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: active ? 'role.activate' : 'role.deactivate',
        targetType: 'role',
        targetId: roleId,
        metadata: { roleName: role.name },
      });
      return updated;
    });
  }

  private async currentPermissionIds(roleId: string): Promise<string[]> {
    const rows = await this.admin.rolePermission.findMany({
      where: { roleId },
      select: { permissionId: true },
    });
    return rows.map(({ permissionId }) => permissionId);
  }

  /** Milestone 03 §3 — a custom permission (platform-scope, same as a custom role) is as valid to grant as a catalogue one. */
  private validatePermissionIds(permissionIds: string[]): void {
    const unknown = permissionIds.filter(
      (id) => !PLATFORM_PERMISSION_IDS.has(id) && !isCustomPermission(id),
    );
    if (unknown.length > 0) {
      throw new BadRequestException(`Unknown platform permission id(s): ${unknown.join(', ')}`);
    }
  }

  private async require(roleId: string): Promise<Role> {
    const role = await this.admin.role.findUnique({ where: { id: roleId } });
    if (!role || role.scope !== RoleScope.platform || role.type !== 'custom' || role.deletedAt) {
      throw new NotFoundException('Custom role not found.');
    }
    return role;
  }
}
