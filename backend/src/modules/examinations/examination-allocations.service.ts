import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ExaminationSection, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import {
  countEligiblePoolCandidates,
  openForEditing,
  requireVersion,
  touchVersion,
  type Db,
} from './examination-access';
import type { AllocateQuestionDto } from './dto/allocate-question.dto';
import type { AllocateQuestionsDto, AvailableQuestionsQueryDto } from './dto/question-choice.dto';
import type { UpdateAllocationDto } from './dto/update-allocation.dto';

/** What a question looks like in a list. The answers stay with the question itself. */
function questionText(version: {
  title: string | null;
  scenarioContent: string | null;
  content: unknown;
}): string {
  const text = (version.content as { text?: unknown } | null)?.text;
  const full = typeof text === 'string' && text ? text : (version.scenarioContent ?? '');
  return (full || (version.title ?? '')).slice(0, 300);
}

/**
 * Milestone 08 §11/§18 — manual question pins (`ExaminationQuestion`) and
 * rule-based draw rules (`ExaminationQuestionPool`) share one "question
 * allocation" surface (MILESTONE_08_REPORT.md §1 — no separate `/pools`
 * resource exists, since brief §18's own route list never names one).
 */
@Injectable()
export class ExaminationAllocationsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async list(actorUserId: string, academyId: string, examinationId: string, blueprintId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await requireVersion(tx, academyId, examinationId, blueprintId);
      const [manual, pools, sections] = await Promise.all([
        tx.examinationQuestion.findMany({
          where: { examinationVersionId: blueprintId },
          orderBy: { sequence: 'asc' },
          include: {
            question: { select: { type: true, bankId: true } },
            questionVersion: {
              select: {
                versionNumber: true,
                title: true,
                scenarioContent: true,
                content: true,
                difficulty: true,
              },
            },
          },
        }),
        tx.examinationQuestionPool.findMany({ where: { examinationVersionId: blueprintId } }),
        tx.examinationSection.findMany({
          where: { examinationVersionId: blueprintId },
          select: { id: true, questionTypeRestrictions: true },
        }),
      ]);
      const types = new Map(sections.map((s) => [s.id, s.questionTypeRestrictions]));
      const withCounts = [];
      for (const pool of pools) {
        const eligible = await countEligiblePoolCandidates(
          tx,
          academyId,
          pool,
          blueprintId,
          types.get(pool.sectionId),
        );
        withCounts.push({ ...pool, eligibleCount: eligible.length });
      }
      return {
        manual: manual.map(({ question, questionVersion, ...row }) => ({
          ...row,
          type: question.type,
          bankId: question.bankId,
          versionNumber: questionVersion.versionNumber,
          difficulty: questionVersion.difficulty,
          text: questionText(questionVersion),
        })),
        pools: withCounts,
      };
    });
  }

  /**
   * Published questions that can still be added: the Academy's own and the
   * platform's shared ones, never another Academy's.
   */
  async available(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    query: AvailableQuestionsQueryDto,
  ) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await requireVersion(tx, academyId, examinationId, blueprintId);
      const used = await tx.examinationQuestion.findMany({
        where: { examinationVersionId: blueprintId },
        select: { questionId: true },
      });
      const version: Prisma.QuestionVersionWhereInput = {
        ...(query.difficulty ? { difficulty: query.difficulty } : {}),
        ...(query.tag ? { tags: { has: query.tag } } : {}),
        ...(query.q
          ? {
              OR: [
                { title: { contains: query.q, mode: 'insensitive' } },
                { scenarioContent: { contains: query.q, mode: 'insensitive' } },
                { content: { path: ['text'], string_contains: query.q } },
              ],
            }
          : {}),
      };
      const where: Prisma.QuestionWhereInput = {
        ...this.usable(academyId),
        bank: { status: 'active', deletedAt: null },
        id: { notIn: used.map((row) => row.questionId) },
        ...(query.bankId ? { bankId: query.bankId } : {}),
        ...(query.type ? { type: query.type } : {}),
        ...(query.domainTag ? { domainTag: query.domainTag } : {}),
        ...(Object.keys(version).length ? { currentVersion: { is: version } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.question.findMany({
          where,
          skip,
          take,
          orderBy: { createdAt: 'desc' },
          include: { bank: { select: { id: true, name: true } }, currentVersion: true },
        }),
        tx.question.count({ where }),
      ]);
      return paginate(
        rows.map(({ currentVersion, ...question }) => ({
          id: question.id,
          type: question.type,
          domainTag: question.domainTag,
          bank: question.bank,
          shared: question.academyId === null,
          text: currentVersion ? questionText(currentVersion) : '',
          difficulty: currentVersion?.difficulty ?? null,
          marks: currentVersion?.marks ?? null,
          tags: currentVersion?.tags ?? [],
        })),
        total,
        query,
      );
    });
  }

  /** The banks to choose from, with what they can contribute. */
  async sources(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await requireVersion(tx, academyId, examinationId, blueprintId);
      const banks = await tx.questionBank.findMany({
        where: { status: 'active', deletedAt: null, OR: [{ academyId }, { academyId: null }] },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, academyId: true },
      });
      const questions = await tx.question.findMany({
        where: { ...this.usable(academyId), bankId: { in: banks.map((bank) => bank.id) } },
        select: { bankId: true, domainTag: true },
      });
      return {
        banks: banks.map((bank) => ({
          id: bank.id,
          name: bank.name,
          shared: bank.academyId === null,
          publishedQuestions: questions.filter((q) => q.bankId === bank.id).length,
        })),
        domains: [...new Set(questions.flatMap((q) => q.domainTag ?? []))].sort(),
      };
    });
  }

  private usable(academyId: string) {
    return {
      status: 'published' as const,
      deletedAt: null,
      OR: [{ academyId }, { academyId: null }],
    };
  }

  private async requireSection(tx: Db, blueprintId: string, sectionId: string) {
    const section = await tx.examinationSection.findFirst({
      where: { id: sectionId, examinationVersionId: blueprintId },
    });
    if (!section) throw new NotFoundException('Section not found.');
    return section;
  }

  private async assertRoom(
    tx: Db,
    section: ExaminationSection,
    adding: number,
    exceptPoolId?: string,
  ): Promise<void> {
    const [manualCount, pools] = await Promise.all([
      tx.examinationQuestion.count({ where: { sectionId: section.id } }),
      tx.examinationQuestionPool.findMany({
        where: { sectionId: section.id },
        select: { id: true, drawCount: true },
      }),
    ]);
    const inPools = pools
      .filter((pool) => pool.id !== exceptPoolId)
      .reduce((sum, pool) => sum + pool.drawCount, 0);
    const room = section.questionCount - manualCount - inPools;
    if (adding > room) {
      throw new BadRequestException(
        `Section "${section.name}" takes ${section.questionCount} question(s) and has room for ${Math.max(0, room)} more.`,
      );
    }
  }

  /**
   * Adds chosen questions at their published version. Every id is checked
   * against this Academy here, not only by row-level security.
   */
  private async pin(
    tx: Db,
    academyId: string,
    blueprintId: string,
    section: ExaminationSection,
    questionIds: string[],
    options: { marks?: number; domainTag?: string; sequence?: number; questionVersionId?: string },
  ) {
    const questions = new Map(
      (
        await tx.question.findMany({
          where: {
            id: { in: questionIds },
            deletedAt: null,
            OR: [{ academyId }, { academyId: null }],
          },
          include: {
            versions: { where: { status: 'published' }, select: { id: true, marks: true } },
          },
        })
      ).map((question) => [question.id, question]),
    );
    const used = await tx.examinationQuestion.findMany({
      where: { examinationVersionId: blueprintId, questionId: { in: questionIds } },
      select: { questionId: true },
    });
    if (used.length) {
      throw new BadRequestException(
        questionIds.length === 1
          ? 'This question is already in the examination.'
          : `${used.length} of these questions are already in the examination.`,
      );
    }
    await this.assertRoom(tx, section, questionIds.length);
    const last = await tx.examinationQuestion.findFirst({
      where: { sectionId: section.id },
      orderBy: { sequence: 'desc' },
      select: { sequence: true },
    });
    const start = options.sequence ?? (last ? last.sequence + 1 : 0);

    const data = questionIds.map((questionId, index) => {
      const question = questions.get(questionId);
      if (!question) throw new NotFoundException('Question not found.');
      const version = question.versions.find(
        ({ id }) => !options.questionVersionId || id === options.questionVersionId,
      );
      if (!version) {
        throw new BadRequestException(
          'Only a published version of this question can be added to an examination.',
        );
      }
      if (
        section.questionTypeRestrictions.length &&
        !section.questionTypeRestrictions.includes(question.type)
      ) {
        throw new BadRequestException(
          `Section "${section.name}" does not permit "${question.type}" questions.`,
        );
      }
      const marks = options.marks ?? (version.marks === null ? null : Number(version.marks));
      if (marks === null) {
        throw new BadRequestException(
          'A question has no marks of its own. Enter the marks for the questions you add.',
        );
      }
      return {
        examinationVersionId: blueprintId,
        sectionId: section.id,
        questionId,
        questionVersionId: version.id,
        marks,
        domainTag: options.domainTag ?? question.domainTag ?? section.domainTag,
        sequence: start + index,
        selectionMethod: 'manual' as const,
      };
    });
    await tx.examinationQuestion.createMany({ data });
    return tx.examinationQuestion.findMany({
      where: { examinationVersionId: blueprintId, questionId: { in: questionIds } },
      orderBy: { sequence: 'asc' },
    });
  }

  async createMany(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    dto: AllocateQuestionsDto,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await openForEditing(tx, academyId, examinationId, blueprintId);
      const section = await this.requireSection(tx, blueprintId, dto.sectionId);
      const added = await this.pin(tx, academyId, blueprintId, section, dto.questionIds, {
        marks: dto.marks,
      });
      await this.changed(tx, 'create.manual', actorUserId, academyId, examinationId, blueprintId, {
        targetId: section.id,
        questions: dto.questionIds.length,
      });
      return added;
    });
  }

  async create(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    dto: AllocateQuestionDto,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await openForEditing(tx, academyId, examinationId, blueprintId);
      if (!dto.sectionId) throw new BadRequestException('sectionId is required.');
      const section = await this.requireSection(tx, blueprintId, dto.sectionId);

      if (dto.selectionMethod === 'manual') {
        if (!dto.questionId)
          throw new BadRequestException('questionId is required for manual selection.');
        if (dto.marks === undefined)
          throw new BadRequestException('marks is required for manual selection.');
        const [added] = await this.pin(tx, academyId, blueprintId, section, [dto.questionId], dto);
        await this.changed(
          tx,
          'create.manual',
          actorUserId,
          academyId,
          examinationId,
          blueprintId,
          { targetId: added!.id },
        );
        return added!;
      }

      // rule_based
      const bankIds = [...new Set(dto.bankIds ?? [])];
      if (!bankIds.length)
        throw new BadRequestException('bankIds is required for rule_based selection.');
      if (!dto.drawCount)
        throw new BadRequestException('drawCount is required for rule_based selection.');
      if (dto.marksPerQuestion === undefined) {
        throw new BadRequestException('marksPerQuestion is required for rule_based selection.');
      }
      const banks = await tx.questionBank.findMany({
        where: {
          id: { in: bankIds },
          status: 'active',
          deletedAt: null,
          OR: [{ academyId }, { academyId: null }],
        },
      });
      if (banks.length !== bankIds.length) {
        throw new BadRequestException('One or more bankIds are invalid or not accessible.');
      }
      await this.assertRoom(tx, section, dto.drawCount);
      const pool = await tx.examinationQuestionPool.create({
        data: {
          examinationVersionId: blueprintId,
          sectionId: dto.sectionId,
          label: dto.label,
          bankIds,
          domainTags: dto.domainTags ?? [],
          difficulties: dto.difficulties ?? [],
          types: dto.types ?? [],
          tags: dto.tags ?? [],
          drawCount: dto.drawCount,
          marksPerQuestion: dto.marksPerQuestion,
        },
      });
      await this.changed(
        tx,
        'create.rule_based',
        actorUserId,
        academyId,
        examinationId,
        blueprintId,
        { targetId: pool.id },
      );
      return pool;
    });
  }

  async update(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    allocationId: string,
    dto: UpdateAllocationDto,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await openForEditing(tx, academyId, examinationId, blueprintId);
      const where = { id: allocationId, examinationVersionId: blueprintId };
      const pool = await tx.examinationQuestionPool.findFirst({ where });
      if (!pool && !(await tx.examinationQuestion.findFirst({ where }))) {
        throw new NotFoundException('Question allocation not found.');
      }
      if (pool && dto.drawCount !== undefined) {
        const section = await this.requireSection(tx, blueprintId, pool.sectionId);
        await this.assertRoom(tx, section, dto.drawCount, pool.id);
      }
      const updated = pool
        ? await tx.examinationQuestionPool.update({
            where: { id: allocationId },
            data: {
              label: dto.label,
              domainTags: dto.domainTags,
              drawCount: dto.drawCount,
              marksPerQuestion: dto.marksPerQuestion,
            },
          })
        : await tx.examinationQuestion.update({
            where: { id: allocationId },
            data: { marks: dto.marks, domainTag: dto.domainTag, sequence: dto.sequence },
          });
      await this.changed(tx, 'update', actorUserId, academyId, examinationId, blueprintId, {
        targetId: allocationId,
      });
      return updated;
    });
  }

  async remove(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    allocationId: string,
  ) {
    await this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await openForEditing(tx, academyId, examinationId, blueprintId);
      const where = { id: allocationId, examinationVersionId: blueprintId };
      if (await tx.examinationQuestion.findFirst({ where })) {
        await tx.examinationQuestion.delete({ where: { id: allocationId } });
      } else if (await tx.examinationQuestionPool.findFirst({ where })) {
        await tx.examinationQuestionPool.delete({ where: { id: allocationId } });
      } else {
        throw new NotFoundException('Question allocation not found.');
      }
      await this.changed(tx, 'delete', actorUserId, academyId, examinationId, blueprintId, {
        targetId: allocationId,
      });
    });
  }

  /** Before the change commits: who changed the content decides who may review it. */
  private async changed(
    tx: Db,
    what: string,
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    { targetId, ...details }: { targetId: string; questions?: number },
  ): Promise<void> {
    await touchVersion(tx, blueprintId);
    await this.audit.recordOrFail({
      actorUserId,
      action: `examination.allocation.${what}`,
      targetType: 'examination_question_allocation',
      targetId,
      academyId,
      metadata: { examinationId, blueprintId, ...details },
    });
  }
}
