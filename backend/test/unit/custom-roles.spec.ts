import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { PERMISSIONS } from '../../src/common/security/permissions.catalogue';
import {
  customRolePermissions,
  isCustomRole,
  resetCustomRoleRegistry,
} from '../../src/common/security/custom-role-registry';
import { canGrant } from '../../src/common/security/role-policy';
import { AuditService } from '../../src/modules/audit/audit.service';
import { CustomRolesService } from '../../src/modules/platform-administration/custom-roles.service';
import { MemoryPrisma } from '../support/memory-prisma';

/** Milestone 02 §3-5, §8 — custom platform roles: CRUD, the active flag, and the in-memory registry they feed. */
function buildDb(): MemoryPrisma {
  const byId = (id: unknown) => db.tables.role!.find((row) => row.id === id);
  const db: MemoryPrisma = new MemoryPrisma({
    role: { rolePermissions: (row) => db.tables.rolePermission!.filter((p) => p.roleId === row.id) },
    rolePermission: { role: (row) => byId(row.roleId) },
    userRole: {},
    auditLog: {},
  });
  return db;
}

const PLATFORM_PERMISSION_IDS = PERMISSIONS.filter((p) => p.scope === 'platform').map((p) => p.id);
const [PERM_A, PERM_B] = PLATFORM_PERMISSION_IDS as [string, string];

let db: MemoryPrisma;
let roles: CustomRolesService;

beforeEach(() => {
  resetCustomRoleRegistry();
  db = buildDb();
  const audit = new AuditService(db as never);
  roles = new CustomRolesService(db as never, audit);
});

describe('CustomRolesService: create', () => {
  it('creates a role, stores its permissions and registers it for permission resolution', async () => {
    const role = await roles.create('actor-1', {
      name: 'Exam Scheduler',
      code: 'exam-scheduler',
      permissionIds: [PERM_A, PERM_B],
    });
    expect(role.type).toBe('custom');
    expect(role.active).toBe(true);
    expect(db.tables.rolePermission).toHaveLength(2);
    expect(isCustomRole('platform', 'Exam Scheduler')).toBe(true);
    expect([...customRolePermissions('platform', 'Exam Scheduler')!].sort()).toEqual(
      [PERM_A, PERM_B].sort(),
    );
    const entry = db.tables.auditLog![0]!;
    expect(entry.action).toBe('role.create');
    expect(entry.targetId).toBe(role.id);
  });

  it('refuses an unknown permission id', async () => {
    await expect(
      roles.create('actor-1', { name: 'X', code: 'x', permissionIds: ['no.such.permission'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.tables.role).toHaveLength(0);
  });

  it('turns a unique-constraint violation into a ConflictException, not a raw database error', async () => {
    const { Prisma } = await import('@prisma/client');
    const broken = buildDb();
    broken.role.create = async () => {
      throw new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' });
    };
    const audit = new AuditService(broken as never);
    const brokenRoles = new CustomRolesService(broken as never, audit);
    await expect(
      brokenRoles.create('actor-1', { name: 'Dup', code: 'dup', permissionIds: [PERM_A] }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('CustomRolesService: update', () => {
  it('replaces permissions and re-registers a renamed role under its new name only', async () => {
    const role = await roles.create('actor-1', { name: 'Old Name', code: 'old-name', permissionIds: [PERM_A] });
    await roles.update('actor-1', role.id, { name: 'New Name', permissionIds: [PERM_B] });
    expect(isCustomRole('platform', 'Old Name')).toBe(false);
    expect(isCustomRole('platform', 'New Name')).toBe(true);
    expect([...customRolePermissions('platform', 'New Name')!]).toEqual([PERM_B]);
    const updateEntry = db.tables.auditLog!.find((e) => e.action === 'role.update');
    expect(updateEntry).toBeTruthy();
  });

  it('keeps existing permissions registered when the update omits permissionIds', async () => {
    const role = await roles.create('actor-1', { name: 'Stable', code: 'stable', permissionIds: [PERM_A] });
    await roles.update('actor-1', role.id, { description: 'just a description change' });
    expect([...customRolePermissions('platform', 'Stable')!]).toEqual([PERM_A]);
  });

  it('404s on a role id that is not an active custom role', async () => {
    await expect(roles.update('actor-1', 'missing', { description: 'x' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('CustomRolesService: remove', () => {
  it('refuses while anyone still holds the role', async () => {
    const role = await roles.create('actor-1', { name: 'Held', code: 'held', permissionIds: [PERM_A] });
    db.tables.userRole!.push({ id: 'ur-1', roleId: role.id, userId: 'u-1', status: 'active', deletedAt: null });
    await expect(roles.remove('actor-1', role.id)).rejects.toBeInstanceOf(ConflictException);
    expect(isCustomRole('platform', 'Held')).toBe(true);
  });

  it('soft-deletes and unregisters once nobody holds it', async () => {
    const role = await roles.create('actor-1', { name: 'Free', code: 'free', permissionIds: [PERM_A] });
    await roles.remove('actor-1', role.id);
    expect(db.tables.role!.find((r) => r.id === role.id)!.deletedAt).toBeTruthy();
    expect(isCustomRole('platform', 'Free')).toBe(false);
    await expect(roles.detail(role.id)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('CustomRolesService: setActive', () => {
  it('deactivating a custom role stops it granting permissions but keeps it registered for existing holders to keep their access', async () => {
    const role = await roles.create('actor-1', { name: 'Togglable', code: 'togglable', permissionIds: [PERM_A] });
    await roles.setActive('actor-1', role.id, false);
    const row = await db.tables.role!.find((r) => r.id === role.id);
    expect(row!.active).toBe(false);
    // Deactivation never revokes existing holders' permissions (Milestone 02 §5/§8): the registry keeps the role's meaning.
    expect([...customRolePermissions('platform', 'Togglable')!]).toEqual([PERM_A]);
  });

  it('refuses to deactivate a protected system role by name', async () => {
    db.tables.role!.push({ id: 'sys-super-admin', scope: 'platform', name: 'Super Admin', type: 'system', active: true, deletedAt: null });
    await expect(roles.setActive('actor-1', 'sys-super-admin', false)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('activates or deactivates an ordinary system role by id', async () => {
    db.tables.role!.push({ id: 'sys-support', scope: 'platform', name: 'Platform Support', type: 'system', active: true, deletedAt: null });
    const updated = await roles.setActive('actor-1', 'sys-support', false);
    expect(updated.active).toBe(false);
  });
});

describe('CustomRolesService: onModuleInit', () => {
  it('hydrates the registry from rows already in the database at boot', async () => {
    db.tables.role!.push({ id: 'boot-role', scope: 'platform', name: 'Boot Role', type: 'custom', active: true, deletedAt: null });
    db.tables.rolePermission!.push({ id: 'rp-1', roleId: 'boot-role', permissionId: PERM_A });
    resetCustomRoleRegistry();
    expect(isCustomRole('platform', 'Boot Role')).toBe(false);
    await roles.onModuleInit();
    expect(isCustomRole('platform', 'Boot Role')).toBe(true);
    expect([...customRolePermissions('platform', 'Boot Role')!]).toEqual([PERM_A]);
  });
});

describe('canGrant: custom roles', () => {
  it('only Super Admin and Platform Admin may grant or revoke a custom platform role', async () => {
    await roles.create('actor-1', { name: 'Granted Role', code: 'granted-role', permissionIds: [PERM_A] });
    expect(canGrant('platform', new Set(['Super Admin']), 'Granted Role')).toBe(true);
    expect(canGrant('platform', new Set(['Platform Admin']), 'Granted Role')).toBe(true);
    expect(canGrant('platform', new Set(['Platform Support']), 'Granted Role')).toBe(false);
  });

  it('is scoped to platform: the same name in another scope is never treated as the custom role', () => {
    expect(canGrant('academy', new Set(['Super Admin']), 'Granted Role')).toBe(false);
  });
});
