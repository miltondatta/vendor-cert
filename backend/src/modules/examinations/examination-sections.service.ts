import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { assertVersionEditable, requireVersion } from './examination-access';
import type { CreateSectionDto } from './dto/create-section.dto';
import type { UpdateSectionDto } from './dto/update-section.dto';

/**
 * Milestone 08 §10/§18 — CRUD on a blueprint's sections. Every write
 * proactively checks the parent version's status (`assertVersionEditable`)
 * for a clean 400; the `examination_sections_immutability_chk` trigger is
 * the real, final enforcement (belt-and-suspenders, brief §19).
 */
@Injectable()
export class ExaminationSectionsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async list(actorUserId: string, academyId: string, examinationId: string, blueprintId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await requireVersion(tx, academyId, examinationId, blueprintId);
      return tx.examinationSection.findMany({
        where: { examinationVersionId: blueprintId },
        orderBy: { sequence: 'asc' },
      });
    });
  }

  async create(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    dto: CreateSectionDto,
  ) {
    const result = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const version = await requireVersion(tx, academyId, examinationId, blueprintId);
        assertVersionEditable(version);
        const existing = await tx.examinationSection.findFirst({
          where: { examinationVersionId: blueprintId, sequence: dto.sequence },
        });
        if (existing) {
          throw new BadRequestException(
            `Sequence ${dto.sequence} is already used by another section.`,
          );
        }
        return tx.examinationSection.create({
          data: {
            examinationVersionId: blueprintId,
            name: dto.name,
            description: dto.description,
            domainTag: dto.domainTag,
            sequence: dto.sequence,
            questionCount: dto.questionCount,
            marks: dto.marks,
            difficultyDistribution: dto.difficultyDistribution,
            questionTypeRestrictions: dto.questionTypeRestrictions ?? [],
            durationMinutes: dto.durationMinutes,
            mandatory: dto.mandatory ?? true,
          },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'examination.section.create',
      targetType: 'examination_section',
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
    sectionId: string,
    dto: UpdateSectionDto,
  ) {
    const result = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const version = await requireVersion(tx, academyId, examinationId, blueprintId);
        assertVersionEditable(version);
        const section = await tx.examinationSection.findFirst({
          where: { id: sectionId, examinationVersionId: blueprintId },
        });
        if (!section) throw new NotFoundException('Section not found.');
        return tx.examinationSection.update({
          where: { id: sectionId },
          data: {
            name: dto.name,
            description: dto.description,
            domainTag: dto.domainTag,
            sequence: dto.sequence,
            questionCount: dto.questionCount,
            marks: dto.marks,
            difficultyDistribution: dto.difficultyDistribution,
            questionTypeRestrictions: dto.questionTypeRestrictions,
            durationMinutes: dto.durationMinutes,
            mandatory: dto.mandatory,
          },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'examination.section.update',
      targetType: 'examination_section',
      targetId: sectionId,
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
    sectionId: string,
  ) {
    await this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const version = await requireVersion(tx, academyId, examinationId, blueprintId);
      assertVersionEditable(version);
      const section = await tx.examinationSection.findFirst({
        where: { id: sectionId, examinationVersionId: blueprintId },
      });
      if (!section) throw new NotFoundException('Section not found.');
      const allocationCount = await tx.examinationQuestion.count({ where: { sectionId } });
      const poolCount = await tx.examinationQuestionPool.count({ where: { sectionId } });
      if (allocationCount > 0 || poolCount > 0) {
        throw new BadRequestException(
          'Cannot remove a section that still has question allocations or pools — remove those first.',
        );
      }
      await tx.examinationSection.delete({ where: { id: sectionId } });
    });

    await this.audit.record({
      actorUserId,
      action: 'examination.section.delete',
      targetType: 'examination_section',
      targetId: sectionId,
      academyId,
      metadata: { examinationId, blueprintId },
    });
  }
}
