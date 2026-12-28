import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { identityServices, systemRoleId } from '../support/identity';

const canRun = Boolean(process.env.APP_ADMIN_DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

/**
 * Milestone 04 §6/§7: global user status transitions (independent of any
 * one tenant membership) and bulk-invite's "pending" identity, including
 * the real link-up through `syncFromVerifiedIdentity` on a simulated first
 * sign-in — against the real database.
 */
describe.skipIf(!canRun)('Global user status management (integration)', () => {
  const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
  const raw = new PrismaClient({
    datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
  });
  const audit = new AuditService(admin);
  // Account status needs no tenant connection.
  const { users } = identityServices(admin, undefined as never, audit);

  const prefix = 'user-admin-it';
  let actorUserId: string;

  beforeAll(async () => {
    await admin.$connect();
    await raw.$executeRawUnsafe(
      `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
    );
    await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    const actor = await raw.user.create({ data: { email: `${prefix}-actor@example.com` } });
    actorUserId = actor.id;
    await raw.userRole.create({
      data: { userId: actorUserId, roleId: await systemRoleId(raw, 'platform', 'Super Admin') },
    });
  });

  afterAll(async () => {
    await raw.$executeRawUnsafe(
      `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
    );
    await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    await admin.$disconnect();
    await raw.$disconnect();
  });

  it('createPendingUser is idempotent by email and grants the global Candidate role', async () => {
    const first = await users.createPendingUser(actorUserId, {
      email: `${prefix}-invited@example.com`,
    });
    expect(first.created).toBe(true);
    expect(first.user.status).toBe('pending');

    const second = await users.createPendingUser(actorUserId, {
      email: `${prefix}-invited@example.com`,
    });
    expect(second.created).toBe(false);
    expect(second.user.id).toBe(first.user.id);

    const roles = await raw.userRole.findMany({
      where: { userId: first.user.id },
      include: { role: true },
    });
    expect(roles.some((r) => r.role.name === 'Candidate')).toBe(true);
  });

  it('pending becomes active on the first real sign-in (email link-up)', async () => {
    const { user } = await users.createPendingUser(actorUserId, {
      email: `${prefix}-linkup@example.com`,
    });
    expect(user.status).toBe('pending');
    expect(user.authProviderId).toBeNull();

    const linked = await users.syncFromVerifiedIdentity({
      sub: `${prefix}-linkup-sub`,
      email: `${prefix}-linkup@example.com`,
      emailVerified: true,
      raw: {},
    });
    expect(linked.authProviderId).toBe(`${prefix}-linkup-sub`);

    const row = await raw.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.status).toBe('active');
  });

  it('enforces valid status transitions only', async () => {
    const { user } = await users.createPendingUser(actorUserId, {
      email: `${prefix}-status@example.com`,
    });
    // activate requires "inactive", not "pending" or "active"
    await expect(users.setStatus(actorUserId, user.id, 'activate')).rejects.toThrow(/status/i);

    await users.setStatus(actorUserId, user.id, 'suspend');
    const suspended = await raw.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(suspended.status).toBe('suspended');

    await expect(users.setStatus(actorUserId, user.id, 'suspend')).rejects.toThrow(/status/i);

    await users.setStatus(actorUserId, user.id, 'reactivate', 'resolved');
    const reactivated = await raw.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(reactivated.status).toBe('active');
  });

  it('a suspended user is rejected at sync time, independent of a valid token', async () => {
    const { user } = await users.createPendingUser(actorUserId, {
      email: `${prefix}-blocked@example.com`,
    });
    await users.syncFromVerifiedIdentity({
      sub: `${prefix}-blocked-sub`,
      email: `${prefix}-blocked@example.com`,
      emailVerified: true,
      raw: {},
    });
    await users.setStatus(actorUserId, user.id, 'suspend');

    await expect(
      users.syncFromVerifiedIdentity({
        sub: `${prefix}-blocked-sub`,
        email: `${prefix}-blocked@example.com`,
        emailVerified: true,
        raw: {},
      }),
    ).rejects.toThrow(/not currently permitted/i);
  });
});
