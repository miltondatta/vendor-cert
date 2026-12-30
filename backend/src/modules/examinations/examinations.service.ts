import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type {
  Examination,
  ExaminationReviewKind,
  ExaminationStatus,
  ExaminationVersion,
  ExaminationVersionStatus,
  Prisma,
} from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { assertIndependentReviewer } from '../../common/security/separation-of-duties';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import {
  assertUnchanged,
  EDITABLE,
  lockExamination,
  requireExamination,
  type Db,
} from './examination-access';
import { ExaminationBlueprintsService } from './examination-blueprints.service';
import { EVALUATION_METHODS, scheduleErrors } from './examination-config';
import { staffWith } from '../identity/staff-with';
import { preparedBy } from './examination-review-policy';
import type { ChangeDatesDto } from './dto/change-dates.dto';
import type { CreateExaminationDto } from './dto/create-examination.dto';
import type { ExaminationQueryDto, ExaminationStage } from './dto/examination-query.dto';
import type { ExaminationReviewActionDto } from './dto/examination-review-action.dto';
import type { UpdateExaminationDto } from './dto/update-examination.dto';

const PERSON = {
  select: { id: true, displayName: true, firstName: true, lastName: true },
} as const;
type Person = {
  id: string;
  displayName: string | null;
  firstName: string | null;
  lastName: string | null;
};
const person = (user: Person | null | undefined) =>
  user
    ? {
        id: user.id,
        name:
          user.displayName?.trim() ||
          [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
          'Unnamed member',
      }
    : null;

const CERTIFICATION = {
  select: {
    id: true,
    name: true,
    code: true,
    ownerType: true,
    authority: { select: { id: true, name: true, code: true } },
  },
} as const;

/** A version without its questions and snapshot. */
const VERSION = {
  select: {
    id: true,
    versionNumber: true,
    status: true,
    totalQuestions: true,
    totalMarks: true,
    totalDurationMinutes: true,
    passingThreshold: true,
    passingThresholdType: true,
    availabilityStart: true,
    availabilityEnd: true,
    enrollmentDeadline: true,
    publishedAt: true,
    updatedAt: true,
  },
} as const;

const REVIEW_STAGE: Record<string, ExaminationStage> = {
  in_review: 'under_review',
  changes_requested: 'changes_requested',
  rejected: 'rejected',
  approved: 'approved',
};

/** The state an Academy sees. "Suspended" is the stored status `inactive`. */
export function stageOf(
  status: ExaminationStatus,
  versionStatus: ExaminationVersionStatus | undefined,
): ExaminationStage {
  if (status === 'archived') return 'archived';
  if (status === 'inactive') return 'suspended';
  if (status === 'active') return 'published';
  return REVIEW_STAGE[versionStatus ?? 'draft'] ?? 'draft';
}

function whereStage(stage: ExaminationStage): Prisma.ExaminationWhereInput {
  switch (stage) {
    case 'archived':
      return { status: 'archived' };
    case 'suspended':
      return { status: 'inactive' };
    case 'published':
      return { status: 'active' };
    case 'draft':
      return {
        status: { not: 'archived' },
        OR: [{ currentVersionId: null }, { currentVersion: { is: { status: 'draft' } } }],
      };
    default: {
      const status = Object.keys(REVIEW_STAGE).find((key) => REVIEW_STAGE[key] === stage);
      return {
        status: { not: 'archived' },
        currentVersion: { is: { status: status as ExaminationVersionStatus } },
      };
    }
  }
}

/** Changes that are shown in an examination's history although they are no review step. */
const HISTORY_ACTIONS: Record<string, string> = {
  'examination.create': 'created',
  'examination.update': 'details_changed',
  'examination.active': 'resumed',
  'examination.inactive': 'suspended',
  'examination.archive': 'archived',
  'examination.dates_changed': 'dates_changed',
  'examination.withdraw_review': 'withdrawn',
  'examination.blueprint.create': 'version_started',
  'examination.blueprint.clone': 'version_started',
};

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
    private readonly admin: AdminPrismaService,
  ) {}

  private run<T>(actorUserId: string, academyId: string, fn: (tx: Db) => Promise<T>): Promise<T> {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, fn);
  }

  async list(actorUserId: string, academyId: string, query: ExaminationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.run(actorUserId, academyId, async (tx) => {
      const where: Prisma.ExaminationWhereInput = { academyId, deletedAt: null };
      if (query.certificationId) where.certificationId = query.certificationId;
      if (query.examinationType) where.examinationType = query.examinationType;
      if (query.status) where.status = query.status;
      if (query.authorId) where.authorId = query.authorId;
      if (query.reviewerId) where.reviewerId = query.reviewerId;
      const all: Prisma.ExaminationWhereInput[] = [];
      if (query.q) {
        const text = { contains: query.q, mode: 'insensitive' as const };
        all.push({
          OR: [{ name: text }, { code: text }, { certification: { is: { name: text } } }],
        });
      }
      if (query.stage) all.push(whereStage(query.stage));
      if (all.length) where.AND = all;
      if (query.versionStatus) where.currentVersion = { is: { status: query.versionStatus } };

      const [data, total] = await Promise.all([
        tx.examination.findMany({
          where,
          skip,
          take,
          orderBy: { createdAt: 'desc' },
          include: {
            currentVersion: VERSION,
            certification: CERTIFICATION,
            author: PERSON,
            versions: { where: { status: 'published' }, ...VERSION },
          },
        }),
        tx.examination.count({ where }),
      ]);
      return paginate(
        data.map(({ versions, author, ...row }) => ({
          ...row,
          author: person(author),
          stage: stageOf(row.status, row.currentVersion?.status),
          publishedVersion: versions[0] ?? null,
        })),
        total,
        query,
      );
    });
  }

  /** How many examinations are in each state, for the dashboard. */
  async summary(actorUserId: string, academyId: string) {
    const rows = await this.run(actorUserId, academyId, (tx) =>
      tx.examination.findMany({
        where: { academyId, deletedAt: null },
        select: { status: true, currentVersion: { select: { status: true } } },
      }),
    );
    const stages: Record<ExaminationStage, number> = {
      draft: 0,
      under_review: 0,
      changes_requested: 0,
      rejected: 0,
      approved: 0,
      published: 0,
      suspended: 0,
      archived: 0,
    };
    let awaitingReview = 0;
    for (const { status, currentVersion } of rows) {
      stages[stageOf(status, currentVersion?.status)] += 1;
      if (status !== 'archived' && currentVersion?.status === 'in_review') awaitingReview += 1;
    }
    return { total: rows.length, stages, awaitingReview };
  }

  /** What a new examination can be created from. */
  async options(actorUserId: string, academyId: string) {
    const certifications = await this.run(actorUserId, academyId, (tx) =>
      tx.certification.findMany({
        where: this.usableCertification(academyId),
        orderBy: { name: 'asc' },
        ...CERTIFICATION,
      }),
    );
    return { certifications, evaluationMethods: EVALUATION_METHODS };
  }

  private usableCertification(academyId: string) {
    return {
      OR: [
        { ownerType: 'platform' as const, status: 'active' as const },
        {
          ownerType: 'academy' as const,
          academyId,
          status: { in: ['draft' as const, 'active' as const] },
        },
      ],
    };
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
      await this.requireOwn(tx, academyId, id);
      const { versions, author, reviewer, ...examination } = await tx.examination.findUniqueOrThrow(
        {
          where: { id },
          include: {
            currentVersion: true,
            certification: CERTIFICATION,
            author: PERSON,
            reviewer: PERSON,
            versions: { where: { status: 'published' }, ...VERSION },
          },
        },
      );
      // The snapshot repeats every section and question; it is read with the version itself.
      const { officialBlueprintSnapshot: _snapshot, ...currentVersion } =
        examination.currentVersion ?? { officialBlueprintSnapshot: null };
      return {
        ...examination,
        currentVersion: examination.currentVersion && currentVersion,
        author: person(author),
        reviewer: person(reviewer),
        stage: stageOf(examination.status, examination.currentVersion?.status),
        publishedVersion: versions[0] ?? null,
      };
    });
  }

  /**
   * Whether this version can get through review here, and why not. An Academy
   * with one member has no second person: its examinations stay unpublished.
   */
  async reviewReadiness(actorUserId: string, academyId: string, id: string) {
    return this.run(actorUserId, academyId, async (tx) => {
      const { examination, version } = await this.requireCurrent(tx, academyId, id);
      const involved = await preparedBy(tx, examination, version);
      const [reviewers, publishers] = [
        await staffWith(tx, academyId, 'exam.grade'),
        await staffWith(tx, academyId, 'examination.publish'),
      ];
      const independent = reviewers.filter((userId) => !involved.has(userId));
      return {
        independentReviewers: independent.length,
        publishers: publishers.length,
        actorPreparedThis: involved.has(actorUserId),
        actorMayReview: independent.includes(actorUserId),
        blockedReason: independent.length
          ? null
          : 'Nobody in this Academy can review this examination. An examination must be approved by a second person who did not work on it. Add a member with a role that can review examinations, such as Reviewer.',
      };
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

  /** Review steps and other changes in one list, newest first. */
  async history(actorUserId: string, academyId: string, id: string) {
    return this.run(actorUserId, academyId, async (tx) => {
      await this.requireOwn(tx, academyId, id);
      const versions = await tx.examinationVersion.findMany({
        where: { examinationId: id },
        select: { id: true, versionNumber: true },
      });
      const numbers = new Map(versions.map((version) => [version.id, version.versionNumber]));
      const [reviews, changes] = await Promise.all([
        tx.examinationReview.findMany({ where: { examinationId: id }, include: { actor: PERSON } }),
        tx.auditLog.findMany({
          where: {
            academyId,
            targetId: { in: [id, ...numbers.keys()] },
            action: { in: Object.keys(HISTORY_ACTIONS) },
          },
          include: { actor: PERSON },
        }),
      ]);
      return [
        ...reviews.map(({ actor, ...review }) => ({
          ...review,
          kind: review.kind as string,
          actor: person(actor),
          changes: null as unknown,
        })),
        ...changes.map((entry) => {
          const details = (entry.metadata ?? {}) as Record<string, unknown>;
          return {
            id: entry.id,
            examinationId: id,
            kind: HISTORY_ACTIONS[entry.action]!,
            createdAt: entry.createdAt,
            actor: person(entry.actor),
            versionNumberAtAction: numbers.get(entry.targetId ?? '') ?? null,
            note: typeof details.reason === 'string' ? details.reason : null,
            changes: details.changes ?? null,
          };
        }),
      ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    });
  }

  async create(actorUserId: string, academyId: string, dto: CreateExaminationDto) {
    const result = await this.run(actorUserId, academyId, (tx) =>
      this.createIn(tx, actorUserId, academyId, dto),
    );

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

  /** The draft and its first version, inside the caller's transaction. */
  async createIn(tx: Db, actorUserId: string, academyId: string, dto: CreateExaminationDto) {
    const certification = await tx.certification.findFirst({
      where: { id: dto.certificationId, ...this.usableCertification(academyId) },
    });
    if (!certification) throw new BadRequestException('certificationId does not exist.');
    const examination = await tx.examination.create({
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
    if (!dto.blueprint) return examination;
    const version = await this.blueprints.createFirst(
      tx,
      actorUserId,
      examination.id,
      dto.blueprint,
    );
    return { ...examination, currentVersionId: version.id };
  }

  /**
   * The name and description belong to the examination, not to a version, so
   * they are locked with the content: while a version is under review or
   * approved, and as long as one is published.
   */
  async update(actorUserId: string, academyId: string, id: string, dto: UpdateExaminationDto) {
    return this.run(actorUserId, academyId, async (tx) => {
      const examination = await lockExamination(tx, academyId, id);
      if (examination.status === 'archived') {
        throw new BadRequestException('This examination is archived and cannot be changed.');
      }
      const versions = await tx.examinationVersion.findMany({
        where: { examinationId: id },
        select: { id: true, status: true },
      });
      if (versions.some((version) => version.status === 'published')) {
        throw new BadRequestException(
          'This examination is published. Only its end date and enrolment deadline can be changed.',
        );
      }
      const current = versions.find((version) => version.id === examination.currentVersionId);
      if (current && !EDITABLE.includes(current.status)) {
        throw new BadRequestException(
          `The current version is "${current.status}", so the examination cannot be changed.`,
        );
      }
      assertUnchanged(examination, dto.expectedUpdatedAt);
      const values = {
        name: dto.name,
        code: dto.code,
        description: dto.description,
        examinationType: dto.examinationType,
        language: dto.language,
      };
      if ([dto.name, dto.examinationType, dto.language].includes(null as never)) {
        throw new BadRequestException('Name, type and language cannot be empty.');
      }
      const updated = await tx.examination.update({ where: { id }, data: values });
      await this.audit.recordOrFail({
        actorUserId,
        action: 'examination.update',
        targetType: 'examination',
        targetId: id,
        academyId,
        metadata: {
          ...(current ? { blueprintId: current.id } : {}),
          fields: Object.keys(values).filter((key) => key in dto),
        },
      });
      return updated;
    });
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
      const examination = await lockExamination(tx, academyId, id);
      if (!fromStatuses.includes(examination.status)) {
        throw new BadRequestException(
          `Cannot move to "${toStatus}" from status "${examination.status}".`,
        );
      }
      if (
        toStatus === 'active' &&
        !(await tx.examinationVersion.count({ where: { examinationId: id, status: 'published' } }))
      ) {
        throw new BadRequestException(
          'This examination has no published version, so it cannot be made available.',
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
      const examination = await lockExamination(tx, academyId, id);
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

  /** The version up for review, publication or withdrawal, held until the transaction ends. */
  private async requireCurrent(
    tx: Db,
    academyId: string,
    id: string,
    { lock = false } = {},
  ): Promise<{ examination: Examination; version: ExaminationVersion }> {
    const examination = lock
      ? await lockExamination(tx, academyId, id)
      : await this.requireOwn(tx, academyId, id);
    if (!examination.currentVersionId) {
      throw new BadRequestException('This examination has no blueprint yet.');
    }
    if (lock && examination.status === 'archived') {
      throw new BadRequestException('This examination is archived and cannot be changed.');
    }
    const version = await tx.examinationVersion.findUniqueOrThrow({
      where: { id: examination.currentVersionId },
    });
    return { examination, version };
  }

  async submitForReview(actorUserId: string, academyId: string, id: string) {
    const result = await this.run(actorUserId, academyId, async (tx) => {
      const { version } = await this.requireCurrent(tx, academyId, id, { lock: true });
      if (!EDITABLE.includes(version.status)) {
        throw new BadRequestException(
          `Cannot submit for review: current blueprint status is "${version.status}".`,
        );
      }
      const validation = await this.blueprints.computeValidation(tx, academyId, id, version.id);
      if (!validation.valid) {
        throw new BadRequestException({
          message: `This examination is not complete yet. ${validation.errors.join(' ')}`,
          errors: validation.errors,
        });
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

  /** Takes a version back from review, so that it can be changed again. */
  async withdrawFromReview(actorUserId: string, academyId: string, id: string) {
    const result = await this.run(actorUserId, academyId, async (tx) => {
      const { version } = await this.requireCurrent(tx, academyId, id, { lock: true });
      if (version.status !== 'in_review') {
        throw new BadRequestException('Only a version that is under review can be withdrawn.');
      }
      await tx.examinationVersion.update({ where: { id: version.id }, data: { status: 'draft' } });
      return tx.examination.findUniqueOrThrow({ where: { id } });
    });

    await this.audit.record({
      actorUserId,
      action: 'examination.withdraw_review',
      targetType: 'examination',
      targetId: id,
      academyId,
    });
    return result;
  }

  async approve(
    actorUserId: string,
    academyId: string,
    id: string,
    dto: ExaminationReviewActionDto,
  ) {
    return this.reviewDecision(actorUserId, academyId, id, dto, 'approved', 'approved');
  }

  async reject(
    actorUserId: string,
    academyId: string,
    id: string,
    dto: ExaminationReviewActionDto,
  ) {
    if (!dto.note?.trim())
      throw new BadRequestException('A reason is required to reject an examination.');
    return this.reviewDecision(actorUserId, academyId, id, dto, 'rejected', 'rejected');
  }

  async requestRevision(
    actorUserId: string,
    academyId: string,
    id: string,
    dto: ExaminationReviewActionDto,
  ) {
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
    dto: ExaminationReviewActionDto,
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
      const { examination, version } = await this.requireCurrent(tx, academyId, id, {
        lock: true,
      });
      assertIndependentReviewer(
        actorUserId,
        await preparedBy(tx, examination, version),
        'You worked on this version, so you cannot review it. Someone else must do this.',
      );
      if (version.status !== 'in_review') {
        throw new BadRequestException(
          `Cannot act on a blueprint whose status is "${version.status}", not "in_review".`,
        );
      }
      assertUnchanged(version, dto.expectedUpdatedAt);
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
      const { version } = await this.requireCurrent(tx, academyId, id, { lock: true });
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

  /**
   * Withdraws the published version for good. It stays locked, as attempts
   * and results refer to it; only a new version can be published after this.
   * To stop an examination for a while, `deactivate` it.
   */
  async unpublish(actorUserId: string, academyId: string, id: string) {
    const result = await this.run(actorUserId, academyId, async (tx) => {
      await lockExamination(tx, academyId, id);
      const version = await tx.examinationVersion.findFirst({
        where: { examinationId: id, status: 'published' },
      });
      if (!version) {
        throw new BadRequestException('Only a published blueprint may be unpublished.');
      }
      await tx.examinationVersion.update({
        where: { id: version.id },
        data: { status: 'superseded' },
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

  /**
   * The only change a published examination allows: its end date and its
   * enrolment deadline. The audit entry commits together with the change,
   * which needs the administrative connection; that one has no row-level
   * security, so every query here names the Academy.
   */
  async changeDates(actorUserId: string, academyId: string, id: string, dto: ChangeDatesDto) {
    return this.admin.$transaction(async (tx) => {
      const examination = await lockExamination(tx, academyId, id);
      if (!['active', 'inactive'].includes(examination.status)) {
        throw new BadRequestException(
          'Only the dates of a published examination are changed here.',
        );
      }
      const version = await tx.examinationVersion.findFirst({
        where: { examinationId: id, status: 'published', examination: { is: { academyId } } },
      });
      if (!version) throw new BadRequestException('This examination has no published version.');
      if (
        dto.expectedUpdatedAt &&
        new Date(dto.expectedUpdatedAt).getTime() !== version.updatedAt.getTime()
      ) {
        throw new ConflictException(
          'Someone else changed these dates in the meantime. Reload the examination and try again.',
        );
      }

      const next = {
        availabilityEnd:
          dto.availabilityEnd === undefined
            ? version.availabilityEnd
            : dto.availabilityEnd && new Date(dto.availabilityEnd),
        enrollmentDeadline:
          dto.enrollmentDeadline === undefined
            ? version.enrollmentDeadline
            : dto.enrollmentDeadline && new Date(dto.enrollmentDeadline),
      } as Pick<ExaminationVersion, 'availabilityEnd' | 'enrollmentDeadline'>;
      const now = new Date();
      const changes: Record<string, { from: string | null; to: string | null }> = {};
      for (const field of ['availabilityEnd', 'enrollmentDeadline'] as const) {
        const [from, to] = [version[field], next[field]];
        if (from?.getTime() === to?.getTime()) continue;
        if (to && to <= now) {
          throw new BadRequestException(
            'A new date must be in the future. To stop the examination now, suspend it.',
          );
        }
        changes[field] = { from: from?.toISOString() ?? null, to: to?.toISOString() ?? null };
      }
      if (!Object.keys(changes).length) throw new BadRequestException('Nothing was changed.');
      const errors = scheduleErrors({ ...next, availabilityStart: version.availabilityStart });
      if (errors.length) throw new BadRequestException(errors.join(' '));

      const updated = await tx.examinationVersion.update({
        where: { id: version.id },
        data: next,
      });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'examination.dates_changed',
        targetType: 'examination',
        targetId: id,
        academyId,
        metadata: {
          changes,
          versionId: version.id,
          ...(dto.reason?.trim() ? { reason: dto.reason.trim() } : {}),
        },
      });
      return {
        id: updated.id,
        versionNumber: updated.versionNumber,
        availabilityStart: updated.availabilityStart,
        availabilityEnd: updated.availabilityEnd,
        enrollmentDeadline: updated.enrollmentDeadline,
        updatedAt: updated.updatedAt,
      };
    });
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
