import { PrismaClient } from '@prisma/client';
import type { Job } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiEvaluationSuggestionsProcessor } from '../../src/modules/ai/ai-evaluation-suggestions.processor';
import { AiEvaluationSuggestionsService } from '../../src/modules/ai/ai-evaluation-suggestions.service';
import { AiUsageService } from '../../src/modules/ai/ai-usage.service';
import type { AiEvaluationSuggestionRunJobData } from '../../src/modules/ai/ai.constants';
import { AiProviderRegistry } from '../../src/modules/ai/provider/ai-provider-registry.service';
import { SimulatedAiProvider } from '../../src/modules/ai/provider/simulated-ai-provider.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { ManualEvaluationService } from '../../src/modules/evaluation/manual-evaluation.service';
import { EntitlementsService } from '../../src/modules/subscriptions/entitlements.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';

const canRun = Boolean(
  process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL && process.env.DATABASE_URL,
);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

function fakeAiConfig() {
  const ai = {
    provider: 'simulated',
    models: {
      blueprint_discovery: 'simulated-v1',
      blueprint_analysis: 'simulated-v1',
      question_generation: 'simulated-v1',
      quality_review: 'simulated-v1',
      evaluation_assist: 'simulated-v1',
    },
  };
  return { get: () => ai } as never;
}

function fakeJob(data: AiEvaluationSuggestionRunJobData): Job<AiEvaluationSuggestionRunJobData> {
  return { data, timestamp: Date.now() } as unknown as Job<AiEvaluationSuggestionRunJobData>;
}

/**
 * Milestone 14 §9/§16 — AI-assisted subjective evaluation, the most
 * sensitive integration in this milestone: proves the "accept" and
 * "modify" decisions commit final marks through the **existing,
 * unmodified** `ManualEvaluationService.submitMarks` (Milestone 10) —
 * real `CriterionMark` rows and a real `result_questions.manual_
 * evaluation_status = 'completed'` transition — and that "reject" commits
 * nothing at all. No code path in `AiEvaluationSuggestionsService` writes
 * to `CriterionMark`/`ExaminationResult` directly (brief §9.4).
 */
describe.skipIf(!canRun)(
  'AI evaluation suggestion (integration — requires a live, seeded database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const tenantPrisma = new TenantPrismaService(
      fakeConfig(process.env.APP_DATABASE_URL as string),
    );
    const raw = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

    const audit = new AuditService(admin);
    const tenantContext = new TenantContextService(tenantPrisma);
    const entitlements = new EntitlementsService(admin);
    const usage = new AiUsageService(admin, entitlements);
    const simulated = new SimulatedAiProvider();
    const registry = new AiProviderRegistry(fakeAiConfig(), simulated);
    const manualEvaluation = new ManualEvaluationService(tenantContext, audit);

    const prefix = 'ai-eval-it';
    const queuedJobs: AiEvaluationSuggestionRunJobData[] = [];
    const fakeQueue = {
      add: async (_name: string, data: AiEvaluationSuggestionRunJobData) => queuedJobs.push(data),
    };

    const service = new AiEvaluationSuggestionsService(
      admin,
      tenantContext,
      audit,
      usage,
      manualEvaluation,
      fakeQueue as never,
    );
    const processor = new AiEvaluationSuggestionsProcessor(admin, usage, registry, audit);

    let actorUserId: string;
    let academyId: string;
    let candidateId: string;

    async function cleanup() {
      await owner.$executeRawUnsafe(
        `DELETE FROM subscriptions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM plan_feature_entitlements WHERE plan_version_id IN (SELECT id FROM subscription_plan_versions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscription_plan_versions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(`DELETE FROM subscription_plans WHERE code LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM ai_usage_records WHERE academy_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM ai_generation_jobs WHERE academy_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM ai_evaluation_suggestions WHERE result_question_id IN (SELECT id FROM result_questions WHERE result_id IN (SELECT id FROM examination_results WHERE academy_id LIKE '${prefix}-%'))`,
      );
      // result_questions/examination_attempts/_responses locked by their own completion triggers; bypass for fixture cleanup only.
      await owner.$executeRawUnsafe(`SET session_replication_role = 'replica'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM criterion_marks WHERE result_question_id IN (SELECT id FROM result_questions WHERE result_id IN (SELECT id FROM examination_results WHERE academy_id LIKE '${prefix}-%'))`,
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
      await raw.$executeRawUnsafe(
        `UPDATE examinations SET current_version_id = NULL WHERE academy_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(`SET session_replication_role = 'origin'`);
      await raw.$executeRawUnsafe(`DELETE FROM examinations WHERE academy_id LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM evaluation_criteria WHERE question_version_id IN (SELECT id FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_options WHERE question_version_id IN (SELECT id FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `UPDATE questions SET current_version_id = NULL WHERE bank_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM questions WHERE bank_id LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM question_banks WHERE id LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM certifications WHERE id LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}%'`);
    }

    async function makeResultQuestion(suffix: string) {
      const certification = await raw.certification.create({
        data: { id: `${prefix}-cert-${suffix}`, ownerType: 'academy', academyId, name: 'Cert' },
      });
      const bank = await raw.questionBank.create({
        data: { id: `${prefix}-bank-${suffix}`, ownerType: 'academy', academyId, name: 'Bank' },
      });
      const question = await raw.question.create({
        data: {
          bankId: bank.id,
          academyId,
          authorId: actorUserId,
          type: 'short_answer',
          status: 'published',
        },
      });
      const qv = await raw.questionVersion.create({
        data: {
          questionId: question.id,
          versionNumber: 1,
          authorId: actorUserId,
          status: 'published',
          content: { text: 'Explain TCP vs UDP.' },
        },
      });
      await raw.question.update({ where: { id: question.id }, data: { currentVersionId: qv.id } });

      const examination = await raw.examination.create({
        data: {
          id: `${prefix}-exam-${suffix}`,
          academyId,
          certificationId: certification.id,
          authorId: actorUserId,
          name: 'Exam',
          examinationType: 'mock',
          status: 'active',
        },
      });
      const version = await raw.examinationVersion.create({
        data: {
          examinationId: examination.id,
          versionNumber: 1,
          authorId: actorUserId,
          status: 'draft',
          totalQuestions: 1,
          totalMarks: 10,
          totalDurationMinutes: 30,
          passingThreshold: 5,
          passingThresholdType: 'marks',
        },
      });
      await raw.examination.update({
        where: { id: examination.id },
        data: { currentVersionId: version.id },
      });
      const section = await raw.examinationSection.create({
        data: {
          examinationVersionId: version.id,
          name: 'S1',
          sequence: 0,
          questionCount: 1,
          marks: 10,
        },
      });
      await raw.examinationQuestion.create({
        data: {
          examinationVersionId: version.id,
          sectionId: section.id,
          questionId: question.id,
          questionVersionId: qv.id,
          marks: 10,
        },
      });
      await raw.examinationVersion.update({
        where: { id: version.id },
        data: { status: 'published' },
      });

      const attempt = await raw.examinationAttempt.create({
        data: {
          candidateId,
          examinationId: examination.id,
          examinationVersionId: version.id,
          academyId,
          attemptNumber: 1,
          status: 'in_progress',
          startedAt: new Date(),
          deadlineAt: new Date(Date.now() + 30 * 60_000),
          questionOrder: [qv.id],
          optionOrder: {},
        },
      });
      await raw.candidateResponse.create({
        data: {
          attemptId: attempt.id,
          questionId: question.id,
          questionVersionId: qv.id,
          response: {
            text: 'TCP is connection-oriented and reliable; UDP is connectionless and faster.',
          },
        },
      });
      await raw.examinationAttempt.update({
        where: { id: attempt.id },
        data: { status: 'submitted', submittedAt: new Date() },
      });

      const evaluation = await raw.evaluation.create({
        data: { attemptId: attempt.id, status: 'completed' },
      });
      const result = await raw.examinationResult.create({
        data: {
          evaluationId: evaluation.id,
          attemptId: attempt.id,
          candidateId,
          examinationId: examination.id,
          examinationVersionId: version.id,
          academyId,
          resultVersion: 1,
          isCurrent: true,
          totalMarksAwarded: 0,
          totalMaxMarks: 10,
          percentage: 0,
          classification: 'pending_manual_evaluation',
          scoringConfigSnapshot: {},
          evaluatedAt: new Date(),
        },
      });
      await raw.resultSection.create({
        data: {
          resultId: result.id,
          sectionId: section.id,
          marksAwarded: 0,
          maxMarks: 10,
          percentage: 0,
        },
      });
      const resultQuestion = await raw.resultQuestion.create({
        data: {
          resultId: result.id,
          questionId: question.id,
          questionVersionId: qv.id,
          sequence: 0,
          maxMarks: 10,
          requiresManualReview: true,
          manualEvaluationStatus: 'pending',
        },
      });
      await raw.evaluationCriterion.create({
        data: { questionVersionId: qv.id, label: 'Accuracy', maxMarks: 6, sequence: 0 },
      });
      await raw.evaluationCriterion.create({
        data: { questionVersionId: qv.id, label: 'Clarity', maxMarks: 4, sequence: 1 },
      });
      return resultQuestion.id;
    }

    beforeAll(async () => {
      await admin.$connect();
      await tenantPrisma.$connect();
      await cleanup();

      const actor = await raw.user.create({ data: { email: `${prefix}-actor@example.com` } });
      actorUserId = actor.id;
      const candidate = await raw.user.create({
        data: { email: `${prefix}-candidate@example.com` },
      });
      candidateId = candidate.id;
      const academy = await raw.academy.create({
        data: { id: `${prefix}-academy`, name: 'Eval Academy', status: 'active' },
      });
      academyId = academy.id;

      const plan = await raw.subscriptionPlan.create({
        data: { code: `${prefix}-plan`, name: 'AI Plan', audience: 'academy' },
      });
      const planVersion = await raw.subscriptionPlanVersion.create({
        data: {
          planId: plan.id,
          versionNumber: 1,
          billingInterval: 'monthly',
          status: 'active',
          isCurrent: true,
          entitlements: {
            create: [
              {
                featureKey: 'ai_evaluation_assist',
                featureName: 'AI Evaluation Assist',
                limitType: 'numeric',
                unlimited: true,
              },
            ],
          },
        },
      });
      const now = new Date();
      await raw.subscription.create({
        data: {
          subscriberType: 'academy',
          subscriberId: academyId,
          planId: plan.id,
          planVersionId: planVersion.id,
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        },
      });
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await tenantPrisma.$disconnect();
      await raw.$disconnect();
      await owner.$disconnect();
    });

    it('accept commits the AI-suggested marks through the existing ManualEvaluationService.submitMarks', async () => {
      const resultQuestionId = await makeResultQuestion('accept');

      const suggestion = await service.create({ actorUserId, academyId }, { resultQuestionId });
      expect(suggestion.status).toBe('pending');
      expect(queuedJobs.length).toBe(1);

      await processor.process(fakeJob(queuedJobs[0]!));

      const generated = await service.getByIdOrThrow({ actorUserId, academyId }, suggestion.id);
      const criterionSuggestions = generated.criterionSuggestions as {
        criterionId: string;
        suggestedMarks: number;
      }[];
      expect(criterionSuggestions.length).toBe(2);

      const decided = await service.decide({ actorUserId, academyId }, suggestion.id, {
        decision: 'accept',
      });
      expect(decided.status).toBe('accepted');

      // Real CriterionMark rows and a real manual_evaluation_status transition — via the existing M10 service, not written here.
      const marks = await raw.criterionMark.findMany({ where: { resultQuestionId } });
      expect(marks.length).toBe(2);
      for (const m of marks) {
        const suggested = criterionSuggestions.find((c) => c.criterionId === m.criterionId);
        expect(Number(m.awardedMarks)).toBe(suggested?.suggestedMarks);
      }
      const rq = await raw.resultQuestion.findUniqueOrThrow({ where: { id: resultQuestionId } });
      expect(rq.manualEvaluationStatus).toBe('completed');
    });

    it('modify commits the human-edited marks, not the AI suggestion', async () => {
      const resultQuestionId = await makeResultQuestion('modify');
      const suggestion = await service.create({ actorUserId, academyId }, { resultQuestionId });
      await processor.process(fakeJob(queuedJobs[queuedJobs.length - 1]!));

      const generated = await service.getByIdOrThrow({ actorUserId, academyId }, suggestion.id);
      const criteria = await raw.evaluationCriterion.findMany({
        where: { questionVersionId: generated.questionVersionId },
      });

      const humanMarks = criteria.map((c) => ({
        criterionId: c.id,
        awardedMarks: 1,
        comment: 'Human override.',
      }));
      const decided = await service.decide({ actorUserId, academyId }, suggestion.id, {
        decision: 'modify',
        marks: humanMarks,
      });
      expect(decided.status).toBe('modified');

      const marks = await raw.criterionMark.findMany({ where: { resultQuestionId } });
      expect(marks.every((m) => Number(m.awardedMarks) === 1)).toBe(true);
    });

    it('reject commits nothing — no CriterionMark row is ever created', async () => {
      const resultQuestionId = await makeResultQuestion('reject');
      const suggestion = await service.create({ actorUserId, academyId }, { resultQuestionId });
      await processor.process(fakeJob(queuedJobs[queuedJobs.length - 1]!));

      const decided = await service.decide({ actorUserId, academyId }, suggestion.id, {
        decision: 'reject',
        reviewNote: 'Not useful.',
      });
      expect(decided.status).toBe('rejected');

      const marks = await raw.criterionMark.findMany({ where: { resultQuestionId } });
      expect(marks.length).toBe(0);
      const rq = await raw.resultQuestion.findUniqueOrThrow({ where: { id: resultQuestionId } });
      expect(rq.manualEvaluationStatus).toBe('pending');
    });

    it('a second decision on an already-decided suggestion is rejected', async () => {
      const resultQuestionId = await makeResultQuestion('double-decide');
      const suggestion = await service.create({ actorUserId, academyId }, { resultQuestionId });
      await processor.process(fakeJob(queuedJobs[queuedJobs.length - 1]!));
      await service.decide({ actorUserId, academyId }, suggestion.id, { decision: 'reject' });

      await expect(
        service.decide({ actorUserId, academyId }, suggestion.id, { decision: 'accept' }),
      ).rejects.toThrow(/already been decided/i);
    });
  },
);
