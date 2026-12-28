import {
  type Prisma,
  PrismaClient,
  type EmployeeStatus,
  type MembershipStatus,
} from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  keycloakTarget,
  tenantScope,
  type Tenant,
} from '../../src/common/security/keycloak-target';
import { AuditService } from '../../src/modules/audit/audit.service';
import { MembershipService } from '../../src/modules/academies/membership.service';
import { CorporateEmployeesService } from '../../src/modules/corporate/corporate-employees.service';
import { EntitlementsService } from '../../src/modules/subscriptions/entitlements.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { identityServices, systemRoleId } from '../support/identity';

const canRun = Boolean(
  process.env.DATABASE_URL && process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL,
);
const fakeConfig = (url?: string) => ({ get: () => url }) as never;

/**
 * User Management Milestone 03: who may change whose access, against the
 * real database and its real row-level security. Runs once per role
 * source; with `keycloak`, an in-memory Keycloak must agree as well.
 */
describe.skipIf(!canRun).each(['database', 'keycloak'] as const)(
  'Identity security, roles decided by %s',
  (source) => {
    const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL));
    const tenantPrisma = new TenantPrismaService(fakeConfig(process.env.APP_DATABASE_URL));
    const tenantContext = new TenantContextService(tenantPrisma);
    const audit = new AuditService(admin);
    const services = identityServices(admin, tenantContext, audit, source);
    const { roleAssignment, users, invitations, permissions, authority, keycloak, queued } =
      services;
    const entitlements = new EntitlementsService(admin);
    const members = new MembershipService(
      tenantContext,
      tenantPrisma,
      users,
      roleAssignment,
      audit,
      entitlements,
    );
    const employees = new CorporateEmployeesService(
      tenantContext,
      tenantPrisma,
      users,
      roleAssignment,
      audit,
      entitlements,
      { send: async () => undefined } as never,
      { dispatch: async () => undefined } as never,
    );

    const prefix = `idsec-${source}`;
    const academy: Tenant = { academyId: `${prefix}-academy` };
    const otherAcademy: Tenant = { academyId: `${prefix}-academy-2` };
    const corporate: Tenant = { corporateId: `${prefix}-corp` };
    const otherCorporate: Tenant = { corporateId: `${prefix}-corp-2` };
    let counter = 0;

    async function cleanUp() {
      const mine = { user: { email: { startsWith: `${prefix}-` } } };
      await db.userRole.deleteMany({ where: mine });
      await db.academyMember.deleteMany({ where: mine });
      await db.corporateEmployee.deleteMany({ where: mine });
      await db.corporateDepartment.deleteMany({ where: { corporateId: { startsWith: prefix } } });
      await db.user.deleteMany({ where: { email: { startsWith: `${prefix}-` } } });
      await db.academy.deleteMany({ where: { id: { startsWith: prefix } } });
      await db.corporateAccount.deleteMany({ where: { id: { startsWith: prefix } } });
    }
    beforeAll(async () => {
      await cleanUp();
      for (const { academyId } of [academy, otherAcademy]) {
        await db.academy.create({ data: { id: academyId, name: academyId!, status: 'active' } });
      }
      for (const { corporateId } of [corporate, otherCorporate]) {
        await db.corporateAccount.create({
          data: { id: corporateId, code: corporateId!, legalName: corporateId!, status: 'active' },
        });
      }
    });
    beforeEach(async () => {
      keycloak.failing = keycloak.failingWrites = false;
      queued.length = 0;
      // Every test starts without Owners or Super Admins of its own.
      await db.userRole.deleteMany({ where: { user: { email: { startsWith: `${prefix}-` } } } });
    });
    afterAll(async () => {
      await cleanUp();
      await Promise.all([db.$disconnect(), admin.$disconnect(), tenantPrisma.$disconnect()]);
    });

    const roleId = (tenant: Tenant, name: string) =>
      systemRoleId(db, tenantScope(tenant) as 'platform' | 'academy' | 'corporate', name);

    /** A person with these roles, as an active member, provisioned everywhere. */
    async function person(tenant: Tenant = {}, ...roles: string[]): Promise<string> {
      const id = `${prefix}-${(counter += 1)}`;
      await db.user.create({
        data: {
          id,
          email: `${id}@example.com`,
          authProviderId: `kc-${id}`,
          emailVerifiedAt: new Date(),
        },
      });
      if (tenant.academyId) {
        await db.academyMember.create({ data: { userId: id, academyId: tenant.academyId } });
      }
      if (tenant.corporateId) {
        await db.corporateEmployee.create({
          data: { userId: id, corporateId: tenant.corporateId },
        });
      }
      for (const name of roles) {
        await db.userRole.create({
          data: { userId: id, roleId: await roleId(tenant, name), ...tenant },
        });
        const target = keycloakTarget(tenant, name)!;
        const held = keycloak.held.get(`kc-${id}`) ?? new Set<string>();
        held.add('realmRole' in target ? target.realmRole : target.groupPath);
        keycloak.held.set(`kc-${id}`, held);
      }
      return id;
    }
    const rolesOf = async (userId: string, tenant: Tenant = {}) =>
      [...(await authority.recordedRoles(db, userId, tenant))].sort();
    const assign = async (actor: string, target: string, tenant: Tenant, name: string) =>
      roleAssignment.assignTenantRole({
        actorUserId: actor,
        targetUserId: target,
        roleId: await roleId(tenant, name),
        ...tenant,
      });
    const rowId = async (userId: string, tenant: Tenant, name: string) =>
      (
        await db.userRole.findFirstOrThrow({
          where: { userId, ...tenant, roleId: await roleId(tenant, name) },
        })
      ).id;
    const statusOf = async (userId: string) =>
      (await db.user.findUniqueOrThrow({ where: { id: userId } })).status;
    const forbidden = { status: 403 };
    const fulfilled = (results: PromiseSettledResult<unknown>[]) =>
      results.filter(({ status }) => status === 'fulfilled').length;

    describe('Corporate and Academy ownership', () => {
      it.each([
        [corporate, 'HR', 'Owner'],
        [corporate, 'Admin', 'Owner'],
        [corporate, 'HR', 'Admin'],
        [corporate, 'HR', 'HR'],
        [academy, 'Academy Administrator', 'Academy Owner'],
        [academy, 'Academy Manager', 'Academy Administrator'],
        [academy, 'Reviewer', 'Reviewer'],
      ])('%o: %s cannot grant %s', async (tenant, actorRole, granted) => {
        await person(tenant, tenant.academyId ? 'Academy Owner' : 'Owner');
        const actor = await person(tenant, actorRole);
        const target = await person(tenant);
        await expect(assign(actor, target, tenant, granted)).rejects.toMatchObject(forbidden);
        expect(await rolesOf(target, tenant)).toEqual([]);
      });

      it.each([
        [corporate, 'Owner', 'Owner'],
        [corporate, 'HR', 'Employee'],
        [academy, 'Academy Owner', 'Academy Owner'],
        [academy, 'Academy Manager', 'Question Manager'],
      ])('%o: %s can grant %s', async (tenant, actorRole, granted) => {
        const actor = await person(tenant, actorRole);
        const target = await person(tenant);
        await assign(actor, target, tenant, granted);
        expect(await rolesOf(target, tenant)).toEqual([granted]);
        const held = keycloak.held.get(`kc-${target}`)?.size ?? 0;
        expect(held).toBe(source === 'keycloak' ? 1 : 0);
      });

      it('nobody grants or revokes their own roles, not even an Owner', async () => {
        const owner = await person(corporate, 'Owner');
        await person(corporate, 'Owner');
        const id = await rowId(owner, corporate, 'Owner');
        await expect(assign(owner, owner, corporate, 'Admin')).rejects.toMatchObject(forbidden);
        await expect(
          roleAssignment.revokeTenantRole(owner, owner, id, corporate),
        ).rejects.toMatchObject(forbidden);
      });

      it('an Owner of one organization has no say in another', async () => {
        const owner = await person(corporate, 'Owner');
        const victim = await person(otherCorporate, 'Employee');
        const row = await rowId(victim, otherCorporate, 'Employee');
        await expect(assign(owner, victim, otherCorporate, 'Owner')).rejects.toMatchObject(
          forbidden,
        );
        // Their own organization in the path, another organization's row id in it.
        await expect(
          roleAssignment.revokeTenantRole(owner, victim, row, corporate),
        ).rejects.toMatchObject({ status: 404 });
        // Someone who is not a member here.
        await expect(assign(owner, victim, corporate, 'Employee')).rejects.toMatchObject({
          status: 400,
        });
        expect(await rolesOf(victim, otherCorporate)).toEqual(['Employee']);
      });

      it('organization roles cannot reach platform or other-scope roles', async () => {
        const owner = await person(corporate, 'Owner');
        const target = await person(corporate);
        for (const id of [
          await roleId({}, 'Super Admin'),
          await roleId(academy, 'Academy Owner'),
        ]) {
          await expect(
            roleAssignment.assignTenantRole({
              actorUserId: owner,
              targetUserId: target,
              roleId: id,
              ...corporate,
            }),
          ).rejects.toMatchObject({ status: 400 });
          await expect(
            roleAssignment.assignPlatformRole(owner, target, await roleId({}, 'Super Admin')),
          ).rejects.toMatchObject(forbidden);
        }
      });

      it.each([
        [corporate, 'Owner', 'Admin'],
        [academy, 'Academy Owner', 'Academy Administrator'],
      ])('%o: the Owner (%s) transfers ownership and becomes %s', async (tenant, owner, former) => {
        const from = await person(tenant, owner);
        const to = await person(tenant);
        await roleAssignment.transferOwnership(from, to, tenant);
        expect(await rolesOf(to, tenant)).toEqual([owner]);
        expect(await rolesOf(from, tenant)).toEqual([former]);
        if (source === 'keycloak') {
          expect(await authority.activeRoles(db, to, tenant)).toEqual(new Set([owner]));
          expect(keycloak.held.get(`kc-${from}`)!.size).toBe(1);
        }
      });

      it('refuses a transfer by anyone else, or to anyone unsuitable', async () => {
        const owner = await person(corporate, 'Owner');
        const hr = await person(corporate, 'HR', 'Admin');
        const member = await person(corporate);
        const outsider = await person(otherCorporate, 'Owner');
        const invited = await person(corporate);
        await db.corporateEmployee.updateMany({
          where: { userId: invited },
          data: { status: 'invited', invitationStatus: 'invited' },
        });
        const suspended = await person(corporate);
        await db.user.update({ where: { id: suspended }, data: { status: 'suspended' } });

        for (const actor of [hr, outsider]) {
          await expect(
            roleAssignment.transferOwnership(actor, member, corporate),
          ).rejects.toMatchObject(forbidden);
        }
        for (const target of [owner, outsider, invited, suspended, 'no-such-user']) {
          await expect(
            roleAssignment.transferOwnership(owner, target, corporate),
          ).rejects.toMatchObject({ status: 400 });
        }
        expect(await rolesOf(owner, corporate)).toEqual(['Owner']);
      });

      it('of several simultaneous transfers exactly one happens', async () => {
        const owner = await person(corporate, 'Owner');
        const targets = [await person(corporate), await person(corporate), await person(corporate)];
        const results = await Promise.allSettled(
          targets.map((target) => roleAssignment.transferOwnership(owner, target, corporate)),
        );
        expect(fulfilled(results)).toBe(1);
        const owners = await db.userRole.count({
          where: { ...corporate, roleId: await roleId(corporate, 'Owner') },
        });
        expect(owners).toBe(1);
      });

      it('Owners removing each other at the same moment always leave one', async () => {
        const owners = [
          await person(corporate, 'Owner'),
          await person(corporate, 'Owner'),
          await person(corporate, 'Owner'),
        ];
        const results = await Promise.allSettled(
          owners.map(async (actor, i) => {
            const target = owners[(i + 1) % owners.length]!;
            const row = await rowId(target, corporate, 'Owner');
            await roleAssignment.revokeTenantRole(actor, target, row, corporate);
          }),
        );
        expect(fulfilled(results)).toBeLessThan(3);
        const left = await Promise.all(owners.map((id) => rolesOf(id, corporate)));
        expect(left.filter((roles) => roles.includes('Owner')).length).toBeGreaterThanOrEqual(1);
      });

      it('the last Owner is protected; an inactive co-Owner does not count as another', async () => {
        const owner = await person(academy, 'Academy Owner');
        const inactive = await person(academy, 'Academy Owner');
        await db.academyMember.updateMany({
          where: { userId: inactive },
          data: { status: 'inactive' },
        });
        await expect(
          admin.$transaction((tx) => authority.assertAnotherOwner(tx, owner, academy)),
        ).rejects.toMatchObject({ status: 409 });
      });
    });

    describe('Member lifecycle', () => {
      it('HR cannot suspend or terminate an Owner or Admin, nor themselves', async () => {
        const hr = await person(corporate, 'HR');
        const corporateId = corporate.corporateId!;
        for (const target of [
          await person(corporate, 'Owner'),
          await person(corporate, 'Admin'),
          hr,
        ]) {
          const { id } = await db.corporateEmployee.findFirstOrThrow({ where: { userId: target } });
          for (const action of ['suspend', 'terminate'] as const) {
            await expect(employees.setStatus(hr, corporateId, id, action)).rejects.toMatchObject(
              forbidden,
            );
          }
        }
      });

      it('an Administrator cannot deactivate or remove the Academy Owner', async () => {
        const academyId = academy.academyId!;
        const owner = await person(academy, 'Academy Owner');
        const actor = await person(academy, 'Academy Administrator');
        await expect(
          members.setStatus(actor, academyId, owner, 'deactivate'),
        ).rejects.toMatchObject(forbidden);
        await expect(members.remove(actor, academyId, owner)).rejects.toMatchObject(forbidden);
        expect(await rolesOf(owner, academy)).toEqual(['Academy Owner']);
      });

      it('termination ends the membership and every role together, in Keycloak too', async () => {
        const owner = await person(corporate, 'Owner');
        const target = await person(corporate, 'HR', 'Analyst');
        const { id } = await db.corporateEmployee.findFirstOrThrow({ where: { userId: target } });
        await employees.setStatus(owner, corporate.corporateId!, id, 'terminate');
        expect(await rolesOf(target, corporate)).toEqual([]);
        if (source === 'keycloak') expect(keycloak.held.get(`kc-${target}`)!.size).toBe(0);
      });

      it('refuses a department or manager from another organization', async () => {
        const owner = await person(corporate, 'Owner');
        const target = await person(corporate, 'Employee');
        const foreign = await person(otherCorporate);
        const department = await db.corporateDepartment.create({
          data: { corporateId: otherCorporate.corporateId!, code: 'X', name: 'X' },
        });
        const employee = (userId: string) =>
          db.corporateEmployee.findFirstOrThrow({ where: { userId } });
        const { id } = await employee(target);
        const { id: foreignId } = await employee(foreign);
        const update = (dto: object) =>
          employees.update(owner, corporate.corporateId!, id, dto as never);
        await expect(update({ reportsToEmployeeId: foreignId })).rejects.toMatchObject({
          status: 404,
        });
        await expect(
          employees.transferDepartment(owner, corporate.corporateId!, id, {
            departmentId: department.id,
          }),
        ).rejects.toMatchObject({ status: 404 });
      });
    });

    describe('Membership is checked on every request', () => {
      const context = (tenant: Tenant, role: string) => ({
        subject: 's',
        platformRoles: new Set<string>(),
        isCandidate: false,
        academies: new Map(tenant.academyId ? [[tenant.academyId, new Set([role])]] : []),
        corporates: new Map(tenant.corporateId ? [[tenant.corporateId, new Set([role])]] : []),
        issues: [],
      });

      it('Academy: only an active, accepted, undeleted staff membership gives access', async () => {
        const user = await person(academy, 'Academy Owner');
        const allowed = () =>
          permissions.hasPermission(
            user,
            'team.manage',
            academy,
            context(academy, 'Academy Owner'),
          );
        const set = (data: object) =>
          db.academyMember.updateMany({ where: { userId: user }, data });
        expect(await allowed()).toBe(true);
        for (const status of ['inactive', 'removed'] satisfies MembershipStatus[]) {
          await set({ status });
          expect(await allowed()).toBe(false);
        }
        await set({ status: 'active' });
        for (const invitationStatus of ['invited', 'expired', 'revoked']) {
          await set({ invitationStatus });
          expect(await allowed()).toBe(false);
        }
        await set({ invitationStatus: 'accepted', deletedAt: new Date() });
        expect(await allowed()).toBe(false);
        await set({ deletedAt: null });
        expect(await allowed()).toBe(true);
      });

      it('Corporate: the same, and other organizations are unaffected', async () => {
        const user = await person(corporate, 'HR');
        await db.corporateEmployee.create({
          data: { userId: user, corporateId: otherCorporate.corporateId! },
        });
        await db.userRole.create({
          data: { userId: user, roleId: await roleId(corporate, 'HR'), ...otherCorporate },
        });
        const allowed = (tenant: Tenant) =>
          permissions.hasPermission(user, 'corp.emp.manage', tenant, context(tenant, 'HR'));
        const statuses = ['suspended', 'inactive', 'terminated', 'invited'];
        for (const status of statuses as EmployeeStatus[]) {
          await db.corporateEmployee.updateMany({
            where: { userId: user, ...corporate },
            data: { status },
          });
          expect(await allowed(corporate)).toBe(false);
          expect(await allowed(otherCorporate)).toBe(true);
        }
        expect(await statusOf(user)).toBe('active');
      });

      it('an inactive administrator cannot act through the services either', async () => {
        const owner = await person(corporate, 'Owner');
        const target = await person(corporate);
        await db.corporateEmployee.updateMany({
          where: { userId: owner },
          data: { status: 'suspended' },
        });
        await expect(assign(owner, target, corporate, 'Employee')).rejects.toMatchObject(forbidden);
      });
    });

    describe('Platform hierarchy', () => {
      it('a Platform Admin cannot touch a Super Admin or another Platform Admin', async () => {
        const actor = await person({}, 'Platform Admin');
        for (const name of ['Super Admin', 'Platform Admin', 'Finance Administrator']) {
          const target = await person({}, name);
          for (const action of ['suspend', 'deactivate'] as const) {
            await expect(users.setStatus(actor, target, action)).rejects.toMatchObject(forbidden);
          }
          await expect(users.revokeSessions(actor, target)).rejects.toMatchObject(forbidden);
          await expect(
            roleAssignment.revokePlatformRole(actor, target, await rowId(target, {}, name)),
          ).rejects.toMatchObject(forbidden);
          expect(await statusOf(target)).toBe('active');
        }
      });

      it('a Platform Admin grants Platform Support and nothing else', async () => {
        const actor = await person({}, 'Platform Admin');
        const target = await person();
        for (const name of [
          'Super Admin',
          'Platform Admin',
          'Finance Administrator',
          'Template Reviewer',
        ]) {
          await expect(
            roleAssignment.assignPlatformRole(actor, target, await roleId({}, name)),
          ).rejects.toMatchObject(forbidden);
        }
        await roleAssignment.assignPlatformRole(
          actor,
          target,
          await roleId({}, 'Platform Support'),
        );
        expect(await rolesOf(target)).toEqual(['Platform Support']);
      });

      it('a Super Admin manages Super Admins, but never their own role or status', async () => {
        const actor = await person({}, 'Super Admin');
        const target = await person();
        const superAdmin = await roleId({}, 'Super Admin');
        await roleAssignment.assignPlatformRole(actor, target, superAdmin);
        await roleAssignment.assignPlatformRole(actor, target, superAdmin); // once is enough
        expect(await db.userRole.count({ where: { userId: target } })).toBe(1);
        await roleAssignment.revokePlatformRole(
          actor,
          target,
          await rowId(target, {}, 'Super Admin'),
        );
        expect(await rolesOf(target)).toEqual([]);

        await expect(users.setStatus(actor, actor, 'suspend')).rejects.toMatchObject(forbidden);
        await expect(
          roleAssignment.revokePlatformRole(actor, actor, await rowId(actor, {}, 'Super Admin')),
        ).rejects.toMatchObject(forbidden);
      });

      it('Super Admins suspending or revoking each other at the same moment leave one', async () => {
        for (const change of ['suspend', 'revoke'] as const) {
          const admins = await Promise.all([1, 2, 3, 4].map(() => person({}, 'Super Admin')));
          await Promise.allSettled(
            admins.map(async (actor, i) => {
              const target = admins[(i + 1) % admins.length]!;
              if (change === 'suspend') return users.setStatus(actor, target, 'suspend');
              const row = await rowId(target, {}, 'Super Admin');
              return roleAssignment.revokePlatformRole(actor, target, row);
            }),
          );
          const still = await Promise.all(
            admins.map(async (id) => (await authority.activeRoles(db, id)).has('Super Admin')),
          );
          expect(still.filter(Boolean).length).toBeGreaterThanOrEqual(1);
          await db.userRole.deleteMany({ where: { userId: { in: admins } } });
        }
      });

      it('the database itself refuses to lose the last Super Admin', async () => {
        const held = { role: { name: 'Super Admin', scope: 'platform' as const } };
        const all = { userRoles: { some: held } };
        // These statements reach real accounts too. Each runs in a transaction
        // that never commits, so nothing is lost if the database allows one.
        const refused = async (statement: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
          expect(
            db.$transaction(async (tx) => {
              await statement(tx);
              throw new Error('The database allowed it.');
            }),
          ).rejects.toThrow(/at least one active Super Admin must rem[a]in/);
        await refused((tx) => tx.user.updateMany({ where: all, data: { status: 'suspended' } }));
        await refused((tx) => tx.user.updateMany({ where: all, data: { deletedAt: new Date() } }));
        await refused((tx) =>
          tx.userRole.updateMany({ where: held, data: { status: 'suspended' } }),
        );
        await refused((tx) => tx.userRole.deleteMany({ where: held }));
      });

      it('only a Super Admin decides applications', async () => {
        await expect(
          roleAssignment.assertSuperAdmin(await person({}, 'Platform Admin')),
        ).rejects.toMatchObject(forbidden);
        await roleAssignment.assertSuperAdmin(await person({}, 'Super Admin'));
      });
    });

    describe('Sessions and accounts', () => {
      const signIn = (userId: string, iat?: number, more = {}) =>
        users.syncFromVerifiedIdentity({ sub: `kc-${userId}`, raw: { iat }, ...more });
      const now = () => Math.floor(Date.now() / 1000);

      it('revoking sessions refuses older tokens and accepts newer ones', async () => {
        const actor = await person({}, 'Super Admin');
        const target = await person();
        await signIn(target, now());
        await users.revokeSessions(actor, target);
        await expect(signIn(target, now() - 5)).rejects.toMatchObject({ status: 401 });
        await expect(signIn(target)).rejects.toMatchObject({ status: 401 });
        expect((await signIn(target, now() + 2)).id).toBe(target);
        expect(keycloak.loggedOut.includes(`kc-${target}`)).toBe(source === 'keycloak');
      });

      it('suspension blocks at once, and old tokens stay dead after reactivation', async () => {
        const actor = await person({}, 'Super Admin');
        const target = await person();
        await users.setStatus(actor, target, 'suspend');
        await expect(signIn(target, now() + 2)).rejects.toMatchObject(forbidden);
        expect(keycloak.disabled.has(`kc-${target}`)).toBe(source === 'keycloak');
        await users.setStatus(actor, target, 'reactivate');
        await expect(signIn(target, now() - 5)).rejects.toMatchObject({ status: 401 });
        await signIn(target, now() + 2);
        expect(keycloak.disabled.has(`kc-${target}`)).toBe(false);
      });

      it('a soft-deleted user is refused', async () => {
        const target = await person();
        await db.user.update({ where: { id: target }, data: { deletedAt: new Date() } });
        await expect(signIn(target, now())).rejects.toMatchObject(forbidden);
      });
    });

    describe('Invitations', () => {
      async function invite(role = 'HR', tenant: Tenant = corporate) {
        const inviter = await person(tenant, tenant.academyId ? 'Academy Owner' : 'Owner');
        const invitee = await person();
        const roleIdToGrant = await roleId(tenant, role);
        const { id } = tenant.academyId
          ? await members.add(inviter, tenant.academyId, { userId: invitee, roleId: roleIdToGrant })
          : await employees.add(inviter, tenant.corporateId!, {
              userId: invitee,
              roleId: roleIdToGrant,
            });
        return { inviter, invitee, id };
      }
      const active = async (userId: string, tenant: Tenant = corporate) => [
        ...(await authority.activeRoles(db, userId, tenant)),
      ];

      it.each([
        [corporate, 'HR'],
        [academy, 'Reviewer'],
      ])('%o: gives access only once accepted, and works once', async (tenant, role) => {
        const { invitee, id } = await invite(role, tenant);
        expect(await active(invitee, tenant)).toEqual([]);
        expect(await invitations.listOwn(invitee)).toMatchObject([{ id, roles: [role] }]);
        const results = await Promise.allSettled([
          invitations.accept(invitee, id),
          invitations.accept(invitee, id),
        ]);
        expect(fulfilled(results)).toBe(1);
        expect(await active(invitee, tenant)).toEqual([role]);
        await expect(invitations.accept(invitee, id)).rejects.toMatchObject({ status: 409 });
      });

      it('belongs to the invited person only', async () => {
        const { inviter, id } = await invite();
        for (const other of [inviter, await person()]) {
          await expect(invitations.accept(other, id)).rejects.toMatchObject({ status: 404 });
        }
      });

      it('expires after seven days', async () => {
        const { invitee, id } = await invite();
        await db.corporateEmployee.update({
          where: { id },
          data: { invitationExpiresAt: new Date(Date.now() - 1000) },
        });
        expect(await invitations.listOwn(invitee)).toEqual([]);
        await expect(invitations.accept(invitee, id)).rejects.toMatchObject({ status: 410 });
        const row = await db.corporateEmployee.findUniqueOrThrow({ where: { id } });
        expect(row.invitationStatus).toBe('expired');
        expect(await active(invitee)).toEqual([]);
      });

      it('dies with a withdrawal, a refusal, or the inviter’s authority', async () => {
        const withdrawn = await invite();
        await employees.setStatus(
          withdrawn.inviter,
          corporate.corporateId!,
          withdrawn.id,
          'terminate',
        );
        await expect(invitations.accept(withdrawn.invitee, withdrawn.id)).rejects.toMatchObject({
          status: 404,
        });

        const declined = await invite();
        await invitations.decline(declined.invitee, declined.id);
        await expect(invitations.accept(declined.invitee, declined.id)).rejects.toMatchObject({
          status: 409,
        });

        const orphaned = await invite();
        await db.corporateEmployee.updateMany({
          where: { userId: orphaned.inviter },
          data: { status: 'suspended' },
        });
        await expect(invitations.accept(orphaned.invitee, orphaned.id)).rejects.toMatchObject({
          status: 409,
        });
        expect(await active(orphaned.invitee)).toEqual([]);
      });

      it('cannot be activated by the organization on the person’s behalf', async () => {
        const { inviter, id } = await invite();
        await expect(
          employees.setStatus(inviter, corporate.corporateId!, id, 'activate'),
        ).rejects.toMatchObject({ status: 400 });
      });

      it('cannot carry a role above the inviter, and then leaves no membership behind', async () => {
        const hr = await person(corporate, 'HR');
        const email = `${prefix}-never-created@example.com`;
        await expect(
          employees.invite(hr, corporate.corporateId!, {
            email,
            roleId: await roleId(corporate, 'Owner'),
          }),
        ).rejects.toMatchObject(forbidden);
        expect(await db.user.count({ where: { email } })).toBe(0);
      });

      it('a new person joins on first sign-in, but only with a verified email', async () => {
        const inviter = await person(corporate, 'Owner');
        const email = `${prefix}-new-${counter}@example.com`;
        const { userId } = await employees.invite(inviter, corporate.corporateId!, {
          email,
          roleId: await roleId(corporate, 'HR'),
        });
        const identity = { sub: `kc-${prefix}-new-${counter}`, email, raw: {} };
        for (const emailVerified of [false, undefined]) {
          await expect(
            users.syncFromVerifiedIdentity({ ...identity, emailVerified }),
          ).rejects.toMatchObject(forbidden);
        }
        await users.syncFromVerifiedIdentity({ ...identity, emailVerified: true });
        expect(await active(userId)).toEqual(['HR']);
      });
    });

    describe.runIf(source === 'keycloak')(
      'When Keycloak and VCS disagree or Keycloak is down',
      () => {
        it('a role recorded in VCS but missing in Keycloak carries no authority', async () => {
          const owner = await person(corporate, 'Owner');
          const target = await person(corporate);
          keycloak.held.get(`kc-${owner}`)!.clear();
          await expect(assign(owner, target, corporate, 'Employee')).rejects.toMatchObject(
            forbidden,
          );
          const contexts = await permissions.getUserContexts(owner);
          expect(contexts.corporates).toEqual([]);
        });

        it('a role in Keycloak but not in VCS carries none either', async () => {
          const actor = await person();
          keycloak.held.set(`kc-${actor}`, new Set(['Super Admin']));
          expect(await authority.activeRoles(db, actor)).toEqual(new Set());
        });

        it('a sole Super Admin is still protected when the others exist only on paper', async () => {
          const only = await person({}, 'Super Admin');
          const unprovisioned = await person({}, 'Super Admin');
          keycloak.held.get(`kc-${unprovisioned}`)!.clear();
          const disabled = await person({}, 'Super Admin');
          keycloak.disabled.add(`kc-${disabled}`);
          await expect(
            admin.$transaction((tx) => authority.assertAnotherSuperAdmin(tx, only)),
          ).rejects.toMatchObject({ status: 409 });
        });

        it('an outage refuses privileged changes', async () => {
          const actor = await person({}, 'Super Admin');
          const target = await person({}, 'Super Admin');
          keycloak.failing = true;
          await expect(users.setStatus(actor, target, 'suspend')).rejects.toThrow();
          expect(await statusOf(target)).toBe('active');
        });

        it('a removal that Keycloak refuses still takes effect, and the retry finishes it', async () => {
          const owner = await person(corporate, 'Owner');
          const target = await person(corporate, 'HR');
          keycloak.failingWrites = true;
          const row = await rowId(target, corporate, 'HR');
          await roleAssignment.revokeTenantRole(owner, target, row, corporate);
          expect(await authority.activeRoles(db, target, corporate)).toEqual(new Set());
          expect(keycloak.held.get(`kc-${target}`)!.size).toBe(1);
          expect(queued).toHaveLength(1);

          keycloak.failingWrites = false;
          await services.sync.run(queued[0]!);
          expect(keycloak.held.get(`kc-${target}`)!.size).toBe(0);
        });

        it('a late retry follows the current state, not the old request', async () => {
          const owner = await person(corporate, 'Owner');
          const target = await person(corporate);
          keycloak.failingWrites = true;
          await assign(owner, target, corporate, 'HR');
          keycloak.failingWrites = false;
          await db.userRole.deleteMany({ where: { userId: target } });
          await services.sync.run(queued[0]!);
          expect(keycloak.held.get(`kc-${target}`)?.size ?? 0).toBe(0);
        });

        it('a transfer Keycloak cannot confirm changes nothing', async () => {
          const owner = await person(corporate, 'Owner');
          const target = await person(corporate);
          keycloak.failingWrites = true;
          await expect(
            roleAssignment.transferOwnership(owner, target, corporate),
          ).rejects.toThrow();
          expect(await rolesOf(owner, corporate)).toEqual(['Owner']);
          expect(await rolesOf(target, corporate)).toEqual([]);
        });
      },
    );
  },
);
