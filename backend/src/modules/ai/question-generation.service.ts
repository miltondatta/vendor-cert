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
  QUESTION_GENERATION_QUEUE,
  QuestionGenerationJobName,
  type QuestionGenerationRunJobData,
} from './ai.constants';
import type { CreateQuestionGenerationRequestDto } from './dto/question-generation.dto';

type Db = Prisma.TransactionClient | AdminPrismaService;

/** Milestone 14 §7 — the request/batch side of AI question generation. The questions themselves are created through the existing `QuestionsService.create` (see `QuestionGenerationProcessor`) — never a parallel schema. */
@Injectable()
export class QuestionGenerationService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly usage: AiUsageService,
    @InjectQueue(QUESTION_GENERATION_QUEUE)
    private readonly queue: Queue<QuestionGenerationRunJobData>,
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

  async create(ctx: AiActorContext, dto: CreateQuestionGenerationRequestDto) {
    const bank = await this.admin.questionBank.findUnique({ where: { id: dto.bankId } });
    if (!bank) throw new NotFoundException('Question bank not found.');
    if (bank.ownerType === 'academy' && bank.academyId !== ctx.academyId) {
      throw new BadRequestException(
        'This question bank does not belong to the requesting Academy.',
      );
    }
    if (bank.status !== 'active') {
      throw new BadRequestException('Cannot generate questions into a bank that is not active.');
    }

    if (ctx.academyId) {
      await this.usage.consumeAcademyFeature(
        ctx.academyId,
        FEATURE_KEYS.AI_QUESTION_GENERATION,
        undefined,
      );
    }

    const request = await this.run(ctx, (tx) =>
      tx.questionGenerationRequest.create({
        data: {
          requestedByUserId: ctx.actorUserId,
          academyId: ctx.academyId ?? null,
          bankId: dto.bankId,
          blueprintVersionId: dto.blueprintVersionId,
          domainCode: dto.domainCode,
          objectiveCode: dto.objectiveCode,
          topic: dto.topic,
          difficulty: dto.difficulty,
          questionType: dto.questionType,
          requestedCount: dto.requestedCount,
          language: dto.language ?? 'en',
          targetAudience: dto.targetAudience,
          sourceMaterial: dto.sourceMaterial,
          instructions: dto.instructions,
          status: AiJobStatus.pending,
        },
      }),
    );

    const job = await this.usage.createJob({
      taskType: AiTaskType.question_generation,
      relatedRecordType: 'question_generation_request',
      relatedRecordId: request.id,
      requestedByUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      payload: {
        bankId: dto.bankId,
        questionType: dto.questionType,
        requestedCount: dto.requestedCount,
      },
    });

    await this.run(ctx, (tx) =>
      tx.questionGenerationRequest.update({
        where: { id: request.id },
        data: { generationJobId: job.id },
      }),
    );
    await this.queue.add(QuestionGenerationJobName.Run, {
      requestId: request.id,
      generationJobId: job.id,
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'ai_question_generation.create',
      targetType: 'question_generation_request',
      targetId: request.id,
    });
    return this.getByIdOrThrow(ctx, request.id);
  }

  async list(ctx: AiActorContext) {
    return this.run(ctx, (tx) =>
      tx.questionGenerationRequest.findMany({
        where: ctx.academyId ? { academyId: ctx.academyId } : { academyId: null },
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  async getByIdOrThrow(ctx: AiActorContext, requestId: string) {
    const request = await this.run(ctx, (tx) =>
      tx.questionGenerationRequest.findFirst({
        where: {
          id: requestId,
          ...(ctx.academyId ? { academyId: ctx.academyId } : { academyId: null }),
        },
      }),
    );
    if (!request) throw new NotFoundException('Question generation request not found.');
    return request;
  }

  async listGeneratedContent(ctx: AiActorContext, requestId: string) {
    await this.getByIdOrThrow(ctx, requestId);
    return this.run(ctx, (tx) =>
      tx.aiGeneratedContent.findMany({
        where: { generationRequestId: requestId },
        include: { question: true },
      }),
    );
  }
}
