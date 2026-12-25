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
import { AuditService } from '../../src/modules/audit/audit.service';
import { EvaluationEngineService } from '../../src/modules/evaluation/evaluation-engine.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { createTestKeySet, signTestToken } from '../support/test-jwt';

const canRun = Boolean(
  process.env.APP_DATABASE_URL &&
  process.env.APP_ADMIN_DATABASE_URL &&
  process.env.KEYCLOAK_URL &&
  process.env.KEYCLOAK_REALM,
);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

/**
 * Milestone 10 e2e — the full evaluation/scoring/results pipeline through
 * the real HTTP surface and real RBAC/RLS. Submission and the manual
 * review/release/re-evaluation workflow go through supertest against the
 * live app; the asynchronous BullMQ hop itself is proven separately
 * (`queue.spec.ts`, the manual worker-boot check in the M10 report) — here
 * `EvaluationEngineService.runEvaluation` is invoked directly right after
 * submit, the same "processor invoked directly, not via a real worker"
 * convention `bulk-import.spec.ts`/`question-import.spec.ts` already use.
 */
describe.skipIf(!canRun)(
  'Examination Evaluation, Scoring and Results (e2e — requires live PostgreSQL/Redis and a configured issuer)',
  () => {
    let app: INestApplication;
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const engine = new EvaluationEngineService(
      new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string)),
      new AuditService(
        new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string)),
      ),
    );
    const prefix = 'e2e-eval';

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

    async function evaluateAttempt(attemptId: string) {
      const evaluation = await admin.evaluation.findFirstOrThrow({
        where: { attemptId, status: { in: ['pending', 'processing'] } },
        orderBy: { createdAt: 'desc' },
      });
      const pendingReEval = await admin.reEvaluationRequest.findFirst({
        where: { attemptId, status: 'pending' },
      });
      await engine.runEvaluation({
        evaluationId: evaluation.id,
        reEvaluationRequestId: pendingReEval?.id,
      });
      return evaluation.id;
    }

    async function cleanup() {
      await owner.$executeRawUnsafe(`SET session_replication_role = replica`);
      for (const sql of [
        `DELETE FROM criterion_marks WHERE result_question_id IN (SELECT id FROM result_questions WHERE result_id IN (SELECT id FROM examination_results WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
        `DELETE FROM re_evaluation_requests WHERE attempt_id IN (SELECT id FROM examination_attempts WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
        `DELETE FROM result_release_events WHERE result_id IN (SELECT id FROM examination_results WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
        `DELETE FROM result_questions WHERE result_id IN (SELECT id FROM examination_results WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
        `DELETE FROM result_sections WHERE result_id IN (SELECT id FROM examination_results WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
        `DELETE FROM examination_results WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
        `DELETE FROM evaluations WHERE attempt_id IN (SELECT id FROM examination_attempts WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
        `DELETE FROM candidate_responses WHERE attempt_id IN (SELECT id FROM examination_attempts WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
        `DELETE FROM examination_attempts WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
        `DELETE FROM enrollments WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
        `DELETE FROM examination_questions WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
        `DELETE FROM examination_evaluation_rules WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
        `DELETE FROM examination_sections WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')))`,
      ]) {
        await owner.$executeRawUnsafe(sql);
      }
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
        `DELETE FROM evaluation_criteria WHERE question_version_id IN (SELECT id FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE name LIKE '${prefix}-%')))`,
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
    let ownerToken: string;
    let reviewerToken: string;
    let candidateAToken: string;
    let candidateBToken: string;
    let examinationId: string;
    let qvIds: Record<string, string> = {};
    let optionIds: Record<string, string[]> = {};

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

      ownerToken = await authed(`${prefix}-owner@example.com`, `${prefix}-owner-sub`);
      const ownerUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-owner@example.com` },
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

      reviewerToken = await authed(`${prefix}-reviewer@example.com`, `${prefix}-reviewer-sub`);
      const reviewerUser = await admin.user.findUniqueOrThrow({
        where: { email: `${prefix}-reviewer@example.com` },
      });
      const reviewerRole = await admin.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Reviewer', academyId: null },
      });
      await admin.academyMember.create({
        data: { userId: reviewerUser.id, academyId, status: 'active' },
      });
      await admin.userRole.create({
        data: { userId: reviewerUser.id, roleId: reviewerRole.id, academyId, status: 'active' },
      });

      candidateAToken = await authed(
        `${prefix}-candidateA@example.com`,
        `${prefix}-candidateA-sub`,
      );
      candidateBToken = await authed(
        `${prefix}-candidateB@example.com`,
        `${prefix}-candidateB-sub`,
      );

      // --- Exam fixture: 6 objective types (5 marks each, S1) + 1 subjective short_answer (5 marks, S2). ---
      const certification = await admin.certification.create({
        data: { id: `${prefix}-cert`, ownerType: 'academy', academyId, name: `${prefix}-cert` },
      });
      const bank = await admin.questionBank.create({
        data: { ownerType: 'academy', academyId, name: `${prefix}-bank` },
      });

      async function makeQuestion(
        type: string,
        content: Record<string, unknown>,
        options: Array<{ label: string; isCorrect?: boolean; order: number; matchKey?: string }>,
      ) {
        const q = await admin.question.create({
          data: {
            bankId: bank.id,
            academyId,
            authorId: ownerUser.id,
            type: type as never,
            status: 'published',
          },
        });
        const v = await admin.questionVersion.create({
          data: {
            questionId: q.id,
            versionNumber: 1,
            authorId: ownerUser.id,
            status: 'draft',
            content: content as object,
          },
        });
        const createdOptions = [];
        for (const o of options) {
          createdOptions.push(
            await admin.questionOption.create({
              data: {
                questionVersionId: v.id,
                label: o.label,
                isCorrect: o.isCorrect ?? false,
                order: o.order,
                matchKey: o.matchKey,
              },
            }),
          );
        }
        await admin.questionVersion.update({ where: { id: v.id }, data: { status: 'published' } });
        await admin.question.update({ where: { id: q.id }, data: { currentVersionId: v.id } });
        return { questionId: q.id, versionId: v.id, options: createdOptions };
      }

      const sc = await makeQuestion('single_choice', { text: '2+2=?' }, [
        { label: '4', isCorrect: true, order: 0 },
        { label: '5', order: 1 },
      ]);
      const ms = await makeQuestion('multiple_select', { text: 'Pick primes' }, [
        { label: '2', isCorrect: true, order: 0 },
        { label: '3', isCorrect: true, order: 1 },
        { label: '4', order: 2 },
      ]);
      const tf = await makeQuestion('true_false', { text: 'Sky is blue', correctAnswer: true }, []);
      const fb = await makeQuestion(
        'fill_blank',
        { text: 'Capital of France', acceptedAnswers: ['paris'] },
        [],
      );
      const mt = await makeQuestion('matching', { text: 'Match capitals' }, [
        { label: 'France', order: 0, matchKey: 'k1' },
        { label: 'Paris', order: 1, matchKey: 'k1' },
        { label: 'Italy', order: 2, matchKey: 'k2' },
        { label: 'Rome', order: 3, matchKey: 'k2' },
      ]);
      const ord = await makeQuestion('ordering', { text: 'Order steps' }, [
        { label: 'Step 1', order: 0 },
        { label: 'Step 2', order: 1 },
        { label: 'Step 3', order: 2 },
      ]);
      const sa = await makeQuestion('short_answer', { text: 'Explain gravity' }, []);

      qvIds = {
        single_choice: sc.versionId,
        multiple_select: ms.versionId,
        true_false: tf.versionId,
        fill_blank: fb.versionId,
        matching: mt.versionId,
        ordering: ord.versionId,
        short_answer: sa.versionId,
      };
      optionIds = {
        single_choice: sc.options.map((o) => o.id),
        multiple_select: ms.options.map((o) => o.id),
        matching: mt.options.map((o) => o.id),
        ordering: ord.options.map((o) => o.id),
      };

      const examination = await admin.examination.create({
        data: {
          academyId,
          certificationId: certification.id,
          authorId: ownerUser.id,
          name: `${prefix}-exam`,
          examinationType: 'mock',
          status: 'active',
        },
      });
      examinationId = examination.id;
      const version = await admin.examinationVersion.create({
        data: {
          examinationId: examination.id,
          versionNumber: 1,
          authorId: ownerUser.id,
          status: 'draft',
          totalQuestions: 7,
          totalMarks: 35,
          totalDurationMinutes: 60,
          passingThreshold: 25,
          passingThresholdType: 'marks',
          allowPartialCredit: false,
          negativeMarkingEnabled: false,
        },
      });
      await admin.examination.update({
        where: { id: examination.id },
        data: { currentVersionId: version.id },
      });
      await admin.examinationEvaluationRule.create({
        data: {
          examinationVersionId: version.id,
          method: 'simple_pass_fail',
          grades: { A: 90, B: 75, F: 0 },
        },
      });

      const s1 = await admin.examinationSection.create({
        data: {
          examinationVersionId: version.id,
          name: 'Objective',
          sequence: 0,
          questionCount: 6,
          marks: 30,
        },
      });
      const s2 = await admin.examinationSection.create({
        data: {
          examinationVersionId: version.id,
          name: 'Subjective',
          sequence: 1,
          questionCount: 1,
          marks: 5,
          passingThreshold: 3,
        },
      });

      let seq = 0;
      for (const { questionId: qid, versionId: vid } of [sc, ms, tf, fb, mt, ord]) {
        await admin.examinationQuestion.create({
          data: {
            examinationVersionId: version.id,
            sectionId: s1.id,
            questionId: qid,
            questionVersionId: vid,
            marks: 5,
            sequence: seq++,
          },
        });
      }
      await admin.examinationQuestion.create({
        data: {
          examinationVersionId: version.id,
          sectionId: s2.id,
          questionId: sa.questionId,
          questionVersionId: sa.versionId,
          marks: 5,
          sequence: seq,
        },
      });
      await admin.examinationVersion.update({
        where: { id: version.id },
        data: { status: 'published' },
      });
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await owner.$disconnect();
      await app.close();
    });

    let sessionId: string;
    let resultId: string;
    let criterionIds: string[];

    it('candidate A enrolls, starts a session, answers every question correctly, and submits', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/examinations/${examinationId}/enroll`)
        .set('Authorization', `Bearer ${candidateAToken}`)
        .expect(201);
      const session = await request(app.getHttpServer())
        .post(`/api/v1/examinations/${examinationId}/sessions`)
        .set('Authorization', `Bearer ${candidateAToken}`)
        .send({})
        .expect(201);
      sessionId = session.body.data.id;

      const answers: Record<string, unknown> = {
        single_choice: { selected: optionIds.single_choice![0] },
        multiple_select: {
          selected: [optionIds.multiple_select![0], optionIds.multiple_select![1]],
        },
        true_false: { value: true },
        fill_blank: { text: 'Paris' },
        matching: {
          pairs: [
            { left: optionIds.matching![0], right: optionIds.matching![1] },
            { left: optionIds.matching![2], right: optionIds.matching![3] },
          ],
        },
        ordering: { order: optionIds.ordering },
        short_answer: { text: 'Gravity pulls masses together.' },
      };
      for (const [type, qvId] of Object.entries(qvIds)) {
        await request(app.getHttpServer())
          .put(`/api/v1/sessions/${sessionId}/answers/${qvId}`)
          .set('Authorization', `Bearer ${candidateAToken}`)
          .send({ response: answers[type] })
          .expect(200);
      }

      const submitRes = await request(app.getHttpServer())
        .post(`/api/v1/sessions/${sessionId}/submit`)
        .set('Authorization', `Bearer ${candidateAToken}`)
        .expect(201);
      expect(submitRes.body.data.status).toBe('submitted');
    });

    it('the worker-side engine scores the attempt: objective questions complete, the subjective one awaits manual review', async () => {
      await evaluateAttempt(sessionId);
      const result = await admin.examinationResult.findFirstOrThrow({
        where: { attemptId: sessionId, isCurrent: true },
      });
      resultId = result.id;
      expect(result.classification).toBe('pending_manual_evaluation');
      expect(Number(result.totalMarksAwarded)).toBe(30);
      expect(Number(result.totalMaxMarks)).toBe(35);
      expect(result.releaseStatus).toBe('pending_review');
    });

    it('candidate A cannot see the result yet — not released', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/sessions/${sessionId}/result`)
        .set('Authorization', `Bearer ${candidateAToken}`)
        .expect(404);
    });

    it('owner defines a rubric for the short-answer question', async () => {
      const clarity = await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyId}/question-versions/${qvIds.short_answer}/criteria`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ label: 'Clarity', maxMarks: 2, sequence: 0 })
        .expect(201);
      const accuracy = await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyId}/question-versions/${qvIds.short_answer}/criteria`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ label: 'Accuracy', maxMarks: 3, sequence: 1 })
        .expect(201);
      criterionIds = [clarity.body.data.id, accuracy.body.data.id];
    });

    it('a candidate cannot reach any manual-evaluation or release endpoint — denied before the permission check even runs, since she holds no staff role for this academy (same "hide existence" behavior as M05/M09)', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/evaluations/pending`)
        .set('Authorization', `Bearer ${candidateAToken}`)
        .expect(404);
      await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyId}/results/${resultId}/release`)
        .set('Authorization', `Bearer ${candidateAToken}`)
        .send({})
        .expect(404);
    });

    let resultQuestionId: string;
    it('the reviewer finds the pending manual evaluation and submits full marks, finalizing the result', async () => {
      const pending = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/evaluations/pending`)
        .set('Authorization', `Bearer ${reviewerToken}`)
        .expect(200);
      expect(pending.body.data.data.length).toBeGreaterThanOrEqual(1);
      resultQuestionId = pending.body.data.data[0].id;

      const submitted = await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyId}/result-questions/${resultQuestionId}/marks`)
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({
          marks: [
            { criterionId: criterionIds[0], awardedMarks: 2 },
            { criterionId: criterionIds[1], awardedMarks: 3 },
          ],
          feedback: 'Well explained.',
        })
        .expect(201);
      expect(submitted.body.data.resultQuestion.manualEvaluationStatus).toBe('completed');
      expect(submitted.body.data.finalizedResult).not.toBeNull();

      const result = await admin.examinationResult.findUniqueOrThrow({ where: { id: resultId } });
      expect(Number(result.totalMarksAwarded)).toBe(35);
      expect(result.classification).toBe('pass');
      expect(result.grade).toBe('A');
      expect(result.evaluatorType).toBe('manual');
    });

    it('the reviewer cannot release (lacks result.release), only approve/evaluate', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyId}/results/${resultId}/release`)
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({})
        .expect(403);
    });

    it('owner approves then releases the result', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyId}/results/${resultId}/approve`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({})
        .expect(201);
      const released = await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyId}/results/${resultId}/release`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({})
        .expect(201);
      expect(released.body.data.releaseStatus).toBe('released');
    });

    it('candidate A now sees the full, correct result — no answer keys or evaluator-only fields leak', async () => {
      const summary = await request(app.getHttpServer())
        .get(`/api/v1/sessions/${sessionId}/result/summary`)
        .set('Authorization', `Bearer ${candidateAToken}`)
        .expect(200);
      expect(Number(summary.body.data.totalMarksAwarded)).toBe(35);
      expect(summary.body.data.classification).toBe('pass');
      expect(summary.body.data.grade).toBe('A');

      const questions = await request(app.getHttpServer())
        .get(`/api/v1/sessions/${sessionId}/result/questions`)
        .set('Authorization', `Bearer ${candidateAToken}`)
        .expect(200);
      expect(
        questions.body.data.filter((q: { isCorrect: boolean | null }) => q.isCorrect === true),
      ).toHaveLength(6);
      const serialized = JSON.stringify(questions.body);
      expect(serialized).not.toMatch(/matchKey/i);
      expect(serialized).not.toMatch(/acceptedAnswers/i);
      expect(serialized).not.toMatch(/criterionId/i);

      const sections = await request(app.getHttpServer())
        .get(`/api/v1/sessions/${sessionId}/result/sections`)
        .set('Authorization', `Bearer ${candidateAToken}`)
        .expect(200);
      expect(sections.body.data).toHaveLength(2);
    });

    it("candidate B cannot read candidate A's result by guessing the session id", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/sessions/${sessionId}/result`)
        .set('Authorization', `Bearer ${candidateBToken}`)
        .expect(404);
    });

    it('the academy can list/filter results and see full detail including criterion marks', async () => {
      const list = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/results?classification=pass`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(list.body.data.data.some((r: { id: string }) => r.id === resultId)).toBe(true);

      const detail = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/results/${resultId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(
        detail.body.data.questions.some(
          (q: { criterionMarks?: unknown[] }) => (q.criterionMarks?.length ?? 0) > 0,
        ),
      ).toBe(true);
    });

    it('reviewer initiates a re-evaluation: a new result version is created, the old one is preserved in history', async () => {
      const reEval = await request(app.getHttpServer())
        .post(`/api/v1/academies/${academyId}/attempts/${sessionId}/re-evaluate`)
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({ reason: 'Scoring config was corrected after initial release.' })
        .expect(201);
      expect(reEval.body.data.status).toBe('pending');

      await evaluateAttempt(sessionId);

      const history = await request(app.getHttpServer())
        .get(`/api/v1/academies/${academyId}/attempts/${sessionId}/result-history`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(history.body.data.length).toBeGreaterThanOrEqual(2);
      const original = history.body.data.find((r: { id: string }) => r.id === resultId);
      expect(original.isCurrent).toBe(false);
      const current = history.body.data.find((r: { isCurrent: boolean }) => r.isCurrent === true);
      expect(current.id).not.toBe(resultId);
      expect(current.resultVersion).toBeGreaterThan(original.resultVersion);

      const reEvalRequest = await admin.reEvaluationRequest.findFirstOrThrow({
        where: { attemptId: sessionId },
      });
      expect(reEvalRequest.status).toBe('completed');
      expect(reEvalRequest.newResultId).toBe(current.id);
    });

    it("candidate A's own history only shows released versions — the fresh re-evaluation result is not yet released", async () => {
      const history = await request(app.getHttpServer())
        .get(`/api/v1/sessions/${sessionId}/result/history`)
        .set('Authorization', `Bearer ${candidateAToken}`)
        .expect(200);
      expect(history.body.data).toHaveLength(1);
      expect(history.body.data[0].id).toBe(resultId);
    });
  },
);
