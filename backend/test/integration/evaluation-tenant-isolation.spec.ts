import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Milestone 10 §5/§7 — real PostgreSQL RLS and trigger proof for the new
 * evaluation/result tables (`evaluations`, `examination_results`,
 * `result_sections`, `result_questions`, `evaluation_criteria`,
 * `criterion_marks`, `re_evaluation_requests`, `result_release_events`)
 * and the Milestone 09 trigger fix on `candidate_responses`. Builds its
 * fixture directly (not through `EvaluationEngineService`) since the
 * subject here is RLS/trigger enforcement, not scoring correctness —
 * `objective-scoring.spec.ts`/`scoring-engine.spec.ts` already cover that
 * exhaustively as pure functions, and the e2e suite proves the full
 * pipeline end to end.
 */
const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

describe.skipIf(!canRun)(
  'Evaluation and result tenant isolation via real PostgreSQL RLS (integration — requires a live database)',
  () => {
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const appUser = new PrismaClient({
      datasources: { db: { url: process.env.APP_DATABASE_URL } },
    });
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

    const prefix = 'eval-rls-it';

    async function setContext(
      tx: { $executeRaw: PrismaClient['$executeRaw'] },
      ctx: { userId?: string; academyId?: string },
    ): Promise<void> {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${ctx.userId ?? ''}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_academy_id', ${ctx.academyId ?? ''}, true)`;
    }

    let academyAId: string;
    let academyBId: string;
    let candidateAId: string;
    let candidateBId: string;
    let staffAId: string;
    let questionId: string;
    let questionVersionId: string;
    let sectionId: string;
    let attemptAId: string;
    let resultAId: string;
    let resultQuestionId: string;
    let criterionId: string;
    let resultVersionCounter = 1;

    async function cleanup(): Promise<void> {
      await owner.$executeRawUnsafe(`SET session_replication_role = 'replica'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM criterion_marks WHERE result_question_id IN (SELECT id FROM result_questions WHERE result_id IN (SELECT id FROM examination_results WHERE academy_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM re_evaluation_requests WHERE attempt_id IN (SELECT id FROM examination_attempts WHERE academy_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM result_release_events WHERE result_id IN (SELECT id FROM examination_results WHERE academy_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM result_questions WHERE result_id IN (SELECT id FROM examination_results WHERE academy_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM result_sections WHERE result_id IN (SELECT id FROM examination_results WHERE academy_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_results WHERE academy_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM evaluations WHERE attempt_id IN (SELECT id FROM examination_attempts WHERE academy_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM candidate_responses WHERE attempt_id IN (SELECT id FROM examination_attempts WHERE academy_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_attempts WHERE academy_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_questions WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_sections WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `UPDATE examinations SET current_version_id = NULL WHERE academy_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM examinations WHERE academy_id LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM evaluation_criteria WHERE question_version_id IN (SELECT id FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_options WHERE question_version_id IN (SELECT id FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `UPDATE questions SET current_version_id = NULL WHERE bank_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(`SET session_replication_role = 'origin'`);
      await admin.$executeRawUnsafe(`DELETE FROM questions WHERE bank_id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM question_banks WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM certifications WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}%'`);
    }

    beforeAll(async () => {
      await cleanup();

      const academyA = await admin.academy.create({
        data: { id: `${prefix}-academy-a`, name: 'A', status: 'active' },
      });
      academyAId = academyA.id;
      const academyB = await admin.academy.create({
        data: { id: `${prefix}-academy-b`, name: 'B', status: 'active' },
      });
      academyBId = academyB.id;

      const candidateA = await admin.user.create({
        data: { id: `${prefix}-cand-a`, email: `${prefix}-a@example.com` },
      });
      candidateAId = candidateA.id;
      const candidateB = await admin.user.create({
        data: { id: `${prefix}-cand-b`, email: `${prefix}-b@example.com` },
      });
      candidateBId = candidateB.id;
      const staffA = await admin.user.create({
        data: { id: `${prefix}-staff-a`, email: `${prefix}-staff-a@example.com` },
      });
      staffAId = staffA.id;

      const certification = await admin.certification.create({
        data: { id: `${prefix}-cert`, ownerType: 'academy', academyId: academyAId, name: 'Cert' },
      });
      const bank = await admin.questionBank.create({
        data: { id: `${prefix}-bank`, ownerType: 'academy', academyId: academyAId, name: 'Bank' },
      });
      const question = await admin.question.create({
        data: {
          bankId: bank.id,
          academyId: academyAId,
          authorId: staffAId,
          type: 'short_answer',
          status: 'published',
        },
      });
      questionId = question.id;
      const qv = await admin.questionVersion.create({
        data: {
          questionId: question.id,
          versionNumber: 1,
          authorId: staffAId,
          status: 'draft',
          content: { text: 'Explain X' },
        },
      });
      questionVersionId = qv.id;
      await admin.questionVersion.update({ where: { id: qv.id }, data: { status: 'published' } });
      await admin.question.update({
        where: { id: question.id },
        data: { currentVersionId: qv.id },
      });

      const examination = await admin.examination.create({
        data: {
          id: `${prefix}-exam`,
          academyId: academyAId,
          certificationId: certification.id,
          authorId: staffAId,
          name: 'Exam',
          examinationType: 'mock',
          status: 'active',
        },
      });
      const version = await admin.examinationVersion.create({
        data: {
          examinationId: examination.id,
          versionNumber: 1,
          authorId: staffAId,
          status: 'draft',
          totalQuestions: 1,
          totalMarks: 5,
          totalDurationMinutes: 30,
          passingThreshold: 3,
          passingThresholdType: 'marks',
        },
      });
      await admin.examination.update({
        where: { id: examination.id },
        data: { currentVersionId: version.id },
      });
      const section = await admin.examinationSection.create({
        data: {
          examinationVersionId: version.id,
          name: 'S1',
          sequence: 0,
          questionCount: 1,
          marks: 5,
        },
      });
      sectionId = section.id;
      await admin.examinationQuestion.create({
        data: {
          examinationVersionId: version.id,
          sectionId: section.id,
          questionId: question.id,
          questionVersionId: qv.id,
          marks: 5,
        },
      });
      await admin.examinationVersion.update({
        where: { id: version.id },
        data: { status: 'published' },
      });

      const attemptA = await admin.examinationAttempt.create({
        data: {
          candidateId: candidateAId,
          examinationId: examination.id,
          examinationVersionId: version.id,
          academyId: academyAId,
          attemptNumber: 1,
          status: 'in_progress',
          startedAt: new Date(),
          deadlineAt: new Date(Date.now() + 30 * 60_000),
          questionOrder: [qv.id],
          optionOrder: {},
        },
      });
      attemptAId = attemptA.id;

      const response = await admin.candidateResponse.create({
        data: {
          attemptId: attemptAId,
          questionId: question.id,
          questionVersionId: qv.id,
          response: { text: 'My answer' },
        },
      });

      await admin.examinationAttempt.update({
        where: { id: attemptAId },
        data: { status: 'submitted', submittedAt: new Date() },
      });

      const evaluation = await admin.evaluation.create({
        data: { attemptId: attemptAId, status: 'completed' },
      });

      const result = await admin.examinationResult.create({
        data: {
          evaluationId: evaluation.id,
          attemptId: attemptAId,
          candidateId: candidateAId,
          examinationId: examination.id,
          examinationVersionId: version.id,
          academyId: academyAId,
          resultVersion: 1,
          isCurrent: true,
          totalMarksAwarded: 0,
          totalMaxMarks: 5,
          percentage: 0,
          classification: 'pending_manual_evaluation',
          scoringConfigSnapshot: {},
          evaluatedAt: new Date(),
        },
      });
      resultAId = result.id;

      await admin.resultSection.create({
        data: {
          resultId: result.id,
          sectionId: section.id,
          marksAwarded: 0,
          maxMarks: 5,
          percentage: 0,
        },
      });
      const resultQuestion = await admin.resultQuestion.create({
        data: {
          resultId: result.id,
          questionId: question.id,
          questionVersionId: qv.id,
          sequence: 0,
          maxMarks: 5,
          requiresManualReview: true,
          manualEvaluationStatus: 'pending',
        },
      });
      resultQuestionId = resultQuestion.id;

      const criterion = await admin.evaluationCriterion.create({
        data: { questionVersionId: qv.id, label: 'Clarity', maxMarks: 5, sequence: 0 },
      });
      criterionId = criterion.id;

      void response; // fixture completeness only — not asserted directly
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await appUser.$disconnect();
      await owner.$disconnect();
    });

    /**
     * A fresh, independent `ExaminationResult` + section + question row
     * (never `isCurrent`, so it never collides with `resultAId`'s own
     * partial unique index slot) — the immutability-trigger tests use
     * one each rather than mutating/resetting `resultAId`, since once a
     * result is finalized, the trigger correctly makes that irreversible
     * by design.
     */
    async function makeResult() {
      const attempt = await admin.examinationAttempt.findUniqueOrThrow({
        where: { id: attemptAId },
      });
      const evaluation = await admin.evaluation.create({
        data: { attemptId: attemptAId, status: 'completed' },
      });
      const result = await admin.examinationResult.create({
        data: {
          evaluationId: evaluation.id,
          attemptId: attemptAId,
          candidateId: candidateAId,
          examinationId: attempt.examinationId,
          examinationVersionId: attempt.examinationVersionId,
          academyId: academyAId,
          resultVersion: ++resultVersionCounter,
          isCurrent: false,
          totalMarksAwarded: 0,
          totalMaxMarks: 5,
          percentage: 0,
          classification: 'pending_manual_evaluation',
          scoringConfigSnapshot: {},
          evaluatedAt: new Date(),
        },
      });
      const section = await admin.resultSection.create({
        data: { resultId: result.id, sectionId, marksAwarded: 0, maxMarks: 5, percentage: 0 },
      });
      const resultQuestion = await admin.resultQuestion.create({
        data: {
          resultId: result.id,
          questionId,
          questionVersionId,
          sequence: 0,
          maxMarks: 5,
          requiresManualReview: true,
          manualEvaluationStatus: 'pending',
        },
      });
      return { result, section, resultQuestion };
    }

    it('evaluations: visible to the owning candidate and the owning academy, not to an unrelated candidate', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        expect(await tx.evaluation.findMany({ where: { attemptId: attemptAId } })).toHaveLength(1);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateBId });
        expect(await tx.evaluation.findMany({ where: { attemptId: attemptAId } })).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyAId });
        expect(await tx.evaluation.findMany({ where: { attemptId: attemptAId } })).toHaveLength(1);
      });
    });

    it("examination_results/result_sections/result_questions: candidate B cannot see candidate A's result at all", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateBId });
        expect(await tx.examinationResult.findMany({ where: { id: resultAId } })).toHaveLength(0);
        expect(await tx.resultSection.findMany({ where: { resultId: resultAId } })).toHaveLength(0);
        expect(await tx.resultQuestion.findMany({ where: { resultId: resultAId } })).toHaveLength(
          0,
        );
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        expect(await tx.examinationResult.findMany({ where: { id: resultAId } })).toHaveLength(1);
      });
    });

    it("examination_results: academy B cannot see academy A's result, academy A can", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyBId });
        expect(await tx.examinationResult.findMany({ where: { id: resultAId } })).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyAId });
        expect(await tx.examinationResult.findMany({ where: { id: resultAId } })).toHaveLength(1);
      });
    });

    it('app_admin bypasses RLS entirely', async () => {
      expect(await admin.examinationResult.findMany({ where: { id: resultAId } })).toHaveLength(1);
    });

    it("criterion_marks: academy-staff-only — candidate A cannot see her own question's criterion marks", async () => {
      await admin.criterionMark.create({
        data: { resultQuestionId, criterionId, awardedMarks: 5, evaluatorId: staffAId },
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        expect(await tx.criterionMark.findMany({ where: { resultQuestionId } })).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyAId });
        expect(await tx.criterionMark.findMany({ where: { resultQuestionId } })).toHaveLength(1);
      });
    });

    it("evaluation_criteria: academy-scoped — academy B cannot see academy A's rubric, academy A can", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyBId });
        expect(await tx.evaluationCriterion.findMany({ where: { id: criterionId } })).toHaveLength(
          0,
        );
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyAId });
        expect(await tx.evaluationCriterion.findMany({ where: { id: criterionId } })).toHaveLength(
          1,
        );
      });
    });

    it('trigger: examination_results scoring fields lock once classification leaves pending_manual_evaluation, release fields stay mutable', async () => {
      const { result } = await makeResult();
      await admin.examinationResult.update({
        where: { id: result.id },
        data: { totalMarksAwarded: 5, percentage: 100, classification: 'pass' },
      });
      await expect(
        admin.examinationResult.update({
          where: { id: result.id },
          data: { totalMarksAwarded: 3 },
        }),
      ).rejects.toThrow(/finalized/);

      await expect(
        admin.examinationResult.update({
          where: { id: result.id },
          data: { releaseStatus: 'approved' },
        }),
      ).resolves.toBeDefined();
    });

    it('trigger: result_questions lock once manual_evaluation_status is completed, allocation fields are always immutable', async () => {
      const { resultQuestion } = await makeResult();
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyAId });
        await tx.resultQuestion.update({
          where: { id: resultQuestion.id },
          data: { marksAwarded: 5, manualEvaluationStatus: 'completed' },
        });
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyAId });
        await expect(
          tx.resultQuestion.update({ where: { id: resultQuestion.id }, data: { maxMarks: 10 } }),
        ).rejects.toThrow(/completed manual evaluation/);
      });
    });

    it('trigger: criterion_marks cannot be written once the parent result_question is completed', async () => {
      const { resultQuestion } = await makeResult();
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyAId });
        await tx.resultQuestion.update({
          where: { id: resultQuestion.id },
          data: { manualEvaluationStatus: 'completed' },
        });
      });
      await expect(
        admin.criterionMark.create({
          data: {
            resultQuestionId: resultQuestion.id,
            criterionId,
            awardedMarks: 5,
            evaluatorId: staffAId,
          },
        }),
      ).rejects.toThrow(/cannot be modified/);
    });

    it('trigger: result_sections lock once the parent result is finalized', async () => {
      const { result, section } = await makeResult();
      await admin.examinationResult.update({
        where: { id: result.id },
        data: { totalMarksAwarded: 5, percentage: 100, classification: 'pass' },
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyAId });
        await expect(
          tx.resultSection.update({ where: { id: section.id }, data: { marksAwarded: 1 } }),
        ).rejects.toThrow(/finalized/);
      });
    });

    it('trigger: result_sections accept an update while the parent result is still pending manual evaluation', async () => {
      const { section } = await makeResult();
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: staffAId, academyId: academyAId });
        await expect(
          tx.resultSection.update({ where: { id: section.id }, data: { marksAwarded: 2 } }),
        ).resolves.toBeDefined();
      });
    });

    it('milestone 09 fix: a terminal attempt still accepts a score-only candidate_responses update, but not an answer change', async () => {
      await expect(
        admin.candidateResponse.updateMany({
          where: { attemptId: attemptAId },
          data: { markedScore: 4 },
        }),
      ).resolves.toMatchObject({ count: 1 });

      await expect(
        admin.candidateResponse.updateMany({
          where: { attemptId: attemptAId },
          data: { response: { text: 'changed' } },
        }),
      ).rejects.toThrow(/no longer accepts response changes/);
    });

    it('partial unique index: at most one isCurrent result per attempt', async () => {
      const attempt = await admin.examinationAttempt.findUniqueOrThrow({
        where: { id: attemptAId },
      });
      const evaluation = await admin.evaluation.create({
        data: { attemptId: attemptAId, status: 'completed' },
      });
      await expect(
        admin.examinationResult.create({
          data: {
            evaluationId: evaluation.id,
            attemptId: attemptAId,
            candidateId: candidateAId,
            examinationId: attempt.examinationId,
            examinationVersionId: attempt.examinationVersionId,
            academyId: academyAId,
            resultVersion: ++resultVersionCounter,
            isCurrent: true,
            totalMarksAwarded: 0,
            totalMaxMarks: 5,
            percentage: 0,
            classification: 'pending_manual_evaluation',
            scoringConfigSnapshot: {},
            evaluatedAt: new Date(),
          },
        }),
      ).rejects.toThrow();
    });

    it('partial unique index: at most one active (pending/processing) evaluation per attempt', async () => {
      await expect(
        admin.evaluation.create({ data: { attemptId: attemptAId, status: 'pending' } }),
      ).resolves.toBeDefined();
      await expect(
        admin.evaluation.create({ data: { attemptId: attemptAId, status: 'pending' } }),
      ).rejects.toThrow();
    });
  },
);
