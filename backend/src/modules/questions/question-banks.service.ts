import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, QuestionBank, QuestionBankStatus } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import type { CreateQuestionBankDto } from './dto/create-question-bank.dto';
import type { QuestionBankQueryDto } from './dto/question-bank-query.dto';
import type { UpdateQuestionBankDto } from './dto/update-question-bank.dto';

export type Db = Prisma.TransactionClient | AdminPrismaService;

/** Who is acting and in what tenant context — `academyId` present means the Academy-owned, RLS-scoped path; absent means the platform-owned path via `AdminPrismaService` (already permission-gated by the calling controller). */
export interface ActorContext {
  actorUserId: string;
  academyId?: string;
}

type LifecycleAction = 'activate' | 'deactivate' | 'archive';

/**
 * Milestone 07 §6 — one service for both ownership halves of
 * `question_banks`, branching via `run()` rather than duplicating the
 * same ~150 lines of logic twice (the same shared-service shape
 * Milestone 06's `CertificationsService` used for its `forPublic` split).
 * `ownerType`/`academyId` are always set here from `ctx`, never from the
 * DTO (brief §19).
 */
@Injectable()
export class QuestionBanksService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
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

  async list(ctx: ActorContext, query: QuestionBankQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.run(ctx, async (tx) => {
      const where: Record<string, unknown> = {
        deletedAt: null,
        ownerType: ctx.academyId ? 'academy' : 'platform',
        ...(ctx.academyId ? { academyId: ctx.academyId } : {}),
      };
      if (query.certificationId) where.certificationId = query.certificationId;
      if (query.categoryId) where.categoryId = query.categoryId;
      if (query.status) where.status = query.status;
      if (query.q) {
        where.OR = [
          { name: { contains: query.q, mode: 'insensitive' } },
          { description: { contains: query.q, mode: 'insensitive' } },
        ];
      }
      const [data, total] = await Promise.all([
        tx.questionBank.findMany({
          where,
          skip,
          take,
          orderBy: { createdAt: 'desc' },
          include: {
            certification: { select: { id: true, name: true } },
            _count: { select: { questions: { where: { deletedAt: null } } } },
          },
        }),
        tx.questionBank.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  async getById(ctx: ActorContext, id: string): Promise<QuestionBank> {
    return this.run(ctx, (tx) => this.requireOwn(tx, ctx, id));
  }

  async create(ctx: ActorContext, dto: CreateQuestionBankDto): Promise<QuestionBank> {
    const bank = await this.run(ctx, async (tx) => {
      if (dto.categoryId) await this.assertCategoryExists(tx, dto.categoryId);
      if (dto.certificationId) await this.assertCertificationExists(tx, ctx, dto.certificationId);
      return tx.questionBank.create({
        data: {
          name: dto.name,
          description: dto.description,
          categoryId: dto.categoryId,
          certificationId: dto.certificationId,
          defaultDifficulty: dto.defaultDifficulty,
          minReviewers: dto.minReviewers,
          ownerType: ctx.academyId ? 'academy' : 'platform',
          academyId: ctx.academyId ?? null,
          createdByUserId: ctx.actorUserId,
        },
      });
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      action: 'question_bank.create',
      targetType: 'question_bank',
      targetId: bank.id,
      academyId: ctx.academyId,
      metadata: { name: bank.name, ownerType: bank.ownerType },
    });
    return bank;
  }

  async update(ctx: ActorContext, id: string, dto: UpdateQuestionBankDto): Promise<QuestionBank> {
    const updated = await this.run(ctx, async (tx) => {
      await this.requireOwn(tx, ctx, id);
      if (dto.categoryId) await this.assertCategoryExists(tx, dto.categoryId);
      if (dto.certificationId) await this.assertCertificationExists(tx, ctx, dto.certificationId);
      return tx.questionBank.update({ where: { id }, data: { ...dto } });
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      action: 'question_bank.update',
      targetType: 'question_bank',
      targetId: id,
      academyId: ctx.academyId,
      metadata: { fields: Object.keys(dto) },
    });
    return updated;
  }

  async setStatus(ctx: ActorContext, id: string, action: LifecycleAction): Promise<QuestionBank> {
    const transitions: Record<
      LifecycleAction,
      { from: QuestionBankStatus[]; to: QuestionBankStatus }
    > = {
      activate: { from: ['inactive'], to: 'active' },
      deactivate: { from: ['active'], to: 'inactive' },
      archive: { from: ['active', 'inactive'], to: 'archived' },
    };
    const transition = transitions[action];

    const updated = await this.run(ctx, async (tx) => {
      const bank = await this.requireOwn(tx, ctx, id);
      if (!transition.from.includes(bank.status)) {
        throw new BadRequestException(
          `Cannot ${action} a question bank whose current status is "${bank.status}".`,
        );
      }
      return tx.questionBank.update({ where: { id }, data: { status: transition.to } });
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      action: `question_bank.${action}`,
      targetType: 'question_bank',
      targetId: id,
      academyId: ctx.academyId,
      metadata: { newStatus: transition.to },
    });
    return updated;
  }

  /** Thrown as 404, not 403 — same information-hiding convention used throughout this codebase for cross-tenant access. */
  async requireOwn(tx: Db, ctx: ActorContext, id: string): Promise<QuestionBank> {
    const bank = await tx.questionBank.findFirst({
      where: {
        id,
        deletedAt: null,
        ownerType: ctx.academyId ? 'academy' : 'platform',
        ...(ctx.academyId ? { academyId: ctx.academyId } : {}),
      },
    });
    if (!bank) throw new NotFoundException('Question bank not found.');
    return bank;
  }

  private async assertCategoryExists(tx: Db, categoryId: string): Promise<void> {
    const category = await tx.category.findFirst({ where: { id: categoryId, deletedAt: null } });
    if (!category)
      throw new BadRequestException('categoryId does not reference an existing category.');
  }

  private async assertCertificationExists(
    tx: Db,
    ctx: ActorContext,
    certificationId: string,
  ): Promise<void> {
    const certification = await tx.certification.findFirst({
      where: ctx.academyId
        ? { id: certificationId }
        : { id: certificationId, ownerType: 'platform' },
    });
    if (!certification) {
      throw new BadRequestException(
        'certificationId does not reference an existing certification.',
      );
    }
  }
}
