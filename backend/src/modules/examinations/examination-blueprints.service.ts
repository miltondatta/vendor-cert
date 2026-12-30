import { randomInt } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import {
  Prisma,
  type ExaminationEvaluationRule,
  type ExaminationQuestionPool,
  type ExaminationVersion,
} from '@prisma/client';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import {
  countEligiblePoolCandidates,
  lockExamination,
  openForEditing,
  requireExamination,
  requireVersion,
} from './examination-access';
import {
  validateBlueprint,
  type BlueprintValidationAllocation,
  type BlueprintValidationPool,
  type BlueprintValidationResult,
  type BlueprintValidationSection,
} from './examination-blueprint-validation';
import { configErrors, type ExaminationConfig } from './examination-config';
import type { CreateBlueprintDto } from './dto/create-blueprint.dto';
import type { UpdateBlueprintDto } from './dto/update-blueprint.dto';

type Tx = Prisma.TransactionClient;

const REVIEWED = ['published', 'superseded'];
const IN_WORK = ['draft', 'in_review', 'changes_requested'];

const date = (value: string | null | undefined): Date | null | undefined =>
  typeof value === 'string' ? new Date(value) : value;

/** The columns of a version that a request may set. */
function versionData(dto: UpdateBlueprintDto) {
  return {
    totalQuestions: dto.totalQuestions,
    totalMarks: dto.totalMarks,
    totalDurationMinutes: dto.totalDurationMinutes,
    passingThreshold: dto.passingThreshold,
    passingThresholdType: dto.passingThresholdType,
    difficulty: dto.difficulty,
    randomizeQuestionOrder: dto.randomizeQuestionOrder,
    randomizeOptionOrder: dto.randomizeOptionOrder,
    maxAttempts: dto.maxAttempts,
    retakeEligible: dto.retakeEligible,
    attemptPolicyNote: dto.attemptPolicyNote,
    allowPartialCredit: dto.allowPartialCredit,
    instructions: dto.instructions,
    negativeMarkingEnabled: dto.negativeMarkingEnabled,
    negativeMarkingFraction: dto.negativeMarkingFraction,
    availabilityStart: date(dto.availabilityStart),
    availabilityEnd: date(dto.availabilityEnd),
    enrollmentDeadline: date(dto.enrollmentDeadline),
  };
}

const CLEARABLE = new Set([
  'maxAttempts',
  'negativeMarkingFraction',
  'availabilityStart',
  'availabilityEnd',
  'enrollmentDeadline',
]);

function assertNoNulls(dto: object): void {
  const empty = Object.entries(dto).filter(([key, v]) => v === null && !CLEARABLE.has(key));
  if (empty.length) {
    throw new BadRequestException(`${empty.map(([key]) => key).join(', ')} cannot be null.`);
  }
}

function configOf(
  version: Pick<
    ExaminationVersion,
    | 'totalMarks'
    | 'passingThreshold'
    | 'passingThresholdType'
    | 'negativeMarkingEnabled'
    | 'negativeMarkingFraction'
    | 'availabilityStart'
    | 'availabilityEnd'
    | 'enrollmentDeadline'
  >,
  rule: Pick<ExaminationEvaluationRule, 'method' | 'domainWeights'> | null,
): ExaminationConfig {
  return {
    totalMarks: Number(version.totalMarks),
    passingThreshold: Number(version.passingThreshold),
    passingThresholdType: version.passingThresholdType,
    negativeMarkingEnabled: version.negativeMarkingEnabled,
    negativeMarkingFraction:
      version.negativeMarkingFraction === null ? null : Number(version.negativeMarkingFraction),
    availabilityStart: version.availabilityStart,
    availabilityEnd: version.availabilityEnd,
    enrollmentDeadline: version.enrollmentDeadline,
    evaluationMethod: rule?.method ?? 'simple_pass_fail',
    domainWeights: (rule?.domainWeights as Record<string, number> | null) ?? null,
  };
}

function assertConfig(config: ExaminationConfig): void {
  const errors = configErrors(config);
  if (errors.length) throw new BadRequestException(errors.join(' '));
}

/** Every order equally likely (Fisher–Yates). */
export function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/**
 * Milestone 08 §9/§16/§18 — "the blueprint" is `ExaminationVersion`, not a
 * separate entity (MILESTONE_08_REPORT.md §1). Handles version CRUD, clone
 * (the explicit way to branch a new revision — `update()` only works while
 * `assertVersionEditable` allows it), structural validation, and the
 * publish-time pool-resolution + snapshot helper `ExaminationsService.publish`
 * calls.
 */
@Injectable()
export class ExaminationBlueprintsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async list(actorUserId: string, academyId: string, examinationId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await requireExamination(tx, academyId, examinationId);
      return tx.examinationVersion.findMany({
        where: { examinationId },
        orderBy: { versionNumber: 'desc' },
      });
    });
  }

  async getById(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const version = await requireVersion(tx, academyId, examinationId, blueprintId);
      const [sections, examQuestions, pools, evaluationRule] = await Promise.all([
        tx.examinationSection.findMany({
          where: { examinationVersionId: blueprintId },
          orderBy: { sequence: 'asc' },
        }),
        tx.examinationQuestion.findMany({ where: { examinationVersionId: blueprintId } }),
        tx.examinationQuestionPool.findMany({ where: { examinationVersionId: blueprintId } }),
        tx.examinationEvaluationRule.findUnique({ where: { examinationVersionId: blueprintId } }),
      ]);
      return { ...version, sections, examQuestions, pools, evaluationRule };
    });
  }

  async create(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    dto: CreateBlueprintDto,
  ) {
    const result = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const examination = await lockExamination(tx, academyId, examinationId);
        if (examination.status === 'archived') {
          throw new BadRequestException('This examination is archived and cannot be changed.');
        }
        return this.createFirst(tx, actorUserId, examinationId, dto);
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'examination.blueprint.create',
      targetType: 'examination_version',
      targetId: result.id,
      academyId,
      metadata: { examinationId },
    });
    return result;
  }

  /** Version 1, inside the caller's transaction. */
  async createFirst(
    tx: Tx,
    actorUserId: string,
    examinationId: string,
    dto: CreateBlueprintDto,
  ): Promise<ExaminationVersion> {
    if ((await tx.examinationVersion.count({ where: { examinationId } })) > 0) {
      throw new BadRequestException(
        'This examination already has a blueprint — use PATCH to edit it, or clone to start a new revision.',
      );
    }
    assertNoNulls(dto);
    const method = dto.evaluationMethod ?? 'simple_pass_fail';
    const domainWeights = method === 'weighted_domain' ? (dto.domainWeights ?? null) : null;
    assertConfig({
      totalMarks: dto.totalMarks,
      passingThreshold: dto.passingThreshold,
      passingThresholdType: dto.passingThresholdType,
      negativeMarkingEnabled: dto.negativeMarkingEnabled ?? false,
      negativeMarkingFraction: dto.negativeMarkingFraction ?? null,
      availabilityStart: date(dto.availabilityStart) ?? null,
      availabilityEnd: date(dto.availabilityEnd) ?? null,
      enrollmentDeadline: date(dto.enrollmentDeadline) ?? null,
      evaluationMethod: method,
      domainWeights,
    });
    const version = await tx.examinationVersion.create({
      data: {
        ...versionData(dto),
        totalQuestions: dto.totalQuestions,
        totalMarks: dto.totalMarks,
        totalDurationMinutes: dto.totalDurationMinutes,
        passingThreshold: dto.passingThreshold,
        passingThresholdType: dto.passingThresholdType,
        examinationId,
        versionNumber: 1,
        authorId: actorUserId,
        status: 'draft',
      },
    });
    await tx.examinationEvaluationRule.create({
      data: { examinationVersionId: version.id, method, domainWeights: domainWeights ?? undefined },
    });
    await tx.examination.update({
      where: { id: examinationId },
      data: { currentVersionId: version.id },
    });
    return version;
  }

  async update(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    dto: UpdateBlueprintDto,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await openForEditing(tx, academyId, examinationId, blueprintId, dto.expectedUpdatedAt);
      assertNoNulls(dto);
      const updated = await tx.examinationVersion.update({
        where: { id: blueprintId },
        data: { ...versionData(dto), revisionReason: dto.revisionReason },
      });
      let rule = await tx.examinationEvaluationRule.findUnique({
        where: { examinationVersionId: blueprintId },
      });
      if (dto.evaluationMethod !== undefined || dto.domainWeights !== undefined) {
        const method = dto.evaluationMethod ?? rule?.method ?? 'simple_pass_fail';
        const weights = (dto.domainWeights ?? rule?.domainWeights ?? null) as Record<
          string,
          number
        > | null;
        const data = {
          method,
          domainWeights: method === 'weighted_domain' && weights ? weights : Prisma.DbNull,
        };
        rule = rule
          ? await tx.examinationEvaluationRule.update({
              where: { examinationVersionId: blueprintId },
              data,
            })
          : await tx.examinationEvaluationRule.create({
              data: { ...data, examinationVersionId: blueprintId },
            });
      }
      // Checked on what is stored now, so a change to one setting is checked against the others.
      assertConfig(configOf(updated, rule));
      await this.audit.recordOrFail({
        actorUserId,
        action: 'examination.blueprint.update',
        targetType: 'examination_version',
        targetId: blueprintId,
        academyId,
        metadata: {
          examinationId,
          blueprintId,
          fields: Object.keys(dto).filter((key) => key !== 'expectedUpdatedAt'),
        },
      });
      return { ...updated, evaluationRule: rule };
    });
  }

  /**
   * Starts a new version from an existing one. The content comes from the
   * latest version or from one that passed review: work that was never
   * approved, and is no longer in the line of versions, stays out, because
   * its author could otherwise approve it.
   */
  async clone(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    revisionReason?: string,
  ) {
    const result = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const examination = await lockExamination(tx, academyId, examinationId);
        const source = await requireVersion(tx, academyId, examinationId, blueprintId);
        if (examination.status === 'archived') {
          throw new BadRequestException('This examination is archived and cannot be changed.');
        }
        const versions = await tx.examinationVersion.findMany({
          where: { examinationId },
          select: { id: true, versionNumber: true, status: true },
        });
        const latest = versions.reduce((a, b) => (b.versionNumber > a.versionNumber ? b : a));
        const inWork = versions.find((version) => IN_WORK.includes(version.status));
        if (inWork) {
          throw new BadRequestException(
            `Version ${inWork.versionNumber} is still in work. Finish it before starting another one.`,
          );
        }
        if (source.id !== latest.id && !REVIEWED.includes(source.status)) {
          throw new BadRequestException(
            'Start from the latest version or from one that was published.',
          );
        }

        const [sections, allocations, pools, evaluationRule] = await Promise.all([
          tx.examinationSection.findMany({ where: { examinationVersionId: blueprintId } }),
          // Questions that a pool drew are left out: the copied pool draws again at publication.
          tx.examinationQuestion.findMany({
            where: { examinationVersionId: blueprintId, selectionMethod: 'manual' },
          }),
          tx.examinationQuestionPool.findMany({ where: { examinationVersionId: blueprintId } }),
          tx.examinationEvaluationRule.findUnique({ where: { examinationVersionId: blueprintId } }),
        ]);

        const next = await tx.examinationVersion.create({
          data: {
            examinationId,
            versionNumber: latest.versionNumber + 1,
            previousVersionId: latest.id,
            authorId: actorUserId,
            status: 'draft',
            totalQuestions: source.totalQuestions,
            totalMarks: source.totalMarks,
            totalDurationMinutes: source.totalDurationMinutes,
            passingThreshold: source.passingThreshold,
            passingThresholdType: source.passingThresholdType,
            difficulty: source.difficulty,
            randomizeQuestionOrder: source.randomizeQuestionOrder,
            randomizeOptionOrder: source.randomizeOptionOrder,
            maxAttempts: source.maxAttempts,
            retakeEligible: source.retakeEligible,
            attemptPolicyNote: source.attemptPolicyNote,
            allowPartialCredit: source.allowPartialCredit,
            instructions: source.instructions,
            negativeMarkingEnabled: source.negativeMarkingEnabled,
            negativeMarkingFraction: source.negativeMarkingFraction,
            availabilityStart: source.availabilityStart,
            availabilityEnd: source.availabilityEnd,
            enrollmentDeadline: source.enrollmentDeadline,
            revisionReason: revisionReason ?? `Cloned from version ${source.versionNumber}.`,
          },
        });

        // The new version keeps the template it came from, exactly as it was chosen.
        const template = await tx.examinationTemplateSource.findUnique({
          where: { examinationVersionId: blueprintId },
        });
        if (template) {
          await tx.examinationTemplateSource.create({
            data: {
              examinationVersionId: next.id,
              templateId: template.templateId,
              templateVersionId: template.templateVersionId,
              templateSnapshot: template.templateSnapshot as Prisma.InputJsonValue,
              officialTemplateVersionId: template.officialTemplateVersionId,
            },
          });
        }

        const sectionIdMap = new Map<string, string>();
        for (const section of sections) {
          const copy = await tx.examinationSection.create({
            data: {
              examinationVersionId: next.id,
              name: section.name,
              description: section.description,
              domainTag: section.domainTag,
              sequence: section.sequence,
              questionCount: section.questionCount,
              marks: section.marks,
              difficultyDistribution: section.difficultyDistribution ?? undefined,
              questionTypeRestrictions: section.questionTypeRestrictions,
              durationMinutes: section.durationMinutes,
              mandatory: section.mandatory,
              passingThreshold: section.passingThreshold,
            },
          });
          sectionIdMap.set(section.id, copy.id);
        }

        // A question may have been revised or withdrawn since: take what is published now.
        const published = new Map(
          (
            await tx.questionVersion.findMany({
              where: {
                questionId: { in: allocations.map((a) => a.questionId) },
                status: 'published',
              },
              select: { id: true, questionId: true },
            })
          ).map((version) => [version.questionId, version.id]),
        );
        const kept = allocations.filter((a) => published.has(a.questionId));
        if (kept.length) {
          await tx.examinationQuestion.createMany({
            data: kept.map((a) => ({
              examinationVersionId: next.id,
              sectionId: sectionIdMap.get(a.sectionId)!,
              questionId: a.questionId,
              questionVersionId: published.get(a.questionId)!,
              marks: a.marks,
              domainTag: a.domainTag,
              sequence: a.sequence,
              selectionMethod: 'manual' as const,
            })),
          });
        }
        if (pools.length) {
          await tx.examinationQuestionPool.createMany({
            data: pools.map((pool) => ({
              examinationVersionId: next.id,
              sectionId: sectionIdMap.get(pool.sectionId)!,
              label: pool.label,
              bankIds: pool.bankIds,
              domainTags: pool.domainTags,
              difficulties: pool.difficulties,
              types: pool.types,
              tags: pool.tags,
              drawCount: pool.drawCount,
              marksPerQuestion: pool.marksPerQuestion,
              method: pool.method,
            })),
          });
        }
        await tx.examinationEvaluationRule.create({
          data: {
            examinationVersionId: next.id,
            method: evaluationRule?.method ?? 'simple_pass_fail',
            domainWeights: evaluationRule?.domainWeights ?? undefined,
            grades: evaluationRule?.grades ?? undefined,
          },
        });
        // currentVersionId is the version being worked on. A published
        // version keeps being delivered until this one replaces it.
        await tx.examination.update({
          where: { id: examinationId },
          data: { currentVersionId: next.id },
        });
        return { ...next, unavailableQuestions: allocations.length - kept.length };
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'examination.blueprint.clone',
      targetType: 'examination_version',
      targetId: result.id,
      academyId,
      metadata: { examinationId, clonedFrom: blueprintId },
    });
    return result;
  }

  /** Read-only structural validation — brief §9/§12/§18. */
  async validate(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      this.computeValidation(tx, academyId, examinationId, blueprintId),
    );
  }

  async computeValidation(
    tx: Tx,
    academyId: string,
    examinationId: string,
    blueprintId: string,
  ): Promise<BlueprintValidationResult> {
    const version = await requireVersion(tx, academyId, examinationId, blueprintId);
    const [sectionsRaw, allocationsRaw, poolsRaw, rule] = await Promise.all([
      tx.examinationSection.findMany({ where: { examinationVersionId: blueprintId } }),
      tx.examinationQuestion.findMany({
        where: { examinationVersionId: blueprintId },
        include: {
          question: { select: { type: true } },
          questionVersion: { select: { difficulty: true } },
        },
      }),
      tx.examinationQuestionPool.findMany({ where: { examinationVersionId: blueprintId } }),
      tx.examinationEvaluationRule.findUnique({ where: { examinationVersionId: blueprintId } }),
    ]);
    const allowedTypes = new Map(sectionsRaw.map((s) => [s.id, s.questionTypeRestrictions]));

    const sections: BlueprintValidationSection[] = sectionsRaw.map((s) => ({
      id: s.id,
      name: s.name,
      questionCount: s.questionCount,
      marks: Number(s.marks),
      durationMinutes: s.durationMinutes,
      difficultyDistribution: (s.difficultyDistribution as never) ?? null,
      questionTypeRestrictions: s.questionTypeRestrictions,
      passingThreshold: s.passingThreshold ? Number(s.passingThreshold) : null,
    }));
    const allocations: BlueprintValidationAllocation[] = allocationsRaw.map((a) => ({
      sectionId: a.sectionId,
      marks: Number(a.marks),
      difficulty: a.questionVersion.difficulty,
      type: a.question.type,
      domainTag: a.domainTag,
    }));
    const pools: BlueprintValidationPool[] = [];
    for (const pool of poolsRaw) {
      const eligible = await countEligiblePoolCandidates(
        tx,
        academyId,
        pool,
        blueprintId,
        allowedTypes.get(pool.sectionId),
      );
      pools.push({
        id: pool.id,
        label: pool.label,
        domainTags: pool.domainTags,
        sectionId: pool.sectionId,
        drawCount: pool.drawCount,
        marksPerQuestion: Number(pool.marksPerQuestion),
        eligibleCount: eligible.length,
      });
    }

    const result = validateBlueprint({
      version: {
        totalQuestions: version.totalQuestions,
        totalMarks: Number(version.totalMarks),
        totalDurationMinutes: version.totalDurationMinutes,
      },
      sections,
      allocations,
      pools,
      config: configOf(version, rule),
    });
    const template = await this.templateFindings(tx, blueprintId, sectionsRaw, allocations, pools);
    const errors = [...result.errors, ...template.errors];
    return {
      ...result,
      valid: errors.length === 0,
      errors,
      warnings: [...result.warnings, ...template.warnings],
    };
  }

  /**
   * Only for a version made from a template. Its sections by domain hold
   * questions of that domain and no other. And while the platform has the
   * official version suspended, nothing based on it goes any further
   * (decision Q13); a retired one only gives a warning.
   */
  private async templateFindings(
    tx: Tx,
    blueprintId: string,
    sections: { id: string; name: string; domainTag: string | null }[],
    allocations: BlueprintValidationAllocation[],
    pools: BlueprintValidationPool[],
  ): Promise<{ errors: string[]; warnings: string[] }> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const source = await tx.examinationTemplateSource.findUnique({
      where: { examinationVersionId: blueprintId },
    });
    if (!source) return { errors, warnings };
    for (const { id, name, domainTag } of sections) {
      if (!domainTag) continue;
      const others = allocations.filter((a) => a.sectionId === id && a.domainTag !== domainTag);
      if (others.length) {
        errors.push(
          `Section "${name}" is for the domain "${domainTag}", but ${others.length} of its questions belong to another domain.`,
        );
      }
      const open = pools.filter(
        (p) => p.sectionId === id && (p.domainTags ?? []).join() !== domainTag,
      );
      if (open.length) {
        errors.push(`Section "${name}" must draw only from the domain "${domainTag}".`);
      }
    }
    const official = await tx.certificationTemplateVersion.findFirst({
      where: { id: source.officialTemplateVersionId ?? source.templateVersionId },
    });
    if (official?.status === 'suspended') {
      errors.push(
        'The platform has suspended the official template version behind this examination. It can go on once that version is available again.',
      );
    } else if (official?.status === 'retired') {
      warnings.push(
        'The official template version behind this examination has been retired. Check whether it still matches the exam.',
      );
    }
    return { errors, warnings };
  }

  /**
   * Called only by `ExaminationsService.publish` inside its own
   * transaction: re-validates (rejecting publish on any error — brief §12),
   * resolves every pool's rule into concrete `ExaminationQuestion` rows plus
   * an append-only `ExaminationQuestionPoolPin` snapshot, then builds the
   * denormalized `officialBlueprintSnapshot`.
   */
  async resolveAndSnapshotForPublish(
    tx: Tx,
    academyId: string,
    examinationId: string,
    blueprintId: string,
  ): Promise<Record<string, unknown>> {
    const validation = await this.computeValidation(tx, academyId, examinationId, blueprintId);
    if (!validation.valid) {
      throw new BadRequestException({
        message: 'Blueprint validation failed — cannot publish.',
        errors: validation.errors,
      });
    }

    const pools = await tx.examinationQuestionPool.findMany({
      where: { examinationVersionId: blueprintId },
    });
    for (const pool of pools) await this.resolvePool(tx, academyId, blueprintId, pool);

    const [sections, examQuestions, evaluationRule] = await Promise.all([
      tx.examinationSection.findMany({
        where: { examinationVersionId: blueprintId },
        orderBy: { sequence: 'asc' },
      }),
      tx.examinationQuestion.findMany({ where: { examinationVersionId: blueprintId } }),
      tx.examinationEvaluationRule.findUnique({ where: { examinationVersionId: blueprintId } }),
    ]);
    return { sections, examQuestions, evaluationRule, resolvedAt: new Date().toISOString() };
  }

  /** Turns a draw rule into the questions of this version, and records which it drew. */
  private async resolvePool(
    tx: Tx,
    academyId: string,
    blueprintId: string,
    pool: ExaminationQuestionPool,
  ): Promise<void> {
    const section = await tx.examinationSection.findUniqueOrThrow({
      where: { id: pool.sectionId },
    });
    const eligible = await countEligiblePoolCandidates(
      tx,
      academyId,
      pool,
      blueprintId,
      section.questionTypeRestrictions,
    );
    const drawn = shuffled(eligible).slice(0, pool.drawCount);
    if (drawn.length < pool.drawCount) {
      // Counted again here because pools can overlap: an earlier one may
      // have taken questions that the check above counted for this one.
      throw new BadRequestException(
        `Pool ${pool.label ? `"${pool.label}"` : pool.id} found only ${drawn.length} of its ${pool.drawCount} questions, probably because another pool draws from the same ones. Nothing was published.`,
      );
    }
    const questions = new Map(
      (await tx.question.findMany({ where: { id: { in: drawn } } })).map((q) => [q.id, q]),
    );
    const chosen = drawn.map((id) => questions.get(id)!);
    const last = await tx.examinationQuestion.findFirst({
      where: { sectionId: pool.sectionId },
      orderBy: { sequence: 'desc' },
      select: { sequence: true },
    });
    const start = last ? last.sequence + 1 : 0;
    await tx.examinationQuestion.createMany({
      data: chosen.map((question, index) => ({
        examinationVersionId: blueprintId,
        sectionId: pool.sectionId,
        questionId: question.id,
        questionVersionId: question.currentVersionId!,
        marks: pool.marksPerQuestion,
        domainTag: question.domainTag ?? section.domainTag,
        selectionMethod: 'rule_based' as const,
        sequence: start + index,
      })),
    });
    await tx.examinationQuestionPoolPin.create({
      data: {
        poolId: pool.id,
        pinKey: `publish-${blueprintId}`,
        questionVersionIds: chosen.map((question) => question.currentVersionId!),
      },
    });
  }
}
