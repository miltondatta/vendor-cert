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
 * Milestone 08 e2e — Examination Management and Examination Blueprint,
 * through the real four-layer guard chain (same approach as
 * `question-management.e2e-spec.ts`). Covers: full blueprint build-out
 * (sections + manual allocation + rule-based pool), validate, the review
 * cycle (submit → self-approve rejected → approve by a different reviewer
 * → publish, with pool resolution proven), post-publish immutability,
 * clone, cross-Academy 404s, and a Candidate-only user rejected from every
 * write route.
 */
describe.skipIf(!canRun)(
  'Examination Management and Examination Blueprint (e2e — requires live PostgreSQL/Redis and a configured issuer)',
  () => {
    let app: INestApplication;
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const prefix = 'e2e-exam';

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
      await owner.$executeRawUnsafe(`SET session_replication_role = replica`);
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_question_pool_pins WHERE pool_id IN (SELECT id FROM examination_question_pools WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_question_pools WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_questions WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_sections WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_evaluation_rules WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
      );
      await owner.$executeRawUnsafe(`SET session_replication_role = origin`);
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_reviews WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `UPDATE examinations SET current_version_id = NULL WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM certifications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_options WHERE question_version_id IN (SELECT id FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%')))`,
      );
      await admin.$executeRawUnsafe(
        `UPDATE questions SET current_version_id = NULL WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%'))`,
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

    let candidateToken: string;
    let academyAId: string;
    let academyBId: string;
    let ownerAToken: string;
    let reviewerAToken: string;
    let ownerBToken: string;
    let certAId: string;
    let bankAId: string;
    let q1Id: string;
    let bankBId: string;
    let questionBId: string;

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

      candidateToken = await authed(`${prefix}-candidate@example.com`, `${prefix}-candidate-sub`);

      const ownerRole = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Owner', academyId: null },
      });
      const reviewerRole = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Reviewer', academyId: null },
      });

      const academyA = await admin.academy.create({
        data: { name: `${prefix}-Academy A`, status: 'active' },
      });
      academyAId = academyA.id;
      // TenantGuard's membership check is a `user_roles` row for this
      // academy, not `academy_members` — granting a low-privilege role
      // (no examination.create) satisfies that, so the rejection below is
      // a real PermissionGuard 403, not TenantGuard's own information-
      // hiding 404 for a genuine non-member.
      const candidateUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-candidate@example.com` },
      });
      const authorRole = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Instructor / Question Author', academyId: null },
      });
      await admin.academyMember.create({
        data: { userId: candidateUser.id, academyId: academyAId, status: 'active' },
      });
      await admin.userRole.create({
        data: {
          userId: candidateUser.id,
          roleId: authorRole.id,
          academyId: academyAId,
          status: 'active',
        },
      });

      ownerAToken = await authed(`${prefix}-ownerA@example.com`, `${prefix}-ownerA-sub`);
      const ownerAUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-ownerA@example.com` },
      });
      await admin.academyMember.create({
        data: { userId: ownerAUser.id, academyId: academyAId, status: 'active' },
      });
      await admin.userRole.create({
        data: {
          userId: ownerAUser.id,
          roleId: ownerRole.id,
          academyId: academyAId,
          status: 'active',
        },
      });

      reviewerAToken = await authed(`${prefix}-reviewerA@example.com`, `${prefix}-reviewerA-sub`);
      const reviewerAUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-reviewerA@example.com` },
      });
      await admin.academyMember.create({
        data: { userId: reviewerAUser.id, academyId: academyAId, status: 'active' },
      });
      await admin.userRole.create({
        data: {
          userId: reviewerAUser.id,
          roleId: reviewerRole.id,
          academyId: academyAId,
          status: 'active',
        },
      });

      const academyB = await admin.academy.create({
        data: { name: `${prefix}-Academy B`, status: 'active' },
      });
      academyBId = academyB.id;
      ownerBToken = await authed(`${prefix}-ownerB@example.com`, `${prefix}-ownerB-sub`);
      const ownerBUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-ownerB@example.com` },
      });
      await admin.academyMember.create({
        data: { userId: ownerBUser.id, academyId: academyBId, status: 'active' },
      });
      await admin.userRole.create({
        data: {
          userId: ownerBUser.id,
          roleId: ownerRole.id,
          academyId: academyBId,
          status: 'active',
        },
      });

      const certA = await admin.certification.create({
        data: { ownerType: 'academy', academyId: academyAId, name: `${prefix}-Cert A` },
      });
      certAId = certA.id;
      await admin.certification.create({
        data: { ownerType: 'academy', academyId: academyBId, name: `${prefix}-Cert B` },
      });

      const bankA = await admin.questionBank.create({
        data: { ownerType: 'academy', academyId: academyAId, name: `${prefix}-Bank A` },
      });
      bankAId = bankA.id;
      for (const [label, index] of [
        ['q1', 1],
        ['q2', 2],
        ['q3', 3],
      ] as const) {
        const q = await admin.question.create({
          data: {
            bankId: bankAId,
            academyId: academyAId,
            authorId: ownerAUser.id,
            type: 'true_false',
            status: 'published',
          },
        });
        const v = await admin.questionVersion.create({
          data: {
            questionId: q.id,
            versionNumber: 1,
            authorId: ownerAUser.id,
            status: 'published',
            content: { text: `Academy A question ${index}?`, correctAnswer: true },
          },
        });
        await admin.question.update({ where: { id: q.id }, data: { currentVersionId: v.id } });
        if (label === 'q1') q1Id = q.id;
      }

      const bankB = await admin.questionBank.create({
        data: { ownerType: 'academy', academyId: academyBId, name: `${prefix}-Bank B` },
      });
      bankBId = bankB.id;
      const questionB = await admin.question.create({
        data: {
          bankId: bankBId,
          academyId: academyBId,
          authorId: ownerBUser.id,
          type: 'true_false',
        },
      });
      questionBId = questionB.id;
    });

    afterAll(async () => {
      await app.close();
      await cleanup();
      await admin.$disconnect();
      await owner.$disconnect();
    });

    describe('full blueprint build-out, review cycle, publish, and pool resolution', () => {
      let examinationId: string;
      let blueprintId: string;
      let sectionId: string;

      it('a member with no exam.manage/examination.create permission is rejected (403) creating an examination', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations`)
          .set('Authorization', `Bearer ${candidateToken}`)
          .send({ certificationId: certAId, name: `${prefix}-forbidden`, examinationType: 'mock' })
          .expect(403);
      });

      it('Academy Owner creates an examination (draft, no blueprint yet)', async () => {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ certificationId: certAId, name: `${prefix}-Exam 1`, examinationType: 'mock' })
          .expect(201);
        examinationId = res.body.data.id;
        expect(res.body.data.status).toBe('draft');
      });

      it('creates the first blueprint version', async () => {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({
            totalQuestions: 2,
            totalMarks: 10,
            totalDurationMinutes: 20,
            passingThreshold: 5,
            passingThresholdType: 'marks',
          })
          .expect(201);
        blueprintId = res.body.data.id;
        expect(res.body.data.status).toBe('draft');
        expect(res.body.data.versionNumber).toBe(1);
      });

      it('adds a section', async () => {
        const res = await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}/sections`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({
            name: 'Section 1',
            sequence: 0,
            questionCount: 2,
            marks: 10,
            durationMinutes: 20,
          })
          .expect(201);
        sectionId = res.body.data.id;
      });

      it('allocates one manual question', async () => {
        await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}/questions`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ selectionMethod: 'manual', sectionId, questionId: q1Id, marks: 5 })
          .expect(201);
      });

      it('cannot allocate a question belonging to a different Academy (RLS hides it: 404)', async () => {
        await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}/questions`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ selectionMethod: 'manual', sectionId, questionId: questionBId, marks: 1 })
          .expect(404);
      });

      it('allocates a rule-based pool for the remaining slot', async () => {
        await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}/questions`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({
            selectionMethod: 'rule_based',
            sectionId,
            bankIds: [bankAId],
            drawCount: 1,
            marksPerQuestion: 5,
          })
          .expect(201);

        const list = await request(app.getHttpServer())
          .get(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}/questions`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(200);
        expect(list.body.data.manual).toHaveLength(1);
        expect(list.body.data.pools).toHaveLength(1);
      });

      it('validates as structurally sound (pool is satisfiable from the remaining published questions)', async () => {
        const res = await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}/validate`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);
        expect(res.body.data.valid).toBe(true);
        expect(res.body.data.errors).toEqual([]);
      });

      it('submits for review; the author cannot approve their own submission', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations/${examinationId}/submit-review`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);

        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations/${examinationId}/approve`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({})
          .expect(403);
      });

      it('a different reviewer approves, then the owner publishes — pools resolve into concrete rows', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations/${examinationId}/approve`)
          .set('Authorization', `Bearer ${reviewerAToken}`)
          .send({})
          .expect(201);

        const published = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations/${examinationId}/publish`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);
        expect(published.body.data.status).toBe('active');

        const blueprint = await request(app.getHttpServer())
          .get(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(200);
        expect(blueprint.body.data.status).toBe('published');
        expect(blueprint.body.data.examQuestions).toHaveLength(2);
        expect(blueprint.body.data.officialBlueprintSnapshot).toBeTruthy();
      });

      it('the preview endpoint exposes structure/counts but never raw question content', async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyAId}/examinations/${examinationId}/preview`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(200);
        expect(res.body.data.blueprint.totalQuestions).toBe(2);
        expect(res.body.data.blueprint.sections[0].questionCount).toBe(2);
        const serialized = JSON.stringify(res.body.data);
        expect(serialized).not.toContain('correctAnswer');
      });

      it('a published blueprint can no longer be edited directly', async () => {
        await request(app.getHttpServer())
          .patch(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ totalMarks: 999 })
          .expect(400);
      });

      it('clone produces a new draft version carrying the same sections/allocations forward', async () => {
        const res = await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}/clone`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ revisionReason: 'Starting v2' })
          .expect(201);
        expect(res.body.data.versionNumber).toBe(2);
        expect(res.body.data.status).toBe('draft');

        const sections = await request(app.getHttpServer())
          .get(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${res.body.data.id}/sections`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(200);
        expect(sections.body.data).toHaveLength(1);

        const versions = await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(200);
        expect(versions.body.data).toHaveLength(2);
      });

      it("Academy B cannot read Academy A's examination (404)", async () => {
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyBId}/examinations/${examinationId}`)
          .set('Authorization', `Bearer ${ownerBToken}`)
          .expect(404);
      });
    });

    describe('reject and request-revision require a note', () => {
      let examinationId: string;
      let blueprintId: string;

      beforeAll(async () => {
        const exam = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ certificationId: certAId, name: `${prefix}-Exam 2`, examinationType: 'practice' })
          .expect(201);
        examinationId = exam.body.data.id;

        const bp = await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({
            totalQuestions: 1,
            totalMarks: 5,
            totalDurationMinutes: 10,
            passingThreshold: 3,
            passingThresholdType: 'marks',
          })
          .expect(201);
        blueprintId = bp.body.data.id;

        const section = await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}/sections`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ name: 'Only section', sequence: 0, questionCount: 1, marks: 5 })
          .expect(201);

        await request(app.getHttpServer())
          .post(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}/questions`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({
            selectionMethod: 'manual',
            sectionId: section.body.data.id,
            questionId: q1Id,
            marks: 5,
          })
          .expect(201);

        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations/${examinationId}/submit-review`)
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(201);
      });

      it('reject without a note is rejected (400)', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations/${examinationId}/reject`)
          .set('Authorization', `Bearer ${reviewerAToken}`)
          .send({})
          .expect(400);
      });

      it('request-revision without a note is rejected (400)', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations/${examinationId}/request-revision`)
          .set('Authorization', `Bearer ${reviewerAToken}`)
          .send({})
          .expect(400);
      });

      it('request-revision with a note moves the blueprint to changes_requested, and it becomes editable again', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyAId}/examinations/${examinationId}/request-revision`)
          .set('Authorization', `Bearer ${reviewerAToken}`)
          .send({ note: 'Please add a second question.' })
          .expect(201);

        const bp = await request(app.getHttpServer())
          .get(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .expect(200);
        expect(bp.body.data.status).toBe('changes_requested');

        await request(app.getHttpServer())
          .patch(
            `/api/v1/academies/${academyAId}/examinations/${examinationId}/blueprints/${blueprintId}`,
          )
          .set('Authorization', `Bearer ${ownerAToken}`)
          .send({ revisionReason: 'Addressed reviewer feedback.' })
          .expect(200);
      });
    });
  },
);
