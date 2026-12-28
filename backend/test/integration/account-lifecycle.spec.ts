import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  keycloakTarget,
  type Tenant,
  tenantScope,
} from '../../src/common/security/keycloak-target';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { identityServices, systemRoleId } from '../support/identity';

const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);
const fakeConfig = (url: string | undefined) => ({ get: () => url }) as never;

/** User Management Milestone 04, against the real database. Only Keycloak and the queue are stand-ins. */
describe.skipIf(!canRun)('Account lifecycle (integration)', () => {
  const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL));
  const tenantPrisma = new TenantPrismaService(fakeConfig(process.env.APP_DATABASE_URL));
  const audit = new AuditService(admin);
  const { users, lifecycle, security, sync, invitations, permissions, keycloak, queued } =
    identityServices(admin, new TenantContextService(tenantPrisma), audit, 'keycloak');

  const prefix = 'acctlife';
  const academy: Tenant = { academyId: `${prefix}-academy` };
  const corporate: Tenant = { corporateId: `${prefix}-corp` };
  const mine = { email: { startsWith: `${prefix}-` } };
  // Audit entries outlive the test, so ids must never repeat between runs.
  const run = Date.now().toString(36);
  let counter = 0;

  async function cleanUp() {
    await db.userRole.deleteMany({ where: { user: mine } });
    await db.academyMember.deleteMany({ where: { user: mine } });
    await db.corporateEmployee.deleteMany({ where: { user: mine } });
    await db.user.updateMany({ where: mine, data: { statusChangedBy: null, deletedBy: null } });
    await db.user.deleteMany({ where: mine });
    await db.academy.deleteMany({ where: { id: { startsWith: prefix } } });
    await db.corporateAccount.deleteMany({ where: { id: { startsWith: prefix } } });
  }
  beforeAll(async () => {
    await cleanUp();
    await db.academy.create({
      data: { id: academy.academyId, name: academy.academyId!, status: 'active' },
    });
    const id = corporate.corporateId!;
    await db.corporateAccount.create({ data: { id, code: id, legalName: id, status: 'active' } });
  });
  beforeEach(async () => {
    keycloak.failing = keycloak.failingWrites = false;
    keycloak.passwordDate = null;
    keycloak.resetEmails.length = queued.length = 0;
    await db.userRole.deleteMany({ where: { user: mine } });
  });
  afterAll(async () => {
    await cleanUp();
    await Promise.all([db.$disconnect(), admin.$disconnect(), tenantPrisma.$disconnect()]);
  });

  async function person(tenant: Tenant = {}, ...roles: string[]): Promise<string> {
    const id = `${prefix}-${run}-${(counter += 1)}`;
    await db.user.create({
      data: {
        id,
        email: `${id}@example.com`,
        authProviderId: `kc-${id}`,
        emailVerifiedAt: new Date(),
      },
    });
    await join(id, tenant, ...roles);
    return id;
  }
  async function join(userId: string, tenant: Tenant, ...roles: string[]) {
    const { academyId, corporateId } = tenant;
    if (academyId) await db.academyMember.create({ data: { userId, academyId } });
    if (corporateId) await db.corporateEmployee.create({ data: { userId, corporateId } });
    for (const name of roles) {
      const scope = tenantScope(tenant) as 'platform' | 'academy' | 'corporate';
      await db.userRole.create({
        data: { userId, roleId: await systemRoleId(db, scope, name), ...tenant },
      });
      await keycloak.ensure(`kc-${userId}`, keycloakTarget(tenant, name)!);
    }
  }
  const find = (id: string) => db.user.findUniqueOrThrow({ where: { id } });
  const events = async (userId: string, action: string) =>
    db.auditLog.findMany({ where: { targetId: userId, action }, orderBy: { createdAt: 'asc' } });
  const signIn = (id: string, claims: Record<string, unknown> = {}, email = `${id}@example.com`) =>
    users.syncFromVerifiedIdentity({
      sub: `kc-${id}`,
      email,
      emailVerified: true,
      raw: { iat: Math.floor(Date.now() / 1000) + 5, ...claims },
    });
  const why = 'Left the company';

  describe('Soft deletion', () => {
    it('ends sign-in, sessions, roles, memberships and invitations, and keeps the person', async () => {
      const actor = await person({}, 'Super Admin');
      const target = await person(academy, 'Reviewer');
      await join(target, corporate, 'HR');
      await db.academy.create({ data: { id: `${prefix}-inviting-${target}`, name: 'Inviting' } });
      await db.academyMember.create({
        data: {
          userId: target,
          academyId: `${prefix}-inviting-${target}`,
          invitationStatus: 'invited',
          invitedByUserId: actor,
        },
      });

      expect(await lifecycle.softDelete(actor, target, why)).toBe('confirmed');

      const row = await find(target);
      expect(row).toMatchObject({
        status: 'inactive',
        deletedBy: actor,
        statusReason: why,
        authProviderId: `kc-${target}`,
        email: `${target}@example.com`,
      });
      expect(row.deletedAt).not.toBeNull();
      expect(keycloak.disabled.has(`kc-${target}`)).toBe(true);
      expect(keycloak.loggedOut).toContain(`kc-${target}`);
      expect(keycloak.held.get(`kc-${target}`)?.size).toBe(0);
      expect(await db.userRole.count({ where: { userId: target } })).toBe(0);
      const memberships = [
        ...(await db.academyMember.findMany({ where: { userId: target } })),
        ...(await db.corporateEmployee.findMany({ where: { userId: target } })),
      ];
      expect(memberships.map(({ status }) => status)).toEqual(['inactive', 'inactive', 'inactive']);
      expect(memberships.filter((m) => m.invitationStatus === 'revoked')).toHaveLength(1);
      expect(await invitations.listOwn(target)).toEqual([]);
      await expect(signIn(target)).rejects.toMatchObject({ status: 403 });

      const [event] = await events(target, 'user.delete');
      expect(event).toMatchObject({ actorUserId: actor, metadata: { result: 'success' } });
      expect((event!.metadata as { rolesRemoved: unknown[] }).rolesRemoved).toHaveLength(2);
      expect(await events(target, 'identity.sync.confirmed')).toHaveLength(1);
    });

    it('is for Super Admins only, never on oneself, and only once', async () => {
      const superAdmin = await person({}, 'Super Admin');
      const platformAdmin = await person({}, 'Platform Admin');
      const target = await person();
      await expect(lifecycle.softDelete(platformAdmin, target, why)).rejects.toMatchObject({
        status: 403,
      });
      await expect(lifecycle.softDelete(platformAdmin, superAdmin, why)).rejects.toMatchObject({
        status: 403,
      });
      await expect(lifecycle.softDelete(superAdmin, superAdmin, why)).rejects.toMatchObject({
        status: 403,
      });
      expect((await find(target)).deletedAt).toBeNull();
      expect(await events(target, 'user.delete.refused')).toMatchObject([
        { actorUserId: platformAdmin, metadata: { result: 'refused' } },
      ]);
      await lifecycle.softDelete(superAdmin, target, why);
      await expect(lifecycle.softDelete(superAdmin, target, why)).rejects.toMatchObject({
        status: 409,
      });
    });

    it('two Super Admins deleting each other at the same moment leave one', async () => {
      const a = await person({}, 'Super Admin');
      const b = await person({}, 'Super Admin');
      const results = await Promise.allSettled([
        lifecycle.softDelete(a, b, why),
        lifecycle.softDelete(b, a, why),
      ]);
      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
      const left = [await find(a), await find(b)].filter(({ deletedAt }) => !deletedAt);
      expect(left).toHaveLength(1);
    });

    it.each([
      ['Academy', academy, 'Academy Owner'],
      ['Corporate', corporate, 'Owner'],
    ])('refuses the only active %s Owner and changes nothing', async (_, tenant, role) => {
      const actor = await person({}, 'Super Admin');
      const target = await person(tenant, role);
      await expect(lifecycle.softDelete(actor, target, why)).rejects.toMatchObject({ status: 409 });
      expect((await find(target)).deletedAt).toBeNull();
      await person(tenant, role);
      await lifecycle.softDelete(actor, target, why);
    });

    it('keeps VCS closed while Keycloak is failing, says so, and finishes on retry', async () => {
      const actor = await person({}, 'Super Admin');
      const target = await person(academy, 'Reviewer');
      keycloak.failingWrites = true;
      expect(await lifecycle.softDelete(actor, target, why)).toBe('pending');
      expect(await events(target, 'identity.sync.confirmed')).toEqual([]);
      await expect(signIn(target)).rejects.toMatchObject({ status: 403 });
      keycloak.failingWrites = false;
      await sync.run(queued[0]!);
      expect(keycloak.disabled.has(`kc-${target}`)).toBe(true);
      expect(await events(target, 'identity.sync.confirmed')).toHaveLength(1);
    });

    it('does not let the address or the identity be used again', async () => {
      const actor = await person({}, 'Super Admin');
      const target = await person();
      await lifecycle.softDelete(actor, target, why);
      await expect(
        users.syncFromVerifiedIdentity({
          sub: `kc-${target}-again`,
          email: `${target}@example.com`,
          emailVerified: true,
          raw: {},
        }),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        users.createPendingUser(actor, { email: `${target}@example.com` }),
      ).rejects.toMatchObject({ status: 409 });
      expect(await db.user.count({ where: { email: `${target}@example.com` } })).toBe(1);
    });
  });

  it('restoring returns a deactivated account with no roles or active memberships', async () => {
    const actor = await person({}, 'Super Admin');
    const platformAdmin = await person({}, 'Platform Admin');
    const target = await person(academy, 'Reviewer');
    await lifecycle.softDelete(actor, target, why);
    for (const action of ['activate', 'suspend'] as const) {
      await expect(users.setStatus(actor, target, action)).rejects.toMatchObject({ status: 404 });
    }
    await expect(lifecycle.restore(platformAdmin, target, why)).rejects.toMatchObject({
      status: 403,
    });
    await lifecycle.restore(actor, target, why);
    expect(await find(target)).toMatchObject({ status: 'inactive', deletedAt: null });
    await expect(signIn(target)).rejects.toMatchObject({ status: 403 });

    const { identityProvider } = await users.setStatus(actor, target, 'activate');
    expect(identityProvider).toBe('confirmed');
    expect(keycloak.disabled.has(`kc-${target}`)).toBe(false);
    expect((await signIn(target)).id).toBe(target);
    expect((await permissions.getEffectiveRoles(target, academy)).size).toBe(0);
    expect(await db.academyMember.findFirst({ where: { userId: target } })).toMatchObject({
      status: 'inactive',
    });
  });

  describe('Suspension', () => {
    it('records reason and actor, and leaves every membership as it was', async () => {
      const actor = await person({}, 'Super Admin');
      const target = await person(academy, 'Reviewer');
      await join(target, corporate, 'HR');
      await db.corporateEmployee.updateMany({
        where: { userId: target },
        data: { status: 'inactive' },
      });
      const { identityProvider } = await users.setStatus(actor, target, 'suspend', why);
      expect(identityProvider).toBe('confirmed');
      expect(keycloak.disabled.has(`kc-${target}`)).toBe(true);
      expect(await find(target)).toMatchObject({ statusReason: why, statusChangedBy: actor });
      await users.setStatus(actor, target, 'reactivate');
      expect(await db.academyMember.findFirst({ where: { userId: target } })).toMatchObject({
        status: 'active',
      });
      expect(await db.corporateEmployee.findFirst({ where: { userId: target } })).toMatchObject({
        status: 'inactive',
      });
    });

    it('an ended membership does not touch the account', async () => {
      const target = await person(academy, 'Reviewer');
      await db.academyMember.updateMany({
        where: { userId: target },
        data: { status: 'inactive' },
      });
      expect((await signIn(target)).id).toBe(target);
      expect((await find(target)).status).toBe('active');
    });
  });

  describe('Profile', () => {
    it('saves, sends the name to Keycloak and records before and after', async () => {
      const actor = await person({}, 'Platform Admin');
      const target = await person();
      const result = await users.updateProfile(actor, target, { firstName: 'Ada' });
      expect(result.identityProvider).toBe('confirmed');
      expect(keycloak.names.get(`kc-${target}`)).toEqual({ firstName: 'Ada' });
      expect(await events(target, 'user.update')).toMatchObject([
        {
          actorUserId: actor,
          metadata: {
            fields: ['firstName'],
            before: { firstName: null },
            after: { firstName: 'Ada' },
          },
        },
      ]);
      await users.updateProfile(actor, target, { firstName: 'Ada' });
      expect(await events(target, 'user.update')).toHaveLength(1);
    });

    it('refuses an administrator editing a superior, and records the attempt', async () => {
      const actor = await person({}, 'Platform Admin');
      const target = await person({}, 'Super Admin');
      await expect(users.updateProfile(actor, target, { firstName: 'X' })).rejects.toMatchObject({
        status: 403,
      });
      expect(await events(target, 'user.update.refused')).toHaveLength(1);
    });
  });

  describe('Identity details from the token', () => {
    it('follows a verified email change, but never onto another account', async () => {
      const target = await person();
      const other = await person();
      await signIn(target, {}, `${prefix}-renamed-${target}@example.com`);
      expect((await find(target)).email).toBe(`${prefix}-renamed-${target}@example.com`);
      expect(await events(target, 'user.email.changed')).toHaveLength(1);
      await signIn(target, {}, `${other}@example.com`);
      expect((await find(target)).email).toBe(`${prefix}-renamed-${target}@example.com`);
      expect((await find(target)).authProviderId).toBe(`kc-${target}`);
    });

    it('last login is the sign-in time, not the last request', async () => {
      const target = await person();
      const signedInAt = Math.floor(Date.now() / 1000) - 600;
      await signIn(target, { auth_time: signedInAt });
      const first = await find(target);
      expect(first.lastLoginAt).toEqual(new Date(signedInAt * 1000));
      expect(Date.now() - first.lastActivityAt!.getTime()).toBeLessThan(10_000);
      await signIn(target, { auth_time: signedInAt });
      expect((await find(target)).lastActivityAt).toEqual(first.lastActivityAt);
    });
  });

  describe('Password and sessions', () => {
    it('sends a reset through Keycloak and records who asked', async () => {
      const actor = await person({}, 'Platform Admin');
      const target = await person();
      await security.emailPasswordReset(actor, target);
      expect(keycloak.resetEmails).toEqual([
        { subject: `kc-${target}`, redirectUri: 'http://web.test/' },
      ]);
      expect(await events(target, 'user.password.reset')).toMatchObject([
        { actorUserId: actor, metadata: { result: 'sent' } },
      ]);
    });

    it('refuses a reset for a superior or an unusable account, and records a failure as one', async () => {
      const actor = await person({}, 'Platform Admin');
      const superior = await person({}, 'Super Admin');
      const target = await person();
      await expect(security.emailPasswordReset(actor, superior)).rejects.toMatchObject({
        status: 403,
      });
      keycloak.failingWrites = true;
      await expect(security.emailPasswordReset(actor, target)).rejects.toThrow();
      expect(await events(target, 'user.password.reset')).toMatchObject([
        { metadata: { result: 'failed' } },
      ]);
      keycloak.failingWrites = false;
      await users.setStatus(actor, target, 'suspend');
      await expect(security.emailPasswordReset(actor, target)).rejects.toMatchObject({
        status: 409,
      });
      expect(keycloak.resetEmails).toEqual([]);
    });

    it('records a password change once, and only when Keycloak reports a recent one', async () => {
      const target = await person();
      await security.recordPasswordChange(target);
      keycloak.passwordDate = new Date(Date.now() - 86_400_000);
      await security.recordPasswordChange(target);
      expect(await events(target, 'user.password.changed')).toEqual([]);
      keycloak.passwordDate = new Date();
      await Promise.all([
        security.recordPasswordChange(target),
        security.recordPasswordChange(target),
      ]);
      expect(await events(target, 'user.password.changed')).toHaveLength(1);
    });

    it('lists real sessions, marks the current one and fails when Keycloak does', async () => {
      const target = await person();
      const session = {
        ipAddress: '10.0.0.1',
        startedAt: null,
        lastAccessAt: null,
        applications: [],
      };
      keycloak.activeSessions.set(`kc-${target}`, [
        { id: 's1', ...session },
        { id: 's2', ...session },
      ]);
      const { sessions } = await security.overview(target, 's2');
      expect(sessions!.map(({ current }) => current)).toEqual([false, true]);
      expect(JSON.stringify(sessions)).not.toContain('s2');
      expect(await users.revokeSessions(target, target)).toBe('confirmed');
      expect((await security.overview(target)).sessions).toEqual([]);
      keycloak.failing = true;
      await expect(security.overview(target)).rejects.toThrow();
      expect(await users.revokeSessions(target, target)).toBe('pending');
    });
  });

  it('offers only the actions that would be accepted', async () => {
    const superAdmin = await person({}, 'Super Admin');
    const platformAdmin = await person({}, 'Platform Admin');
    const support = await person({}, 'Platform Support');
    const target = await person();
    const offered = async (actor: string, id: string) =>
      lifecycle.allowedActions(actor, await find(id));
    expect(await offered(superAdmin, target)).toContain('delete');
    expect(await offered(platformAdmin, target)).not.toContain('delete');
    expect(await offered(platformAdmin, superAdmin)).toEqual([]);
    expect(await offered(support, target)).toEqual([]);
    expect(await offered(superAdmin, superAdmin)).toEqual(['edit', 'revoke_sessions']);
    await lifecycle.softDelete(superAdmin, target, why);
    expect(await offered(superAdmin, target)).toEqual(['restore']);
    expect(await offered(platformAdmin, target)).toEqual([]);
  });
});
