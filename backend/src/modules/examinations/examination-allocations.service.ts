import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { assertVersionEditable, requireVersion, type Db } from './examination-access';
import type { AllocateQuestionDto } from './dto/allocate-question.dto';
import type { UpdateAllocationDto } from './dto/update-allocation.dto';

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
      const [manual, pools] = await Promise.all([
        tx.examinationQuestion.findMany({
          where: { examinationVersionId: blueprintId },
          orderBy: { sequence: 'asc' },
        }),
        tx.examinationQuestionPool.findMany({ where: { examinationVersionId: blueprintId } }),
      ]);
      return { manual, pools };
    });
  }

  private async requireSection(tx: Db, blueprintId: string, sectionId: string) {
    const section = await tx.examinationSection.findFirst({
      where: { id: sectionId, examinationVersionId: blueprintId },
    });
    if (!section) throw new NotFoundException('Section not found.');
    return section;
  }

  private async assertSectionNotFull(
    tx: Db,
    sectionId: string,
    section: { questionCount: number },
  ) {
    const [manualCount, pools] = await Promise.all([
      tx.examinationQuestion.count({ where: { sectionId } }),
      tx.examinationQuestionPool.findMany({ where: { sectionId }, select: { drawCount: true } }),
    ]);
    const poolCount = pools.reduce((s, p) => s + p.drawCount, 0);
    if (manualCount + poolCount >= section.questionCount) {
      throw new BadRequestException(
        `Section is already at its configured question count (${section.questionCount}).`,
      );
    }
  }

  async create(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    dto: AllocateQuestionDto,
  ) {
    const result = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const version = await requireVersion(tx, academyId, examinationId, blueprintId);
        assertVersionEditable(version);
        if (!dto.sectionId) throw new BadRequestException('sectionId is required.');
        const section = await this.requireSection(tx, blueprintId, dto.sectionId);
        await this.assertSectionNotFull(tx, dto.sectionId, section);

        if (dto.selectionMethod === 'manual') {
          if (!dto.questionId)
            throw new BadRequestException('questionId is required for manual selection.');
          if (dto.marks === undefined)
            throw new BadRequestException('marks is required for manual selection.');
          const question = await tx.question.findFirst({ where: { id: dto.questionId } });
          if (!question) throw new NotFoundException('Question not found.');
          if (
            section.questionTypeRestrictions.length &&
            !section.questionTypeRestrictions.includes(question.type)
          ) {
            throw new BadRequestException(
              `Section "${section.name}" does not permit "${question.type}" questions.`,
            );
          }
          const versionId = dto.questionVersionId ?? question.currentVersionId;
          if (!versionId) {
            throw new BadRequestException('This question has no published version to allocate.');
          }
          return tx.examinationQuestion.create({
            data: {
              examinationVersionId: blueprintId,
              sectionId: dto.sectionId,
              questionId: dto.questionId,
              questionVersionId: versionId,
              marks: dto.marks,
              domainTag: dto.domainTag,
              sequence: dto.sequence ?? 0,
              selectionMethod: 'manual',
            },
          });
        }

        // rule_based
        if (!dto.bankIds?.length)
          throw new BadRequestException('bankIds is required for rule_based selection.');
        if (!dto.drawCount)
          throw new BadRequestException('drawCount is required for rule_based selection.');
        if (dto.marksPerQuestion === undefined) {
          throw new BadRequestException('marksPerQuestion is required for rule_based selection.');
        }
        const banks = await tx.questionBank.findMany({
          where: { id: { in: dto.bankIds }, OR: [{ academyId }, { academyId: null }] },
        });
        if (banks.length !== dto.bankIds.length) {
          throw new BadRequestException('One or more bankIds are invalid or not accessible.');
        }
        return tx.examinationQuestionPool.create({
          data: {
            examinationVersionId: blueprintId,
            sectionId: dto.sectionId,
            label: dto.label,
            bankIds: dto.bankIds,
            domainTags: dto.domainTags ?? [],
            difficulties: dto.difficulties ?? [],
            types: dto.types ?? [],
            tags: dto.tags ?? [],
            drawCount: dto.drawCount,
            marksPerQuestion: dto.marksPerQuestion,
          },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: `examination.allocation.create.${dto.selectionMethod}`,
      targetType: 'examination_question_allocation',
      targetId: result.id,
      academyId,
      metadata: { examinationId, blueprintId },
    });
    return result;
  }

  async update(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    allocationId: string,
    dto: UpdateAllocationDto,
  ) {
    const result = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const version = await requireVersion(tx, academyId, examinationId, blueprintId);
        assertVersionEditable(version);

        const manual = await tx.examinationQuestion.findFirst({
          where: { id: allocationId, examinationVersionId: blueprintId },
        });
        if (manual) {
          return tx.examinationQuestion.update({
            where: { id: allocationId },
            data: { marks: dto.marks, domainTag: dto.domainTag, sequence: dto.sequence },
          });
        }
        const pool = await tx.examinationQuestionPool.findFirst({
          where: { id: allocationId, examinationVersionId: blueprintId },
        });
        if (pool) {
          return tx.examinationQuestionPool.update({
            where: { id: allocationId },
            data: {
              label: dto.label,
              domainTags: dto.domainTags,
              drawCount: dto.drawCount,
              marksPerQuestion: dto.marksPerQuestion,
            },
          });
        }
        throw new NotFoundException('Question allocation not found.');
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'examination.allocation.update',
      targetType: 'examination_question_allocation',
      targetId: allocationId,
      academyId,
      metadata: { examinationId, blueprintId },
    });
    return result;
  }

  async remove(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    allocationId: string,
  ) {
    await this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const version = await requireVersion(tx, academyId, examinationId, blueprintId);
      assertVersionEditable(version);

      const manual = await tx.examinationQuestion.findFirst({
        where: { id: allocationId, examinationVersionId: blueprintId },
      });
      if (manual) {
        await tx.examinationQuestion.delete({ where: { id: allocationId } });
        return;
      }
      const pool = await tx.examinationQuestionPool.findFirst({
        where: { id: allocationId, examinationVersionId: blueprintId },
      });
      if (pool) {
        await tx.examinationQuestionPool.delete({ where: { id: allocationId } });
        return;
      }
      throw new NotFoundException('Question allocation not found.');
    });

    await this.audit.record({
      actorUserId,
      action: 'examination.allocation.delete',
      targetType: 'examination_question_allocation',
      targetId: allocationId,
      academyId,
      metadata: { examinationId, blueprintId },
    });
  }
}
