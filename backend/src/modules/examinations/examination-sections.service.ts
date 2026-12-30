import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { openForEditing, requireVersion, touchVersion, type Db } from './examination-access';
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
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await openForEditing(tx, academyId, examinationId, blueprintId);
      await this.assertSequenceFree(tx, blueprintId, dto.sequence);
      const created = await tx.examinationSection.create({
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
          passingThreshold: dto.passingThreshold,
        },
      });
      await this.changed(
        tx,
        'create',
        actorUserId,
        academyId,
        examinationId,
        blueprintId,
        created.id,
      );
      return created;
    });
  }

  async update(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    sectionId: string,
    dto: UpdateSectionDto,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await openForEditing(tx, academyId, examinationId, blueprintId);
      const section = await tx.examinationSection.findFirst({
        where: { id: sectionId, examinationVersionId: blueprintId },
      });
      if (!section) throw new NotFoundException('Section not found.');
      if (dto.sequence !== undefined && dto.sequence !== section.sequence) {
        await this.assertSequenceFree(tx, blueprintId, dto.sequence);
      }
      const updated = await tx.examinationSection.update({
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
          passingThreshold: dto.passingThreshold,
        },
      });
      await this.changed(
        tx,
        'update',
        actorUserId,
        academyId,
        examinationId,
        blueprintId,
        sectionId,
      );
      return updated;
    });
  }

  async remove(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    sectionId: string,
  ) {
    await this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await openForEditing(tx, academyId, examinationId, blueprintId);
      const section = await tx.examinationSection.findFirst({
        where: { id: sectionId, examinationVersionId: blueprintId },
      });
      if (!section) throw new NotFoundException('Section not found.');
      // Its choice of questions belongs to the section; the questions stay in their banks.
      await tx.examinationQuestion.deleteMany({ where: { sectionId } });
      await tx.examinationQuestionPool.deleteMany({ where: { sectionId } });
      await tx.examinationSection.delete({ where: { id: sectionId } });
      await this.changed(
        tx,
        'delete',
        actorUserId,
        academyId,
        examinationId,
        blueprintId,
        sectionId,
      );
    });
  }

  private async assertSequenceFree(tx: Db, blueprintId: string, sequence: number): Promise<void> {
    const taken = await tx.examinationSection.findFirst({
      where: { examinationVersionId: blueprintId, sequence },
    });
    if (taken) {
      throw new BadRequestException(`Sequence ${sequence} is already used by another section.`);
    }
  }

  /** Before the change commits: who changed the content decides who may review it. */
  private async changed(
    tx: Db,
    what: 'create' | 'update' | 'delete',
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    sectionId: string,
  ): Promise<void> {
    await touchVersion(tx, blueprintId);
    await this.audit.recordOrFail({
      actorUserId,
      action: `examination.section.${what}`,
      targetType: 'examination_section',
      targetId: sectionId,
      academyId,
      metadata: { examinationId, blueprintId },
    });
  }
}
