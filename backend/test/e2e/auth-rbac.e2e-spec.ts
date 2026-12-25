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
 * Full HTTP e2e proof of the four-layer guard chain (AuthGuard →
 * TenantGuard → PermissionGuard → RLS), using a locally-signed JWT instead
 * of a real Keycloak login (see test/support/test-jwt.ts and the Milestone
 * 03 report's documented gap: no admin credentials exist in this
 * environment to provision the `vendor-cert` realm). The token's
 * issuer/audience are computed from the real KEYCLOAK_URL/REALM/CLIENT_ID
 * env vars so TokenVerifierService's configuration is exercised unchanged
 * — only the JWKS key source is swapped for a local one.
 */
describe.skipIf(!canRun)(
  'Auth + RBAC (e2e — requires live PostgreSQL/Redis and a configured issuer)',
  () => {
    let app: INestApplication;
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const prefix = 'e2e-auth';

    const issuer = `${(process.env.KEYCLOAK_URL as string).replace(/\/+$/, '')}/realms/${process.env.KEYCLOAK_REALM}`;
    const audience = process.env.KEYCLOAK_CLIENT_ID as string;

    let privateKey: Awaited<ReturnType<typeof createTestKeySet>>['privateKey'];

    let academyA: string;
    let academyB: string;
    let academyOwnerRoleId: string;

    async function tokenFor(sub: string, email: string): Promise<string> {
      return signTestToken(privateKey, { sub, email, issuer, audience });
    }

    beforeAll(async () => {
      const keySet = await createTestKeySet();
      privateKey = keySet.privateKey;

      await admin.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);

      const a = await admin.academy.create({
        data: { id: `${prefix}-academy-a`, name: 'E2E Academy A' },
      });
      const b = await admin.academy.create({
        data: { id: `${prefix}-academy-b`, name: 'E2E Academy B' },
      });
      academyA = a.id;
      academyB = b.id;

      const owner = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Owner', academyId: null, corporateId: null },
      });
      academyOwnerRoleId = owner.id;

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
    });

    afterAll(async () => {
      await admin.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
      await admin.$disconnect();
      await app.close();
    });

    it('rejects an unauthenticated request with 401', async () => {
      await request(app.getHttpServer()).get('/api/v1/me').expect(401);
    });

    it('rejects a request with a garbage bearer token with 401', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', 'Bearer not-a-real-jwt')
        .expect(401);
    });

    it('JIT-provisions a local user on first valid token and returns it from /me', async () => {
      const token = await tokenFor(`${prefix}-sub-actor`, `${prefix}-actor@example.com`);
      const response = await request(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(response.body.data.email).toBe(`${prefix}-actor@example.com`);
      expect(response.body.data.id).toBeTruthy();
    });

    it('GET /me/contexts reflects the auto-granted global Candidate role for a brand-new identity', async () => {
      const token = await tokenFor(`${prefix}-sub-candidate`, `${prefix}-candidate@example.com`);
      const response = await request(app.getHttpServer())
        .get('/api/v1/me/contexts')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(response.body.data.isCandidate).toBe(true);
      expect(response.body.data.platformRoles).toEqual([]);
    });

    it('full role-assignment + tenant-isolation flow: academy-scope assign, list, and cross-tenant 404', async () => {
      const actorToken = await tokenFor(`${prefix}-sub-owner`, `${prefix}-owner@example.com`);
      const actorMe = await request(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${actorToken}`)
        .expect(200);
      const actorId: string = actorMe.body.data.id;

      // Seed the actor's own Academy Owner membership in Academy A directly
      // (out of band) — bootstrapping the *first* privileged member of a
      // tenant is not itself part of this milestone's assign/revoke/list
      // surface, same as the Super Admin bootstrap being a separate script.
      await admin.academyMember.create({ data: { userId: actorId, academyId: academyA } });
      await admin.userRole.create({
        data: { userId: actorId, roleId: academyOwnerRoleId, academyId: academyA },
      });

      const targetToken = await tokenFor(`${prefix}-sub-target`, `${prefix}-target@example.com`);
      const targetMe = await request(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${targetToken}`)
        .expect(200);
      const targetId: string = targetMe.body.data.id;

      // Assigning within Academy A (the actor's own tenant) succeeds.
      const assignResponse = await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyA}/members/${targetId}/roles`)
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ roleId: academyOwnerRoleId })
        .expect(201);
      expect(assignResponse.body.success).toBe(true);

      const listResponse = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyA}/members/${targetId}/roles`)
        .set('Authorization', `Bearer ${actorToken}`)
        .expect(200);
      expect(listResponse.body.data).toHaveLength(1);
      expect(listResponse.body.data[0].roleName).toBe('Academy Owner');

      // The exact same actor, same target, same role — but against Academy
      // B, where the actor holds no membership at all — must 404, not
      // 403/200: the tenant guard never reveals whether Academy B's target
      // membership exists to a non-member of Academy B.
      await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyB}/members/${targetId}/roles`)
        .set('Authorization', `Bearer ${actorToken}`)
        .send({ roleId: academyOwnerRoleId })
        .expect(404);
    });

    it('rejects platform role assignment from a caller with no role.manage permission (403)', async () => {
      const callerToken = await tokenFor(`${prefix}-sub-nobody`, `${prefix}-nobody@example.com`);
      const callerMe = await request(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${callerToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post(`/api/v1/platform/users/${callerMe.body.data.id}/roles`)
        .set('Authorization', `Bearer ${callerToken}`)
        .send({ roleId: 'does-not-matter' })
        .expect(403);
    });
  },
);
