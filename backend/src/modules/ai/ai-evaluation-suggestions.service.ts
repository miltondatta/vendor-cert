import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { AiEvaluationSuggestionStatus, AiTaskType, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { ManualEvaluationService } from '../evaluation/manual-evaluation.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import type { AiActorContext } from './ai-actor-context';
import { AiUsageService } from './ai-usage.service';
import {
  AI_EVALUATION_SUGGESTION_QUEUE,
  AiEvaluationSuggestionJobName,
  type AiEvaluationSuggestionRunJobData,
} from './ai.constants';
import type {
  CreateEvaluationSuggestionDto,
  DecideEvaluationSuggestionDto,
} from './dto/evaluation-suggestion.dto';

type Db = Prisma.TransactionClient | AdminPrismaService;

/**
 * Milestone 14 §9 — AI-assisted subjective evaluation, strictly advisory.
 * The default (and only implemented) policy: AI suggests -> stored as an
 * `AiEvaluationSuggestion` draft -> a human evaluator (`ai.use`, academy
 * scope) accepts/modifies/rejects -> on accept/modify, final marks are
 * committed through the **existing, unmodified**
 * `ManualEvaluationService.submitMarks` — this service never writes to
 * `CriterionMark`/`ExaminationResult` itself (brief §9.4).
 */
@Injectable()
export class AiEvaluationSuggestionsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly usage: AiUsageService,
    private readonly manualEvaluation: ManualEvaluationService,
    @InjectQueue(AI_EVALUATION_SUGGESTION_QUEUE)
    private readonly queue: Queue<AiEvaluationSuggestionRunJobData>,
  ) {}

  private async run<T>(ctx: AiActorContext, fn: (tx: Db) => Promise<T>): Promise<T> {
    if (ctx.academyId) {
      return this.tenantContext.withTenantContext(
        { userId: ctx.actorUserId, academyId: ctx.academyId },
        fn,
      );
    }
    return this.admin.$transaction(fn);
  }

  async create(ctx: AiActorContext, dto: CreateEvaluationSuggestionDto) {
    if (!ctx.academyId)
      throw new BadRequestException('Evaluation assist requires an Academy context.');

    const resultQuestion = await this.run(ctx, (tx) =>
      tx.resultQuestion.findFirst({
        where: { id: dto.resultQuestionId, result: { academyId: ctx.academyId } },
      }),
    );
    if (!resultQuestion) throw new NotFoundException('Result question not found.');
    if (!resultQuestion.requiresManualReview) {
      throw new BadRequestException(
        'This question was auto-scored and does not accept manual/AI-assisted evaluation.',
      );
    }
    if (resultQuestion.manualEvaluationStatus === 'completed') {
      throw new BadRequestException('This question has already completed manual evaluation.');
    }

    await this.usage.consumeAcademyFeature(ctx.academyId, FEATURE_KEYS.AI_EVALUATION_ASSIST);

    const suggestion = await this.run(ctx, (tx) =>
      tx.aiEvaluationSuggestion.create({
        data: {
          resultQuestionId: dto.resultQuestionId,
          questionVersionId: resultQuestion.questionVersionId,
          requestedByUserId: ctx.actorUserId,
          status: AiEvaluationSuggestionStatus.pending,
          criterionSuggestions: [] as never,
        },
      }),
    );

    const job = await this.usage.createJob({
      taskType: AiTaskType.evaluation_assist,
      relatedRecordType: 'ai_evaluation_suggestion',
      relatedRecordId: suggestion.id,
      requestedByUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      payload: { resultQuestionId: dto.resultQuestionId },
    });

    await this.run(ctx, (tx) =>
      tx.aiEvaluationSuggestion.update({
        where: { id: suggestion.id },
        data: { generationJobId: job.id },
      }),
    );
    await this.queue.add(AiEvaluationSuggestionJobName.Run, {
      suggestionId: suggestion.id,
      generationJobId: job.id,
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'ai_evaluation_suggestion.create',
      targetType: 'ai_evaluation_suggestion',
      targetId: suggestion.id,
    });
    return this.getByIdOrThrow(ctx, suggestion.id);
  }

  async list(ctx: AiActorContext) {
    return this.run(ctx, (tx) =>
      tx.aiEvaluationSuggestion.findMany({
        where: ctx.academyId
          ? {
              OR: [
                { requestedByUserId: ctx.actorUserId },
                { resultQuestion: { result: { academyId: ctx.academyId } } },
              ],
            }
          : undefined,
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  async getByIdOrThrow(ctx: AiActorContext, suggestionId: string) {
    const suggestion = await this.run(ctx, (tx) =>
      tx.aiEvaluationSuggestion.findUnique({ where: { id: suggestionId } }),
    );
    if (!suggestion) throw new NotFoundException('Evaluation suggestion not found.');
    return suggestion;
  }

  async decide(ctx: AiActorContext, suggestionId: string, dto: DecideEvaluationSuggestionDto) {
    if (!ctx.academyId)
      throw new BadRequestException('Evaluation assist requires an Academy context.');
    const suggestion = await this.getByIdOrThrow(ctx, suggestionId);
    if (suggestion.status !== AiEvaluationSuggestionStatus.pending) {
      throw new BadRequestException(
        `This suggestion has already been decided (status "${suggestion.status}").`,
      );
    }

    if (dto.decision === 'reject') {
      await this.run(ctx, (tx) =>
        tx.aiEvaluationSuggestion.update({
          where: { id: suggestionId },
          data: {
            status: AiEvaluationSuggestionStatus.rejected,
            reviewedByUserId: ctx.actorUserId,
            reviewedAt: new Date(),
            reviewDecisionNote: dto.reviewNote,
          },
        }),
      );
    } else {
      const criterionSuggestions = suggestion.criterionSuggestions as {
        criterionId: string;
        suggestedMarks: number;
      }[];
      const marks =
        dto.decision === 'accept'
          ? criterionSuggestions.map((c) => ({
              criterionId: c.criterionId,
              awardedMarks: c.suggestedMarks,
            }))
          : dto.marks;
      if (!marks || marks.length === 0) {
        throw new BadRequestException('decision "modify" requires at least one marks entry.');
      }

      // Brief §9.4 — this is the ONE write path for final marks; never a parallel write to CriterionMark/ExaminationResult.
      await this.manualEvaluation.submitMarks(
        ctx.actorUserId,
        ctx.academyId,
        suggestion.resultQuestionId,
        {
          marks,
          feedback: dto.feedback,
        },
      );

      await this.run(ctx, (tx) =>
        tx.aiEvaluationSuggestion.update({
          where: { id: suggestionId },
          data: {
            status:
              dto.decision === 'accept'
                ? AiEvaluationSuggestionStatus.accepted
                : AiEvaluationSuggestionStatus.modified,
            reviewedByUserId: ctx.actorUserId,
            reviewedAt: new Date(),
            reviewDecisionNote: dto.reviewNote,
          },
        }),
      );
    }

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: `ai_evaluation_suggestion.${dto.decision}`,
      targetType: 'ai_evaluation_suggestion',
      targetId: suggestionId,
    });
    return this.getByIdOrThrow(ctx, suggestionId);
  }
}
