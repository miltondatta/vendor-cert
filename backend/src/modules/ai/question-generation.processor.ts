import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { AiJobStatus, AiTaskType, AiUsageStatus, type QuestionDifficulty } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { QuestionsService } from '../questions/questions.service';
import type { CreateQuestionDto } from '../questions/dto/create-question.dto';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import { AiUsageService } from './ai-usage.service';
import { AiProviderRegistry } from './provider/ai-provider-registry.service';
import type { GeneratedQuestionOutput } from './provider/ai-provider.interface';
import { QUESTION_GENERATION_QUEUE, type QuestionGenerationRunJobData } from './ai.constants';

/**
 * Milestone 14 §7.2 — turns each AI-generated question into a real
 * draft `Question`/`QuestionVersion` via the **existing, unmodified**
 * `QuestionsService.create` — never a parallel question schema (brief
 * §7.1). Per-option rationale (not a field `QuestionOptionInputDto`
 * carries) is stripped before the DTO is built and preserved only in
 * `AiGeneratedContent.rawOutput`, the one place this milestone's own
 * provenance data lives.
 */
@Processor(QUESTION_GENERATION_QUEUE)
export class QuestionGenerationProcessor extends WorkerHost {
  private readonly logger = new Logger(QuestionGenerationProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly usage: AiUsageService,
    private readonly registry: AiProviderRegistry,
    private readonly questions: QuestionsService,
    private readonly audit: AuditService,
  ) {
    super();
  }

  private toCreateQuestionDto(
    bankId: string,
    requestedDifficulty: QuestionDifficulty | null,
    language: string,
    generated: GeneratedQuestionOutput,
    questionType: string,
  ): CreateQuestionDto {
    return {
      bankId,
      type: questionType as CreateQuestionDto['type'],
      title: generated.title,
      text: generated.text,
      scenarioContent: generated.scenarioContent,
      options: generated.options?.map((o) => ({
        label: o.label,
        isCorrect: o.isCorrect,
        order: o.order,
        matchKey: o.matchKey,
      })),
      correctAnswer: generated.correctAnswer,
      acceptedAnswers: generated.acceptedAnswers,
      rubric: generated.rubric,
      subQuestions: generated.subQuestions?.map((s) => ({
        text: s.text,
        options: s.options?.map((o) => ({
          label: o.label,
          isCorrect: o.isCorrect,
          order: o.order,
          matchKey: o.matchKey,
        })),
      })),
      explanation: generated.explanation,
      marks: generated.marks,
      difficulty: requestedDifficulty ?? undefined,
      tags: generated.tags,
      language,
    };
  }

  async process(job: Job<QuestionGenerationRunJobData>): Promise<void> {
    const { requestId, generationJobId } = job.data;
    const request = await this.admin.questionGenerationRequest.findUnique({
      where: { id: requestId },
    });
    if (!request) {
      this.logger.warn(`Question generation request ${requestId} no longer exists; skipping.`);
      return;
    }

    await this.usage.markRunning(generationJobId);
    const correlationId = this.usage.newCorrelationId();

    try {
      const { provider, model } = this.registry.resolve(AiTaskType.question_generation);
      const result = await provider.generateQuestions(
        {
          questionType: request.questionType,
          difficulty: request.difficulty,
          topic: request.topic,
          domainCode: request.domainCode,
          objectiveCode: request.objectiveCode,
          language: request.language,
          targetAudience: request.targetAudience,
          sourceMaterial: request.sourceMaterial,
          instructions: request.instructions,
          count: request.requestedCount,
        },
        model,
        correlationId,
      );

      let generatedCount = 0;
      for (const generated of result.output.questions) {
        const dto = this.toCreateQuestionDto(
          request.bankId,
          request.difficulty,
          request.language,
          generated,
          request.questionType,
        );
        try {
          const { question, version } = await this.questions.create(
            { actorUserId: request.requestedByUserId, academyId: request.academyId ?? undefined },
            dto,
          );
          await this.admin.aiGeneratedContent.create({
            data: {
              generationRequestId: requestId,
              questionId: question.id,
              questionVersionId: version.id,
              providerName: result.metadata.provider,
              modelName: result.metadata.model,
              rawOutput: generated as never,
            },
          });
          generatedCount += 1;
        } catch (error) {
          this.logger.warn(
            `Failed to create a generated question for request ${requestId}: ${error instanceof Error ? error.message : error}`,
          );
        }
      }

      await this.admin.questionGenerationRequest.update({
        where: { id: requestId },
        data: { status: AiJobStatus.completed, generatedCount },
      });

      await this.usage.recordUsage({
        jobId: generationJobId,
        taskType: AiTaskType.question_generation,
        requestingUserId: request.requestedByUserId,
        academyId: request.academyId,
        metadata: result.metadata,
        status: AiUsageStatus.succeeded,
        relatedRecordType: 'question_generation_request',
        relatedRecordId: requestId,
      });
      await this.usage.markCompleted(generationJobId, {
        generatedCount,
        requestedCount: request.requestedCount,
      });

      await this.audit.record({
        actorUserId: request.requestedByUserId,
        academyId: request.academyId ?? undefined,
        action: 'ai_question_generation.process',
        targetType: 'question_generation_request',
        targetId: requestId,
        metadata: { generatedCount },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Question generation job ${generationJobId} failed: ${message}`);
      await this.admin.questionGenerationRequest.update({
        where: { id: requestId },
        data: { status: AiJobStatus.failed },
      });
      await this.usage.markFailed(generationJobId, message);
      await this.usage.recordUsage({
        jobId: generationJobId,
        taskType: AiTaskType.question_generation,
        requestingUserId: request.requestedByUserId,
        academyId: request.academyId,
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
      if (request.academyId) {
        await this.usage.releaseAcademyFeature(
          request.academyId,
          FEATURE_KEYS.AI_QUESTION_GENERATION,
        );
      }
    }
  }
}
