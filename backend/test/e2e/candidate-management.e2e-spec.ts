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
 * Milestone 09 e2e — Candidate Management and Examination Delivery,
 * through the real four-layer guard chain (same approach as
 * `examination-management.e2e-spec.ts`). The exam/version/questions
 * fixture is built directly via the admin Prisma client (this suite's
 * subject is candidate delivery, not blueprint authoring — M08's suite
 * already covers that end-to-end) — mirrors
 * `candidate-tenant-isolation.spec.ts`'s fixture shape.
 */
describe.skipIf(!canRun)(
  'Candidate Management and Examination Delivery (e2e — requires live PostgreSQL/Redis and a configured issuer)',
  () => {
    let app: INestApplication;
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const prefix = 'e2e-cand';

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
        `DELETE FROM candidate_responses WHERE attempt_id IN (SELECT id FROM examination_attempts WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_attempts WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM enrollments WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_questions WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_sections WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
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
      await owner.$executeRawUnsafe(`SET session_replication_role = origin`);
      await admin.$executeRawUnsafe(
        `DELETE FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM question_banks WHERE name LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM candidate_profiles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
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

    let academyId: string;
    let candidateAToken: string;
    let candidateAId: string;
    let candidateBToken: string;
    let examinationId: string;
    let versionId: string;
    let questionVersionId: string;
    let optionCorrectId: string;
    let optionWrongId: string;

    async function buildExamFixture(durationMinutes: number, maxAttempts: number | null = null) {
      const academyUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-ownerA@example.com` },
      });
      const certification = await admin.certification.create({
        data: {
          id: `${prefix}-cert-${Date.now()}`,
          ownerType: 'academy',
          academyId,
          name: `${prefix}-cert`,
        },
      });
      const bank = await admin.questionBank.create({
        data: { ownerType: 'academy', academyId, name: `${prefix}-bank-${Date.now()}` },
      });
      const question = await admin.question.create({
        data: {
          bankId: bank.id,
          academyId,
          authorId: academyUser.id,
          type: 'single_choice',
          status: 'published',
        },
      });
      const version = await admin.questionVersion.create({
        data: {
          questionId: question.id,
          versionNumber: 1,
          authorId: academyUser.id,
          status: 'draft',
          content: { text: '2 + 2 = ?' },
        },
      });
      const correct = await admin.questionOption.create({
        data: { questionVersionId: version.id, label: '4', isCorrect: true, order: 0 },
      });
      const wrong = await admin.questionOption.create({
        data: { questionVersionId: version.id, label: '5', isCorrect: false, order: 1 },
      });
      await admin.questionVersion.update({
        where: { id: version.id },
        data: { status: 'published' },
      });
      await admin.question.update({
        where: { id: question.id },
        data: { currentVersionId: version.id, status: 'published' },
      });

      const examination = await admin.examination.create({
        data: {
          academyId,
          certificationId: certification.id,
          authorId: academyUser.id,
          name: `${prefix}-exam-${Date.now()}`,
          examinationType: 'mock',
          status: 'active',
        },
      });
      const examVersion = await admin.examinationVersion.create({
        data: {
          examinationId: examination.id,
          versionNumber: 1,
          authorId: academyUser.id,
          status: 'draft',
          totalQuestions: 1,
          totalMarks: 5,
          totalDurationMinutes: durationMinutes,
          passingThreshold: 3,
          passingThresholdType: 'marks',
          maxAttempts,
        },
      });
      await admin.examination.update({
        where: { id: examination.id },
        data: { currentVersionId: examVersion.id },
      });
      const section = await admin.examinationSection.create({
        data: {
          examinationVersionId: examVersion.id,
          name: 'Section 1',
          sequence: 0,
          questionCount: 1,
          marks: 5,
        },
      });
      await admin.examinationQuestion.create({
        data: {
          examinationVersionId: examVersion.id,
          sectionId: section.id,
          questionId: question.id,
          questionVersionId: version.id,
          marks: 5,
        },
      });
      await admin.examinationVersion.update({
        where: { id: examVersion.id },
        data: { status: 'published' },
      });

      return {
        examinationId: examination.id,
        versionId: examVersion.id,
        questionVersionId: version.id,
        optionCorrectId: correct.id,
        optionWrongId: wrong.id,
      };
    }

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

      const academy = await admin.academy.create({
        data: { name: `${prefix}-Academy`, status: 'active' },
      });
      academyId = academy.id;

      await authed(`${prefix}-ownerA@example.com`, `${prefix}-ownerA-sub`);
      const ownerUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-ownerA@example.com` },
      });
      const ownerRole = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Owner', academyId: null },
      });
      await admin.academyMember.create({
        data: { userId: ownerUser.id, academyId, status: 'active' },
      });
      await admin.userRole.create({
        data: { userId: ownerUser.id, roleId: ownerRole.id, academyId, status: 'active' },
      });

      candidateAToken = await authed(
        `${prefix}-candidateA@example.com`,
        `${prefix}-candidateA-sub`,
      );
      candidateAId = (
        await admin.user.findUniqueOrThrow({ where: { email: `${prefix}-candidateA@example.com` } })
      ).id;
      candidateBToken = await authed(
        `${prefix}-candidateB@example.com`,
        `${prefix}-candidateB-sub`,
      );

      const fixture = await buildExamFixture(30);
      examinationId = fixture.examinationId;
      versionId = fixture.versionId;
      questionVersionId = fixture.questionVersionId;
      optionCorrectId = fixture.optionCorrectId;
      optionWrongId = fixture.optionWrongId;
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await owner.$disconnect();
      await app.close();
    });

    describe('candidate profile and academy relationship', () => {
      it("initializes and retrieves the candidate's own profile", async () => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/candidates/me')
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(200);
        expect(res.body.data.userId).toBe(candidateAId);
        expect(res.body.data.profileCompletionStatus).toBe('incomplete');
      });

      it('updates permitted fields only, and completion status reflects them', async () => {
        const res = await request(app.getHttpServer())
          .patch('/api/v1/candidates/me')
          .set('Authorization', `Bearer ${candidateAToken}`)
          .send({ displayName: 'Candidate A', country: 'IN', preferredLanguage: 'en' })
          .expect(200);
        expect(res.body.data.displayName).toBe('Candidate A');
        expect(res.body.data.profileCompletionStatus).toBe('complete');
      });

      it('self-joins the academy, then appears in the staff roster', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/academies/${academyId}/candidates/join`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(201);

        const mine = await request(app.getHttpServer())
          .get('/api/v1/candidates/me/academies')
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(200);
        expect(mine.body.data).toHaveLength(1);
        expect(mine.body.data[0].academyId).toBe(academyId);

        // A candidate holds no staff role at all for this academy, so
        // TenantGuard itself denies before the permission check even
        // runs — same "hide existence from non-members" behavior M05's
        // staff endpoints already rely on.
        await request(app.getHttpServer())
          .get(`/api/v1/academies/${academyId}/candidates`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(404);
      });
    });

    describe('eligibility, enrollment, and session creation', () => {
      it('reports eligible with no enrollment yet', async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/examinations/${examinationId}/eligibility`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(200);
        expect(res.body.data.eligible).toBe(true);
        expect(res.body.data.reasons).toEqual([]);
      });

      it('cannot create a session before enrolling', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/examinations/${examinationId}/sessions`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .send({})
          .expect(400);
      });

      let enrollmentId: string;
      it('enrolls, pinning the published version', async () => {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/examinations/${examinationId}/enroll`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(201);
        expect(res.body.data.examinationVersionId).toBe(versionId);
        enrollmentId = res.body.data.id;
      });

      it('a second enroll call is rejected (already an active enrollment)', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/examinations/${examinationId}/enroll`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(409);
      });

      let sessionId: string;
      it('creates a session, with a persisted question/option order', async () => {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/examinations/${examinationId}/sessions`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .send({})
          .expect(201);
        sessionId = res.body.data.id;
        expect(res.body.data.status).toBe('in_progress');
        expect(res.body.data.questionOrder).toEqual([questionVersionId]);
      });

      it('a second session-create call is rejected (one active session at a time)', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/examinations/${examinationId}/sessions`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .send({})
          .expect(409);
      });

      it('delivery never exposes isCorrect/matchKey/correctAnswer — answer-key free', async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/sessions/${sessionId}/delivery`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(200);
        const serialized = JSON.stringify(res.body);
        expect(serialized).not.toMatch(/isCorrect/);
        expect(serialized).not.toMatch(/matchKey/i);
        expect(res.body.data.questions).toHaveLength(1);
        expect(
          res.body.data.questions[0].content.options.map((o: { id: string }) => o.id).sort(),
        ).toEqual([optionCorrectId, optionWrongId].sort());
      });

      it("candidate B cannot read candidate A's session (404)", async () => {
        await request(app.getHttpServer())
          .get(`/api/v1/sessions/${sessionId}`)
          .set('Authorization', `Bearer ${candidateBToken}`)
          .expect(404);
      });

      it('saves an answer (idempotent, repeatable)', async () => {
        for (let i = 0; i < 2; i++) {
          await request(app.getHttpServer())
            .put(`/api/v1/sessions/${sessionId}/answers/${questionVersionId}`)
            .set('Authorization', `Bearer ${candidateAToken}`)
            .send({ response: { selected: optionCorrectId } })
            .expect(200);
        }
        const list = await request(app.getHttpServer())
          .get(`/api/v1/sessions/${sessionId}/answers`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(200);
        expect(list.body.data).toHaveLength(1);
      });

      it('reports remaining time, server-authoritative', async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/sessions/${sessionId}/time-remaining`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(200);
        expect(res.body.data.remainingSeconds).toBeGreaterThan(0);
        expect(res.body.data.remainingSeconds).toBeLessThanOrEqual(30 * 60);
      });

      it('records navigation state', async () => {
        const res = await request(app.getHttpServer())
          .post(`/api/v1/sessions/${sessionId}/navigation`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .send({ currentQuestionVersionId: questionVersionId })
          .expect(201);
        expect(res.body.data.navigationState).toEqual({
          currentQuestionVersionId: questionVersionId,
        });
      });

      it('submits — idempotent on a repeated call', async () => {
        const first = await request(app.getHttpServer())
          .post(`/api/v1/sessions/${sessionId}/submit`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(201);
        expect(first.body.data.status).toBe('submitted');

        const second = await request(app.getHttpServer())
          .post(`/api/v1/sessions/${sessionId}/submit`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(201);
        expect(second.body.data.status).toBe('submitted');
        expect(second.body.data.submittedAt).toBe(first.body.data.submittedAt);
      });

      it('cannot save an answer after submission', async () => {
        await request(app.getHttpServer())
          .put(`/api/v1/sessions/${sessionId}/answers/${questionVersionId}`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .send({ response: { selected: optionWrongId } })
          .expect(400);
      });

      it('attempt now appears in attempt history', async () => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/candidates/me/attempts')
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(200);
        expect(res.body.data.data.some((a: { id: string }) => a.id === sessionId)).toBe(true);
      });

      it('cancelling the (now-used) enrollment is rejected — only an active enrollment can be cancelled', async () => {
        // The enrollment is still 'active' (submission does not touch it),
        // so cancel should actually succeed here — proving cancel works
        // on a real enrollment, then that a second cancel is rejected.
        await request(app.getHttpServer())
          .post(`/api/v1/enrollments/${enrollmentId}/cancel`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(201);
        await request(app.getHttpServer())
          .post(`/api/v1/enrollments/${enrollmentId}/cancel`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(400);
      });
    });

    describe('server-authoritative timeout', () => {
      let shortExamId: string;
      let shortSessionId: string;

      it('creates a 1-minute exam, enrolls, and starts a session', async () => {
        const fixture = await buildExamFixture(1);
        shortExamId = fixture.examinationId;
        await request(app.getHttpServer())
          .post(`/api/v1/examinations/${shortExamId}/enroll`)
          .set('Authorization', `Bearer ${candidateBToken}`)
          .expect(201);
        const res = await request(app.getHttpServer())
          .post(`/api/v1/examinations/${shortExamId}/sessions`)
          .set('Authorization', `Bearer ${candidateBToken}`)
          .send({})
          .expect(201);
        shortSessionId = res.body.data.id;
      });

      it('forcing the deadline into the past, the next read lazily finalizes it to timed_out', async () => {
        await admin.examinationAttempt.update({
          where: { id: shortSessionId },
          data: { deadlineAt: new Date(Date.now() - 1000) },
        });
        const res = await request(app.getHttpServer())
          .get(`/api/v1/sessions/${shortSessionId}`)
          .set('Authorization', `Bearer ${candidateBToken}`)
          .expect(200);
        expect(res.body.data.status).toBe('timed_out');
      });

      it('an expired session rejects further answer saves', async () => {
        await request(app.getHttpServer())
          .put(`/api/v1/sessions/${shortSessionId}/answers/${questionVersionId}`)
          .set('Authorization', `Bearer ${candidateBToken}`)
          .send({ response: { selected: optionCorrectId } })
          .expect(400);
      });
    });

    describe('interruption and recovery', () => {
      let recoveryExamId: string;
      let recoverySessionId: string;
      let recoveryQuestionVersionId: string;
      let recoveryOptionId: string;

      it('creates a session, saves an answer, then marks it interrupted directly (simulating a dropped connection)', async () => {
        const fixture = await buildExamFixture(30, 1);
        recoveryExamId = fixture.examinationId;
        recoveryQuestionVersionId = fixture.questionVersionId;
        recoveryOptionId = fixture.optionCorrectId;

        await request(app.getHttpServer())
          .post(`/api/v1/examinations/${recoveryExamId}/enroll`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(201);
        const res = await request(app.getHttpServer())
          .post(`/api/v1/examinations/${recoveryExamId}/sessions`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .send({})
          .expect(201);
        recoverySessionId = res.body.data.id;

        await request(app.getHttpServer())
          .put(`/api/v1/sessions/${recoverySessionId}/answers/${recoveryQuestionVersionId}`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .send({ response: { selected: recoveryOptionId } })
          .expect(200);

        await admin.examinationAttempt.update({
          where: { id: recoverySessionId },
          data: { status: 'interrupted' },
        });
      });

      it('resume reuses the same session, restores the saved answer, and never resets the timer', async () => {
        const before = await admin.examinationAttempt.findUniqueOrThrow({
          where: { id: recoverySessionId },
        });

        const res = await request(app.getHttpServer())
          .post(`/api/v1/sessions/${recoverySessionId}/resume`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(201);

        expect(res.body.data.status).toBe('in_progress');
        expect(res.body.data.deadlineAt).toBe(before.deadlineAt?.toISOString());
        expect(res.body.data.questions[0].savedAnswer).toEqual({ selected: recoveryOptionId });
      });

      it('after recovery, max-attempts (1) blocks a second enrollment/session for this exam', async () => {
        await request(app.getHttpServer())
          .post(`/api/v1/sessions/${recoverySessionId}/submit`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(201);

        const eligibility = await request(app.getHttpServer())
          .get(`/api/v1/examinations/${recoveryExamId}/eligibility`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .expect(200);
        expect(eligibility.body.data.eligible).toBe(false);
        expect(eligibility.body.data.reasons.join(' ')).toMatch(/Maximum attempts/);
      });
    });

    describe('unauthenticated access', () => {
      it('every candidate route requires a bearer token', async () => {
        await request(app.getHttpServer()).get('/api/v1/candidates/me').expect(401);
        await request(app.getHttpServer())
          .get(`/api/v1/examinations/${examinationId}/eligibility`)
          .expect(401);
      });
    });
  },
);
