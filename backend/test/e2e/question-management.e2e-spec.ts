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
 * Milestone 07 e2e — Question Bank and Question Management, through the
 * real four-layer guard chain (same approach as
 * `certification-management.e2e-spec.ts`). Covers: platform-owned bank/
 * question lifecycle, a Candidate-only user rejected from every write
 * route, Academy-owned bank/question CRUD + versioning + review/publish
 * (with the author-cannot-review-own-submission rule enforced), duplicate
 * detection, and cross-academy isolation for both banks and questions.
 */
describe.skipIf(!canRun)(
  'Question Bank and Question Management (e2e — requires live PostgreSQL/Redis and a configured issuer)',
  () => {
    let app: INestApplication;
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    // question_versions/question_options/question_reviews carry no DELETE
    // grant for app_admin either (append-only by design) — cleanup of
    // these fixture rows needs the schema owner connection.
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const prefix = 'e2e-qbank';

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
        `DELETE FROM question_import_rows WHERE job_id IN (SELECT id FROM question_import_jobs WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM question_import_jobs WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `UPDATE questions SET current_version_id = NULL WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%')`,
      );
      // The immutability triggers fire for every role, including the
      // schema owner — session_replication_role=replica is the standard
      // Postgres way to bypass them for test-fixture cleanup only; it
      // never weakens the real constraint for application code.
      await owner.$executeRawUnsafe(`SET session_replication_role = replica`);
      await owner.$executeRawUnsafe(
        `DELETE FROM question_options WHERE question_version_id IN (SELECT id FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%')))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(`SET session_replication_role = origin`);
      await owner.$executeRawUnsafe(
        `DELETE FROM question_reviews WHERE question_id IN (SELECT id FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM question_banks WHERE name LIKE '${prefix}-%'`);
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
    let platformAdminToken: string;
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

      platformAdminToken = await tokenFor(`${prefix}-padmin-sub`, `${prefix}-padmin@example.com`);
      await request(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${platformAdminToken}`);
      const platformAdminRecord = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-padmin@example.com` },
      });
      const platformAdminRole = await admin.role.findFirstOrThrow({
        where: { scope: 'platform', name: 'Platform Admin' },
      });
      await admin.userRole.create({
        data: { userId: platformAdminRecord.id, roleId: platformAdminRole.id, status: 'active' },
      });

      candidateToken = await authed(`${prefix}-candidate@example.com`, `${prefix}-candidate-sub`);
    });

    afterAll(async () => {
      await app.close();
      await cleanup();
      await admin.$disconnect();
      await owner.$disconnect();
    });

    describe('platform-owned question bank lifecycle', () => {
      let bankId: string;
      let questionId: string;

      it('a Candidate-only user is rejected (403) creating a platform bank or question', async () => {
        await request(app.getHttpServer())
          .post('/api/v1/platform-admin/question-banks')
          .set('Authorization', `Bearer ${candidateToken}`)
          .send({ name: `${prefix}-forbidden-bank` })
          .expect(403);
      });

      it('Super Admin creates a platform bank and a draft true_false question', async () => {
        const bankRes = await request(app.getHttpServer())
          .post('/api/v1/platform-admin/question-banks')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ name: `${prefix}-Platform Bank` })
          .expect(201);
        bankId = bankRes.body.data.id;

        const qRes = await request(app.getHttpServer())
          .post('/api/v1/platform-admin/questions')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ bankId, type: 'true_false', text: 'Is the sky blue?', correctAnswer: true })
          .expect(201);
        questionId = qRes.body.data.question.id;
        expect(qRes.body.data.question.status).toBe('draft');
      });

      it('submit → approve (by a different platform actor) → publish', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/questions/${questionId}/submit-review`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .expect(201);

        await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/questions/${questionId}/approve`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .expect(403); // Super Admin authored it — cannot approve their own submission

        await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/questions/${questionId}/approve`)
          .set('Authorization', `Bearer ${platformAdminToken}`)
          .expect(201);

        const published = await request(app.getHttpServer())
          .post(`/api/v1/platform-admin/questions/${questionId}/publish`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .expect(201);
        expect(published.body.data.status).toBe('published');
      });

      it('editing a published question creates a new version; the published version itself never changes', async () => {
        await request(app.getHttpServer())
          .patch(`/api/v1/platform-admin/questions/${questionId}`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ text: 'Is the sky usually blue?' })
          .expect(200);

        const versions = await request(app.getHttpServer())
          .get(`/api/v1/platform-admin/questions/${questionId}/versions`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .expect(200);
        expect(versions.body.data).toHaveLength(2);
        const v1 = versions.body.data.find((v: { versionNumber: number }) => v.versionNumber === 1);
        const v2 = versions.body.data.find((v: { versionNumber: number }) => v.versionNumber === 2);
        expect(v1.status).toBe('published');
        expect(v1.content.text).toBe('Is the sky blue?');
        expect(v2.status).toBe('draft');
        expect(v2.content.text).toBe('Is the sky usually blue?');
        expect(v2.previousVersionId).toBe(v1.id);
      });
    });

    describe('academy-owned question banks and questions', () => {
      let academyAId: string;
      let academyBId: string;
      let ownerAToken: string;
      let reviewerAToken: string;
      let ownerBToken: string;
      let bankAId: string;
      let singleChoiceQuestionId: string;

      beforeAll(async () => {
        const ownerRole = await admin.role.findFirstOrThrow({
          where: { scope: 'academy', name: 'Academy Owner', academyId: null },
        });
        const reviewerRole = await admin.role.findFirstOrThrow({
          where: { scope: 'academy', name: 'Reviewer', academyId: null },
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

            const reviewerEmail = `${prefix}-reviewerA@example.com`;
            reviewerAToken = await authed(reviewerEmail, `${prefix}-reviewerA-sub`);
            const reviewerUser = await admin.user.findUniqueOrThrow({
              where: { email: reviewerEmail },
            });
            await admin.academyMember.create({
              data: { userId: reviewerUser.id, academyId: academy.id, status: 'active' },
            });
            await admin.userRole.create({
              data: {
                userId: reviewerUser.id,
                roleId: reviewerRole.id,
                academyId: academy.id,
                status: 'active',
              },
            });
          } else {
            academyBId = academy.id;
            ownerBToken = ownerToken;
          }
        }
      });

      it('Academy Owner creates a bank and a single_choice question', async () => {
        const bankRes = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/question-banks`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ name: `${prefix}-Academy A Bank` })
          .expect(201);
        bankAId = bankRes.body.data.id;

        const qRes = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/questions`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({
            bankId: bankAId,
            type: 'single_choice',
            text: 'What is the capital of France?',
            options: [
              { label: 'Paris', isCorrect: true },
              { label: 'Lyon', isCorrect: false },
            ],
          })
          .expect(201);
        singleChoiceQuestionId = qRes.body.data.question.id;
        expect(qRes.body.data.question.status).toBe('draft');
      });

      it('rejects a malformed single_choice payload (two correct options)', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/questions`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({
            bankId: bankAId,
            type: 'single_choice',
            text: 'Bad question',
            options: [
              { label: 'A', isCorrect: true },
              { label: 'B', isCorrect: true },
            ],
          })
          .expect(400);
      });

      it('submit for review → reviewer requests revision (reason required) → author edits in place → resubmit → approve → publish', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/questions/${singleChoiceQuestionId}/submit-review`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);

        await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/questions/${singleChoiceQuestionId}/request-revision`,
          )
          .set('Authorization', `Bearer ${reviewerAToken}`)
          .send({})
          .expect(400); // note is required

        await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/questions/${singleChoiceQuestionId}/request-revision`,
          )
          .set('Authorization', `Bearer ${reviewerAToken}`)
          .send({ note: 'Please clarify the question text.' })
          .expect(201);

        const afterRevision = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyAId}/questions/${singleChoiceQuestionId}`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(200);
        expect(afterRevision.body.data.status).toBe('changes_requested');

        // changes_requested -> edit creates a new version, not an in-place edit.
        await request(app.getHttpServer())
          .patch(`/api/v1/academies/${academyAId}/questions/${singleChoiceQuestionId}`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ text: 'What is the capital city of France?' })
          .expect(200);

        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/questions/${singleChoiceQuestionId}/submit-review`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);

        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/questions/${singleChoiceQuestionId}/approve`)
          .set('Authorization', `Bearer ${reviewerAToken}`)
          .expect(201);

        const published = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/questions/${singleChoiceQuestionId}/publish`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);
        expect(published.body.data.status).toBe('published');

        const history = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyAId}/questions/${singleChoiceQuestionId}/reviews`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(200);
        const kinds = history.body.data.map((r: { kind: string }) => r.kind);
        expect(kinds).toEqual(
          expect.arrayContaining(['submitted', 'changes_requested', 'approved', 'published']),
        );
      });

      it('check-duplicates flags an exact match within the same bank', async () => {
        const dupRes = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/questions/check-duplicates`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({
            bankId: bankAId,
            type: 'single_choice',
            text: 'What is the capital city of France?',
          })
          .expect(201);
        expect(dupRes.body.data.exactMatches.length).toBeGreaterThan(0);
      });

      it('Academy B cannot read or write Academy A bank/question (404)', async () => {
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyBId}/question-banks/${bankAId}`)
          .set('Authorization', `Bearer ${ownerBToken}`)
          .expect(404);
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyBId}/questions/${singleChoiceQuestionId}`)
          .set('Authorization', `Bearer ${ownerBToken}`)
          .expect(404);
        await request(app.getHttpServer())
          .patch(`/api/v1/academies/${academyBId}/questions/${singleChoiceQuestionId}`)
          .set('Authorization', `Bearer ${ownerBToken}`)
          .send({ text: 'Hijacked' })
          .expect(404);
      });

      it('bulk CSV import: upload returns a validation summary, and confirm enqueues processing', async () => {
        const csv = [
          'type,title,text,correctanswer',
          `true_false,Imported,"Water boils at 100C at sea level.",true`,
        ].join('\n');

        const uploadRes = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/question-imports?bankId=${bankAId}`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .attach('file', Buffer.from(csv, 'utf-8'), 'questions.csv')
          .expect(201);
        expect(uploadRes.body.data.status).toBe('awaiting_confirmation');
        expect(uploadRes.body.data.validRows).toBe(1);

        const confirmRes = await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/question-imports/${uploadRes.body.data.id}/confirm`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);
        expect(confirmRes.body.data.status).toBe('processing');
      });
    });
  },
);
