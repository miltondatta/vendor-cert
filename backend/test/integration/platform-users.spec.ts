import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PERMISSIONS } from '../../src/common/security/permissions.catalogue';
import { CANDIDATE_ROLE, PLATFORM_ROLES } from '../../src/common/security/roles.catalogue';
import { AuditService } from '../../src/modules/audit/audit.service';
import type { KeycloakProvisioningService } from '../../src/modules/identity/keycloak-provisioning.service';
import { CustomRolesService } from '../../src/modules/platform-administration/custom-roles.service';
import type { RoleHistoryQueryDto } from '../../src/modules/platform-administration/dto/role-history-query.dto';
import { PlatformRolesAdminService } from '../../src/modules/platform-administration/platform-roles-admin.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { identityServices, systemRoleId } from '../support/identity';

const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);
const fakeConfig = (url: string | undefined) => ({ get: () => url }) as never;

/** User Management Milestone 05, against the real database. Only Keycloak and the queue are stand-ins. */
describe.skipIf(!canRun)('Platform users and roles (integration)', () => {
  const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL));
  const tenantPrisma = new TenantPrismaService(fakeConfig(process.env.APP_DATABASE_URL));
  const audit = new AuditService(admin);
  const services = identityServices(
    admin,
    new TenantContextService(tenantPrisma),
    audit,
    'keycloak',
  );
  const { provisioning, roleAssignment, users, lifecycle, permissions, authority, keycloak } =
    services;
  const customRoles = new CustomRolesService(admin, audit);
  const roleAdmin = new PlatformRolesAdminService(
    admin,
    authority,
    keycloak as unknown as KeycloakProvisioningService,
    customRoles,
  );

  const prefix = 'platuser';
  const mine = { email: { startsWith: `${prefix}-` } };
  // Audit entries outlive the test, so ids must never repeat between runs.
  const run = Date.now().toString(36);
  let counter = 0;
  const roleIds = new Map<string, string>();
  let superAdmin: string;
  let platformAdmin: string;

  async function cleanUp() {
    await db.userProvisioningJob.deleteMany({ where: { user: mine } });
    await db.userRole.deleteMany({ where: { user: mine } });
    await db.user.updateMany({ where: mine, data: { statusChangedBy: null, deletedBy: null } });
    await db.user.deleteMany({ where: mine });
  }
  async function person(...roles: string[]): Promise<string> {
    const id = `${prefix}-${run}-${(counter += 1)}`;
    const email = `${id}@example.com`;
    await db.user.create({
      data: { id, email, authProviderId: `kc-${email}`, emailVerifiedAt: new Date() },
    });
    for (const name of roles) {
      await db.userRole.create({ data: { userId: id, roleId: roleIds.get(name)! } });
      await keycloak.ensure(`kc-${email}`, { realmRole: name });
    }
    return id;
  }
  beforeAll(async () => {
    await cleanUp();
    for (const { name } of PLATFORM_ROLES) {
      roleIds.set(name, await systemRoleId(db, 'platform', name));
    }
    superAdmin = await person('Super Admin');
    platformAdmin = await person('Platform Admin');
  });
  beforeEach(() => {
    keycloak.enabled = true;
    keycloak.failing = keycloak.failingWrites = false;
    keycloak.failingEmail = keycloak.losingAnswers = false;
    keycloak.setupEmails.length = 0;
  });
  afterAll(async () => {
    await cleanUp();
    await Promise.all([db.$disconnect(), admin.$disconnect(), tenantPrisma.$disconnect()]);
  });

  const input = (roleName = 'Platform Support') => ({
    email: `${prefix}-${run}-new${(counter += 1)}@example.com`,
    firstName: 'New',
    lastName: 'Person',
    phone: '+44 20 7946 0000',
    notes: 'Starts in January',
    roleId: roleIds.get(roleName)!,
  });
  const byEmail = (email: string) =>
    db.user.findUnique({ where: { email }, include: { userRoles: { include: { role: true } } } });
  const actionsOn = async (targetId: string) =>
    (await db.auditLog.findMany({ where: { targetId }, orderBy: { createdAt: 'asc' } })).map(
      ({ action }) => action,
    );
  const signIn = (email: string, emailVerified = true) =>
    users.syncFromVerifiedIdentity({
      sub: `kc-${email}`,
      email,
      emailVerified,
      raw: { iat: Math.floor(Date.now() / 1000) + 5 },
    });
  /** As the sweep would find it once its waiting time is over. */
  const sweep = async (userId: string) => {
    await db.userProvisioningJob.updateMany({
      where: { userId, nextAttemptAt: { not: null } },
      data: { nextAttemptAt: new Date(0) },
    });
    await provisioning.reconcile(new Date(1));
    return provisioning.state(userId);
  };
  const forbidden = { status: 403 };
  const conflict = { status: 409 };

  describe('Creating a platform user', () => {
    it('records the person, the role and the job, and emails the link last', async () => {
      const data = input();
      const state = await provisioning.create(platformAdmin, {
        ...data,
        email: ` ${data.email.toUpperCase()} `,
      });
      expect(state).toMatchObject({
        status: 'completed',
        roleName: 'Platform Support',
        notes: 'Starts in January',
        lastError: null,
        nextAttemptAt: null,
      });
      const user = (await byEmail(data.email))!;
      expect(user).toMatchObject({
        status: 'pending',
        phone: data.phone,
        authProviderId: `kc-${data.email}`,
        emailVerifiedAt: null,
      });
      // No Candidate role comes with it.
      expect(user.userRoles.map(({ role }) => role.name)).toEqual(['Platform Support']);
      expect(keycloak.setupEmails).toEqual([
        { subject: `kc-${data.email}`, rolesThen: ['Platform Support'] },
      ]);
      expect(await actionsOn(user.id)).toEqual([
        'user.create',
        'role.assign',
        'user.provisioning.completed',
      ]);
    });

    it('gives no access until the person signs in with a proven address', async () => {
      const data = input();
      const { userId } = await provisioning.create(superAdmin, data);
      expect(await authority.activeRoles(db, userId)).toEqual(new Set());
      await expect(signIn(data.email, false)).rejects.toMatchObject(forbidden);
      expect((await byEmail(data.email))!.status).toBe('pending');

      const user = await signIn(data.email);
      expect(user.id).toBe(userId);
      expect((await byEmail(data.email))!.status).toBe('active');
      expect((await byEmail(data.email))!.emailVerifiedAt).not.toBeNull();
      const context = {
        platformRoles: new Set(['Platform Support']),
        academies: new Map(),
        corporates: new Map(),
        isCandidate: true,
      };
      expect(await permissions.hasPermission(userId, 'user.view', {}, context as never)).toBe(true);
      expect(await permissions.hasPermission(userId, 'user.update', {}, context as never)).toBe(
        false,
      );
      // Keycloak gives everyone its Candidate role; VCS did not record it.
      const candidate = await permissions.getEffectiveRoles(
        userId,
        { candidate: true },
        context as never,
      );
      expect(candidate.size).toBe(0);
    });

    it('refuses an address VCS or Keycloak already knows, and creates nothing', async () => {
      const existing = await person();
      const { email } = await db.user.findUniqueOrThrow({ where: { id: existing } });
      await expect(
        provisioning.create(superAdmin, { ...input(), email: email.toUpperCase() }),
      ).rejects.toMatchObject(conflict);

      const elsewhere = input();
      keycloak.identities.set(elsewhere.email, { id: 'someone', claimed: true });
      await expect(provisioning.create(superAdmin, elsewhere)).rejects.toMatchObject(conflict);
      expect(await byEmail(elsewhere.email)).toBeNull();
      expect(keycloak.setupEmails).toEqual([]);
    });

    it('two identical requests at once make one account', async () => {
      const data = input();
      const results = await Promise.allSettled([
        provisioning.create(superAdmin, data),
        provisioning.create(platformAdmin, data),
      ]);
      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
      expect(results.find(({ status }) => status === 'rejected')).toMatchObject({
        reason: conflict,
      });
      expect(keycloak.setupEmails).toHaveLength(1);
    });

    it('only creates with a role the administrator may grant', async () => {
      for (const name of [
        'Super Admin',
        'Platform Admin',
        'Finance Administrator',
        'Template Reviewer',
      ]) {
        const data = input(name);
        await expect(provisioning.create(platformAdmin, data)).rejects.toMatchObject(forbidden);
        expect(await byEmail(data.email)).toBeNull();
      }
      for (const name of ['Platform Support', 'Finance Administrator', 'Template Reviewer']) {
        const nobody = await person(name);
        await expect(provisioning.create(nobody, input())).rejects.toMatchObject(forbidden);
      }
      await expect(provisioning.create(await person(), input())).rejects.toMatchObject(forbidden);
      // An unproven address never gets Super Admin, whoever asks.
      await expect(provisioning.create(superAdmin, input('Super Admin'))).rejects.toMatchObject(
        conflict,
      );
      expect((await provisioning.create(superAdmin, input('Platform Admin'))).status).toBe(
        'completed',
      );
    });

    it('writes nothing when Keycloak is not connected or cannot be asked', async () => {
      const data = input();
      keycloak.enabled = false;
      await expect(provisioning.create(superAdmin, data)).rejects.toMatchObject({ status: 503 });
      keycloak.enabled = true;
      keycloak.failing = true;
      await expect(provisioning.create(superAdmin, data)).rejects.toThrow();
      expect(await byEmail(data.email)).toBeNull();
    });
  });

  describe('Creation that stops halfway', () => {
    it('identity refused: reported as unfinished, then completed by the sweep', async () => {
      const data = input();
      keycloak.failingWrites = true;
      const state = await provisioning.create(superAdmin, data);
      expect(state).toMatchObject({ status: 'pending', lastError: 'identity', attempts: 1 });
      expect(state.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());
      expect(keycloak.setupEmails).toEqual([]);
      const { userId } = state;
      expect((await provisioning.unfinished()).map((job) => job.userId)).toContain(userId);

      keycloak.failingWrites = false;
      expect(await sweep(userId)).toMatchObject({ status: 'completed', lastError: null });
      expect(keycloak.setupEmails).toHaveLength(1);
      // Nothing is due any more, so nothing is sent twice.
      await sweep(userId);
      expect(keycloak.setupEmails).toHaveLength(1);
    });

    it('identity made but the answer lost: continues with the same one', async () => {
      const data = input();
      keycloak.losingAnswers = true;
      const { userId, status } = await provisioning.create(superAdmin, data);
      expect(status).toBe('pending');
      expect((await byEmail(data.email))!.authProviderId).toBeNull();
      keycloak.losingAnswers = false;
      expect((await sweep(userId)).status).toBe('completed');
      expect((await byEmail(data.email))!.authProviderId).toBe(`kc-${data.email}`);
    });

    it('email refused: identity and role stay, only the email is repeated', async () => {
      const data = input();
      keycloak.failingEmail = true;
      const state = await provisioning.create(superAdmin, data);
      expect(state).toMatchObject({ status: 'pending', lastError: 'email', emailSentAt: null });
      expect(state.identityCreatedAt).not.toBeNull();
      expect(state.roleAssignedAt).not.toBeNull();
      keycloak.failingEmail = false;
      const done = await provisioning.retry(platformAdmin, state.userId);
      expect(done.status).toBe('completed');
      expect(done.identityCreatedAt).toEqual(state.identityCreatedAt);
      expect(done.roleAssignedAt).toEqual(state.roleAssignedAt);
    });

    it('a stranger who registers the address meanwhile gets neither the link nor the role', async () => {
      const data = input('Platform Admin');
      keycloak.failingWrites = true;
      const { userId } = await provisioning.create(superAdmin, data);
      keycloak.failingWrites = false;
      keycloak.identities.set(data.email, { id: 'stranger', claimed: true });
      expect(await sweep(userId)).toMatchObject({
        status: 'cancelled',
        lastError: 'address_taken',
        nextAttemptAt: null,
      });
      const user = (await byEmail(data.email))!;
      expect(user.userRoles).toEqual([]);
      expect(user.authProviderId).toBeNull();
      expect(keycloak.held.get('stranger')).toBeUndefined();
      expect(keycloak.setupEmails).toEqual([]);
      await expect(provisioning.retry(superAdmin, userId)).rejects.toMatchObject(conflict);
    });

    it('a role revoked before the identity exists is not brought back', async () => {
      const data = input();
      keycloak.failingWrites = true;
      const { userId } = await provisioning.create(superAdmin, data);
      keycloak.failingWrites = false;
      const { id } = (await byEmail(data.email))!.userRoles[0]!;
      await roleAssignment.revokePlatformRole(superAdmin, userId, id);
      await sweep(userId);
      expect([...(keycloak.held.get(`kc-${data.email}`) ?? [])]).toEqual([]);
    });

    it('a suspended or deleted account gets no link; reactivating it does not skip the setup', async () => {
      const data = input();
      keycloak.failingEmail = true;
      const { userId } = await provisioning.create(superAdmin, data);
      keycloak.failingEmail = false;
      await users.setStatus(superAdmin, userId, 'suspend');
      expect(await sweep(userId)).toMatchObject({
        status: 'pending',
        lastError: 'account_blocked',
      });
      await expect(provisioning.retry(superAdmin, userId)).rejects.toMatchObject(conflict);
      const { user } = await users.setStatus(superAdmin, userId, 'reactivate');
      expect(user.status).toBe('pending');
      expect((await provisioning.retry(superAdmin, userId)).status).toBe('completed');

      await lifecycle.softDelete(superAdmin, userId, 'Never started');
      await expect(provisioning.retry(superAdmin, userId)).rejects.toMatchObject(conflict);
      expect(keycloak.setupEmails).toHaveLength(1);
    });

    it('a new link needs authority over the person, and an account still being set up', async () => {
      const { userId } = await provisioning.create(superAdmin, input('Finance Administrator'));
      await expect(provisioning.retry(platformAdmin, userId)).rejects.toMatchObject(forbidden);
      await expect(provisioning.retry(userId, userId)).rejects.toMatchObject(forbidden);
      expect((await provisioning.retry(superAdmin, userId)).status).toBe('completed');
      expect(keycloak.setupEmails).toHaveLength(2);
      await expect(provisioning.retry(superAdmin, platformAdmin)).rejects.toMatchObject({
        status: 404,
      });
    });
  });

  describe('Roles of existing accounts', () => {
    it('reports what Keycloak did, and says when nothing changed', async () => {
      const target = await person();
      const roleId = roleIds.get('Platform Support')!;
      expect(await roleAssignment.assignPlatformRole(platformAdmin, target, roleId, 'Cover')).toBe(
        'confirmed',
      );
      expect(await roleAssignment.assignPlatformRole(platformAdmin, target, roleId)).toBeNull();
      expect(await db.userRole.count({ where: { userId: target } })).toBe(1);

      const row = await db.userRole.findFirstOrThrow({ where: { userId: target } });
      keycloak.failingWrites = true;
      expect(await roleAssignment.revokePlatformRole(platformAdmin, target, row.id)).toBe(
        'pending',
      );
      // Gone in VCS at once, although Keycloak still has it.
      expect(await authority.activeRoles(db, target)).toEqual(new Set());
      expect(services.queued.at(-1)).toMatchObject({ userId: target });
    });

    it('Super Admin goes only to an account someone has signed in to', async () => {
      const { userId } = await provisioning.create(superAdmin, input());
      const roleId = roleIds.get('Super Admin')!;
      await expect(
        roleAssignment.assignPlatformRole(superAdmin, userId, roleId),
      ).rejects.toMatchObject(conflict);
      const options = await roleAdmin.assignmentOptions(superAdmin, userId);
      expect(options.assignable.map(({ name }) => name)).not.toContain('Super Admin');
    });

    it('nobody changes their own roles, and refusals are in the history', async () => {
      const roleId = roleIds.get('Super Admin')!;
      await expect(
        roleAssignment.assignPlatformRole(platformAdmin, platformAdmin, roleId),
      ).rejects.toMatchObject(forbidden);
      const { data } = await roleAdmin.history({
        page: 1,
        pageSize: 5,
        userId: platformAdmin,
        event: 'refused',
      } as RoleHistoryQueryDto);
      expect(data[0]).toMatchObject({
        event: 'refused',
        attempted: 'assign',
        roleName: 'Super Admin',
        actor: { id: platformAdmin },
      });
    });

    it('what the screen offers is what the backend accepts', async () => {
      const target = await person('Finance Administrator');
      const plain = await person('Platform Support');
      const seen = async (actor: string, user: string) => {
        const { reason, current, assignable } = await roleAdmin.assignmentOptions(actor, user);
        return {
          allowed: !reason,
          revocable: current.filter((r) => r.canRevoke).map((r) => r.roleName),
          assignable: assignable.map(({ name }) => name),
        };
      };
      expect(await seen(platformAdmin, target)).toEqual({
        allowed: false,
        revocable: [],
        assignable: [],
      });
      expect(await seen(platformAdmin, plain)).toEqual({
        allowed: true,
        revocable: ['Platform Support'],
        assignable: [],
      });
      expect(await seen(superAdmin, plain)).toEqual({
        allowed: true,
        revocable: ['Platform Support'],
        assignable: ['Super Admin', 'Platform Admin', 'Template Reviewer', 'Finance Administrator'],
      });
      expect((await seen(superAdmin, superAdmin)).allowed).toBe(false);
    });
  });

  describe('Role & Permission Management', () => {
    it('the matrix is the catalogue, permission for permission', async () => {
      const { roles, categories } = await roleAdmin.matrix();
      for (const role of [...PLATFORM_ROLES, CANDIDATE_ROLE]) {
        expect(roles.find(({ name }) => name === role.name)?.permissions).toEqual([
          ...role.permissions,
        ]);
      }
      const shown = categories.flatMap((c) => c.permissions.map(({ id }) => id));
      expect(new Set(shown).size).toBe(shown.length);
      expect(shown.sort()).toEqual(
        PERMISSIONS.filter(({ scope }) => scope === 'platform' || scope === 'candidate')
          .map(({ id }) => id)
          .sort(),
      );
      // Nothing a role holds is missing from the columns.
      for (const { permissions: held } of roles)
        expect(shown).toEqual(expect.arrayContaining(held));
    });

    it('counts and lists real holders, and says what the caller may assign', async () => {
      const list = await roleAdmin.list(platformAdmin);
      expect(list.map(({ name }) => name)).toEqual([
        ...PLATFORM_ROLES.map(({ name }) => name),
        'Candidate',
      ]);
      expect(list.filter(({ canAssign }) => canAssign).map(({ name }) => name)).toEqual([
        'Platform Support',
      ]);
      const role = list.find(({ name }) => name === 'Platform Admin')!;
      const holders = await roleAdmin.holders(role.id, { page: 1, pageSize: 100 } as never);
      expect(holders.pagination.total).toBe(role.assignedUsers);
      expect(holders.data.find(({ id }) => id === platformAdmin)).toMatchObject({
        inKeycloak: true,
      });
      expect(JSON.stringify(holders)).not.toContain('authProviderId');
      await expect(roleAdmin.detail(superAdmin, 'nope')).rejects.toMatchObject({ status: 404 });
    });

    it('still opens when Keycloak is down, without guessing', async () => {
      keycloak.failing = true;
      const list = await roleAdmin.list(superAdmin).catch((error: Error) => error);
      expect(Array.isArray(list)).toBe(true);
      expect((list as { inKeycloak: unknown }[])[0]!.inKeycloak).toBeNull();
    });

    it('deleting an account shows up as a revocation', async () => {
      const target = await person('Platform Support');
      await lifecycle.softDelete(superAdmin, target, 'Left the company');
      const { data } = await roleAdmin.history({
        page: 1,
        pageSize: 5,
        userId: target,
      } as RoleHistoryQueryDto);
      expect(data).toMatchObject([
        { event: 'revoked', roleName: 'Platform Support', reason: 'Account deleted' },
      ]);
    });
  });
});
