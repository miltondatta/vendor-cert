import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { AiJobStatus, AiTaskType, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import type { AiActorContext } from './ai-actor-context';
import { AiUsageService } from './ai-usage.service';
import {
  AI_QUALITY_REVIEW_QUEUE,
  AiQualityReviewJobName,
  type AiQualityReviewRunJobData,
} from './ai.constants';
import type { CreateQualityReviewDto } from './dto/quality-review.dto';
import type { FindingDecisionDto } from './dto/blueprint-analysis.dto';

type Db = Prisma.TransactionClient | AdminPrismaService;

/** Milestone 14 §8 — AI-assisted quality review of a draft question version. Never auto-approves/publishes (enforced simply: no code path here calls QuestionsService.approve/.publish). */
@Injectable()
export class AiQualityReviewService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly usage: AiUsageService,
    @InjectQueue(AI_QUALITY_REVIEW_QUEUE) private readonly queue: Queue<AiQualityReviewRunJobData>,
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

  async create(ctx: AiActorContext, dto: CreateQualityReviewDto) {
    const question = await this.admin.question.findUnique({ where: { id: dto.questionId } });
    if (!question) throw new NotFoundException('Question not found.');
    if (question.academyId !== (ctx.academyId ?? null)) {
      throw new BadRequestException('This question does not belong to the requesting Academy.');
    }
    const version = await this.admin.questionVersion.findFirst({
      where: { id: dto.questionVersionId, questionId: dto.questionId },
    });
    if (!version) throw new NotFoundException('Question version not found for this question.');

    if (ctx.academyId) {
      await this.usage.consumeAcademyFeature(ctx.academyId, FEATURE_KEYS.AI_QUALITY_REVIEW);
    }

    const review = await this.run(ctx, (tx) =>
      tx.aiQualityReview.create({
        data: {
          questionId: dto.questionId,
          questionVersionId: dto.questionVersionId,
          requestedByUserId: ctx.actorUserId,
          status: AiJobStatus.pending,
        },
      }),
    );

    const job = await this.usage.createJob({
      taskType: AiTaskType.quality_review,
      relatedRecordType: 'ai_quality_review',
      relatedRecordId: review.id,
      requestedByUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      payload: { questionId: dto.questionId, questionVersionId: dto.questionVersionId },
    });

    await this.run(ctx, (tx) =>
      tx.aiQualityReview.update({ where: { id: review.id }, data: { generationJobId: job.id } }),
    );
    await this.queue.add(AiQualityReviewJobName.Run, {
      reviewId: review.id,
      generationJobId: job.id,
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'ai_quality_review.create',
      targetType: 'ai_quality_review',
      targetId: review.id,
    });
    return this.getByIdOrThrow(ctx, review.id);
  }

  async list(ctx: AiActorContext) {
    return this.run(ctx, (tx) =>
      tx.aiQualityReview.findMany({
        where: ctx.academyId ? { question: { academyId: ctx.academyId } } : undefined,
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  async getByIdOrThrow(ctx: AiActorContext, reviewId: string) {
    const review = await this.run(ctx, (tx) =>
      tx.aiQualityReview.findUnique({ where: { id: reviewId } }),
    );
    if (!review) throw new NotFoundException('Quality review not found.');
    return review;
  }

  /** Requires `ai.review` (enforced at the controller). */
  async decideFinding(ctx: AiActorContext, reviewId: string, dto: FindingDecisionDto) {
    const review = await this.getByIdOrThrow(ctx, reviewId);
    const findings = review.findings as { id: string }[];
    if (!findings.some((f) => f.id === dto.findingId)) {
      throw new BadRequestException(`Finding "${dto.findingId}" does not belong to this review.`);
    }
    const decisions = { ...(review.findingDecisions as Record<string, unknown>) };
    decisions[dto.findingId] = {
      decision: dto.decision,
      note: dto.note,
      decidedByUserId: ctx.actorUserId,
      decidedAt: new Date().toISOString(),
    };

    await this.run(ctx, (tx) =>
      tx.aiQualityReview.update({
        where: { id: reviewId },
        data: { findingDecisions: decisions as never },
      }),
    );

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'ai_quality_review.decide_finding',
      targetType: 'ai_quality_review',
      targetId: reviewId,
      metadata: { findingId: dto.findingId, decision: dto.decision },
    });
    return this.getByIdOrThrow(ctx, reviewId);
  }
}
