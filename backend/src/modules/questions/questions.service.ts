import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  Prisma,
  Question,
  QuestionReviewKind,
  QuestionStatus,
  QuestionVersion,
} from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import {
  assertIndependentReviewer,
  unreviewedAuthors,
} from '../../common/security/separation-of-duties';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import type { ActorContext, Db } from './question-banks.service';
import { QuestionBanksService } from './question-banks.service';
import { DuplicateDetectionService } from './duplicate-detection.service';
import type { CheckDuplicatesDto } from './dto/check-duplicates.dto';
import type { CreateQuestionDto } from './dto/create-question.dto';
import type { QuestionQueryDto } from './dto/question-query.dto';
import type { ReviewActionDto } from './dto/review-action.dto';
import type { UpdateQuestionDto } from './dto/update-question.dto';
import {
  buildContent,
  buildOptionRows,
  validateQuestionContent,
} from './question-content.validator';

/**
 * Milestone 07 §8/§10/§11/§12 — one service for both ownership halves
 * (same `run()` branching as `QuestionBanksService`), covering question
 * create/edit, versioning, review and publication. `academyId` on
 * `Question` is always copied from its bank at creation (never accepted
 * from a DTO — brief §19) and never changes afterward.
 */
@Injectable()
export class QuestionsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly banks: QuestionBanksService,
    private readonly dup: DuplicateDetectionService,
  ) {}

  private async run<T>(ctx: ActorContext, fn: (tx: Db) => Promise<T>): Promise<T> {
    if (ctx.academyId) {
      return this.tenantContext.withTenantContext(
        { userId: ctx.actorUserId, academyId: ctx.academyId },
        fn,
      );
    }
    return this.admin.$transaction(fn);
  }

  private primaryText(dto: { text?: string; scenarioContent?: string }): string {
    return (dto.text ?? dto.scenarioContent ?? '').trim();
  }

  async list(ctx: ActorContext, query: QuestionQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.run(ctx, async (tx) => {
      const where: Record<string, unknown> = {
        deletedAt: null,
        ...(ctx.academyId ? { academyId: ctx.academyId } : { academyId: null }),
      };
      if (query.bankId) where.bankId = query.bankId;
      if (query.type) where.type = query.type;
      if (query.status) where.status = query.status;
      if (query.domainTag) where.domainTag = query.domainTag;
      if (query.authorId) where.authorId = query.authorId;
      if (query.reviewerId) where.reviewerId = query.reviewerId;
      if (query.certificationId) where.bank = { certificationId: query.certificationId };

      const currentVersionFilters: Record<string, unknown> = {};
      if (query.difficulty) currentVersionFilters.difficulty = query.difficulty;
      if (query.language) currentVersionFilters.language = query.language;
      if (query.tag) currentVersionFilters.tags = { has: query.tag };
      if (query.q) {
        currentVersionFilters.OR = [
          { title: { contains: query.q, mode: 'insensitive' } },
          { scenarioContent: { contains: query.q, mode: 'insensitive' } },
          // Prisma cannot ignore case inside a JSON column.
          { content: { path: ['text'], string_contains: query.q } },
        ];
      }
      if (Object.keys(currentVersionFilters).length) {
        where.currentVersion = { is: currentVersionFilters };
      }

      const [data, total] = await Promise.all([
        tx.question.findMany({
          where,
          skip,
          take,
          orderBy: { createdAt: 'desc' },
          include: { currentVersion: true },
        }),
        tx.question.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  async getById(ctx: ActorContext, id: string) {
    return this.run(ctx, async (tx) => {
      const question = await this.requireOwn(tx, ctx, id);
      const version = await tx.questionVersion.findUnique({
        where: { id: question.currentVersionId ?? '' },
        include: { options: true },
      });
      return { ...question, currentVersion: version };
    });
  }

  async versions(ctx: ActorContext, id: string) {
    return this.run(ctx, async (tx) => {
      await this.requireOwn(tx, ctx, id);
      return tx.questionVersion.findMany({
        where: { questionId: id },
        orderBy: { versionNumber: 'desc' },
      });
    });
  }

  async versionById(ctx: ActorContext, id: string, versionId: string) {
    return this.run(ctx, async (tx) => {
      await this.requireOwn(tx, ctx, id);
      const version = await tx.questionVersion.findFirst({
        where: { id: versionId, questionId: id },
        include: { options: true },
      });
      if (!version) throw new NotFoundException('Question version not found.');
      return version;
    });
  }

  async history(ctx: ActorContext, id: string) {
    return this.run(ctx, async (tx) => {
      await this.requireOwn(tx, ctx, id);
      return tx.questionReview.findMany({
        where: { questionId: id },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async checkDuplicates(ctx: ActorContext, dto: CheckDuplicatesDto) {
    return this.run(ctx, (tx) =>
      this.findDuplicates(tx, dto.bankId, dto.text, dto.excludeQuestionId),
    );
  }

  private async findDuplicates(tx: Db, bankId: string, text: string, excludeQuestionId?: string) {
    const hash = this.dup.hash(text);
    const bankWhere: Record<string, unknown> = {
      bankId,
      deletedAt: null,
      ...(excludeQuestionId ? { id: { not: excludeQuestionId } } : {}),
    };

    const candidates = await tx.question.findMany({
      where: bankWhere,
      take: 300,
      orderBy: { createdAt: 'desc' },
      include: {
        currentVersion: {
          select: { id: true, title: true, content: true, normalizedTextHash: true },
        },
      },
    });

    const withText = candidates
      .filter((c) => c.currentVersion)
      .map((c) => ({
        questionId: c.id,
        versionId: c.currentVersion!.id,
        title: c.currentVersion!.title,
        text: this.extractText(c.currentVersion!.content as Record<string, unknown>),
        hash: c.currentVersion!.normalizedTextHash,
      }));

    const exactMatches = withText.filter((c) => c.hash === hash);
    const nearMatches = this.dup
      .findNearDuplicates(text, withText)
      .filter((c) => !exactMatches.some((e) => e.questionId === c.questionId));

    return { exactMatches, nearMatches };
  }

  private extractText(content: Record<string, unknown>): string {
    const parts = [content.text, content.scenarioContent].filter(
      (v): v is string => typeof v === 'string',
    );
    return parts.join(' ');
  }

  async create(ctx: ActorContext, dto: CreateQuestionDto) {
    validateQuestionContent(dto.type, dto);
    const text = this.primaryText(dto);

    const result = await this.run(ctx, async (tx) => {
      const bank = await this.banks.requireOwn(tx, ctx, dto.bankId);
      if (bank.status !== 'active') {
        throw new BadRequestException('Cannot add questions to a bank that is not active.');
      }

      const question = await tx.question.create({
        data: {
          bankId: bank.id,
          academyId: bank.academyId,
          authorId: ctx.actorUserId,
          type: dto.type,
          status: 'draft',
          domainTag: dto.domainTag || null,
        },
      });

      const content = buildContent(dto.type, dto);
      const version = await tx.questionVersion.create({
        data: {
          questionId: question.id,
          versionNumber: 1,
          authorId: ctx.actorUserId,
          status: 'draft',
          title: dto.title,
          content: content as Prisma.InputJsonValue,
          scenarioContent: dto.scenarioContent,
          explanation: dto.explanation,
          referenceSource: dto.referenceSource,
          marks: dto.marks,
          difficulty: dto.difficulty,
          tags: dto.tags ?? [],
          mediaRefs: dto.mediaRefs ?? [],
          estimatedTimeSeconds: dto.estimatedTimeSeconds,
          language: dto.language ?? 'en',
          normalizedTextHash: text ? this.dup.hash(text) : null,
        },
      });

      const optionRows = buildOptionRows(dto.type, dto);
      if (optionRows.length) {
        await tx.questionOption.createMany({
          data: optionRows.map((o) => ({ ...o, questionVersionId: version.id })),
        });
      }

      const updatedQuestion = await tx.question.update({
        where: { id: question.id },
        data: { currentVersionId: version.id },
      });

      const duplicates = text ? await this.findDuplicates(tx, bank.id, text, question.id) : null;
      return { question: updatedQuestion, version, duplicates };
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      action: 'question.create',
      targetType: 'question',
      targetId: result.question.id,
      academyId: ctx.academyId,
      metadata: { bankId: dto.bankId, type: dto.type },
    });
    return result;
  }

  async update(ctx: ActorContext, id: string, dto: UpdateQuestionDto) {
    const result = await this.run(ctx, async (tx) => {
      const question = await this.requireOwn(tx, ctx, id);
      const current = await tx.questionVersion.findUniqueOrThrow({
        where: { id: question.currentVersionId! },
      });

      const merged = this.mergeForValidation(current, dto);
      validateQuestionContent(question.type, merged);
      const content = buildContent(question.type, merged);
      const optionRows = buildOptionRows(question.type, merged);
      const text = this.primaryText(merged);
      const hash = text ? this.dup.hash(text) : null;

      // The domain belongs to the question, not to a version. Examinations
      // keep the domain they copied when the question was added.
      if (dto.domainTag !== undefined) {
        await tx.question.update({ where: { id }, data: { domainTag: dto.domainTag || null } });
      }

      // Someone else's draft becomes a new version, so that both people count as its authors at review.
      if (current.status === 'draft' && current.authorId === ctx.actorUserId) {
        // Milestone 07 §10.4: a draft that was never published may be
        // edited in place — nothing historical to protect yet.
        await tx.questionOption.deleteMany({ where: { questionVersionId: current.id } });
        const version = await tx.questionVersion.update({
          where: { id: current.id },
          data: {
            title: merged.title,
            content: content as Prisma.InputJsonValue,
            scenarioContent: merged.scenarioContent,
            explanation: merged.explanation,
            referenceSource: merged.referenceSource,
            marks: merged.marks,
            difficulty: merged.difficulty,
            tags: merged.tags ?? [],
            mediaRefs: merged.mediaRefs ?? [],
            estimatedTimeSeconds: merged.estimatedTimeSeconds,
            language: merged.language ?? 'en',
            normalizedTextHash: hash,
            revisionReason: dto.revisionReason,
          },
        });
        if (optionRows.length) {
          await tx.questionOption.createMany({
            data: optionRows.map((o) => ({ ...o, questionVersionId: version.id })),
          });
        }
        return { question, version, newVersion: false };
      }

      // Milestone 07 §10.2/§10.6: any other status (in_review,
      // changes_requested, approved, published, rejected) is edited by
      // creating a brand-new version, never by mutating the one that was
      // actually reviewed/published — that row stays byte-for-byte as it
      // was (enforced again at the DB level by the immutability trigger
      // once status reaches published).
      const version = await tx.questionVersion.create({
        data: {
          questionId: id,
          versionNumber: current.versionNumber + 1,
          previousVersionId: current.id,
          authorId: ctx.actorUserId,
          status: 'draft',
          title: merged.title,
          content: content as Prisma.InputJsonValue,
          scenarioContent: merged.scenarioContent,
          explanation: merged.explanation,
          referenceSource: merged.referenceSource,
          marks: merged.marks,
          difficulty: merged.difficulty,
          tags: merged.tags ?? [],
          mediaRefs: merged.mediaRefs ?? [],
          estimatedTimeSeconds: merged.estimatedTimeSeconds,
          language: merged.language ?? 'en',
          normalizedTextHash: hash,
          revisionReason: dto.revisionReason,
        },
      });
      if (optionRows.length) {
        await tx.questionOption.createMany({
          data: optionRows.map((o) => ({ ...o, questionVersionId: version.id })),
        });
      }
      const updatedQuestion = await tx.question.update({
        where: { id },
        data: { currentVersionId: version.id, status: 'draft' },
      });
      return { question: updatedQuestion, version, newVersion: true };
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      action: 'question.update',
      targetType: 'question',
      targetId: id,
      academyId: ctx.academyId,
      metadata: { newVersion: result.newVersion, versionNumber: result.version.versionNumber },
    });
    return result;
  }

  private mergeForValidation(
    current: QuestionVersion,
    dto: UpdateQuestionDto,
  ): UpdateQuestionDto & { title?: string; scenarioContent?: string } {
    const existingContent = (current.content as Record<string, unknown>) ?? {};
    return {
      title: dto.title ?? current.title ?? undefined,
      text: dto.text ?? (existingContent.text as string | undefined),
      scenarioContent: dto.scenarioContent ?? current.scenarioContent ?? undefined,
      options: dto.options ?? (existingContent.options as UpdateQuestionDto['options']),
      correctAnswer: dto.correctAnswer ?? (existingContent.correctAnswer as boolean | undefined),
      acceptedAnswers:
        dto.acceptedAnswers ?? (existingContent.acceptedAnswers as string[] | undefined),
      rubric: dto.rubric ?? (existingContent.rubric as string | undefined),
      subQuestions:
        dto.subQuestions ?? (existingContent.subQuestions as UpdateQuestionDto['subQuestions']),
      explanation: dto.explanation ?? current.explanation ?? undefined,
      referenceSource: dto.referenceSource ?? current.referenceSource ?? undefined,
      marks: dto.marks ?? (current.marks ? Number(current.marks) : undefined),
      difficulty: dto.difficulty ?? current.difficulty ?? undefined,
      tags: dto.tags ?? current.tags,
      mediaRefs: dto.mediaRefs ?? current.mediaRefs,
      estimatedTimeSeconds: dto.estimatedTimeSeconds ?? current.estimatedTimeSeconds ?? undefined,
      language: dto.language ?? current.language,
      domainTag: dto.domainTag,
    };
  }

  async submitForReview(ctx: ActorContext, id: string) {
    const result = await this.run(ctx, async (tx) => {
      const question = await this.requireOwn(tx, ctx, id);
      const version = await tx.questionVersion.findUniqueOrThrow({
        where: { id: question.currentVersionId! },
      });
      if (version.status !== 'draft') {
        throw new BadRequestException(
          `Cannot submit for review: current version status is "${version.status}", not "draft".`,
        );
      }
      await tx.questionVersion.update({ where: { id: version.id }, data: { status: 'in_review' } });
      const updated = await tx.question.update({ where: { id }, data: { status: 'in_review' } });
      await this.writeReview(
        tx,
        id,
        version.id,
        version.versionNumber,
        ctx.actorUserId,
        'submitted',
      );
      return updated;
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      action: 'question.submit_review',
      targetType: 'question',
      targetId: id,
      academyId: ctx.academyId,
    });
    return result;
  }

  async approve(ctx: ActorContext, id: string, dto: ReviewActionDto) {
    return this.reviewDecision(ctx, id, dto, 'approved', 'in_review', 'approved');
  }

  async reject(ctx: ActorContext, id: string, dto: ReviewActionDto) {
    if (!dto.note?.trim())
      throw new BadRequestException('A reason is required to reject a question.');
    return this.reviewDecision(ctx, id, dto, 'rejected', 'in_review', 'rejected');
  }

  async requestRevision(ctx: ActorContext, id: string, dto: ReviewActionDto) {
    if (!dto.note?.trim()) {
      throw new BadRequestException('A reason is required to request revisions.');
    }
    return this.reviewDecision(ctx, id, dto, 'changes_requested', 'in_review', 'changes_requested');
  }

  private async reviewDecision(
    ctx: ActorContext,
    id: string,
    dto: ReviewActionDto,
    toStatus: QuestionStatus,
    fromStatus: QuestionStatus,
    kind: QuestionReviewKind,
  ) {
    const entry = {
      actorUserId: ctx.actorUserId,
      action: `question.${kind}`,
      targetType: 'question',
      targetId: id,
      academyId: ctx.academyId,
      metadata: { note: dto.note },
    };
    const decide = async (tx: Db) => {
      const question = await this.requireOwn(tx, ctx, id);
      const version = await tx.questionVersion.findUniqueOrThrow({
        where: { id: question.currentVersionId! },
      });
      const history = await tx.questionVersion.findMany({
        where: { questionId: id },
        select: { id: true, previousVersionId: true, authorId: true, status: true },
      });
      assertIndependentReviewer(ctx.actorUserId, [
        question.authorId,
        version.authorId,
        ...unreviewedAuthors(history, version.id),
      ]);
      if (version.status !== fromStatus) {
        throw new BadRequestException(
          `Cannot act on a version whose status is "${version.status}", not "${fromStatus}".`,
        );
      }
      await tx.questionVersion.update({
        where: { id: version.id },
        data: { status: toStatus as unknown as typeof version.status, reviewerId: ctx.actorUserId },
      });
      const updated = await tx.question.update({
        where: { id },
        data: { status: toStatus, reviewerId: ctx.actorUserId },
      });
      await this.writeReview(
        tx,
        id,
        version.id,
        version.versionNumber,
        ctx.actorUserId,
        kind,
        dto.note,
      );
      return updated;
    };
    const result = await this.audit.recordingRefusal(entry, () => this.run(ctx, decide));

    await this.audit.record(entry);
    return result;
  }

  async publish(ctx: ActorContext, id: string) {
    const result = await this.run(ctx, async (tx) => {
      const question = await this.requireOwn(tx, ctx, id);
      const version = await tx.questionVersion.findUniqueOrThrow({
        where: { id: question.currentVersionId! },
      });
      if (version.status !== 'approved') {
        throw new BadRequestException(
          'A question can only be published from an "approved" version — review and validation are not yet satisfied.',
        );
      }
      await tx.questionVersion.updateMany({
        where: { questionId: id, status: 'published', NOT: { id: version.id } },
        data: { status: 'superseded' },
      });
      await tx.questionVersion.update({ where: { id: version.id }, data: { status: 'published' } });
      const updated = await tx.question.update({ where: { id }, data: { status: 'published' } });
      await this.writeReview(
        tx,
        id,
        version.id,
        version.versionNumber,
        ctx.actorUserId,
        'published',
      );
      return updated;
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      action: 'question.publish',
      targetType: 'question',
      targetId: id,
      academyId: ctx.academyId,
    });
    return result;
  }

  async unpublish(ctx: ActorContext, id: string) {
    const result = await this.run(ctx, async (tx) => {
      const question = await this.requireOwn(tx, ctx, id);
      const version = await tx.questionVersion.findUniqueOrThrow({
        where: { id: question.currentVersionId! },
      });
      if (version.status !== 'published') {
        throw new BadRequestException('Only a published question may be unpublished.');
      }
      await tx.questionVersion.update({ where: { id: version.id }, data: { status: 'approved' } });
      const updated = await tx.question.update({ where: { id }, data: { status: 'approved' } });
      await this.writeReview(
        tx,
        id,
        version.id,
        version.versionNumber,
        ctx.actorUserId,
        'unpublished',
      );
      return updated;
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      action: 'question.unpublish',
      targetType: 'question',
      targetId: id,
      academyId: ctx.academyId,
    });
    return result;
  }

  async archive(ctx: ActorContext, id: string) {
    const result = await this.run(ctx, async (tx) => {
      const question = await this.requireOwn(tx, ctx, id);
      if (question.status === 'archived') {
        throw new BadRequestException('Question is already archived.');
      }
      if (question.currentVersionId) {
        await tx.questionVersion.update({
          where: { id: question.currentVersionId },
          data: { status: 'archived' },
        });
      }
      const updated = await tx.question.update({ where: { id }, data: { status: 'archived' } });
      if (question.currentVersionId) {
        await this.writeReview(
          tx,
          id,
          question.currentVersionId,
          (await tx.questionVersion.findUnique({ where: { id: question.currentVersionId } }))!
            .versionNumber,
          ctx.actorUserId,
          'archived',
        );
      }
      return updated;
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      action: 'question.archive',
      targetType: 'question',
      targetId: id,
      academyId: ctx.academyId,
    });
    return result;
  }

  private async writeReview(
    tx: Db,
    questionId: string,
    versionId: string,
    versionNumber: number,
    actorId: string,
    kind: QuestionReviewKind,
    note?: string,
  ): Promise<void> {
    await tx.questionReview.create({
      data: {
        questionId,
        questionVersionId: versionId,
        actorId,
        kind,
        versionNumberAtAction: versionNumber,
        note,
      },
    });
  }

  /** Thrown as 404, not 403 — same information-hiding convention as everywhere else. */
  async requireOwn(tx: Db, ctx: ActorContext, id: string): Promise<Question> {
    const question = await tx.question.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(ctx.academyId ? { academyId: ctx.academyId } : { academyId: null }),
      },
    });
    if (!question) throw new NotFoundException('Question not found.');
    return question;
  }
}
