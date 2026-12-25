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
