import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuthorizationContext } from '../../src/auth/authorization-context';
import { KeycloakAuthorizationService } from '../../src/auth/keycloak-authorization.service';
import { PermissionResolutionService } from '../../src/auth/permission-resolution.service';
import type { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';

const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

/**
 * The membership and organization checks behind the shadow comparison, through the real RLS-bound connection and the real tables.
 */
describe.skipIf(!canRun)(
  'Keycloak authorization rule (integration — requires a live database)',
  () => {
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const appUser = new PrismaClient({
      datasources: { db: { url: process.env.APP_DATABASE_URL } },
    });
    const service = new KeycloakAuthorizationService(
      new PermissionResolutionService(),
      new TenantContextService(appUser as unknown as TenantPrismaService),
    );
    const prefix = 'kc-authz-test';
    const academyId = `${prefix}-academy`;
    const otherAcademyId = `${prefix}-academy-other`;
    const corporateId = `${prefix}-corporate`;
    const userId = `${prefix}-user`;

    const claims = (parts: Partial<AuthorizationContext> = {}): AuthorizationContext => ({
      subject: userId,
      platformRoles: new Set(),
      isCandidate: false,
      academies: new Map([
        [academyId, new Set(['Academy Owner'])],
        [otherAcademyId, new Set(['Academy Owner'])],
      ]),
      corporates: new Map([[corporateId, new Set(['HR'])]]),
      issues: [],
      ...parts,
    });
    const inAcademy = (context = claims(), permission = 'team.manage') =>
      service.decide(context, userId, permission, { academyId });
    const inCorporate = () => service.decide(claims(), userId, 'corp.emp.manage', { corporateId });

    async function cleanUp() {
      await admin.userRole.deleteMany({ where: { userId } });
      await admin.academyMember.deleteMany({ where: { userId } });
      await admin.corporateEmployee.deleteMany({ where: { userId } });
      await admin.user.deleteMany({ where: { id: userId } });
      await admin.academy.deleteMany({ where: { id: { in: [academyId, otherAcademyId] } } });
      await admin.corporateAccount.deleteMany({ where: { id: corporateId } });
    }

    beforeAll(async () => {
      await cleanUp();
      await admin.user.create({ data: { id: userId, email: `${prefix}@example.com` } });
      await admin.academy.create({ data: { id: academyId, name: prefix } });
      await admin.academy.create({ data: { id: otherAcademyId, name: `${prefix} other` } });
      await admin.corporateAccount.create({
        data: { id: corporateId, code: prefix, legalName: prefix },
      });
      await admin.academyMember.create({ data: { userId, academyId } });
      await admin.corporateEmployee.create({ data: { userId, corporateId } });
    });

    afterAll(async () => {
      await cleanUp();
      await admin.$disconnect();
      await appUser.$disconnect();
    });

    it('allows an active member with the Keycloak role, though no user_roles row exists', async () => {
      expect(await inAcademy()).toEqual({ allowed: true, reason: 'granted', httpStatus: 200 });
      expect(await inCorporate()).toEqual({ allowed: true, reason: 'granted', httpStatus: 200 });
    });

    it('refuses a Keycloak role in an academy the user does not belong to', async () => {
      const decision = await service.decide(claims(), userId, 'team.manage', {
        academyId: otherAcademyId,
      });
      expect(decision).toMatchObject({ reason: 'membership_missing', httpStatus: 404 });
    });

    it('refuses when only the database grants the role', async () => {
      const owner = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Owner', type: 'system' },
      });
      await admin.userRole.create({ data: { userId, roleId: owner.id, academyId } });
      const decision = await inAcademy(claims({ academies: new Map() }));
      expect(decision).toMatchObject({ allowed: false, reason: 'role_missing' });
    });

    it.each(['inactive', 'removed'] as const)('refuses an academy member: %s', async (status) => {
      const key = {
        userId_academyId_memberKind: { userId, academyId, memberKind: 'staff' as const },
      };
      await admin.academyMember.update({ where: key, data: { status } });
      expect(await inAcademy()).toMatchObject({ reason: 'membership_inactive', httpStatus: 404 });
      await admin.academyMember.update({ where: key, data: { status: 'active' } });
    });

    it('does not treat a candidate roster entry as staff membership', async () => {
      const entry = { userId, academyId };
      await admin.academyMember.updateMany({ where: entry, data: { memberKind: 'candidate' } });
      expect(await inAcademy()).toMatchObject({ reason: 'membership_missing' });
      await admin.academyMember.updateMany({ where: entry, data: { memberKind: 'staff' } });
    });

    it.each(['invited', 'suspended', 'inactive', 'terminated'] as const)(
      'refuses a corporate employee: %s',
      async (status) => {
        const key = { corporateId_userId: { corporateId, userId } };
        await admin.corporateEmployee.update({ where: key, data: { status } });
        expect(await inCorporate()).toMatchObject({ reason: 'membership_inactive' });
        await admin.corporateEmployee.update({ where: key, data: { status: 'active' } });
      },
    );

    it('refuses a suspended organization with 403', async () => {
      await admin.academy.update({ where: { id: academyId }, data: { status: 'suspended' } });
      expect(await inAcademy()).toMatchObject({
        reason: 'organization_unavailable',
        httpStatus: 403,
      });
      await admin.academy.update({ where: { id: academyId }, data: { status: 'active' } });
    });
  },
);
