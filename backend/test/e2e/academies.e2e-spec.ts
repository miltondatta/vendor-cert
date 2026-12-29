import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { Logger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { JWKS_RESOLVER, LocalJwksResolver } from '../../src/auth/jwks-resolver';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor';
import { createTestKeySet, signTestToken } from '../support/test-jwt';

const canRun = Boolean(
  process.env.APP_DATABASE_URL &&
  process.env.APP_ADMIN_DATABASE_URL &&
  process.env.KEYCLOAK_URL &&
  process.env.KEYCLOAK_REALM,
);

/**
 * Milestone 05 e2e: the Academy Management / Academy Workspace HTTP
 * surface, through the real four-layer guard chain (same approach as
 * test/e2e/platform-admin.e2e-spec.ts). Covers: the approval→bootstrap-
 * owner→self-activate path (the gap found and fixed in
 * `AcademiesAdminService.decide`), profile/workspace/settings/roles/
 * audit reads, membership add/invite/remove, the self-escalation and
 * Academy-Owner-transfer-control checks added to `RoleAssignmentService`,
 * and cross-academy isolation (TenantGuard 404s a non-member).
 */
describe.skipIf(!canRun)(
  'Academy Management and Workspace (e2e — requires live PostgreSQL/Redis and a configured issuer)',
  () => {
    let app: INestApplication;
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    // notification_events has no DELETE grant for app_admin (append-only by
    // design, Milestone 13) — fixture cleanup needs the schema-owner
    // connection, same precedent as test/integration/platform-admin-academies.spec.ts.
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const prefix = 'e2e-acad';

    const issuer = `${(process.env.KEYCLOAK_URL as string).replace(/\/+$/, '')}/realms/${process.env.KEYCLOAK_REALM}`;
    const audience = process.env.KEYCLOAK_CLIENT_ID as string;

    let privateKey: Awaited<ReturnType<typeof createTestKeySet>>['privateKey'];

    async function tokenFor(sub: string, email: string): Promise<string> {
      return signTestToken(privateKey, { sub, email, issuer, audience });
    }

    async function authed(email: string, sub: string) {
      const token = await tokenFor(sub, email);
      await request(app.getHttpServer()).get('/api/v1/me').set('Authorization', `Bearer ${token}`);
      return token;
    }

    async function cleanup() {
      // `audit_logs` has no DELETE grant for any role, including
      // app_admin (append-only, by design — AuditService's doc comment) —
      // test rows accumulate rather than being cleaned up, same as every
      // other suite here that writes audit entries.
      await owner.$executeRawUnsafe(
        `DELETE FROM notification_events WHERE recipient_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_settings WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_application_events WHERE application_id IN (SELECT id FROM academy_applications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_applications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%') OR academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    }

    let superAdminToken: string;

    beforeAll(async () => {
      const keySet = await createTestKeySet();
      privateKey = keySet.privateKey;
      await cleanup();

      const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(JWKS_RESOLVER)
        .useValue(new LocalJwksResolver(keySet.jwks))
        .compile();

      app = moduleRef.createNestApplication();
      app.useLogger(app.get(Logger));
      app.setGlobalPrefix('api/v1');
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
      app.useGlobalFilters(new AllExceptionsFilter());
      app.useGlobalInterceptors(new ResponseInterceptor());
      await app.init();

      const superAdminUser = await tokenFor(`${prefix}-super-sub`, `${prefix}-super@example.com`);
      superAdminToken = superAdminUser;
      await request(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${superAdminToken}`);
      const superAdminRecord = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-super@example.com` },
      });
      const superAdminRole = await admin.role.findFirstOrThrow({
        where: { scope: 'platform', name: 'Super Admin' },
      });
      await admin.userRole.create({
        data: { userId: superAdminRecord.id, roleId: superAdminRole.id, status: 'active' },
      });
    });

    afterAll(async () => {
      await app.close();
      await cleanup();
      await admin.$disconnect();
      await owner.$disconnect();
    });

    it('approving an application with an applicantUserId bootstraps that applicant as Academy Owner (closes the lockout gap)', async () => {
      const applicantToken = await authed(
        `${prefix}-applicant@example.com`,
        `${prefix}-applicant-sub`,
      );
      const applicant = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-applicant@example.com` },
      });

      const registerRes = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/academies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: `${prefix}-Academy Bootstrap`, applicantUserId: applicant.id })
        .expect(201);
      const academyId = registerRes.body.data.academy.id;

      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/academies/${academyId}/approve`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({})
        .expect(201);

      const ownerRole = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Owner', academyId: null },
      });
      const ownerAssignment = await admin.userRole.findFirst({
        where: { userId: applicant.id, academyId, roleId: ownerRole.id, status: 'active' },
      });
      expect(ownerAssignment).not.toBeNull();

      const memberRow = await admin.academyMember.findUnique({
        where: {
          userId_academyId_memberKind: { userId: applicant.id, academyId, memberKind: 'staff' },
        },
      });
      expect(memberRow?.status).toBe('active');

      // The newly bootstrapped Owner can now reach their own academy at all
      // (previously nobody could) and self-activate it (brief §12) — still
      // "pending" at this point, approval alone never activates.
      const status = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/onboarding/status`)
        .set('Authorization', `Bearer ${applicantToken}`)
        .expect(200);
      expect(status.body.data.academyStatus).toBe('pending');

      const activated = await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyId}/onboarding/activate`)
        .set('Authorization', `Bearer ${applicantToken}`)
        .send({})
        .expect(201);
      expect(activated.body.data.status).toBe('active');

      // A suspended academy blocks every ordinary member route outright
      // (TenantGuard, Milestone 04 §9) — including this self-service
      // activate endpoint, so a suspended academy can never be
      // self-un-suspended via this path at all. onboarding.service.ts's
      // own narrower precondition is defense-in-depth for the same rule.
      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/academies/${academyId}/suspend`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ reason: 'test' })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyId}/onboarding/activate`)
        .set('Authorization', `Bearer ${applicantToken}`)
        .send({})
        .expect(403);
    });

    describe('established academy', () => {
      let academyId: string;
      let ownerToken: string;
      let ownerId: string;
      let managerToken: string;
      let managerId: string;
      let staffUserId: string;

      beforeAll(async () => {
        const registerRes = await request(app.getHttpServer())
          .post('/api/v1/platform-admin/academies')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ name: `${prefix}-Academy Main` })
          .expect(201);
        academyId = registerRes.body.data.academy.id;
        await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/academies/${academyId}/approve`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({})
          .expect(201);
        await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/academies/${academyId}/activate`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({})
          .expect(201);

        ownerToken = await authed(`${prefix}-owner@example.com`, `${prefix}-owner-sub`);
        const owner = await admin.user.findUniqueOrThrow({
          where: { email: `${prefix}-owner@example.com` },
        });
        ownerId = owner.id;
        const ownerRole = await admin.role.findFirstOrThrow({
          where: { scope: 'academy', name: 'Academy Owner', academyId: null },
        });
        await admin.academyMember.create({
          data: { userId: ownerId, academyId, status: 'active' },
        });
        await admin.userRole.create({
          data: { userId: ownerId, roleId: ownerRole.id, academyId, status: 'active' },
        });

        managerToken = await authed(`${prefix}-manager@example.com`, `${prefix}-manager-sub`);
        const manager = await admin.user.findUniqueOrThrow({
          where: { email: `${prefix}-manager@example.com` },
        });
        managerId = manager.id;
        const managerRole = await admin.role.findFirstOrThrow({
          where: { scope: 'academy', name: 'Academy Manager', academyId: null },
        });
        await admin.academyMember.create({
          data: { userId: managerId, academyId, status: 'active' },
        });
        await admin.userRole.create({
          data: { userId: managerId, roleId: managerRole.id, academyId, status: 'active' },
        });

        const staffUser = await admin.user.create({
          data: { email: `${prefix}-staff@example.com` },
        });
        staffUserId = staffUser.id;
      });

      it('profile: owner can read and update; completion reflects filled fields', async () => {
        const before = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/profile/completion`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);
        expect(before.body.data.missingFields.length).toBeGreaterThan(0);

        const updated = await request(app.getHttpServer())
          .patch(`/api/v1/academies/${academyId}/profile`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ description: 'A great academy', contactEmail: `${prefix}-contact@example.com` })
          .expect(200);
        expect(updated.body.data.description).toBe('A great academy');

        // Academy Manager holds org.view but not org.settings — read ok, write forbidden.
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/profile`)
          .set('Authorization', `Bearer ${managerToken}`)
          .expect(200);
        await request(app.getHttpServer())
          .patch(`/api/v1/academies/${academyId}/profile`)
          .set('Authorization', `Bearer ${managerToken}`)
          .send({ description: 'should fail' })
          .expect(403);
      });

      it('Milestone 15 Part C: Academy Manager lacks webhook.manage — same PermissionGuard, confirmed for the newest academy-scope permission', async () => {
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/webhook-subscriptions`)
          .set('Authorization', `Bearer ${managerToken}`)
          .expect(403);
      });

      it('settings: lazily created with defaults, then updatable', async () => {
        const got = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/settings`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);
        expect(got.body.data.timezone).toBe('UTC');

        const updated = await request(app.getHttpServer())
          .patch(`/api/v1/academies/${academyId}/settings`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ timezone: 'Asia/Kolkata', preferences: { brandColor: '#112233' } })
          .expect(200);
        expect(updated.body.data.timezone).toBe('Asia/Kolkata');
        expect(updated.body.data.preferences.brandColor).toBe('#112233');
      });

      it('workspace summary/stats report real counts, and explicit unavailable states for unimplemented features', async () => {
        const summary = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/workspace/summary`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);
        expect(summary.body.data.membership.active).toBeGreaterThanOrEqual(2);

        const stats = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/workspace/stats`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);
        expect(stats.body.data.examinations).toEqual({
          available: false,
          reason: 'Examination engine is not implemented yet.',
        });
      });

      it('roles catalogue is readable; permissions list resolves for a known role', async () => {
        const list = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/roles`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);
        const ownerRoleEntry = list.body.data.find(
          (r: { name: string }) => r.name === 'Academy Owner',
        );
        expect(ownerRoleEntry).toBeDefined();

        const perms = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/roles/${ownerRoleEntry.id}/permissions`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);
        expect(perms.body.data.permissions.length).toBeGreaterThan(0);
      });

      it('membership: owner adds an existing user, invites a new one, lists staff, then removes a member without deleting the global user', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyId}/members`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ userId: staffUserId, title: 'Support' })
          .expect(201);

        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyId}/members/invitations`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ email: `${prefix}-newhire@example.com` })
          .expect(201);

        const staffList = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/staff`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);
        expect(
          staffList.body.data.data.some((m: { userId: string }) => m.userId === staffUserId),
        ).toBe(true);

        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyId}/members/${staffUserId}/remove`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ reason: 'role change' })
          .expect(201);

        const stillGlobal = await admin.user.findUnique({ where: { id: staffUserId } });
        expect(stillGlobal).not.toBeNull();

        const memberRow = await admin.academyMember.findUniqueOrThrow({
          where: {
            userId_academyId_memberKind: { userId: staffUserId, academyId, memberKind: 'staff' },
          },
        });
        expect(memberRow.status).toBe('removed');
      });

      it('audit log lists academy.* actions scoped to this academy', async () => {
        const logs = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/audit-logs`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);
        expect(logs.body.data.data.length).toBeGreaterThan(0);
        expect(
          logs.body.data.data.every((l: { academyId: string }) => l.academyId === academyId),
        ).toBe(true);
      });

      it('RBAC: a Manager cannot assign Academy Owner to themselves (self-escalation) or to someone else (not already Owner)', async () => {
        const ownerRole = await admin.role.findFirstOrThrow({
          where: { scope: 'academy', name: 'Academy Owner', academyId: null },
        });

        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyId}/members/${managerId}/roles`)
          .set('Authorization', `Bearer ${managerToken}`)
          .send({ roleId: ownerRole.id })
          .expect(403);

        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyId}/members/${staffUserId}/roles`)
          .set('Authorization', `Bearer ${managerToken}`)
          .send({ roleId: ownerRole.id })
          .expect(403);
      });

      it('ownership transfer: refused for a non-Owner, a non-member and oneself; an added user is no member until they accept', async () => {
        const transfer = (token: string, newOwnerUserId: string) =>
          request(app.getHttpServer())
            .post(`/api/v1/academies/${academyId}/team/ownership/transfer`)
            .set('Authorization', `Bearer ${token}`)
            .send({ newOwnerUserId });
        const inviteeToken = await authed(`${prefix}-invited@example.com`, `${prefix}-invited-sub`);
        const invitee = await admin.user.update({
          where: { email: `${prefix}-invited@example.com` },
          data: { emailVerifiedAt: new Date() },
        });
        await transfer(managerToken, ownerId).expect(403);
        await transfer(managerToken, managerId).expect(400);
        await transfer(ownerToken, ownerId).expect(400);
        await transfer(ownerToken, invitee.id).expect(400);

        const reviewer = await admin.role.findFirstOrThrow({
          where: { scope: 'academy', name: 'Reviewer', academyId: null },
        });
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyId}/members`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ userId: invitee.id, roleId: reviewer.id })
          .expect(201);
        const asInvitee = (method: 'get' | 'post', path: string) =>
          request(app.getHttpServer())
            [method](`/api/v1/${path}`)
            .set('Authorization', `Bearer ${inviteeToken}`);
        await asInvitee('get', `academies/${academyId}/profile`).expect(404);
        await transfer(ownerToken, invitee.id).expect(400);

        const { body } = await asInvitee('get', 'me/invitations').expect(200);
        expect(body.data).toHaveLength(1);
        const invitation = `me/invitations/${body.data[0].id}/accept`;
        await asInvitee('post', invitation).expect(204);
        await asInvitee('post', invitation).expect(409);
        const contexts = await asInvitee('get', 'me/contexts').expect(200);
        expect(contexts.body.data.academies).toEqual([{ academyId, roleNames: ['Reviewer'] }]);
      });

      it('RBAC: the Owner can make someone else a co-Owner', async () => {
        const ownerRole = await admin.role.findFirstOrThrow({
          where: { scope: 'academy', name: 'Academy Owner', academyId: null },
        });

        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyId}/members/${managerId}/roles`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ roleId: ownerRole.id })
          .expect(201);

        const nowOwner = await admin.userRole.findFirst({
          where: { userId: managerId, academyId, roleId: ownerRole.id, status: 'active' },
        });
        expect(nowOwner).not.toBeNull();
      });

      it('RBAC: no platform-scope role is assignable through the academy-scope endpoint', async () => {
        const superAdminRole = await admin.role.findFirstOrThrow({
          where: { scope: 'platform', name: 'Super Admin' },
        });
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyId}/members/${staffUserId}/roles`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ roleId: superAdminRole.id })
          .expect(400);
      });
    });

    describe('cross-academy isolation', () => {
      let academyAId: string;
      let academyBId: string;
      let memberAToken: string;

      beforeAll(async () => {
        for (const label of ['A', 'B'] as const) {
          const res = await request(app.getHttpServer())
            .post('/api/v1/platform-admin/academies')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ name: `${prefix}-Academy Isolation ${label}` })
            .expect(201);
          const id = res.body.data.academy.id;
          await request(app.getHttpServer())
            .post(`/api/v1/platform-admin/academies/${id}/approve`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({})
            .expect(201);
          await request(app.getHttpServer())
            .post(`/api/v1/platform-admin/academies/${id}/activate`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({})
            .expect(201);
          if (label === 'A') academyAId = id;
          else academyBId = id;
        }

        memberAToken = await authed(`${prefix}-memberA@example.com`, `${prefix}-memberA-sub`);
        const memberA = await admin.user.findUniqueOrThrow({
          where: { email: `${prefix}-memberA@example.com` },
        });
        const ownerRole = await admin.role.findFirstOrThrow({
          where: { scope: 'academy', name: 'Academy Owner', academyId: null },
        });
        await admin.academyMember.create({
          data: { userId: memberA.id, academyId: academyAId, status: 'active' },
        });
        await admin.userRole.create({
          data: {
            userId: memberA.id,
            roleId: ownerRole.id,
            academyId: academyAId,
            status: 'active',
          },
        });
      });

      it('a member of Academy A gets 404 reading Academy B profile/settings/members/audit', async () => {
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyBId}/profile`)
          .set('Authorization', `Bearer ${memberAToken}`)
          .expect(404);
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyBId}/settings`)
          .set('Authorization', `Bearer ${memberAToken}`)
          .expect(404);
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyBId}/members`)
          .set('Authorization', `Bearer ${memberAToken}`)
          .expect(404);
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyBId}/audit-logs`)
          .set('Authorization', `Bearer ${memberAToken}`)
          .expect(404);
      });

      it('own-academy access still works for the same member', async () => {
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyAId}/profile`)
          .set('Authorization', `Bearer ${memberAToken}`)
          .expect(200);
      });
    });
  },
);
