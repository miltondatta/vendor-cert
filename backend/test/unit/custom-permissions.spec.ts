import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { PermissionResolutionService } from '../../src/auth/permission-resolution.service';
import {
  isCustomPermission,
  isPermissionActive,
  resetPermissionRegistry,
} from '../../src/common/security/permission-registry';
import { resetCustomRoleRegistry } from '../../src/common/security/custom-role-registry';
import { AuditService } from '../../src/modules/audit/audit.service';
import { CustomPermissionsService } from '../../src/modules/platform-administration/custom-permissions.service';
import { CustomRolesService } from '../../src/modules/platform-administration/custom-roles.service';
import { PermissionRouteScanService } from '../../src/modules/platform-administration/permission-route-scan.service';
import { MemoryPrisma } from '../support/memory-prisma';

/** Milestone 03 §3, §5, §6, §7 — custom permissions, the active-permission filter, and the route-enforcement count they feed. */
function buildDb(): MemoryPrisma {
  const db: MemoryPrisma = new MemoryPrisma({ permission: {}, role: {}, rolePermission: {}, userRole: {}, auditLog: {} });
  // `associatedRoles` filters by a relation (`rolePermissions: { some: { permissionId } } }`)
  // MemoryPrisma's generic matcher does not model `some` over a to-many relation — replaced
  // with a small, purpose-built stand-in rather than teaching the shared test helper a new,
  // rarely-needed relational operator.
  db.role.findMany = async ({ where }: { where: { type: string; deletedAt: null; rolePermissions?: { some: { permissionId: string } } } }) => {
    const heldBy = where.rolePermissions
      ? new Set(
          db.tables.rolePermission!
            .filter((rp) => rp.permissionId === where.rolePermissions!.some.permissionId)
            .map((rp) => rp.roleId),
        )
      : null;
    return db.tables.role!.filter(
      (row) =>
        row.type === where.type &&
        !row.deletedAt &&
        (!heldBy || heldBy.has(row.id)),
    );
  };
  return db;
}

const noRouteScan = { routeCount: () => 0 } as unknown as PermissionRouteScanService;

let db: MemoryPrisma;
let permissions: CustomPermissionsService;
let resolution: PermissionResolutionService;

beforeEach(() => {
  resetPermissionRegistry();
  resetCustomRoleRegistry();
  db = buildDb();
  const audit = new AuditService(db as never);
  permissions = new CustomPermissionsService(db as never, audit, noRouteScan);
  resolution = new PermissionResolutionService();
});

describe('CustomPermissionsService: create', () => {
  it('creates a custom permission and registers it', async () => {
    const row = await permissions.create('actor-1', {
      name: 'Schedule Exams',
      code: 'exam.schedule',
      module: 'Examination Management',
    });
    expect(row.type).toBe('custom');
    expect(row.active).toBe(true);
    expect(isCustomPermission('exam.schedule')).toBe(true);
    expect(isPermissionActive('exam.schedule')).toBe(true);
    const entry = db.tables.auditLog![0]!;
    expect(entry.action).toBe('permission.create');
  });

  it('turns a duplicate code into a ConflictException, not a raw database error', async () => {
    const { Prisma } = await import('@prisma/client');
    const broken = buildDb();
    broken.permission.create = async () => {
      throw new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' });
    };
    const brokenPermissions = new CustomPermissionsService(broken as never, new AuditService(broken as never), noRouteScan);
    await expect(
      brokenPermissions.create('actor-1', { name: 'Dup', code: 'dup.code', module: 'Dashboard' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('CustomPermissionsService: update and delete', () => {
  it('edits a custom permission, but refuses to edit a system one', async () => {
    const row = await permissions.create('actor-1', { name: 'Old', code: 'custom.old', module: 'Dashboard' });
    const updated = await permissions.update('actor-1', row.id, { name: 'New', module: 'Reports and Analytics' });
    expect(updated.label).toBe('New');
    expect(updated.category).toBe('Reports and Analytics');

    db.tables.permission!.push({ id: 'user.view', type: 'system', active: true, label: 'View users', category: 'Users', scope: 'platform', deletedAt: null });
    await expect(permissions.update('actor-1', 'user.view', { name: 'Hacked' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuses to delete while any role still grants it, succeeds once free', async () => {
    const row = await permissions.create('actor-1', { name: 'Held', code: 'custom.held', module: 'Dashboard' });
    db.tables.role!.push({ id: 'role-1', type: 'custom', scope: 'platform', name: 'Holder Role', deletedAt: null });
    db.tables.rolePermission!.push({ roleId: 'role-1', permissionId: row.id });
    await expect(permissions.remove('actor-1', row.id)).rejects.toBeInstanceOf(ConflictException);

    db.tables.rolePermission = [];
    await permissions.remove('actor-1', row.id);
    expect(db.tables.permission!.find((p) => p.id === row.id)!.deletedAt).toBeTruthy();
    expect(isCustomPermission(row.id)).toBe(false);
  });
});

describe('CustomPermissionsService: setActive and real enforcement', () => {
  it('deactivating a custom permission removes it from permissionsOf for any role holding it', async () => {
    const row = await permissions.create('actor-1', { name: 'Toggle', code: 'custom.toggle', module: 'Dashboard' });
    const { registerCustomRole } = await import('../../src/common/security/custom-role-registry');
    registerCustomRole('platform' as never, 'Custom Toggler', new Set([row.id]));
    expect(resolution.permissionsOf('platform' as never, ['Custom Toggler'])).toEqual(new Set([row.id]));

    await permissions.setActive('actor-1', row.id, false);
    expect(resolution.permissionsOf('platform' as never, ['Custom Toggler'])).toEqual(new Set());

    await permissions.setActive('actor-1', row.id, true);
    expect(resolution.permissionsOf('platform' as never, ['Custom Toggler'])).toEqual(new Set([row.id]));
  });

  it('deactivating a system permission removes it platform-wide too, immediately', async () => {
    db.tables.permission!.push({ id: 'user.view', type: 'system', active: true, label: 'View users', category: 'Users', scope: 'platform', deletedAt: null });
    expect(resolution.permissionsOf('platform' as never, ['Platform Admin'])).toContain('user.view');
    await permissions.setActive('actor-1', 'user.view', false);
    expect(resolution.permissionsOf('platform' as never, ['Platform Admin'])).not.toContain('user.view');
    expect(resolution.permissionsOf('platform' as never, ['Super Admin'])).not.toContain('user.view');
  });

  it('refuses to ever deactivate role.manage \u2014 the platform-wide self-lockout permission', async () => {
    db.tables.permission!.push({ id: 'role.manage', type: 'system', active: true, label: 'Manage platform role assignments', category: 'Roles', scope: 'platform', deletedAt: null });
    await expect(permissions.setActive('actor-1', 'role.manage', false)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(isPermissionActive('role.manage')).toBe(true);
  });
});

describe('CustomPermissionsService: onModuleInit and associated roles', () => {
  it('hydrates the registry from rows already in the database at boot', async () => {
    db.tables.permission!.push({ id: 'custom.boot', type: 'custom', active: false, label: 'Boot', category: 'Dashboard', scope: 'platform', deletedAt: null });
    resetPermissionRegistry();
    expect(isCustomPermission('custom.boot')).toBe(false);
    await permissions.onModuleInit();
    expect(isCustomPermission('custom.boot')).toBe(true);
    expect(isPermissionActive('custom.boot')).toBe(false);
  });

  it('lists every system role, from the real catalogue, that holds a given permission', async () => {
    db.tables.permission!.push({ id: 'role.manage', type: 'system', active: true, label: 'Manage platform role assignments', category: 'Roles', scope: 'platform', deletedAt: null });
    const detail = await permissions.detail('role.manage');
    expect(detail.associatedRoles.some((r) => r.name === 'Super Admin' && r.type === 'system')).toBe(true);
    expect(detail.associatedRoles.some((r) => r.name === 'Platform Admin' && r.type === 'system')).toBe(true);
    expect(detail.associatedRoles.some((r) => r.name === 'Template Reviewer')).toBe(false);
  });

  it('lists a custom role that grants a custom permission, from role_permissions', async () => {
    const row = await permissions.create('actor-1', { name: 'Granted', code: 'custom.granted', module: 'Dashboard' });
    db.tables.role!.push({ id: 'role-2', type: 'custom', scope: 'platform', name: 'Grantee', deletedAt: null });
    db.tables.rolePermission!.push({ roleId: 'role-2', permissionId: row.id });
    const detail = await permissions.detail(row.id);
    expect(detail.associatedRoles).toEqual([{ roleId: 'role-2', name: 'Grantee', type: 'custom', scope: 'platform' }]);
  });
});

describe('CustomRolesService: accepts a custom permission id', () => {
  it('a custom role can be given a custom permission, not only a catalogue one', async () => {
    const permission = await permissions.create('actor-1', { name: 'Schedulable', code: 'custom.schedulable', module: 'Dashboard' });
    const roles = new CustomRolesService(db as never, new AuditService(db as never));
    const role = await roles.create('actor-1', { name: 'Scheduler', code: 'scheduler', permissionIds: [permission.id] });
    expect(role.type).toBe('custom');
  });
});
