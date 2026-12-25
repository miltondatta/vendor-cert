import { PrismaClient } from '@prisma/client';
import type { Job } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AiUsageService } from '../../src/modules/ai/ai-usage.service';
import type { QuestionGenerationRunJobData } from '../../src/modules/ai/ai.constants';
import { AiProviderRegistry } from '../../src/modules/ai/provider/ai-provider-registry.service';
import { SimulatedAiProvider } from '../../src/modules/ai/provider/simulated-ai-provider.service';
import { QuestionGenerationProcessor } from '../../src/modules/ai/question-generation.processor';
import { QuestionGenerationService } from '../../src/modules/ai/question-generation.service';
import { DuplicateDetectionService } from '../../src/modules/questions/duplicate-detection.service';
import { QuestionBanksService } from '../../src/modules/questions/question-banks.service';
import { QuestionsService } from '../../src/modules/questions/questions.service';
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

function fakeJob(data: QuestionGenerationRunJobData): Job<QuestionGenerationRunJobData> {
  return { data, timestamp: Date.now() } as unknown as Job<QuestionGenerationRunJobData>;
}

/**
 * Milestone 14 §7/§16 — AI question generation end to end: a request
 * against a real, existing `QuestionBank`, processed by the worker-side
 * `QuestionGenerationProcessor`, which calls the **existing, unmodified**
 * `QuestionsService.create` (Milestone 07) directly — proving real
 * `Question`/`QuestionVersion`/`QuestionOption` rows are produced (never a
 * parallel schema), that every generated question lands in the ordinary
 * `draft` review workflow (never auto-published), and that per-option
 * `rationale` (a field the real `QuestionOptionInputDto` does not define)
 * is stripped before being handed to `QuestionsService` — surviving only
 * in `AiGeneratedContent.rawOutput`, never leaking into
 * `QuestionVersion.content` (the design gap identified and fixed before
 * this processor was ever run against real data).
 */
describe.skipIf(!canRun)(
  'AI question generation (integration — requires a live, seeded database)',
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
    const banks = new QuestionBanksService(admin, tenantContext, audit);
    const dup = new DuplicateDetectionService();
    const questions = new QuestionsService(admin, tenantContext, audit, banks, dup);

    const prefix = 'ai-qgen-it';
    const queuedJobs: QuestionGenerationRunJobData[] = [];
    const fakeQueue = {
      add: async (_name: string, data: QuestionGenerationRunJobData) => queuedJobs.push(data),
    };

    const service = new QuestionGenerationService(
      admin,
      tenantContext,
      audit,
      usage,
      fakeQueue as never,
    );
    const processor = new QuestionGenerationProcessor(admin, usage, registry, questions, audit);

    let actorUserId: string;
    let academyId: string;
    let bankId: string;

    async function cleanup() {
      await owner.$executeRawUnsafe(
        `DELETE FROM ai_generated_content WHERE generation_request_id IN (SELECT id FROM question_generation_requests WHERE bank_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM ai_usage_records WHERE requesting_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM ai_generation_jobs WHERE requested_by_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_generation_requests WHERE bank_id LIKE '${prefix}-%'`,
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
        data: { id: `${prefix}-academy`, name: 'QGen Academy', status: 'active' },
      });
      academyId = academy.id;
      const bank = await raw.questionBank.create({
        data: {
          id: `${prefix}-bank`,
          ownerType: 'academy',
          academyId,
          name: 'QGen Bank',
          status: 'active',
        },
      });
      bankId = bank.id;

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
                featureKey: 'ai_question_generation',
                featureName: 'AI Question Generation',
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

    it('requests generation of 2 single_choice questions, and the processor creates real draft Question rows', async () => {
      const request = await service.create(
        { actorUserId, academyId },
        {
          bankId,
          topic: 'Network Security',
          questionType: 'single_choice' as never,
          requestedCount: 2,
        },
      );
      expect(request.status).toBe('pending');
      expect(queuedJobs.length).toBe(1);

      await processor.process(fakeJob(queuedJobs[0]!));

      const finished = await service.getByIdOrThrow({ actorUserId, academyId }, request.id);
      expect(finished.status).toBe('completed');
      expect(finished.generatedCount).toBe(2);

      const generatedContent = await service.listGeneratedContent(
        { actorUserId, academyId },
        request.id,
      );
      expect(generatedContent.length).toBe(2);

      for (const content of generatedContent) {
        expect(content.question.status).toBe('draft');
        expect(content.question.bankId).toBe(bankId);

        // Provenance: the raw simulated output, WITH each option's rationale, survives here.
        const rawOutput = content.rawOutput as { options?: { rationale?: string }[] };
        expect(
          rawOutput.options?.every(
            (o) => typeof o.rationale === 'string' && o.rationale.length > 0,
          ),
        ).toBe(true);

        // But `QuestionVersion.content` (the real, reviewer-facing column) never received that field.
        const version = await raw.questionVersion.findUniqueOrThrow({
          where: { id: content.questionVersionId },
        });
        const content_ = version.content as { options?: Record<string, unknown>[] };
        expect(content_.options?.every((o) => !('rationale' in o))).toBe(true);

        // And the normalized QuestionOption rows carry only the real schema's own fields.
        const options = await raw.questionOption.findMany({
          where: { questionVersionId: content.questionVersionId },
        });
        expect(options.length).toBeGreaterThan(0);
        expect(options.every((o) => !('rationale' in o))).toBe(true);
      }
    });

    it('a request against a different Academy cannot see this one (real RLS)', async () => {
      const otherAcademy = await raw.academy.create({
        data: { id: `${prefix}-academy-b`, name: 'Other', status: 'active' },
      });
      const request = (await service.list({ actorUserId, academyId }))[0]!;
      await expect(
        service.getByIdOrThrow({ actorUserId, academyId: otherAcademy.id }, request.id),
      ).rejects.toThrow(/not found/i);
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE id = '${otherAcademy.id}'`);
    });
  },
);
