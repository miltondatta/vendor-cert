import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import {
  assertVersionEditable,
  countEligiblePoolCandidates,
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
import type { CreateBlueprintDto } from './dto/create-blueprint.dto';
import type { UpdateBlueprintDto } from './dto/update-blueprint.dto';

type Tx = Prisma.TransactionClient;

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
        await requireExamination(tx, academyId, examinationId);
        const existingCount = await tx.examinationVersion.count({ where: { examinationId } });
        if (existingCount > 0) {
          throw new BadRequestException(
            'This examination already has a blueprint — use PATCH to edit it, or clone to start a new revision.',
          );
        }
        const version = await tx.examinationVersion.create({
          data: {
            examinationId,
            versionNumber: 1,
            authorId: actorUserId,
            status: 'draft',
            totalQuestions: dto.totalQuestions,
            totalMarks: dto.totalMarks,
            totalDurationMinutes: dto.totalDurationMinutes,
            passingThreshold: dto.passingThreshold,
            passingThresholdType: dto.passingThresholdType,
            difficulty: dto.difficulty ?? 'mixed',
            randomizeQuestionOrder: dto.randomizeQuestionOrder ?? false,
            randomizeOptionOrder: dto.randomizeOptionOrder ?? false,
            maxAttempts: dto.maxAttempts,
            retakeEligible: dto.retakeEligible ?? true,
            attemptPolicyNote: dto.attemptPolicyNote,
            allowPartialCredit: dto.allowPartialCredit ?? false,
            instructions: dto.instructions,
          },
        });
        await tx.examinationEvaluationRule.create({
          data: { examinationVersionId: version.id, method: 'simple_pass_fail' },
        });
        await tx.examination.update({
          where: { id: examinationId },
          data: { currentVersionId: version.id },
        });
        return version;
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

  async update(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    blueprintId: string,
    dto: UpdateBlueprintDto,
  ) {
    const result = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const version = await requireVersion(tx, academyId, examinationId, blueprintId);
        assertVersionEditable(version);
        return tx.examinationVersion.update({
          where: { id: blueprintId },
          data: {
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
            revisionReason: dto.revisionReason,
          },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'examination.blueprint.update',
      targetType: 'examination_version',
      targetId: blueprintId,
      academyId,
      metadata: { examinationId },
    });
    return result;
  }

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
        const source = await requireVersion(tx, academyId, examinationId, blueprintId);
        const [sections, examQuestions, pools, evaluationRule, maxVersion] = await Promise.all([
          tx.examinationSection.findMany({ where: { examinationVersionId: blueprintId } }),
          tx.examinationQuestion.findMany({ where: { examinationVersionId: blueprintId } }),
          tx.examinationQuestionPool.findMany({ where: { examinationVersionId: blueprintId } }),
          tx.examinationEvaluationRule.findUnique({ where: { examinationVersionId: blueprintId } }),
          tx.examinationVersion.aggregate({
            where: { examinationId },
            _max: { versionNumber: true },
          }),
        ]);

        const next = await tx.examinationVersion.create({
          data: {
            examinationId,
            versionNumber: (maxVersion._max.versionNumber ?? 0) + 1,
            previousVersionId: source.id,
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
            revisionReason: revisionReason ?? `Cloned from version ${source.versionNumber}.`,
          },
        });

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
            },
          });
          sectionIdMap.set(section.id, copy.id);
        }
        for (const eq of examQuestions) {
          await tx.examinationQuestion.create({
            data: {
              examinationVersionId: next.id,
              sectionId: sectionIdMap.get(eq.sectionId)!,
              questionId: eq.questionId,
              questionVersionId: eq.questionVersionId,
              marks: eq.marks,
              domainTag: eq.domainTag,
              sequence: eq.sequence,
              selectionMethod: eq.selectionMethod,
            },
          });
        }
        for (const pool of pools) {
          await tx.examinationQuestionPool.create({
            data: {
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
            },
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
        // currentVersionId tracks the latest authored version (what
        // preview/getById/the review workflow act on — brief §17's "render
        // ... before publishing"), not necessarily the one actively
        // publishing/serving; the examination's own operational status
        // (active/inactive/archived) is untouched here — a clone must not
        // un-publish an already-active examination still serving its prior
        // published version.
        await tx.examination.update({
          where: { id: examinationId },
          data: { currentVersionId: next.id },
        });
        return next;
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

  private async computeValidation(
    tx: Tx,
    academyId: string,
    examinationId: string,
    blueprintId: string,
  ): Promise<BlueprintValidationResult> {
    const version = await requireVersion(tx, academyId, examinationId, blueprintId);
    const [sectionsRaw, allocationsRaw, poolsRaw] = await Promise.all([
      tx.examinationSection.findMany({ where: { examinationVersionId: blueprintId } }),
      tx.examinationQuestion.findMany({
        where: { examinationVersionId: blueprintId },
        include: {
          question: { select: { type: true } },
          questionVersion: { select: { difficulty: true } },
        },
      }),
      tx.examinationQuestionPool.findMany({ where: { examinationVersionId: blueprintId } }),
    ]);

    const sections: BlueprintValidationSection[] = sectionsRaw.map((s) => ({
      id: s.id,
      name: s.name,
      questionCount: s.questionCount,
      marks: Number(s.marks),
      durationMinutes: s.durationMinutes,
      difficultyDistribution: (s.difficultyDistribution as never) ?? null,
      questionTypeRestrictions: s.questionTypeRestrictions,
    }));
    const allocations: BlueprintValidationAllocation[] = allocationsRaw.map((a) => ({
      sectionId: a.sectionId,
      marks: Number(a.marks),
      difficulty: a.questionVersion.difficulty,
      type: a.question.type,
    }));
    const pools: BlueprintValidationPool[] = [];
    for (const pool of poolsRaw) {
      const eligible = await countEligiblePoolCandidates(tx, academyId, pool, blueprintId);
      pools.push({
        id: pool.id,
        sectionId: pool.sectionId,
        drawCount: pool.drawCount,
        marksPerQuestion: Number(pool.marksPerQuestion),
        eligibleCount: eligible.length,
      });
    }

    return validateBlueprint({
      version: {
        totalQuestions: version.totalQuestions,
        totalMarks: Number(version.totalMarks),
        totalDurationMinutes: version.totalDurationMinutes,
      },
      sections,
      allocations,
      pools,
    });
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
    for (const pool of pools) {
      const eligibleIds = await countEligiblePoolCandidates(tx, academyId, pool, blueprintId);
      const shuffled = [...eligibleIds].sort(() => Math.random() - 0.5);
      const drawn = shuffled.slice(0, pool.drawCount);
      if (drawn.length < pool.drawCount) {
        // Re-checked live (not just the pre-flight validate() pass above):
        // two pools can overlap on the same eligible candidates, so an
        // earlier pool's resolution can starve a later one even when each
        // pool looked individually satisfiable — a known limitation
        // (MILESTONE_08_REPORT.md §8), guarded against here rather than
        // silently publishing an incomplete exam.
        throw new BadRequestException(
          `Pool ${pool.id} could only resolve ${drawn.length} of its required ${pool.drawCount} questions (likely overlapping with another pool's draw) — cannot publish.`,
        );
      }
      const resolvedVersionIds: string[] = [];
      let sequence = 0;
      for (const questionId of drawn) {
        const question = await tx.question.findUniqueOrThrow({ where: { id: questionId } });
        const versionId = question.currentVersionId!;
        resolvedVersionIds.push(versionId);
        await tx.examinationQuestion.create({
          data: {
            examinationVersionId: blueprintId,
            sectionId: pool.sectionId,
            questionId,
            questionVersionId: versionId,
            marks: pool.marksPerQuestion,
            selectionMethod: 'rule_based',
            sequence: sequence++,
          },
        });
      }
      await tx.examinationQuestionPoolPin.create({
        data: {
          poolId: pool.id,
          pinKey: `publish-${blueprintId}`,
          questionVersionIds: resolvedVersionIds,
        },
      });
    }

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
}
