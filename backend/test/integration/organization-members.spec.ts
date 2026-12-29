import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Tenant } from '../../src/common/security/keycloak-target';
import { keycloakTarget } from '../../src/common/security/keycloak-target';
import { AuditService } from '../../src/modules/audit/audit.service';
import { EmailNotificationProvider } from '../../src/modules/notifications/providers/email-notification-provider.service';
import { OrganizationMailer } from '../../src/modules/organization-members/organization-mailer.service';
import { OrganizationMembersService } from '../../src/modules/organization-members/organization-members.service';
import { OwnershipTransfersService } from '../../src/modules/organization-members/ownership-transfers.service';
import { EntitlementsService } from '../../src/modules/subscriptions/entitlements.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { identityServices, systemRoleId } from '../support/identity';

const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);
const fakeConfig = (url: string) => ({ get: () => url }) as never;
const prefix = 'orgmem-it';
const page = { page: 1, pageSize: 50 };

/** The two kinds of organization run through exactly the same cases. */
const KINDS = [
  {
    kind: 'academy' as const,
    owner: 'Academy Owner',
    formerOwner: 'Academy Administrator',
    administrator: 'Academy Administrator',
    limited: 'Academy Manager',
    limitedMayGrant: 'Question Manager',
    limitedMayNotGrant: 'Reviewer',
    plain: 'Reviewer',
    other: 'Question Manager',
  },
  {
    kind: 'corporate' as const,
    owner: 'Owner',
    formerOwner: 'Admin',
    administrator: 'Admin',
    limited: 'HR',
    limitedMayGrant: 'Employee',
    limitedMayNotGrant: 'Analyst',
    plain: 'Analyst',
    other: 'Employee',
  },
];

/**
 * User Management Milestone 06, against the real database with its real
 * row-level security. Keycloak is the in-memory stand-in from
 * test/support/identity.ts, because automated tests never change the real
 * one; email is captured, except in the last test, which uses real SMTP.
 */
describe.skipIf(!canRun).each(KINDS)('Organization members: $kind', (k) => {
  const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
  const appUser = new TenantPrismaService(fakeConfig(process.env.APP_DATABASE_URL as string));
  const audit = new AuditService(admin);
  const tenantContext = new TenantContextService(appUser);
  const ids = identityServices(admin, tenantContext, audit, 'keycloak');
  const sent: { recipientEmail: string; subject: string; body: string }[] = [];
  let mailRefused = false;
  const mailer = new OrganizationMailer(
    new ConfigService({ app: { corsOrigin: 'http://web.test/' } }),
    {
      send: async (mail: (typeof sent)[number]) => {
        if (mailRefused) throw new Error('Mail server refused');
        sent.push(mail);
      },
    } as unknown as EmailNotificationProvider,
  );
  const members = new OrganizationMembersService(
    admin,
    tenantContext,
    audit,
    ids.authority,
    ids.roleAssignment,
    ids.users,
    new EntitlementsService(admin),
    mailer,
  );
  const transfers = new OwnershipTransfersService(
    admin,
    tenantContext,
    audit,
    ids.authority,
    ids.roleAssignment,
    mailer,
  );
  const db = admin as unknown as PrismaClient;
  const tag = `${prefix}-${k.kind}`;

  let home: Tenant;
  let away: Tenant;
  const people: Record<string, string> = {};
  const role: Record<string, string> = {};
  let counter = 0;

  const idOf = (tenant: Tenant) => (tenant.academyId ?? tenant.corporateId) as string;
  const subjectOf = (userId: string) => `sub-${userId}`;
  const groupOf = (tenant: Tenant, name: string) =>
    (keycloakTarget(tenant, name) as { groupPath: string }).groupPath;
  const groups = (userId: string) => [...(ids.keycloak.held.get(subjectOf(userId)) ?? [])];
  const email = (name: string) => `${tag}-${name}@example.com`;
  const tokenIn = (body: string) => /#token=([\w-]+)/.exec(body)![1]!;
  const lastTokenFor = (address: string) =>
    tokenIn(sent.filter(({ recipientEmail }) => recipientEmail === address).at(-1)!.body);

  const row = (tenant: Tenant, userId: string) =>
    tenant.academyId
      ? db.academyMember.findFirstOrThrow({ where: { ...tenant, userId, memberKind: 'staff' } })
      : db.corporateEmployee.findFirstOrThrow({ where: { ...tenant, userId } });

  async function account(name: string): Promise<string> {
    const user = await db.user.create({
      data: { email: email(name), firstName: name, status: 'active', emailVerifiedAt: new Date() },
    });
    await db.user.update({ where: { id: user.id }, data: { authProviderId: subjectOf(user.id) } });
    return user.id;
  }

  async function seat(tenant: Tenant, userId: string, roleName: string): Promise<void> {
    const data = { ...tenant, userId, status: 'active' as const };
    if (tenant.academyId) await db.academyMember.create({ data: data as never });
    else await db.corporateEmployee.create({ data: data as never });
    await db.userRole.create({ data: { userId, roleId: role[roleName]!, ...tenant } });
    await ids.keycloak.ensure(subjectOf(userId), { groupPath: groupOf(tenant, roleName) });
  }

  /** Someone new in the home organization, holding `roleName`. */
  async function member(roleName = k.plain): Promise<string> {
    const userId = await account(`p${++counter}`);
    await seat(home, userId, roleName);
    return userId;
  }

  async function allowed(userId: string, tenant: Tenant): Promise<boolean> {
    return (
      (await admin.$transaction((tx) => ids.authority.activeRoles(tx, userId, tenant))).size > 0
    );
  }

  const actions = async (userId: string) =>
    (
      await db.auditLog.findMany({
        where: { targetId: userId, ...home },
        orderBy: { createdAt: 'asc' },
      })
    ).map(({ action }) => action);

  async function cleanup(): Promise<void> {
    const users = `(SELECT id FROM users WHERE email LIKE '${tag}-%')`;
    const academies = `(SELECT id FROM academies WHERE name LIKE '${tag}-%')`;
    const corporates = `(SELECT id FROM corporate_accounts WHERE code LIKE '${tag}-%')`;
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    for (const sql of [
      `DELETE FROM ownership_transfers WHERE academy_id IN ${academies} OR corporate_id IN ${corporates}`,
      `DELETE FROM user_roles WHERE user_id IN ${users}`,
      `DELETE FROM academy_members WHERE academy_id IN ${academies}`,
      `DELETE FROM corporate_employees WHERE corporate_id IN ${corporates}`,
      `DELETE FROM academies WHERE name LIKE '${tag}-%'`,
      `DELETE FROM corporate_accounts WHERE code LIKE '${tag}-%'`,
      `DELETE FROM users WHERE email LIKE '${tag}-%'`,
    ]) {
      await owner.$executeRawUnsafe(sql);
    }
    await owner.$disconnect();
  }

  beforeAll(async () => {
    await admin.$connect();
    await appUser.$connect();
    await cleanup();
    const names = [k.owner, k.administrator, k.limited, k.limitedMayGrant, k.limitedMayNotGrant];
    for (const name of new Set([...names, k.plain, k.other])) {
      role[name] = await systemRoleId(db, k.kind, name);
    }
    const create = async (name: string): Promise<Tenant> =>
      k.kind === 'academy'
        ? {
            academyId: (
              await db.academy.create({ data: { name: `${tag}-${name}`, status: 'active' } })
            ).id,
          }
        : {
            corporateId: (
              await db.corporateAccount.create({
                data: { code: `${tag}-${name}`, legalName: `${tag}-${name}`, status: 'active' },
              })
            ).id,
          };
    home = await create('home');
    away = await create('away');
    for (const [name, roleName, tenant] of [
      ['owner', k.owner, home],
      ['administrator', k.administrator, home],
      ['limited', k.limited, home],
      ['awayowner', k.owner, away],
    ] as const) {
      people[name] = await account(name);
      await seat(tenant, people[name]!, roleName);
    }
  }, 30_000);

  afterAll(async () => {
    await cleanup();
    await admin.$disconnect();
    await appUser.$disconnect();
  }, 30_000);

  beforeEach(() => {
    ids.keycloak.failing = false;
    ids.keycloak.failingWrites = false;
    mailRefused = false;
    sent.length = 0;
  });

  // ---- Invitations -------------------------------------------------------

  it('invites a new person: a pending account, no role, no group and no access until they accept', async () => {
    const address = email('newcomer');
    const invitation = await members.invitePerson(people.owner!, home, {
      email: address.toUpperCase(),
      firstName: 'New',
      roleId: role[k.plain]!,
    });
    expect(invitation).toMatchObject({ status: 'pending', roles: [k.plain], sendCount: 1 });

    const user = await db.user.findUniqueOrThrow({ where: { email: address } });
    expect(user).toMatchObject({ status: 'pending', authProviderId: null });
    expect(await db.userRole.count({ where: { userId: user.id, ...home } })).toBe(0);
    expect(await allowed(user.id, home)).toBe(false);

    const mail = sent.at(-1)!;
    expect(mail.recipientEmail).toBe(address);
    expect(mail.body).toContain('http://web.test/invitations#token=');

    // First sign-in with the verified, invited address.
    const signedIn = await ids.users.syncFromVerifiedIdentity({
      sub: subjectOf(user.id),
      email: address,
      emailVerified: true,
      raw: {},
    } as never);
    expect(signedIn.id).toBe(user.id);
    expect(await allowed(user.id, home)).toBe(true);
    expect(groups(user.id)).toContain(groupOf(home, k.plain));
    expect(await db.user.count({ where: { email: address } })).toBe(1);
  });

  it('adds an existing user without a second identity; access starts only when they accept', async () => {
    const userId = await account('existing');
    await members.addExisting(people.owner!, home, {
      email: email('existing'),
      roleId: role[k.plain]!,
    });
    expect(await allowed(userId, home)).toBe(false);
    expect(groups(userId)).toEqual([]);

    const [pending] = await ids.invitations.listOwn(userId);
    expect(pending).toMatchObject({ roles: [k.plain], invitedBy: 'owner' });
    await ids.invitations.accept(userId, pending!.id);

    expect(await allowed(userId, home)).toBe(true);
    expect(groups(userId)).toEqual([groupOf(home, k.plain)]);
    expect(await db.user.count({ where: { email: email('existing') } })).toBe(1);
    expect(await row(home, userId)).toMatchObject({
      provisioningStatus: 'confirmed',
      invitationStatus: 'accepted',
    });

    await expect(ids.invitations.accept(userId, pending!.id)).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      members.addExisting(people.owner!, home, {
        email: email('existing'),
        roleId: role[k.plain]!,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('refuses an unknown address, a duplicate invitation and an immediate resend', async () => {
    await expect(
      members.addExisting(people.owner!, home, { email: email('nobody'), roleId: role[k.plain]! }),
    ).rejects.toMatchObject({ status: 404 });

    const userId = await account('twice');
    const dto = { email: email('twice'), roleId: role[k.plain]! };
    await members.addExisting(people.owner!, home, dto);
    await expect(members.addExisting(people.owner!, home, dto)).rejects.toMatchObject({
      status: 409,
    });
    await expect(members.resendInvitation(people.owner!, home, userId)).rejects.toMatchObject({
      status: 429,
    });
  });

  it('two simultaneous invitations of one person create one membership', async () => {
    const userId = await account('race');
    const dto = { email: email('race'), roleId: role[k.plain]! };
    const results = await Promise.allSettled([
      members.addExisting(people.owner!, home, dto),
      members.addExisting(people.administrator!, home, dto),
    ]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const count = home.academyId
      ? await db.academyMember.count({ where: { userId, ...home } })
      : await db.corporateEmployee.count({ where: { userId, ...home } });
    expect(count).toBe(1);
  });

  it('a link works only for the invited person, and a resend replaces it; only a hash is stored', async () => {
    const userId = await account('linked');
    await members.addExisting(people.owner!, home, {
      email: email('linked'),
      roleId: role[k.plain]!,
    });
    const first = lastTokenFor(email('linked'));
    const stored = await row(home, userId);
    expect(stored.invitationTokenHash).not.toBe(first);

    const outsider = await account('outsider');
    await expect(ids.invitations.findByToken(outsider, first)).rejects.toMatchObject({
      status: 403,
    });
    await expect(ids.invitations.accept(outsider, stored.id)).rejects.toMatchObject({
      status: 404,
    });
    expect(await ids.invitations.findByToken(userId, first)).toMatchObject({ id: stored.id });

    await db.$executeRawUnsafe(
      `UPDATE ${home.academyId ? 'academy_members' : 'corporate_employees'} SET invitation_sent_at = now() - interval '2 minutes' WHERE id = '${stored.id}'`,
    );
    const again = await members.resendInvitation(people.administrator!, home, userId);
    expect(again.sendCount).toBe(2);
    await expect(ids.invitations.findByToken(userId, first)).rejects.toMatchObject({ status: 404 });
    const second = lastTokenFor(email('linked'));
    expect(await ids.invitations.findByToken(userId, second)).toMatchObject({ id: stored.id });

    const log = await db.auditLog.findMany({ where: { targetId: userId } });
    expect(JSON.stringify(log)).not.toContain(first);
    expect(JSON.stringify(log)).not.toContain(second);
    expect(JSON.stringify(log)).not.toContain(stored.invitationTokenHash as string);
  });

  it('refuses an expired invitation, lists it as expired, and a resend renews it', async () => {
    const userId = await account('late');
    await members.addExisting(people.owner!, home, {
      email: email('late'),
      roleId: role[k.plain]!,
    });
    const token = lastTokenFor(email('late'));
    const { id } = await row(home, userId);
    await db.$executeRawUnsafe(
      `UPDATE ${home.academyId ? 'academy_members' : 'corporate_employees'} SET invitation_expires_at = now() - interval '1 hour', invitation_sent_at = now() - interval '8 days' WHERE id = '${id}'`,
    );
    const states = async (status: 'expired' | 'pending') =>
      (await members.invitations(people.owner!, home, { ...page, status })).data.map(
        (invitation) => invitation.userId,
      );
    expect(await states('expired')).toContain(userId);
    expect(await states('pending')).not.toContain(userId);
    await expect(ids.invitations.findByToken(userId, token)).rejects.toMatchObject({ status: 410 });
    await expect(ids.invitations.accept(userId, id)).rejects.toMatchObject({ status: 410 });
    await expect(ids.invitations.accept(userId, id)).rejects.toMatchObject({ status: 410 });
    expect(await allowed(userId, home)).toBe(false);

    await members.resendInvitation(people.owner!, home, userId);
    await ids.invitations.accept(userId, id);
    expect(await allowed(userId, home)).toBe(true);
  });

  it('refuses a revoked invitation, and the person can be invited again', async () => {
    const userId = await account('revoked');
    const dto = { email: email('revoked'), roleId: role[k.plain]! };
    await members.addExisting(people.owner!, home, dto);
    const token = lastTokenFor(email('revoked'));
    const { id } = await row(home, userId);
    await members.revokeInvitation(people.owner!, home, userId, 'Sent by mistake');
    await expect(ids.invitations.findByToken(userId, token)).rejects.toMatchObject({ status: 409 });
    await expect(ids.invitations.accept(userId, id)).rejects.toMatchObject({ status: 404 });
    expect(await allowed(userId, home)).toBe(false);
    await expect(members.revokeInvitation(people.owner!, home, userId)).rejects.toMatchObject({
      status: 409,
    });

    await members.addExisting(people.owner!, home, dto);
    expect((await row(home, userId)).id).toBe(id);
  });

  it('keeps the invitation when the mail server refuses the email, and says so', async () => {
    const userId = await account('unmailed');
    mailRefused = true;
    const invitation = await members.addExisting(people.owner!, home, {
      email: email('unmailed'),
      roleId: role[k.plain]!,
    });
    expect(invitation).toMatchObject({ status: 'pending', sentAt: null, sendCount: 0 });
    mailRefused = false;
    expect(await members.resendInvitation(people.owner!, home, userId)).toMatchObject({
      sendCount: 1,
    });
  });

  it('an invitation dies with the authority of whoever made it', async () => {
    const inviter = await member(k.administrator);
    const userId = await account('orphaned');
    await members.addExisting(inviter, home, { email: email('orphaned'), roleId: role[k.plain]! });
    await members.setStatus(people.owner!, home, inviter, 'suspend', 'Left the team');
    const { id } = await row(home, userId);
    await expect(ids.invitations.accept(userId, id)).rejects.toMatchObject({ status: 409 });
    expect(await allowed(userId, home)).toBe(false);
  });

  // ---- Hierarchy and isolation -------------------------------------------

  it('enforces the role hierarchy', async () => {
    const invite = (actor: string, roleName: string, name: string) =>
      members.invitePerson(actor, home, { email: email(name), roleId: role[roleName]! });
    await expect(invite(people.limited!, k.limitedMayNotGrant, 'h1')).rejects.toMatchObject({
      status: 403,
    });
    await expect(invite(people.limited!, k.owner, 'h1')).rejects.toMatchObject({ status: 403 });
    await expect(invite(people.owner!, k.owner, 'h1')).rejects.toMatchObject({ status: 403 });
    // Refused before an account was created.
    expect(await db.user.count({ where: { email: email('h1') } })).toBe(0);
    await expect(invite(people.limited!, k.limitedMayGrant, 'h2')).resolves.toBeTruthy();

    const platformRole = await systemRoleId(db, 'platform', 'Platform Support');
    await expect(
      members.invitePerson(people.owner!, home, { email: email('h3'), roleId: platformRole }),
    ).rejects.toMatchObject({ status: 400 });

    const target = await member();
    for (const roleId of [platformRole, role[k.owner]!]) {
      await expect(members.changeRole(people.owner!, home, target, roleId)).rejects.toMatchObject({
        status: roleId === platformRole ? 400 : 403,
      });
    }
    // No self-service, and nobody touches a superior.
    await expect(
      members.changeRole(people.administrator!, home, people.administrator!, role[k.plain]!),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      members.setStatus(people.administrator!, home, people.owner!, 'suspend', 'Take over'),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      members.remove(people.limited!, home, people.administrator!, 'Take over'),
    ).rejects.toMatchObject({ status: 403 });
    expect(await actions(people.owner!)).toContain('member.suspend.refused');
  });

  it('the last active Owner cannot be suspended or removed, even by a co-Owner who is suspended meanwhile', async () => {
    const second = await member(k.owner);
    await members.setStatus(people.owner!, home, second, 'suspend', 'On leave');
    await expect(
      members.setStatus(second, home, people.owner!, 'suspend', 'Revenge'),
    ).rejects.toMatchObject({ status: 403 });
    await members.remove(people.owner!, home, second, 'Left the organization');
  });

  it('keeps organizations apart', async () => {
    const target = await member();
    const outsider = people.awayowner!;
    for (const attempt of [
      () => members.setStatus(outsider, home, target, 'suspend', 'Not mine'),
      () => members.changeRole(outsider, home, target, role[k.other]!),
      () => members.remove(outsider, home, target, 'Not mine'),
      () =>
        members.addExisting(outsider, home, { email: email('awayowner'), roleId: role[k.plain]! }),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ status: 403 });
    }
    // Asked for through one's own organization, the person does not exist.
    await expect(members.get(outsider, away, target)).rejects.toMatchObject({ status: 404 });
    await expect(members.history(outsider, away, target, page)).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      members.setStatus(outsider, away, target, 'suspend', 'Not mine'),
    ).rejects.toMatchObject({ status: 404 });
    const listed = await members.list(outsider, away, { ...page });
    expect(listed.data.map(({ userId }) => userId)).toEqual([outsider]);
  });

  it('lookup says only whether someone can be added', async () => {
    const target = await member();
    const { email: address } = await db.user.findUniqueOrThrow({ where: { id: target } });
    expect(await members.lookup(people.owner!, home, address)).toMatchObject({ state: 'member' });
    // Membership elsewhere is nobody's business here.
    const elsewhere = await members.lookup(people.awayowner!, away, address);
    expect(Object.keys(elsewhere).sort()).toEqual(['name', 'state']);
    expect(elsewhere.state).toBe('available');
    expect(await members.lookup(people.owner!, home, email('nobody'))).toEqual({
      state: 'not_found',
      name: null,
    });
  });

  // ---- Lifecycle ---------------------------------------------------------

  it('suspend, reactivate, deactivate and remove act on one organization only, at once', async () => {
    const userId = await member();
    await seat(away, userId, k.other);
    const steps = [
      ['suspend', 'suspended', false],
      ['reactivate', 'active', true],
      ['deactivate', 'deactivated', false],
      ['reactivate', 'active', true],
    ] as const;
    for (const [action, status, access] of steps) {
      const { member: view, identityProvider } = await members.setStatus(
        people.owner!,
        home,
        userId,
        action,
        'Because of a test',
      );
      expect(view).toMatchObject({ status, roles: [{ name: k.plain }] });
      expect(identityProvider).toBe('confirmed');
      expect(await allowed(userId, home)).toBe(access);
      expect(groups(userId).includes(groupOf(home, k.plain))).toBe(access);
      expect(await allowed(userId, away)).toBe(true);
    }
    await expect(
      members.setStatus(people.owner!, home, userId, 'reactivate'),
    ).rejects.toMatchObject({ status: 409 });

    const removed = await members.remove(people.owner!, home, userId, 'Contract ended');
    expect(removed.member).toMatchObject({ status: 'removed', roles: [] });
    expect(groups(userId)).toEqual([groupOf(away, k.other)]);
    expect(await allowed(userId, away)).toBe(true);
    expect(await db.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({
      status: 'active',
      deletedAt: null,
    });

    const { data: items } = await members.history(people.owner!, home, userId, page);
    expect(items[0]).toMatchObject({
      action: 'member.remove',
      actor: 'owner',
      reason: 'Contract ended',
      previous: { status: 'active', roles: [k.plain] },
    });
    expect(items.map(({ action }) => action)).toEqual(
      expect.arrayContaining(['member.suspend', 'member.deactivate', 'member.reactivate']),
    );

    // Back in through a new invitation, on the same membership row.
    const address = (await db.user.findUniqueOrThrow({ where: { id: userId } })).email;
    await members.addExisting(people.owner!, home, { email: address, roleId: role[k.other]! });
    expect(await allowed(userId, home)).toBe(false);
    const [invitation] = await ids.invitations.listOwn(userId);
    await ids.invitations.accept(userId, invitation!.id);
    expect(groups(userId).sort()).toEqual([groupOf(home, k.other), groupOf(away, k.other)].sort());
  });

  it('changing a role replaces the group', async () => {
    const userId = await member();
    const { member: view } = await members.changeRole(
      people.owner!,
      home,
      userId,
      role[k.other]!,
      'New duties',
    );
    expect(view.roles.map(({ name }) => name)).toEqual([k.other]);
    expect(groups(userId)).toEqual([groupOf(home, k.other)]);
    const { data: items } = await members.history(people.owner!, home, userId, page);
    expect(items[0]).toMatchObject({
      action: 'member.role.change',
      previous: { roles: [k.plain] },
      next: { roles: [k.other] },
    });
  });

  it('lists, searches and filters', async () => {
    const userId = await member(k.other);
    const { email: address } = await db.user.findUniqueOrThrow({ where: { id: userId } });
    const found = await members.list(people.owner!, home, { ...page, search: address });
    expect(found.data).toHaveLength(1);
    expect(found.data[0]).toMatchObject({ userId, manageable: true, status: 'active' });
    const byRole = await members.list(people.owner!, home, { ...page, roleId: role[k.owner]! });
    expect(byRole.data.every(({ roles }) => roles.some(({ name }) => name === k.owner))).toBe(true);
    const removed = await members.list(people.owner!, home, { ...page, status: 'removed' });
    expect(removed.data.every(({ status }) => status === 'removed')).toBe(true);
    const small = await members.list(people.owner!, home, { page: 1, pageSize: 1 });
    expect(small.data).toHaveLength(1);

    const catalogue = await members.roles(people.limited!, home);
    const grantable = catalogue.roles.filter(({ grantable: may }) => may).map(({ name }) => name);
    expect(grantable).toContain(k.limitedMayGrant);
    expect(grantable).not.toContain(k.limitedMayNotGrant);
    expect(grantable).not.toContain(k.owner);
  });

  // ---- Keycloak failures -------------------------------------------------

  it('an unconfirmed grant gives no access; the worker retries until it is confirmed', async () => {
    const userId = await account('outage');
    await members.addExisting(people.owner!, home, {
      email: email('outage'),
      roleId: role[k.plain]!,
    });
    const { id } = await row(home, userId);
    ids.keycloak.failingWrites = true;
    await ids.invitations.accept(userId, id);
    expect(await row(home, userId)).toMatchObject({
      invitationStatus: 'accepted',
      provisioningStatus: 'pending',
      provisioningAttempts: 1,
    });
    expect(await allowed(userId, home)).toBe(false);
    const { member: stuck, identityProvider } = await members.retryProvisioning(
      people.owner!,
      home,
      userId,
    );
    expect(identityProvider).toBe('pending');
    expect(stuck.provisioning).toEqual({ status: 'pending', failedAttempts: 2 });

    ids.keycloak.failingWrites = false;
    await ids.sync.reconcileMemberships(new Date(Date.now() + 120_000));
    expect((await row(home, userId)).provisioningStatus).toBe('confirmed');
    expect(await allowed(userId, home)).toBe(true);
    // Idempotent.
    await members.retryProvisioning(people.owner!, home, userId);
    expect(groups(userId)).toEqual([groupOf(home, k.plain)]);
  });

  it('a suspension during an outage denies access at once and the group follows later', async () => {
    const userId = await member();
    ids.keycloak.failingWrites = true;
    const { identityProvider } = await members.setStatus(
      people.owner!,
      home,
      userId,
      'suspend',
      'Security incident',
    );
    expect(identityProvider).toBe('pending');
    expect(groups(userId)).toContain(groupOf(home, k.plain));
    expect(await allowed(userId, home)).toBe(false);
    ids.keycloak.failingWrites = false;
    await ids.sync.reconcileMemberships(new Date(Date.now() + 120_000));
    expect(groups(userId)).toEqual([]);
  });

  // ---- Ownership ---------------------------------------------------------

  it('ownership: only an Owner asks, only the new Owner answers, and nothing changes before that', async () => {
    const heir = await member(k.administrator);
    await expect(transfers.start(people.administrator!, home, heir)).rejects.toMatchObject({
      status: 403,
    });
    await expect(transfers.start(people.owner!, home, people.owner!)).rejects.toMatchObject({
      status: 400,
    });
    await expect(transfers.start(people.owner!, home, people.awayowner!)).rejects.toMatchObject({
      status: 400,
    });
    await db.user.update({ where: { id: heir }, data: { emailVerifiedAt: null } });
    await expect(transfers.start(people.owner!, home, heir)).rejects.toMatchObject({ status: 400 });
    await db.user.update({ where: { id: heir }, data: { emailVerifiedAt: new Date() } });

    const request = await transfers.start(people.owner!, home, heir, 'Retiring');
    expect(request).toMatchObject({ status: 'pending', to: { id: heir } });
    expect(sent.at(-1)!.subject).toContain('Owner');
    expect(groups(heir)).toEqual([groupOf(home, k.administrator)]);
    await expect(transfers.start(people.owner!, home, heir)).rejects.toMatchObject({ status: 409 });
    await expect(transfers.accept(people.administrator!, request.id)).rejects.toMatchObject({
      status: 404,
    });

    await transfers.reject(heir, request.id);
    await expect(transfers.accept(heir, request.id)).rejects.toMatchObject({ status: 409 });
    expect(await transfers.current(home)).toBeNull();

    const second = await transfers.start(people.owner!, home, heir);
    await expect(transfers.cancel(people.administrator!, home, second.id)).rejects.toMatchObject({
      status: 403,
    });
    await transfers.cancel(people.owner!, home, second.id);
    await expect(transfers.accept(heir, second.id)).rejects.toMatchObject({ status: 409 });

    const late = await transfers.start(people.owner!, home, heir);
    await db.ownershipTransfer.update({
      where: { id: late.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(transfers.accept(heir, late.id)).rejects.toMatchObject({ status: 410 });
  });

  it('ownership: a Keycloak failure changes nothing, a retry completes it, and it completes once', async () => {
    const heir = await member(k.administrator);
    const request = await transfers.start(people.owner!, home, heir, 'Handing over');

    ids.keycloak.failingWrites = true;
    await expect(transfers.accept(heir, request.id)).rejects.toThrow();
    expect(
      await db.ownershipTransfer.findUniqueOrThrow({ where: { id: request.id } }),
    ).toMatchObject({ status: 'pending', attempts: 1, lastError: 'provisioning' });
    const ownerOf = async (userId: string) =>
      (await db.userRole.count({ where: { userId, roleId: role[k.owner]!, ...home } })) === 1;
    expect([await ownerOf(people.owner!), await ownerOf(heir)]).toEqual([true, false]);

    ids.keycloak.failingWrites = false;
    const results = await Promise.allSettled([
      transfers.accept(heir, request.id),
      transfers.accept(heir, request.id),
    ]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect([await ownerOf(people.owner!), await ownerOf(heir)]).toEqual([false, true]);
    expect(groups(heir)).toContain(groupOf(home, k.owner));
    expect(groups(people.owner!)).toEqual([groupOf(home, k.formerOwner)]);
    expect(await allowed(people.owner!, home)).toBe(true);
    expect(await actions(heir)).toEqual(
      expect.arrayContaining([
        'ownership.request',
        'ownership.accept.failed',
        'ownership.transfer',
      ]),
    );

    // Hand it back, so the other cases keep their Owner whatever the order.
    const back = await transfers.start(heir, home, people.owner!);
    await transfers.accept(people.owner!, back.id);
    expect(await ownerOf(people.owner!)).toBe(true);
  });

  // ---- Real email --------------------------------------------------------

  it.skipIf(!process.env.SMTP_HOST)(
    'sends the invitation through the real mail server',
    async () => {
      const smtp = {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT),
        user: process.env.SMTP_USER || undefined,
        password: process.env.SMTP_PASSWORD || undefined,
        from: process.env.SMTP_FROM,
      };
      const real = new OrganizationMailer(
        new ConfigService({ app: { corsOrigin: 'http://web.test' } }),
        new EmailNotificationProvider({ get: () => smtp } as never),
      );
      const delivered = await real.invitation(
        { id: people.owner!, email: email('mailpit') },
        {
          organization: `${tag} ${idOf(home)}`,
          role: k.plain,
          invitedBy: 'owner',
          expiresAt: new Date(),
          token: 'not-a-real-token',
        },
      );
      expect(delivered).toBe(true);
    },
  );
});
