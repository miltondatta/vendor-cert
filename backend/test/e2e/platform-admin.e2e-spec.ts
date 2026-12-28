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
 * Milestone 04 e2e: the Platform Administration HTTP surface, through the
 * real four-layer guard chain (same local-JWKS approach as
 * test/e2e/auth-rbac.e2e-spec.ts — see that file and
 * MILESTONE_03_REPORT.md §1.2/§5 for why no real Keycloak login is used).
 * Bulk-import processing itself (the BullMQ worker side) is proven in
 * test/integration/bulk-import.spec.ts by invoking the processor directly;
 * no worker process runs in this e2e suite, so only upload/validate/
 * confirm/errors are exercised here.
 */
describe.skipIf(!canRun)(
  'Platform Administration (e2e — requires live PostgreSQL/Redis and a configured issuer)',
  () => {
    let app: INestApplication;
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    // notification_events has no DELETE grant for app_admin (append-only by
    // design, Milestone 13) — fixture cleanup needs the schema-owner
    // connection, same precedent as test/integration/platform-admin-academies.spec.ts.
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const prefix = 'e2e-pa';

    const issuer = `${(process.env.KEYCLOAK_URL as string).replace(/\/+$/, '')}/realms/${process.env.KEYCLOAK_REALM}`;
    const audience = process.env.KEYCLOAK_CLIENT_ID as string;

    let privateKey: Awaited<ReturnType<typeof createTestKeySet>>['privateKey'];

    async function tokenFor(sub: string, email: string): Promise<string> {
      return signTestToken(privateKey, { sub, email, issuer, audience });
    }

    async function authed(email: string, sub: string) {
      const token = await tokenFor(sub, email);
      // JIT-provisions on first use.
      await request(app.getHttpServer()).get('/api/v1/me').set('Authorization', `Bearer ${token}`);
      return token;
    }

    let superAdminToken: string;
    let candidateToken: string;

    beforeAll(async () => {
      const keySet = await createTestKeySet();
      privateKey = keySet.privateKey;

      await owner.$executeRawUnsafe(
        `DELETE FROM notification_events WHERE recipient_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM bulk_import_rows WHERE job_id IN (SELECT id FROM bulk_import_jobs WHERE actor_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM bulk_import_jobs WHERE actor_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_application_events WHERE application_id IN (SELECT id FROM academy_applications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_applications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM webhook_deliveries WHERE subscription_id IN (SELECT id FROM webhook_subscriptions WHERE created_by_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM webhook_subscriptions WHERE created_by_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%') OR academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);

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

      superAdminToken = await authed(`${prefix}-super@example.com`, `${prefix}-super-sub`);
      candidateToken = await authed(`${prefix}-candidate@example.com`, `${prefix}-candidate-sub`);

      const superAdminRole = await admin.role.findFirstOrThrow({
        where: { scope: 'platform', name: 'Super Admin', academyId: null, corporateId: null },
      });
      const superAdminUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-super@example.com` },
      });
      await admin.userRole.create({
        data: { userId: superAdminUser.id, roleId: superAdminRole.id, status: 'active' },
      });
    });

    afterAll(async () => {
      await owner.$executeRawUnsafe(
        `DELETE FROM notification_events WHERE recipient_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM bulk_import_rows WHERE job_id IN (SELECT id FROM bulk_import_jobs WHERE actor_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM bulk_import_jobs WHERE actor_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_application_events WHERE application_id IN (SELECT id FROM academy_applications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_applications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM webhook_deliveries WHERE subscription_id IN (SELECT id FROM webhook_subscriptions WHERE created_by_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM webhook_subscriptions WHERE created_by_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%') OR academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
      await admin.$disconnect();
      await owner.$disconnect();
      await app.close();
    });

    it('a plain (Candidate-only) user is rejected with 403 on every platform-admin endpoint', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/platform-admin/dashboard/overview')
        .set('Authorization', `Bearer ${candidateToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/platform-admin/users')
        .set('Authorization', `Bearer ${candidateToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/platform-admin/academies')
        .set('Authorization', `Bearer ${candidateToken}`)
        .expect(403);
      // Milestone 15 Parts B/C: the same PermissionGuard enforcement,
      // confirmed for the two newest platform-scope permissions
      // (`analytics.view`, `integration.manage`) — previously untested.
      await request(app.getHttpServer())
        .get('/api/v1/platform-admin/analytics/overview')
        .set('Authorization', `Bearer ${candidateToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/platform-admin/webhook-subscriptions')
        .set('Authorization', `Bearer ${candidateToken}`)
        .expect(403);
    });

    it('Super Admin sees the dashboard overview with real counts', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/platform-admin/dashboard/overview')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      expect(response.body.data.users.total).toBeGreaterThan(0);
      expect(response.body.data.academies).toBeDefined();
    });

    it('full academy lifecycle via HTTP: register → approve → activate → suspend → terminate, cross-tenant throughout', async () => {
      const registerRes = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/academies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: `${prefix}-Academy HTTP` })
        .expect(201);
      const academyId = registerRes.body.data.academy.id;
      expect(registerRes.body.data.academy.status).toBe('pending');

      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/academies/${academyId}/approve`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({})
        .expect(201);

      const afterApprove = await request(app.getHttpServer())
        .get(`/api/v1/platform-admin/academies/${academyId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      expect(afterApprove.body.data.status).toBe('pending');

      const activated = await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/academies/${academyId}/activate`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({})
        .expect(201);
      expect(activated.body.data.status).toBe('active');

      const suspended = await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/academies/${academyId}/suspend`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ reason: 'investigation' })
        .expect(201);
      expect(suspended.body.data.status).toBe('suspended');

      const terminated = await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/academies/${academyId}/terminate`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ reason: 'closed' })
        .expect(201);
      expect(terminated.body.data.status).toBe('terminated');

      const history = await request(app.getHttpServer())
        .get(`/api/v1/platform-admin/academies/${academyId}/history`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      expect(history.body.data.applicationEvents.length).toBeGreaterThan(0);
      expect(history.body.data.auditEntries.length).toBeGreaterThan(0);
    });

    /**
     * Milestone 15 Part D — a cross-module "golden path" journey, entirely
     * over real HTTP/RBAC: a platform integrator registers a webhook
     * subscription (Part C), then the same academy suspend → terminate
     * lifecycle already proven above (Milestone 04) is replayed — proving
     * Part C's webhook dispatch pipeline really observes a pre-existing
     * business event fired by completely different, pre-Milestone-15 code,
     * not just in the unit/integration tests that construct
     * `WebhooksDispatchService` directly. (`approve` is deliberately not
     * exercised here: `decide()`'s own notification/webhook dispatch is
     * gated on `application.applicantUserId`, and the per-owner notification
     * loop in `setAcademyStatus` sends nothing when an academy has no
     * owner — both correct, since there is no one to notify when a
     * Platform Admin registers an academy directly rather than through a
     * real self-service application or a bootstrapped owner, the same path
     * this file's own academy-registration helper uses; the notification
     * pipeline itself is already proven live in
     * test/integration/notifications.spec.ts and this file's own earlier
     * academy-lifecycle test.) No worker process runs in this e2e suite
     * (same precedent as the bulk-import test above), so only enqueue-time
     * state is asserted: a `webhook_deliveries` row per matched event,
     * never whether delivery itself later succeeds.
     */
    it('a platform webhook subscription observes the academy suspend/terminate lifecycle end-to-end over real HTTP', async () => {
      const subRes = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/webhook-subscriptions')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          url: 'http://127.0.0.1:9/journey-hook',
          eventTypes: ['academy.suspended', 'academy.terminated'],
        })
        .expect(201);
      expect(subRes.body.data.secret).toMatch(/^[0-9a-f]{64}$/);
      const subscriptionId = subRes.body.data.id;

      const registerRes = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/academies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: `${prefix}-Academy Journey` })
        .expect(201);
      const academyId = registerRes.body.data.academy.id;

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
      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/academies/${academyId}/suspend`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ reason: 'journey test' })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/academies/${academyId}/terminate`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ reason: 'journey test' })
        .expect(201);

      const deliveriesRes = await request(app.getHttpServer())
        .get(`/api/v1/platform-admin/webhook-subscriptions/${subscriptionId}/deliveries`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      const eventTypes = deliveriesRes.body.data.map((d: { eventType: string }) => d.eventType);
      expect(eventTypes).toContain('academy.suspended');
      expect(eventTypes).toContain('academy.terminated');
      for (const delivery of deliveriesRes.body.data as Array<{ status: string }>) {
        expect(delivery.status).toBe('pending');
      }
    });

    it('a suspended academy blocks its own member from ordinary academy routes (TenantGuard), but never blocks the platform-admin cross-tenant route', async () => {
      const registerRes = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/academies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: `${prefix}-Academy Suspend Check` })
        .expect(201);
      const academyId = registerRes.body.data.academy.id;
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

      const ownerToken = await authed(`${prefix}-owner@example.com`, `${prefix}-owner-sub`);
      const ownerUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-owner@example.com` },
      });
      const ownerRole = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Owner', academyId: null, corporateId: null },
      });
      await admin.academyMember.create({ data: { userId: ownerUser.id, academyId } });
      await admin.userRole.create({
        data: { userId: ownerUser.id, academyId, roleId: ownerRole.id, status: 'active' },
      });

      await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/members/${ownerUser.id}/roles`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/academies/${academyId}/suspend`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ reason: 'policy' })
        .expect(201);

      await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/members/${ownerUser.id}/roles`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(403);

      // The platform-admin route is @AllowCrossTenant() and never checks
      // academy status either — Platform Admin retains visibility
      // regardless (brief §9: "Platform administrators must retain
      // authorized visibility for administration and audit purposes").
      await request(app.getHttpServer())
        .get(`/api/v1/platform-admin/academies/${academyId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
    });

    it('a globally suspended user is rejected at the auth layer on their very next request', async () => {
      const targetToken = await tokenFor(`${prefix}-suspend-sub`, `${prefix}-suspend@example.com`);
      await request(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${targetToken}`)
        .expect(200);

      const targetUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-suspend@example.com` },
      });
      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/users/${targetUser.id}/suspend`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ reason: 'abuse report' })
        .expect(201);

      await request(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${targetToken}`)
        .expect(403);
    });

    it('revoking sessions refuses the token in use, over HTTP', async () => {
      const token = await authed(`${prefix}-revoke@example.com`, `${prefix}-revoke-sub`);
      const me = () =>
        request(app.getHttpServer()).get('/api/v1/me').set('Authorization', `Bearer ${token}`);
      const { body } = await me().expect(200);
      await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/users/${body.data.id}/revoke-sessions`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({})
        .expect(201);
      await me().expect(401);
    });

    it('a Platform Admin cannot suspend, edit, sign out or demote a Super Admin, nor approve an academy', async () => {
      const token = await authed(`${prefix}-pa@example.com`, `${prefix}-pa-sub`);
      const actor = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-pa@example.com` },
      });
      const role = await admin.role.findFirstOrThrow({
        where: { scope: 'platform', name: 'Platform Admin' },
      });
      await admin.userRole.create({ data: { userId: actor.id, roleId: role.id } });
      const target = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-super@example.com` },
        include: { userRoles: { where: { role: { name: 'Super Admin' } } } },
      });
      const call = (method: 'post' | 'patch' | 'delete', path: string, body = {}) =>
        request(app.getHttpServer())
          [method](`/api/v1/${path}`)
          .set('Authorization', `Bearer ${token}`)
          .send(body);

      const user = `platform-admin/users/${target.id}`;
      for (const action of ['suspend', 'deactivate', 'revoke-sessions']) {
        await call('post', `${user}/${action}`, { reason: 'test' }).expect(403);
      }
      await call('patch', user, { firstName: 'Changed' }).expect(403);
      await call('delete', `platform/users/${target.id}/roles/${target.userRoles[0]!.id}`).expect(
        403,
      );
      await call('post', `platform/users/${actor.id}/roles`, {
        roleId: target.userRoles[0]!.roleId,
      }).expect(403);

      const registered = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/academies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: `${prefix}-Academy PA` })
        .expect(201);
      const { id } = registered.body.data.academy;
      await call('post', `platform-admin/academies/${id}/approve`).expect(403);
    });

    describe('Platform users and roles', () => {
      const roles = '/api/v1/platform-admin/platform-roles';
      const as = (token: string, method: 'get' | 'post' | 'delete', path: string, body?: object) =>
        request(app.getHttpServer())
          [method](path)
          .set('Authorization', `Bearer ${token}`)
          .send(body);
      const newUser = (name: string, roleId: string) => ({
        firstName: 'New',
        lastName: 'Person',
        email: `${prefix}-${name}@example.com`,
        roleId,
      });
      const platformRole = (name: string) =>
        admin.role.findFirstOrThrow({ where: { scope: 'platform', name } });
      async function holder(name: string, roleName: string) {
        const token = await authed(`${prefix}-${name}@example.com`, `${prefix}-${name}-sub`);
        const user = await admin.user.findUniqueOrThrow({
          where: { email: `${prefix}-${name}@example.com` },
        });
        const { id: roleId } = await platformRole(roleName);
        await admin.userRole.create({ data: { userId: user.id, roleId } });
        return { token, id: user.id };
      }

      it('every route is refused without the permission, for a Candidate and for the other platform roles', async () => {
        const support = await holder('ro-support', 'Platform Support');
        const reviewer = await holder('ro-reviewer', 'Template Reviewer');
        const finance = await holder('ro-finance', 'Finance Administrator');
        const { id: roleId } = await platformRole('Platform Support');
        for (const token of [candidateToken, support.token, reviewer.token, finance.token]) {
          for (const path of [
            roles,
            `${roles}/matrix`,
            `${roles}/history`,
            `${roles}/${roleId}`,
            `${roles}/${roleId}/users`,
            `${roles}/users/${support.id}`,
            '/api/v1/platform-admin/user-provisioning',
            `/api/v1/platform-admin/users/${support.id}/provisioning`,
          ]) {
            await as(token, 'get', path).expect(403);
          }
          await as(
            token,
            'post',
            '/api/v1/platform-admin/users',
            newUser('refused', roleId),
          ).expect(403);
          await as(token, 'post', `/api/v1/platform/users/${support.id}/roles`, { roleId }).expect(
            403,
          );
        }
        expect(await admin.user.count({ where: { email: `${prefix}-refused@example.com` } })).toBe(
          0,
        );
        await request(app.getHttpServer()).get(roles).expect(401);
      });

      it('assigning and revoking changes what an existing Candidate may do on the next request, and is recorded', async () => {
        const email = `${prefix}-existing@example.com`;
        const token = await authed(email, `${prefix}-existing-sub`);
        const before = await admin.user.findUniqueOrThrow({ where: { email } });
        const { id: roleId } = await platformRole('Platform Support');
        const directory = '/api/v1/platform-admin/users';
        const change = `/api/v1/platform/users/${before.id}/roles`;
        await as(token, 'get', directory).expect(403);

        const given = await as(superAdminToken, 'post', change, { roleId, reason: 'Joined' });
        expect(given.status).toBe(201);
        expect(given.body.data).toHaveProperty('identityProvider');
        await as(token, 'get', directory).expect(200);

        const options = await as(superAdminToken, 'get', `${roles}/users/${before.id}`).expect(200);
        const [held] = options.body.data.current;
        expect(held).toMatchObject({ roleName: 'Platform Support', canRevoke: true });
        await as(superAdminToken, 'delete', `${change}/${held.id}`, { reason: 'Left' }).expect(200);
        await as(token, 'get', directory).expect(403);

        const history = await as(superAdminToken, 'get', `${roles}/history?userId=${before.id}`);
        expect(
          history.body.data.data.map((e: { event: string; reason: string }) => [e.event, e.reason]),
        ).toEqual([
          ['revoked', 'Left'],
          ['assigned', 'Joined'],
        ]);
        const after = await admin.user.findMany({ where: { email }, include: { userRoles: true } });
        expect(after).toHaveLength(1);
        expect(after[0]).toMatchObject({ id: before.id, authProviderId: before.authProviderId });
        expect(after[0]!.userRoles).toHaveLength(1); // still a Candidate
      });

      it('creating: validates, refuses roles out of reach, and never reports an account it did not finish', async () => {
        const users = '/api/v1/platform-admin/users';
        const { id: support } = await platformRole('Platform Support');
        const { id: superAdmin } = await platformRole('Super Admin');
        const { id: finance } = await platformRole('Finance Administrator');
        const pa = await holder('creator', 'Platform Admin');
        for (const wrong of [
          { ...newUser('new', support), email: 'nonsense' },
          { ...newUser('new', support), firstName: '' },
          { ...newUser('new', support), phone: 'call me' },
          { ...newUser('new', ''), roleId: undefined },
        ]) {
          await as(pa.token, 'post', users, wrong).expect(400);
        }
        for (const roleId of [superAdmin, finance]) {
          await as(pa.token, 'post', users, newUser('new', roleId)).expect(403);
        }

        const response = await as(pa.token, 'post', users, newUser('new', support));
        const email = `${prefix}-new@example.com`;
        if (process.env.E2E_KEYCLOAK === '1') {
          expect(response.status).toBe(201);
          expect(response.body.data).toMatchObject({
            status: 'completed',
            roleName: 'Platform Support',
          });
          await as(pa.token, 'post', users, newUser('new', support)).expect(409);
          await owner.userProvisioningJob.deleteMany({ where: { user: { email } } });
        } else {
          // Without a Keycloak connection nothing is written at all.
          expect(response.status).toBe(503);
          expect(await admin.user.count({ where: { email } })).toBe(0);
        }
      });
    });

    describe('User directory and account lifecycle', () => {
      const users = '/api/v1/platform-admin/users';
      const as = (
        token: string,
        method: 'get' | 'post' | 'patch' | 'delete',
        path: string,
        body?: object,
      ) =>
        request(app.getHttpServer())
          [method](path)
          .set('Authorization', `Bearer ${token}`)
          .send(body);
      const idOf = async (name: string) =>
        (
          await admin.user.findUniqueOrThrow({
            where: { email: `${prefix}-${name}@example.com` },
          })
        ).id;

      it('searches, filters, sorts and pages on the server', async () => {
        for (const [name, firstName] of [
          ['dir-a', 'Zelda'],
          ['dir-b', 'Anna'],
          ['dir-c', 'Mia'],
        ]) {
          await authed(`${prefix}-${name}@example.com`, `${prefix}-${name}-sub`);
          await admin.user.update({
            where: { email: `${prefix}-${name}@example.com` },
            data: { firstName, lastName: 'Dirfixture', registrationType: 'candidate' },
          });
        }
        const find = async (query: string) => {
          const { body } = await as(superAdminToken, 'get', `${users}?${query}`).expect(200);
          return {
            total: body.data.pagination.total as number,
            names: body.data.data.map((u: { firstName: string }) => u.firstName) as string[],
          };
        };
        expect(await find('q=dirfixture&sort=name')).toEqual({
          total: 3,
          names: ['Anna', 'Mia', 'Zelda'],
        });
        expect(await find('q=dirfixture&sort=name&order=desc&pageSize=1&page=2')).toEqual({
          total: 3,
          names: ['Mia'],
        });
        expect((await find('q=anna%20DIRFIXTURE')).names).toEqual(['Anna']);
        expect((await find(`q=${prefix}-dir-c@example.com`)).names).toEqual(['Mia']);
        expect((await find(`q=${await idOf('dir-a')}`)).names).toEqual(['Zelda']);
        expect((await find('q=dirfixture&registrationType=company_academy')).total).toBe(0);
        expect((await find('q=dirfixture&membership=none&status=active')).total).toBe(3);
        expect((await find('q=dirfixture&membership=academy')).total).toBe(0);
        expect((await find('q=dirfixture&platformRole=Super%20Admin')).total).toBe(0);
        expect((await find(`q=${prefix}-super&platformRole=Super%20Admin`)).total).toBe(1);
        await as(superAdminToken, 'get', `${users}?sort=email`).expect(400);
        await as(superAdminToken, 'get', `${users}?status=anything`).expect(400);
      });

      it('refuses every directory and lifecycle route to someone without the permission', async () => {
        const target = `${users}/${await idOf('super')}`;
        for (const path of ['', '/memberships', '/roles', '/activity', '/security']) {
          await as(candidateToken, 'get', `${target}${path}`).expect(403);
        }
        for (const path of ['suspend', 'restore', 'password-reset', 'revoke-sessions']) {
          await as(candidateToken, 'post', `${target}/${path}`, { reason: 'long enough' }).expect(
            403,
          );
        }
        await as(candidateToken, 'patch', target, { firstName: 'X' }).expect(403);
        await as(candidateToken, 'delete', target, { reason: 'long enough' }).expect(403);
        await request(app.getHttpServer()).get(users).expect(401);
      });

      it('deleting needs a reason, ends access at once, hides the account and can be undone', async () => {
        const token = await authed(`${prefix}-gone@example.com`, `${prefix}-gone-sub`);
        const target = `${users}/${await idOf('gone')}`;
        await as(superAdminToken, 'delete', target, {}).expect(400);
        await as(token, 'get', '/api/v1/me').expect(200);

        const reason = 'Asked to leave the platform';
        const deleted = await as(superAdminToken, 'delete', target, { reason }).expect(200);
        expect(deleted.body.data).toMatchObject({ actions: ['restore'], statusReason: reason });
        await as(token, 'get', '/api/v1/me').expect(403);

        const listed = async (extra: string) =>
          (await as(superAdminToken, 'get', `${users}?q=${prefix}-gone${extra}`)).body.data
            .pagination.total;
        expect(await listed('')).toBe(0);
        expect(await listed('&status=deleted')).toBe(1);

        const restored = await as(superAdminToken, 'post', `${target}/restore`, { reason });
        expect(restored.body.data).toMatchObject({ status: 'inactive', deletedAt: null });
        await as(token, 'get', '/api/v1/me').expect(403);

        const { body } = await as(superAdminToken, 'get', `${target}/activity`).expect(200);
        const actions = body.data.data.map((entry: { action: string }) => entry.action);
        expect(actions).toEqual(expect.arrayContaining(['user.delete', 'user.restore']));
      });

      it('people change only their own profile and sessions, and no response carries a secret', async () => {
        const token = await authed(`${prefix}-self@example.com`, `${prefix}-self-sub`);
        const saved = await as(token, 'patch', '/api/v1/me/profile', { firstName: 'Ada' }).expect(
          200,
        );
        expect(saved.body.data).toMatchObject({
          firstName: 'Ada',
          email: `${prefix}-self@example.com`,
        });
        await as(token, 'patch', '/api/v1/me/profile', { firstName: '<b>' }).expect(400);
        const own = await as(token, 'get', '/api/v1/me/security').expect(200);
        const seen = await as(superAdminToken, 'get', `${users}/${await idOf('self')}`).expect(200);
        expect(JSON.stringify([own.body, seen.body])).not.toMatch(/secret|credential|token/i);

        await as(token, 'post', '/api/v1/me/sessions/revoke').expect(200);
        await as(token, 'get', '/api/v1/me').expect(401);
      });
    });

    it('bulk import: upload produces a validation summary; confirm enqueues processing', async () => {
      const csv = [
        'firstName,lastName,email',
        `Ann,One,${prefix}-bulk-a@example.com`,
        `Bob,Two,not-an-email`,
      ].join('\n');

      const uploadRes = await request(app.getHttpServer())
        .post('/api/v1/platform-admin/users/bulk-imports')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .attach('file', Buffer.from(csv), 'import.csv')
        .expect(201);

      expect(uploadRes.body.data.status).toBe('awaiting_confirmation');
      expect(uploadRes.body.data.totalRows).toBe(2);
      expect(uploadRes.body.data.validRows).toBe(1);
      expect(uploadRes.body.data.invalidRows).toBe(1);
      const jobId = uploadRes.body.data.id;

      const errorsRes = await request(app.getHttpServer())
        .get(`/api/v1/platform-admin/users/bulk-imports/${jobId}/errors`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      expect(errorsRes.body.data).toHaveLength(1);
      expect(errorsRes.body.data[0].email).toBe('not-an-email');

      const confirmRes = await request(app.getHttpServer())
        .post(`/api/v1/platform-admin/users/bulk-imports/${jobId}/confirm`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({})
        .expect(201);
      expect(confirmRes.body.data.status).toBe('processing');
    });
  },
);
