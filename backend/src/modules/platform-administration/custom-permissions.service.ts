import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, type Permission, RoleScope } from '@prisma/client';
import {
  registerCustomPermission,
  setPermissionActive,
  unregisterCustomPermission,
} from '../../common/security/permission-registry';
import { PROTECTED_PERMISSIONS } from '../../common/security/role-policy';
import {
  ACADEMY_ROLES,
  CANDIDATE_ROLE,
  CORPORATE_ROLES,
  PLATFORM_ROLES,
} from '../../common/security/roles.catalogue';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateCustomPermissionDto } from './dto/create-custom-permission.dto';
import type { UpdateCustomPermissionDto } from './dto/update-custom-permission.dto';
import { PermissionRouteScanService } from './permission-route-scan.service';

const ALL_SYSTEM_ROLES = [...PLATFORM_ROLES, ...ACADEMY_ROLES, ...CORPORATE_ROLES, CANDIDATE_ROLE];

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

export interface AssociatedRole {
  roleId: string | null;
  name: string;
  type: 'system' | 'custom';
  scope: RoleScope;
}

interface HistoryRow {
  id: string;
  action: string;
  actor_user_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: Date;
}
const PERSON = { select: { id: true, email: true, firstName: true, lastName: true, displayName: true } };

/**
 * Milestone 03 §3, §5, §6, §9 — every permission (the 86 in
 * `permissions.catalogue.ts`, seeded as `type: system`, and any custom one
 * created here) is already one row in `permissions`; unlike Milestone 02's
 * roles there is no in-code/in-database split to merge for reads — a
 * system permission's `label`/`description`/`category`/`scope` just stay
 * fixed (never written here; only `active` changes, via `setActive`,
 * available to both kinds, same as a Milestone 02 role). Only `active`
 * ever affects who is actually granted a permission — see
 * `permission-registry.ts` and `PermissionResolutionService.permissionsOf`.
 *
 * Platform-scope custom permissions only, by the same considered scoping
 * decision Milestone 02 made for custom roles (this screen lives under
 * Platform Admin → Access Control).
 */
@Injectable()
export class CustomPermissionsService implements OnModuleInit {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly routeScan: PermissionRouteScanService,
  ) {}

  async onModuleInit(): Promise<void> {
    const rows = await this.admin.permission.findMany({ where: { deletedAt: null } });
    for (const row of rows) {
      if (row.type === 'custom') registerCustomPermission(row.id);
      setPermissionActive(row.id, row.active);
    }
  }

  async list(): Promise<Array<Permission & { roleCount: number; enforcedRouteCount: number }>> {
    const rows = await this.admin.permission.findMany({
      where: { deletedAt: null },
      orderBy: [{ category: 'asc' }, { id: 'asc' }],
    });
    return Promise.all(
      rows.map(async (row) => ({
        ...row,
        roleCount: (await this.associatedRoles(row.id)).length,
        enforcedRouteCount: this.routeScan.routeCount(row.id),
      })),
    );
  }

  async detail(id: string) {
    const row = await this.require(id);
    return {
      ...row,
      associatedRoles: await this.associatedRoles(id),
      enforcedRouteCount: this.routeScan.routeCount(id),
    };
  }

  async create(actorUserId: string, dto: CreateCustomPermissionDto): Promise<Permission> {
    let row: Permission;
    try {
      row = await this.admin.$transaction(async (tx) => {
        const created = await tx.permission.create({
          data: {
            id: dto.code,
            label: dto.name,
            description: dto.description ?? null,
            category: dto.module,
            actionType: dto.actionType ?? null,
            scope: RoleScope.platform,
            type: 'custom',
            active: dto.active ?? true,
          },
        });
        await this.audit.recordIn(tx, {
          actorUserId,
          action: 'permission.create',
          targetType: 'permission',
          targetId: created.id,
          metadata: { label: created.label, module: created.category },
        });
        return created;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A permission with this code already exists.');
      }
      throw error;
    }
    registerCustomPermission(row.id);
    setPermissionActive(row.id, row.active);
    return row;
  }

  async update(actorUserId: string, id: string, dto: UpdateCustomPermissionDto): Promise<Permission> {
    await this.requireCustom(id);
    const updated = await this.admin.$transaction(async (tx) => {
      const row = await tx.permission.update({
        where: { id },
        data: {
          label: dto.name,
          description: dto.description,
          category: dto.module,
          actionType: dto.actionType,
          active: dto.active,
        },
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'permission.update',
        targetType: 'permission',
        targetId: id,
        metadata: { changes: dto },
      });
      return row;
    });
    setPermissionActive(id, updated.active);
    return updated;
  }

  /** Refuses while any role, system or custom, still grants it. */
  async remove(actorUserId: string, id: string): Promise<void> {
    const row = await this.requireCustom(id);
    const holders = await this.associatedRoles(id);
    if (holders.length > 0) {
      throw new ConflictException(
        `${holders.length} role${holders.length === 1 ? '' : 's'} still grant this permission. Remove it from ${holders.length === 1 ? 'it' : 'them'} first.`,
      );
    }
    await this.admin.$transaction(async (tx) => {
      await tx.permission.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'permission.delete',
        targetType: 'permission',
        targetId: id,
        metadata: { label: row.label },
      });
    });
    unregisterCustomPermission(id);
    setPermissionActive(id, true);
  }

  /**
   * Works for a system permission too (Milestone 03 §6), same as a system
   * role's `active` in Milestone 02 — except `role.manage` itself, which
   * may never be turned off (`PROTECTED_PERMISSIONS`): doing so would lock
   * every Platform Admin, Super Admin included, out of Permission and Role
   * Management forever, since both are gated on it.
   */
  async setActive(actorUserId: string, id: string, active: boolean): Promise<Permission> {
    const row = await this.require(id);
    if (!active && PROTECTED_PERMISSIONS.has(id)) {
      throw new ForbiddenException('This permission can never be deactivated.');
    }
    const updated = await this.admin.$transaction(async (tx) => {
      const updatedRow = await tx.permission.update({ where: { id }, data: { active } });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: active ? 'permission.activate' : 'permission.deactivate',
        targetType: 'permission',
        targetId: id,
        metadata: { label: row.label },
      });
      return updatedRow;
    });
    setPermissionActive(id, active);
    return updated;
  }

  async definitionHistory(id: string) {
    const rows = await this.admin.$queryRaw<HistoryRow[]>`
      SELECT id, action, actor_user_id, metadata, created_at
      FROM audit_logs
      WHERE target_type = 'permission' AND target_id = ${id}
        AND action IN ('permission.create', 'permission.update', 'permission.delete', 'permission.activate', 'permission.deactivate')
      ORDER BY created_at DESC, id DESC`;
    const actorIds = [
      ...new Set(rows.map((row) => row.actor_user_id).filter((x): x is string => x !== null)),
    ];
    const people = new Map(
      (await this.admin.user.findMany({ where: { id: { in: actorIds } }, ...PERSON })).map(
        (person) => [person.id, person],
      ),
    );
    return rows.map((row) => ({
      id: row.id,
      event: row.action,
      actor: people.get(row.actor_user_id ?? '') ?? null,
      metadata: row.metadata,
      createdAt: row.created_at,
    }));
  }

  /** Every role, system (in-code catalogue, always current — never the possibly-stale seed mirror in `role_permissions`) or custom (DB), that grants this permission. */
  private async associatedRoles(permissionId: string): Promise<AssociatedRole[]> {
    const system: AssociatedRole[] = ALL_SYSTEM_ROLES.filter((role) =>
      role.permissions.includes(permissionId),
    ).map((role) => ({ roleId: null, name: role.name, type: 'system', scope: role.scope }));
    const customRows = await this.admin.role.findMany({
      where: { type: 'custom', deletedAt: null, rolePermissions: { some: { permissionId } } },
      select: { id: true, name: true, scope: true },
    });
    return [
      ...system,
      ...customRows.map(
        (row): AssociatedRole => ({ roleId: row.id, name: row.name, type: 'custom', scope: row.scope }),
      ),
    ];
  }

  private async require(id: string): Promise<Permission> {
    const row = await this.admin.permission.findUnique({ where: { id } });
    if (!row || row.deletedAt) throw new NotFoundException('Permission not found.');
    return row;
  }

  private async requireCustom(id: string): Promise<Permission> {
    const row = await this.require(id);
    if (row.type !== 'custom') throw new NotFoundException('Custom permission not found.');
    return row;
  }
}
