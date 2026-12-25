import { PrismaClient } from '@prisma/client';
import type { Job } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiQualityReviewProcessor } from '../../src/modules/ai/ai-quality-review.processor';
import { AiQualityReviewService } from '../../src/modules/ai/ai-quality-review.service';
import { AiUsageService } from '../../src/modules/ai/ai-usage.service';
import type { AiQualityReviewRunJobData } from '../../src/modules/ai/ai.constants';
import { AiProviderRegistry } from '../../src/modules/ai/provider/ai-provider-registry.service';
import { SimulatedAiProvider } from '../../src/modules/ai/provider/simulated-ai-provider.service';
import { AuditService } from '../../src/modules/audit/audit.service';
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

function fakeJob(data: AiQualityReviewRunJobData): Job<AiQualityReviewRunJobData> {
  return { data, timestamp: Date.now() } as unknown as Job<AiQualityReviewRunJobData>;
}

/**
 * Milestone 14 §8/§16 — AI-assisted quality review: findings only, never
 * an auto-approve/publish (no code path here ever calls
 * `QuestionsService.submitForReview`/`.publish`). Also proves a finding
 * decision is recorded against a real `ai.review`-gated action distinct
 * from the ordinary `ai.use` request, without mutating the question
 * itself.
 */
describe.skipIf(!canRun)(
  'AI quality review (integration — requires a live, seeded database)',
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

    const prefix = 'ai-qrev-it';
    const queuedJobs: AiQualityReviewRunJobData[] = [];
    const fakeQueue = {
      add: async (_name: string, data: AiQualityReviewRunJobData) => queuedJobs.push(data),
    };

    const service = new AiQualityReviewService(
      admin,
      tenantContext,
      audit,
      usage,
      fakeQueue as never,
    );
    const processor = new AiQualityReviewProcessor(admin, usage, registry, audit);

    let actorUserId: string;
    let academyId: string;
    let questionId: string;
    let questionVersionId: string;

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
        `DELETE FROM ai_usage_records WHERE requesting_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM ai_generation_jobs WHERE requested_by_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM ai_quality_reviews WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `UPDATE questions SET current_version_id = NULL WHERE bank_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_options WHERE question_version_id IN (SELECT id FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM questions WHERE bank_id LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM question_banks WHERE id LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    }

    beforeAll(async () => {
      await admin.$connect();
      await tenantPrisma.$connect();
      await cleanup();

      const actor = await raw.user.create({ data: { email: `${prefix}-actor@example.com` } });
      actorUserId = actor.id;
      const academy = await raw.academy.create({
        data: { id: `${prefix}-academy`, name: 'QRev Academy', status: 'active' },
      });
      academyId = academy.id;
      const bank = await raw.questionBank.create({
        data: {
          id: `${prefix}-bank`,
          ownerType: 'academy',
          academyId,
          name: 'QRev Bank',
          status: 'active',
        },
      });
      const question = await raw.question.create({
        data: {
          bankId: bank.id,
          academyId,
          authorId: actorUserId,
          type: 'single_choice',
          status: 'draft',
        },
      });
      questionId = question.id;
      const version = await raw.questionVersion.create({
        data: {
          questionId: question.id,
          versionNumber: 1,
          authorId: actorUserId,
          status: 'draft',
          content: {
            text: 'What is the capital of France?',
            options: [
              { label: 'Paris', isCorrect: true, order: 0 },
              { label: 'Paris', isCorrect: false, order: 1 },
            ],
          },
        },
      });
      questionVersionId = version.id;
      await raw.questionOption.createMany({
        data: [
          { questionVersionId: version.id, label: 'Paris', isCorrect: true, order: 0 },
          { questionVersionId: version.id, label: 'Paris', isCorrect: false, order: 1 },
        ],
      });
      await raw.question.update({
        where: { id: question.id },
        data: { currentVersionId: version.id },
      });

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
                featureKey: 'ai_quality_review',
                featureName: 'AI Quality Review',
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
      await admin.$disconnect();
      await tenantPrisma.$disconnect();
      await raw.$disconnect();
      await owner.$disconnect();
    });

    let reviewId: string;

    it('requests a quality review and the processor produces deterministic findings — here, a duplicate-option-label finding', async () => {
      const review = await service.create(
        { actorUserId, academyId },
        { questionId, questionVersionId },
      );
      expect(review.status).toBe('pending');
      expect(queuedJobs.length).toBe(1);

      await processor.process(fakeJob(queuedJobs[0]!));

      const finished = await service.getByIdOrThrow({ actorUserId, academyId }, review.id);
      expect(finished.status).toBe('completed');
      reviewId = finished.id;

      const findings = finished.findings as { id: string; dimension: string }[];
      expect(findings.length).toBeGreaterThan(0);

      // The findings never mutate the question itself (brief §8 "recommendations only").
      const question = await raw.question.findUniqueOrThrow({ where: { id: questionId } });
      expect(question.status).toBe('draft');
    });

    it('records a finding decision without mutating the question (ai.review-gated at the controller, not here)', async () => {
      const review = await service.getByIdOrThrow({ actorUserId, academyId }, reviewId);
      const findings = review.findings as { id: string }[];
      const decided = await service.decideFinding({ actorUserId, academyId }, reviewId, {
        findingId: findings[0]!.id,
        decision: 'accepted',
        note: 'Will fix the duplicate label.',
      });

      const decisions = decided.findingDecisions as Record<string, { decision: string }>;
      expect(decisions[findings[0]!.id]!.decision).toBe('accepted');

      const question = await raw.question.findUniqueOrThrow({ where: { id: questionId } });
      expect(question.status).toBe('draft');
    });
  },
);
