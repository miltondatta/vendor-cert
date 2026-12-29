import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { MembershipService } from '../../src/modules/academies/membership.service';
import { EntitlementsService } from '../../src/modules/subscriptions/entitlements.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { identityServices } from '../support/identity';

const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

/**
 * Milestone 05 §8/§18: membership add/invite/deactivate/reactivate/remove
 * against the real database — proves "no duplicate global users",
 * "membership status is independent of global user status", "removing a
 * membership never deletes the global user", and the revive-on-re-add
 * behavior, all for real, not mocked.
 */
describe.skipIf(!canRun)(
  'Academy membership (integration — requires a live, seeded database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const appUser = new TenantPrismaService(fakeConfig(process.env.APP_DATABASE_URL as string));
    const raw = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const audit = new AuditService(admin);
    const tenantContext = new TenantContextService(appUser);
    const { users, roleAssignment, invitations } = identityServices(admin, tenantContext, audit);
    const entitlements = new EntitlementsService(admin);
    const membership = new MembershipService(
      tenantContext,
      appUser,
      users,
      roleAssignment,
      audit,
      entitlements,
    );

    const prefix = 'mem-it';
    let academyId: string;
    let ownerUserId: string;
    let existingUserId: string;
    let managerRoleId: string;

    beforeAll(async () => {
      await admin.$connect();
      await appUser.$connect();
      await raw.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);

      const academy = await raw.academy.create({
        data: { name: `${prefix}-Academy`, status: 'active' },
      });
      academyId = academy.id;

      const owner = await raw.user.create({ data: { email: `${prefix}-owner@example.com` } });
      ownerUserId = owner.id;
      const ownerRole = await raw.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Owner' },
      });
      await raw.academyMember.create({
        data: { userId: ownerUserId, academyId, status: 'active' },
      });
      await raw.userRole.create({
        data: { userId: ownerUserId, roleId: ownerRole.id, academyId, status: 'active' },
      });

      const existing = await raw.user.create({
        data: { email: `${prefix}-existing@example.com`, emailVerifiedAt: new Date() },
      });
      existingUserId = existing.id;

      const managerRole = await raw.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Manager' },
      });
      managerRoleId = managerRole.id;
    });

    afterAll(async () => {
      await raw.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
      await admin.$disconnect();
      await appUser.$disconnect();
      await raw.$disconnect();
    });

    it('adds an existing global user by email, without creating a second user row', async () => {
      const before = await raw.user.count({ where: { email: `${prefix}-existing@example.com` } });
      expect(before).toBe(1);

      const member = await membership.add(ownerUserId, academyId, {
        email: `${prefix}-existing@example.com`,
        roleId: managerRoleId,
      });
      expect(member.status).toBe('active');
      expect(member.invitationStatus).toBe('invited'); // no silent enrolment
      expect(member.invitationExpiresAt!.getTime()).toBeGreaterThan(Date.now());

      const after = await raw.user.count({ where: { email: `${prefix}-existing@example.com` } });
      expect(after).toBe(1);
    });

    it('rejects adding the same user a second time (no duplicate membership)', async () => {
      await expect(
        membership.add(ownerUserId, academyId, { userId: existingUserId }),
      ).rejects.toThrow(/already a member/i);
    });

    it('invites a brand-new email: creates a pending global user and an "invited" membership', async () => {
      const email = `${prefix}-invitee@example.com`;
      const member = await membership.invite(ownerUserId, academyId, { email });
      expect(member.invitationStatus).toBe('invited');
      expect(member.joinedAt).toBeNull();

      const pendingUser = await raw.user.findUniqueOrThrow({ where: { email } });
      expect(pendingUser.status).toBe('pending');

      // Simulate that invitee's first real sign-in: UsersService's
      // syncFromVerifiedIdentity flips both the global status and the
      // membership's invitationStatus in one real event.
      await users.syncFromVerifiedIdentity({
        sub: `${prefix}-invitee-sub`,
        email,
        emailVerified: true,
        raw: {} as never,
      });

      const accepted = await raw.academyMember.findUniqueOrThrow({
        where: {
          userId_academyId_memberKind: { userId: pendingUser.id, academyId, memberKind: 'staff' },
        },
      });
      expect(accepted.invitationStatus).toBe('accepted');
      expect(accepted.joinedAt).not.toBeNull();
    });

    it('deactivate then reactivate round-trips membership status without touching the global user', async () => {
      const deactivated = await membership.setStatus(
        ownerUserId,
        academyId,
        existingUserId,
        'deactivate',
      );
      expect(deactivated.status).toBe('inactive');

      const globalUser = await raw.user.findUniqueOrThrow({ where: { id: existingUserId } });
      expect(globalUser.status).toBe('active'); // untouched

      const reactivated = await membership.setStatus(
        ownerUserId,
        academyId,
        existingUserId,
        'reactivate',
      );
      expect(reactivated.status).toBe('active');
    });

    it('remove is terminal, revokes roles, but never deletes the global user — and re-adding revives the same row', async () => {
      await membership.remove(ownerUserId, academyId, existingUserId, 'no longer needed');

      const removed = await raw.academyMember.findUniqueOrThrow({
        where: {
          userId_academyId_memberKind: { userId: existingUserId, academyId, memberKind: 'staff' },
        },
      });
      expect(removed.status).toBe('removed');
      expect(removed.deletedAt).not.toBeNull();

      const roles = await raw.userRole.count({
        where: { userId: existingUserId, academyId, status: 'active' },
      });
      expect(roles).toBe(0);

      const stillExists = await raw.user.findUnique({ where: { id: existingUserId } });
      expect(stillExists).not.toBeNull();

      // Revive: the same row comes back as a new invitation, not a second row.
      await expect(invitations.accept(existingUserId, removed.id)).rejects.toThrow(/not found/i);
      const revived = await membership.add(ownerUserId, academyId, { userId: existingUserId });
      expect(revived.id).toBe(removed.id);
      expect(revived.invitationStatus).toBe('invited');
      const rowCount = await raw.academyMember.count({
        where: { userId: existingUserId, academyId },
      });
      expect(rowCount).toBe(1);
    });

    it('deactivating one academy membership does not affect the same user in a second academy', async () => {
      const secondAcademy = await raw.academy.create({
        data: { name: `${prefix}-Academy-2`, status: 'active' },
      });
      await membership.add(ownerUserId, secondAcademy.id, { userId: existingUserId });

      await membership.setStatus(ownerUserId, academyId, existingUserId, 'deactivate');

      const inFirst = await raw.academyMember.findUniqueOrThrow({
        where: {
          userId_academyId_memberKind: { userId: existingUserId, academyId, memberKind: 'staff' },
        },
      });
      const inSecond = await raw.academyMember.findUniqueOrThrow({
        where: {
          userId_academyId_memberKind: {
            userId: existingUserId,
            academyId: secondAcademy.id,
            memberKind: 'staff',
          },
        },
      });
      expect(inFirst.status).toBe('inactive');
      expect(inSecond.status).toBe('active');

      await raw.academyMember.deleteMany({ where: { academyId: secondAcademy.id } });
      await raw.academy.delete({ where: { id: secondAcademy.id } });
    });
  },
);
