import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  Examination,
  ExaminationReviewKind,
  ExaminationVersionStatus,
  Prisma,
} from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import {
  assertIndependentReviewer,
  unreviewedAuthors,
} from '../../common/security/separation-of-duties';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { requireExamination, type Db } from './examination-access';
import { ExaminationBlueprintsService } from './examination-blueprints.service';
import type { CreateExaminationDto } from './dto/create-examination.dto';
import type { ExaminationQueryDto } from './dto/examination-query.dto';
import type { ReviewActionDto } from '../questions/dto/review-action.dto';
import type { UpdateExaminationDto } from './dto/update-examination.dto';

/**
 * Milestone 08 §6/§7/§15/§16/§18 — the examination identity row: metadata,
 * the operational (activate/deactivate/archive) lifecycle, and the
 * review/publish workflow acting on its `currentVersion` (the blueprint).
 * Always Academy-owned (`MILESTONE_08_REPORT.md §1`) — no platform-path
 * branching exists in this service at all, unlike Milestone 07's shared
 * `run()` helper.
 */
@Injectable()
export class ExaminationsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly blueprints: ExaminationBlueprintsService,
  ) {}

  private run<T>(actorUserId: string, academyId: string, fn: (tx: Db) => Promise<T>): Promise<T> {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, fn);
  }

  async list(actorUserId: string, academyId: string, query: ExaminationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.run(actorUserId, academyId, async (tx) => {
      const where: Record<string, unknown> = { academyId, deletedAt: null };
      if (query.certificationId) where.certificationId = query.certificationId;
      if (query.examinationType) where.examinationType = query.examinationType;
      if (query.status) where.status = query.status;
      if (query.authorId) where.authorId = query.authorId;
      if (query.reviewerId) where.reviewerId = query.reviewerId;
      if (query.q) where.name = { contains: query.q, mode: 'insensitive' };
      if (query.versionStatus) where.currentVersion = { is: { status: query.versionStatus } };

      const [data, total] = await Promise.all([
        tx.examination.findMany({
          where,
          skip,
          take,
          orderBy: { createdAt: 'desc' },
          include: { currentVersion: true },
        }),
        tx.examination.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  /** The brief's own explicitly-named `GET /examination-reviews/pending` capability (§18). */
  async pendingReviews(actorUserId: string, academyId: string, query: ExaminationQueryDto) {
    return this.list(actorUserId, academyId, {
      ...query,
      versionStatus: 'in_review' as ExaminationVersionStatus,
    });
  }

  async getById(actorUserId: string, academyId: string, id: string) {
    return this.run(actorUserId, academyId, async (tx) => {
      const examination = await this.requireOwn(tx, academyId, id);
      const version = examination.currentVersionId
        ? await tx.examinationVersion.findUnique({ where: { id: examination.currentVersionId } })
        : null;
      return { ...examination, currentVersion: version };
    });
  }

  /** Brief §17 — structure, counts, distribution; never raw answer content. */
  async preview(actorUserId: string, academyId: string, id: string) {
    return this.run(actorUserId, academyId, async (tx) => {
      const examination = await this.requireOwn(tx, academyId, id);
      if (!examination.currentVersionId) {
        return { examination, blueprint: null };
      }
      const version = await tx.examinationVersion.findUniqueOrThrow({
        where: { id: examination.currentVersionId },
      });
      const sections = await tx.examinationSection.findMany({
        where: { examinationVersionId: version.id },
        orderBy: { sequence: 'asc' },
        select: {
          id: true,
          name: true,
          sequence: true,
          questionCount: true,
          marks: true,
          durationMinutes: true,
          mandatory: true,
          domainTag: true,
        },
      });
      return {
        examination: {
          id: examination.id,
          name: examination.name,
          description: examination.description,
          examinationType: examination.examinationType,
          status: examination.status,
        },
        blueprint: {
          id: version.id,
          status: version.status,
          totalQuestions: version.totalQuestions,
          totalMarks: version.totalMarks,
          totalDurationMinutes: version.totalDurationMinutes,
          difficulty: version.difficulty,
          instructions: version.instructions,
          sections,
        },
      };
    });
  }

  async history(actorUserId: string, academyId: string, id: string) {
    return this.run(actorUserId, academyId, async (tx) => {
      await this.requireOwn(tx, academyId, id);
      return tx.examinationReview.findMany({
        where: { examinationId: id },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async create(actorUserId: string, academyId: string, dto: CreateExaminationDto) {
    const result = await this.run(actorUserId, academyId, async (tx) => {
      const certification = await tx.certification.findUnique({
        where: { id: dto.certificationId },
      });
      if (!certification) throw new BadRequestException('certificationId does not exist.');
      return tx.examination.create({
        data: {
          academyId,
          certificationId: dto.certificationId,
          authorId: actorUserId,
          name: dto.name,
          code: dto.code,
          description: dto.description,
          examinationType: dto.examinationType,
          language: dto.language ?? 'en',
          status: 'draft',
        },
      });
    });

    await this.audit.record({
      actorUserId,
      action: 'examination.create',
      targetType: 'examination',
      targetId: result.id,
      academyId,
      metadata: { certificationId: dto.certificationId },
    });
    return result;
  }

  async update(actorUserId: string, academyId: string, id: string, dto: UpdateExaminationDto) {
    const result = await this.run(actorUserId, academyId, async (tx) => {
      await this.requireOwn(tx, academyId, id);
      return tx.examination.update({
        where: { id },
        data: {
          name: dto.name,
          code: dto.code,
          description: dto.description,
          examinationType: dto.examinationType,
          language: dto.language,
        },
      });
    });

    await this.audit.record({
      actorUserId,
      action: 'examination.update',
      targetType: 'examination',
      targetId: id,
      academyId,
    });
    return result;
  }

  async activate(actorUserId: string, academyId: string, id: string) {
    return this.setOperationalStatus(actorUserId, academyId, id, 'active', ['inactive']);
  }

  async deactivate(actorUserId: string, academyId: string, id: string) {
    return this.setOperationalStatus(actorUserId, academyId, id, 'inactive', ['active']);
  }

  private async setOperationalStatus(
    actorUserId: string,
    academyId: string,
    id: string,
    toStatus: 'active' | 'inactive',
    fromStatuses: string[],
  ) {
    const result = await this.run(actorUserId, academyId, async (tx) => {
      const examination = await this.requireOwn(tx, academyId, id);
      if (!fromStatuses.includes(examination.status)) {
        throw new BadRequestException(
          `Cannot move to "${toStatus}" from status "${examination.status}".`,
        );
      }
      return tx.examination.update({ where: { id }, data: { status: toStatus } });
    });

    await this.audit.record({
      actorUserId,
      action: `examination.${toStatus}`,
      targetType: 'examination',
      targetId: id,
      academyId,
    });
    return result;
  }

  async archive(actorUserId: string, academyId: string, id: string) {
    const result = await this.run(actorUserId, academyId, async (tx) => {
      const examination = await this.requireOwn(tx, academyId, id);
      if (examination.status === 'archived') {
        throw new BadRequestException('Examination is already archived.');
      }
      // Archive every non-terminal version, not just `currentVersionId` —
      // a clone can leave an older *published* version still active while
      // a newer draft is `currentVersionId` (MILESTONE_08_REPORT.md §8).
      await tx.examinationVersion.updateMany({
        where: {
          examinationId: id,
          status: { in: ['draft', 'in_review', 'changes_requested', 'approved', 'published'] },
        },
        data: { status: 'archived' },
      });
      return tx.examination.update({ where: { id }, data: { status: 'archived' } });
    });

    await this.audit.record({
      actorUserId,
      action: 'examination.archive',
      targetType: 'examination',
      targetId: id,
      academyId,
    });
    return result;
  }

  async submitForReview(actorUserId: string, academyId: string, id: string) {
    const result = await this.run(actorUserId, academyId, async (tx) => {
      const examination = await this.requireOwn(tx, academyId, id);
      if (!examination.currentVersionId) {
        throw new BadRequestException('This examination has no blueprint yet.');
      }
      const version = await tx.examinationVersion.findUniqueOrThrow({
        where: { id: examination.currentVersionId },
      });
      if (!['draft', 'changes_requested'].includes(version.status)) {
        throw new BadRequestException(
          `Cannot submit for review: current blueprint status is "${version.status}".`,
        );
      }
      await tx.examinationVersion.update({
        where: { id: version.id },
        data: { status: 'in_review' },
      });
      await this.writeReview(tx, id, version.id, version.versionNumber, actorUserId, 'submitted');
      return tx.examination.findUniqueOrThrow({ where: { id } });
    });

    await this.audit.record({
      actorUserId,
      action: 'examination.submit_review',
      targetType: 'examination',
      targetId: id,
      academyId,
    });
    return result;
  }

  async approve(actorUserId: string, academyId: string, id: string, dto: ReviewActionDto) {
    return this.reviewDecision(actorUserId, academyId, id, dto, 'approved', 'approved');
  }

  async reject(actorUserId: string, academyId: string, id: string, dto: ReviewActionDto) {
    if (!dto.note?.trim())
      throw new BadRequestException('A reason is required to reject an examination.');
    return this.reviewDecision(actorUserId, academyId, id, dto, 'rejected', 'rejected');
  }

  async requestRevision(actorUserId: string, academyId: string, id: string, dto: ReviewActionDto) {
    if (!dto.note?.trim())
      throw new BadRequestException('A reason is required to request revisions.');
    return this.reviewDecision(
      actorUserId,
      academyId,
      id,
      dto,
      'changes_requested',
      'changes_requested',
    );
  }

  private async reviewDecision(
    actorUserId: string,
    academyId: string,
    id: string,
    dto: ReviewActionDto,
    toStatus: ExaminationVersionStatus,
    kind: ExaminationReviewKind,
  ) {
    const entry = {
      actorUserId,
      action: `examination.${kind}`,
      targetType: 'examination',
      targetId: id,
      academyId,
      metadata: { note: dto.note },
    };
    const decide = async (tx: Db) => {
      const examination = await this.requireOwn(tx, academyId, id);
      if (!examination.currentVersionId)
        throw new BadRequestException('This examination has no blueprint.');
      const version = await tx.examinationVersion.findUniqueOrThrow({
        where: { id: examination.currentVersionId },
      });
      const history = await tx.examinationVersion.findMany({
        where: { examinationId: id },
        select: { id: true, previousVersionId: true, authorId: true, status: true },
      });
      assertIndependentReviewer(actorUserId, [
        examination.authorId,
        version.authorId,
        ...unreviewedAuthors(history, version.id),
      ]);
      if (version.status !== 'in_review') {
        throw new BadRequestException(
          `Cannot act on a blueprint whose status is "${version.status}", not "in_review".`,
        );
      }
      await tx.examinationVersion.update({
        where: { id: version.id },
        data: { status: toStatus, reviewerId: actorUserId },
      });
      await tx.examination.update({ where: { id }, data: { reviewerId: actorUserId } });
      await this.writeReview(
        tx,
        id,
        version.id,
        version.versionNumber,
        actorUserId,
        kind,
        dto.note,
      );
      return tx.examination.findUniqueOrThrow({ where: { id } });
    };
    const result = await this.audit.recordingRefusal(entry, () =>
      this.run(actorUserId, academyId, decide),
    );

    await this.audit.record(entry);
    return result;
  }

  async publish(actorUserId: string, academyId: string, id: string) {
    const result = await this.run(actorUserId, academyId, async (tx) => {
      const examination = await this.requireOwn(tx, academyId, id);
      if (!examination.currentVersionId)
        throw new BadRequestException('This examination has no blueprint.');
      const version = await tx.examinationVersion.findUniqueOrThrow({
        where: { id: examination.currentVersionId },
      });
      if (version.status !== 'approved') {
        throw new BadRequestException(
          'A blueprint can only be published from an "approved" status — review and validation are not yet satisfied.',
        );
      }
      const snapshot = await this.blueprints.resolveAndSnapshotForPublish(
        tx,
        academyId,
        id,
        version.id,
      );
      await tx.examinationVersion.updateMany({
        where: { examinationId: id, status: 'published', NOT: { id: version.id } },
        data: { status: 'superseded' },
      });
      await tx.examinationVersion.update({
        where: { id: version.id },
        data: {
          status: 'published',
          publishedAt: new Date(),
          officialBlueprintSnapshot: snapshot as Prisma.InputJsonValue,
        },
      });
      await this.writeReview(tx, id, version.id, version.versionNumber, actorUserId, 'published');
      return tx.examination.update({ where: { id }, data: { status: 'active' } });
    });

    await this.audit.record({
      actorUserId,
      action: 'examination.publish',
      targetType: 'examination',
      targetId: id,
      academyId,
    });
    return result;
  }

  async unpublish(actorUserId: string, academyId: string, id: string) {
    const result = await this.run(actorUserId, academyId, async (tx) => {
      const examination = await this.requireOwn(tx, academyId, id);
      if (!examination.currentVersionId)
        throw new BadRequestException('This examination has no blueprint.');
      const version = await tx.examinationVersion.findUniqueOrThrow({
        where: { id: examination.currentVersionId },
      });
      if (version.status !== 'published') {
        throw new BadRequestException('Only a published blueprint may be unpublished.');
      }
      await tx.examinationVersion.update({
        where: { id: version.id },
        data: { status: 'approved' },
      });
      await this.writeReview(tx, id, version.id, version.versionNumber, actorUserId, 'unpublished');
      return tx.examination.update({ where: { id }, data: { status: 'inactive' } });
    });

    await this.audit.record({
      actorUserId,
      action: 'examination.unpublish',
      targetType: 'examination',
      targetId: id,
      academyId,
    });
    return result;
  }

  private async writeReview(
    tx: Db,
    examinationId: string,
    examinationVersionId: string,
    versionNumber: number,
    actorId: string,
    kind: ExaminationReviewKind,
    note?: string,
  ): Promise<void> {
    await tx.examinationReview.create({
      data: {
        examinationId,
        examinationVersionId,
        actorId,
        kind,
        versionNumberAtAction: versionNumber,
        note,
      },
    });
  }

  async requireOwn(tx: Db, academyId: string, id: string): Promise<Examination> {
    return requireExamination(tx, academyId, id);
  }
}
