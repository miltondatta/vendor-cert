import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { AiTaskType, AiUsageStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import { AiUsageService } from './ai-usage.service';
import { AiProviderRegistry } from './provider/ai-provider-registry.service';
import {
  AI_EVALUATION_SUGGESTION_QUEUE,
  type AiEvaluationSuggestionRunJobData,
} from './ai.constants';

/**
 * Milestone 14 §9 — the worker-process-only consumer that generates the
 * actual (simulated, advisory-only) evaluation suggestion. Only sends the
 * question text, the candidate's own response text, and the approved
 * rubric to the provider abstraction (brief §9.5 — never passwords,
 * credentials, payment or unrelated personal data; nothing beyond what is
 * needed is logged here either).
 */
@Processor(AI_EVALUATION_SUGGESTION_QUEUE)
export class AiEvaluationSuggestionsProcessor extends WorkerHost {
  private readonly logger = new Logger(AiEvaluationSuggestionsProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly usage: AiUsageService,
    private readonly registry: AiProviderRegistry,
    private readonly audit: AuditService,
  ) {
    super();
  }

  async process(job: Job<AiEvaluationSuggestionRunJobData>): Promise<void> {
    const { suggestionId, generationJobId } = job.data;
    const suggestion = await this.admin.aiEvaluationSuggestion.findUnique({
      where: { id: suggestionId },
    });
    if (!suggestion) {
      this.logger.warn(`Evaluation suggestion ${suggestionId} no longer exists; skipping.`);
      return;
    }

    await this.usage.markRunning(generationJobId);
    const correlationId = this.usage.newCorrelationId();
    let academyId: string | null = null;

    try {
      const resultQuestion = await this.admin.resultQuestion.findUnique({
        where: { id: suggestion.resultQuestionId },
        include: { result: true },
      });
      if (!resultQuestion) throw new Error('Result question no longer exists.');
      academyId = resultQuestion.result.academyId;

      const version = await this.admin.questionVersion.findUnique({
        where: { id: suggestion.questionVersionId },
      });
      const content = (version?.content ?? {}) as { text?: string; scenarioContent?: string };
      const questionText = content.text ?? content.scenarioContent ?? '';

      const responses = await this.admin.candidateResponse.findMany({
        where: {
          attemptId: resultQuestion.result.attemptId,
          questionVersionId: suggestion.questionVersionId,
        },
      });
      const candidateResponseText =
        (responses[0]?.response as unknown as { text?: string } | null)?.text ??
        JSON.stringify(responses[0]?.response ?? '');

      const criteria = await this.admin.evaluationCriterion.findMany({
        where: { questionVersionId: suggestion.questionVersionId },
      });

      const { provider, model } = this.registry.resolve(AiTaskType.evaluation_assist);
      const result = await provider.assistEvaluation(
        {
          questionText,
          candidateResponseText,
          criteria: criteria.map((c) => ({
            id: c.id,
            label: c.label,
            maxMarks: Number(c.maxMarks),
            description: c.description,
          })),
        },
        model,
        correlationId,
      );

      await this.admin.aiEvaluationSuggestion.update({
        where: { id: suggestionId },
        data: {
          criterionSuggestions: result.output.criterionSuggestions as never,
          overallSuggestedScore: result.output.overallSuggestedScore,
          strengths: result.output.strengths,
          weaknesses: result.output.weaknesses,
          missingElements: result.output.missingElements,
          suggestedFeedback: result.output.suggestedFeedback,
          confidenceNote: result.output.confidenceNote,
          providerName: result.metadata.provider,
          modelName: result.metadata.model,
        },
      });

      await this.usage.recordUsage({
        jobId: generationJobId,
        taskType: AiTaskType.evaluation_assist,
        requestingUserId: suggestion.requestedByUserId,
        academyId,
        metadata: result.metadata,
        status: AiUsageStatus.succeeded,
        relatedRecordType: 'ai_evaluation_suggestion',
        relatedRecordId: suggestionId,
      });
      await this.usage.markCompleted(generationJobId, {
        overallSuggestedScore: result.output.overallSuggestedScore,
      });

      await this.audit.record({
        actorUserId: suggestion.requestedByUserId,
        academyId: academyId ?? undefined,
        action: 'ai_evaluation_suggestion.process',
        targetType: 'ai_evaluation_suggestion',
        targetId: suggestionId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Evaluation suggestion job ${generationJobId} failed: ${message}`);
      await this.usage.markFailed(generationJobId, message);
      await this.usage.recordUsage({
        jobId: generationJobId,
        taskType: AiTaskType.evaluation_assist,
        requestingUserId: suggestion.requestedByUserId,
        academyId,
        metadata: {
          provider: 'simulated',
          model: 'simulated-v1',
          tokensPrompt: null,
          tokensCompletion: null,
          durationMs: 0,
          correlationId,
        },
        status: AiUsageStatus.failed,
        failureReason: message,
      });
      if (academyId) {
        await this.usage.releaseAcademyFeature(academyId, FEATURE_KEYS.AI_EVALUATION_ASSIST);
      }
    }
  }
}
