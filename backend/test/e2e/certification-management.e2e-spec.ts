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
 * Milestone 06 e2e — Certification Authority and Certification Catalog
 * Management, through the real four-layer guard chain (same approach as
 * `academies.e2e-spec.ts`). Covers: public catalog browse (authenticated,
 * no specific permission), Platform Admin authority/certification
 * lifecycle, a Candidate-only user rejected from every write route,
 * Academy-owned certification CRUD + lifecycle, the association
 * create/update/deactivate/reactivate/remove cycle (with history
 * surviving a removal), and cross-academy isolation (both for an
 * Academy's own certifications and for its associations).
 */
describe.skipIf(!canRun)(
  'Certification Authority and Certification Catalog Management (e2e — requires live PostgreSQL/Redis and a configured issuer)',
  () => {
    let app: INestApplication;
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const prefix = 'e2e-cert';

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
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_certification_associations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM certifications WHERE name LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(
        `DELETE FROM certification_authorities WHERE code LIKE '${prefix}-%'`,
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
    let candidateToken: string;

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

      superAdminToken = await tokenFor(`${prefix}-super-sub`, `${prefix}-super@example.com`);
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

      candidateToken = await authed(`${prefix}-candidate@example.com`, `${prefix}-candidate-sub`);
    });

    afterAll(async () => {
      await app.close();
      await cleanup();
      await admin.$disconnect();
    });

    describe('public catalog browse', () => {
      it('requires authentication (401 with no token)', async () => {
        await request(app.getHttpServer()).get('/api/v1/certification-authorities').expect(401);
      });

      it('any authenticated user may browse authorities, categories and levels — no specific permission needed', async () => {
        const authorities = await request(app.getHttpServer())
          .get('/api/v1/certification-authorities')
          .set('Authorization', `Bearer ${candidateToken}`)
          .expect(200);
        expect(authorities.body.data.data.some((a: { code: string }) => a.code === 'PMI')).toBe(
          true,
        );

        const categories = await request(app.getHttpServer())
          .get('/api/v1/certification-categories')
          .set('Authorization', `Bearer ${candidateToken}`)
          .expect(200);
        expect(categories.body.data.length).toBeGreaterThan(0);

        const levels = await request(app.getHttpServer())
          .get('/api/v1/certification-levels')
          .set('Authorization', `Bearer ${candidateToken}`)
          .expect(200);
        expect(levels.body.data.length).toBeGreaterThan(0);
      });
    });

    describe('platform-owned certification lifecycle', () => {
      let authorityId: string;
      let certificationId: string;

      it('a Candidate-only user is rejected (403) creating an authority or a platform certification', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/certification-authorities')
          .set('Authorization', `Bearer ${candidateToken}`)
          .send({ code: `${prefix}-forbidden`, name: 'Should be rejected' })
          .expect(403);
        await request(app.getHttpServer())
          .post('/api/v1/platform-admin/certifications')
          .set('Authorization', `Bearer ${candidateToken}`)
          .send({ name: `${prefix}-forbidden`, authorityId: 'does-not-matter' })
          .expect(403);
      });

      it('Super Admin creates an authority, then a draft platform certification under it', async () => {
        const authorityRes = await request(app.getHttpServer())
          .post('/api/v1/certification-authorities')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ code: `${prefix}-authority`, name: `${prefix}-Test Authority` })
          .expect(201);
        authorityId = authorityRes.body.data.id;

        const certRes = await request(app.getHttpServer())
          .post('/api/v1/platform-admin/certifications')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ name: `${prefix}-Platform Cert`, authorityId, code: `${prefix}-PCERT` })
          .expect(201);
        certificationId = certRes.body.data.id;
        expect(certRes.body.data.status).toBe('draft');
      });

      it('a draft certification is invisible on the public catalog until activated', async () => {
        const publicList = await request(app.getHttpServer())
          .get('/api/v1/certifications')
          .set('Authorization', `Bearer ${candidateToken}`)
          .query({ q: `${prefix}-Platform` })
          .expect(200);
        expect(publicList.body.data.data).toHaveLength(0);

        await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/certifications/${certificationId}/activate`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .expect(201);

        const publicListAfter = await request(app.getHttpServer())
          .get('/api/v1/certifications')
          .set('Authorization', `Bearer ${candidateToken}`)
          .query({ q: `${prefix}-Platform` })
          .expect(200);
        expect(publicListAfter.body.data.data).toHaveLength(1);
      });

      it('retrieves certifications associated with the authority', async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/certification-authorities/${authorityId}/certifications`)
          .set('Authorization', `Bearer ${candidateToken}`)
          .expect(200);
        expect(res.body.data.some((c: { id: string }) => c.id === certificationId)).toBe(true);
      });

      it('lifecycle: active → inactive → archived (terminal — cannot reactivate)', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/certifications/${certificationId}/deactivate`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .expect(201);
        await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/certifications/${certificationId}/archive`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .expect(201);
        await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/certifications/${certificationId}/activate`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .expect(400);
      });

      it('certification history records every lifecycle action', async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/platform-admin/certifications/${certificationId}/history`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .expect(200);
        const actions = res.body.data.map((e: { action: string }) => e.action);
        expect(actions).toContain('certification.create');
        expect(actions).toContain('certification.activate');
        expect(actions).toContain('certification.archive');
      });
    });

    describe('academy-owned certifications and associations', () => {
      let academyAId: string;
      let academyBId: string;
      let ownerAToken: string;
      let ownerBToken: string;
      let platformCertId: string;
      let academyACertId: string;

      beforeAll(async () => {
        const authorityRes = await request(app.getHttpServer())
          .post('/api/v1/certification-authorities')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ code: `${prefix}-assoc-authority`, name: `${prefix}-Association Authority` })
          .expect(201);

        const certRes = await request(app.getHttpServer())
          .post('/api/v1/platform-admin/certifications')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ name: `${prefix}-Association Target`, authorityId: authorityRes.body.data.id })
          .expect(201);
        platformCertId = certRes.body.data.id;
        await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/certifications/${platformCertId}/activate`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .expect(201);

        const ownerRole = await admin.role.findFirstOrThrow({
          where: { scope: 'academy', name: 'Academy Owner', academyId: null },
        });

        for (const label of ['A', 'B'] as const) {
          const academy = await admin.academy.create({
            data: { name: `${prefix}-Academy ${label}`, status: 'active' },
          });
          const ownerEmail = `${prefix}-owner${label}@example.com`;
          const ownerToken = await authed(ownerEmail, `${prefix}-owner${label}-sub`);
          const ownerUser = await admin.user.findUniqueOrThrow({ where: { email: ownerEmail } });
          await admin.academyMember.create({
            data: { userId: ownerUser.id, academyId: academy.id, status: 'active' },
          });
          await admin.userRole.create({
            data: {
              userId: ownerUser.id,
              roleId: ownerRole.id,
              academyId: academy.id,
              status: 'active',
            },
          });
          if (label === 'A') {
            academyAId = academy.id;
            ownerAToken = ownerToken;
          } else {
            academyBId = academy.id;
            ownerBToken = ownerToken;
          }
        }
      });

      it('an Academy Owner creates and activates their own academy-owned certification', async () => {
        const createRes = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/certifications`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ name: `${prefix}-Academy A Custom Cert` })
          .expect(201);
        academyACertId = createRes.body.data.id;
        expect(createRes.body.data.status).toBe('draft');

        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/certifications/${academyACertId}/activate`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);
      });

      it('Academy B cannot read or write Academy A certification (404)', async () => {
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyBId}/certifications/${academyACertId}`)
          .set('Authorization', `Bearer ${ownerBToken}`)
          .expect(404);
        await request(app.getHttpServer())
          .patch(`/api/v1/academies/${academyBId}/certifications/${academyACertId}`)
          .set('Authorization', `Bearer ${ownerBToken}`)
          .send({ name: 'Hijacked' })
          .expect(404);
      });

      it('associating with a non-platform-owned certification is rejected (400)', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/certification-associations/${academyACertId}`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({})
          .expect(400);
      });

      it('full association cycle: associate → update metadata → deactivate → reactivate → remove, history survives removal', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/certification-associations/${platformCertId}`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ format: 'self-paced', language: 'en' })
          .expect(201);

        await request(app.getHttpServer())
          .patch(`/api/v1/academies/${academyAId}/certification-associations/${platformCertId}`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ availability: 'rolling enrollment' })
          .expect(200);

        await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/certification-associations/${platformCertId}/deactivate`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);

        await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/certification-associations/${platformCertId}/reactivate`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);

        await request(app.getHttpServer())
          .delete(`/api/v1/academies/${academyAId}/certification-associations/${platformCertId}`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(200);

        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyAId}/certification-associations/${platformCertId}`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(404);

        const history = await request(app.getHttpServer())
          .get(
            `/api/v1/academies/${academyAId}/certification-associations/${platformCertId}/history`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(200);
        const actions = history.body.data.map((e: { action: string }) => e.action);
        expect(actions).toContain('academy_certification_association.create');
        expect(actions).toContain('academy_certification_association.remove');
      });

      it('Academy B cannot read Academy A associations (404)', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/certification-associations/${platformCertId}`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({})
          .expect(201);

        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyBId}/certification-associations/${platformCertId}`)
          .set('Authorization', `Bearer ${ownerBToken}`)
          .expect(404);
      });
    });
  },
);
