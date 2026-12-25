import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import type { Db } from '../candidates/candidate-access';
import type { CreateCriterionDto, UpdateCriterionDto } from './dto/evaluation-criterion.dto';
import type { SubmitCriterionMarksDto } from './dto/submit-criterion-marks.dto';
import {
  scoreExamination,
  type ScoredQuestionInput,
  type SectionInput,
} from './scoring/scoring-engine';

/**
 * Milestone 10 §4.3/§4.7 — the non-AI subjective evaluation foundation:
 * rubric criteria (authored per `QuestionVersion`, reusable across every
 * candidate who answers it) and the marks-entry + finalize workflow.
 *
 * `submitMarks` is the one place outside `EvaluationEngineService` that
 * writes to `examination_results`' scoring fields — allowed by the DB
 * trigger only while the result's `classification` is still
 * `pending_manual_evaluation` (see the migration), which is exactly the
 * state every subjective question leaves its result in. Runs entirely
 * inside the ordinary tenant-scoped (`app_user`) transaction, same as any
 * other Academy-staff write — the trigger is the real boundary, not the
 * role, per MILESTONE_10_REPORT.md §1.
 */
@Injectable()
export class ManualEvaluationService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async listCriteria(actorUserId: string, academyId: string, questionVersionId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      tx.evaluationCriterion.findMany({
        where: { questionVersionId },
        orderBy: { sequence: 'asc' },
      }),
    );
  }

  async createCriterion(
    actorUserId: string,
    academyId: string,
    questionVersionId: string,
    dto: CreateCriterionDto,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const qv = await tx.questionVersion.findUnique({ where: { id: questionVersionId } });
      if (!qv) throw new NotFoundException('Question version not found.');
      const sequence =
        dto.sequence ?? (await tx.evaluationCriterion.count({ where: { questionVersionId } }));
      return tx.evaluationCriterion.create({
        data: {
          questionVersionId,
          label: dto.label,
          description: dto.description,
          maxMarks: dto.maxMarks,
          sequence,
        },
      });
    });
  }

  async updateCriterion(
    actorUserId: string,
    academyId: string,
    criterionId: string,
    dto: UpdateCriterionDto,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const existing = await tx.evaluationCriterion.findUnique({ where: { id: criterionId } });
      if (!existing) throw new NotFoundException('Evaluation criterion not found.');
      return tx.evaluationCriterion.update({ where: { id: criterionId }, data: dto });
    });
  }

  async deleteCriterion(
    actorUserId: string,
    academyId: string,
    criterionId: string,
  ): Promise<void> {
    await this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const existing = await tx.evaluationCriterion.findUnique({ where: { id: criterionId } });
      if (!existing) throw new NotFoundException('Evaluation criterion not found.');
      await tx.evaluationCriterion.delete({ where: { id: criterionId } });
    });
  }

  async submitMarks(
    actorUserId: string,
    academyId: string,
    resultQuestionId: string,
    dto: SubmitCriterionMarksDto,
  ) {
    const outcome = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const resultQuestion = await tx.resultQuestion.findFirst({
          where: { id: resultQuestionId, result: { academyId } },
        });
        if (!resultQuestion) throw new NotFoundException('Result question not found.');
        if (!resultQuestion.requiresManualReview) {
          throw new BadRequestException(
            'This question was auto-scored and does not accept manual marks.',
          );
        }
        if (resultQuestion.manualEvaluationStatus === 'completed') {
          throw new ConflictException('This question has already completed manual evaluation.');
        }

        const criteria = await tx.evaluationCriterion.findMany({
          where: { questionVersionId: resultQuestion.questionVersionId },
        });
        if (criteria.length === 0) {
          throw new BadRequestException(
            'No evaluation rubric is defined for this question version; define criteria before entering marks.',
          );
        }
        const criteriaById = new Map(criteria.map((c) => [c.id, c]));
        for (const entry of dto.marks) {
          const criterion = criteriaById.get(entry.criterionId);
          if (!criterion)
            throw new BadRequestException(
              `Criterion ${entry.criterionId} does not belong to this question.`,
            );
          if (entry.awardedMarks > Number(criterion.maxMarks)) {
            throw new BadRequestException(
              `Awarded marks (${entry.awardedMarks}) exceed criterion "${criterion.label}"'s maximum (${criterion.maxMarks}).`,
            );
          }
        }

        for (const entry of dto.marks) {
          await tx.criterionMark.upsert({
            where: {
              resultQuestionId_criterionId: { resultQuestionId, criterionId: entry.criterionId },
            },
            create: {
              resultQuestionId,
              criterionId: entry.criterionId,
              awardedMarks: entry.awardedMarks,
              comment: entry.comment,
              evaluatorId: actorUserId,
            },
            update: {
              awardedMarks: entry.awardedMarks,
              comment: entry.comment,
              evaluatorId: actorUserId,
            },
          });
        }

        const allMarks = await tx.criterionMark.findMany({ where: { resultQuestionId } });
        const isComplete = criteria.every((c) => allMarks.some((m) => m.criterionId === c.id));

        let updatedResultQuestion = resultQuestion;
        if (isComplete) {
          const rawTotal = allMarks.reduce((sum, m) => sum + Number(m.awardedMarks), 0);
          const marksAwarded = Math.min(rawTotal, Number(resultQuestion.maxMarks));
          updatedResultQuestion = await tx.resultQuestion.update({
            where: { id: resultQuestionId },
            data: {
              marksAwarded,
              manualEvaluationStatus: 'completed',
              evaluatorFeedback: dto.feedback,
              evaluatedById: actorUserId,
              evaluatedAt: new Date(),
            },
          });
        }

        let finalizedResult = null;
        if (isComplete) {
          const remainingPending = await tx.resultQuestion.count({
            where: {
              resultId: resultQuestion.resultId,
              requiresManualReview: true,
              manualEvaluationStatus: 'pending',
            },
          });
          if (remainingPending === 0) {
            finalizedResult = await this.recomputeResultTotals(tx, resultQuestion.resultId);
          }
        }

        return { resultQuestion: updatedResultQuestion, finalizedResult };
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'result_question.manual_marks_submitted',
      targetType: 'result_question',
      targetId: resultQuestionId,
      academyId,
      metadata: { finalized: !!outcome.finalizedResult, resultId: outcome.resultQuestion.resultId },
    });
    return outcome;
  }

  /**
   * Brief §4.3 item 6 — "recalculate the final score after manual
   * evaluation is completed." Re-derives section/domain membership by
   * re-joining `ExaminationQuestion` (the same lookup
   * `EvaluationEngineService` did originally; not persisted on
   * `ResultQuestion` itself, since that would duplicate data already
   * owned by the immutable blueprint), then re-runs the identical, pure
   * `scoreExamination` aggregator against the now-complete
   * `ResultQuestion.marksAwarded` values.
   */
  private async recomputeResultTotals(tx: Db, resultId: string) {
    const result = await tx.examinationResult.findUniqueOrThrow({ where: { id: resultId } });
    const [resultQuestions, version, rule, sections] = await Promise.all([
      tx.resultQuestion.findMany({ where: { resultId } }),
      tx.examinationVersion.findUniqueOrThrow({ where: { id: result.examinationVersionId } }),
      tx.examinationEvaluationRule.findUnique({
        where: { examinationVersionId: result.examinationVersionId },
      }),
      tx.examinationSection.findMany({
        where: { examinationVersionId: result.examinationVersionId },
      }),
    ]);
    const examQuestions = await tx.examinationQuestion.findMany({
      where: { examinationVersionId: result.examinationVersionId },
    });
    const eqByQvId = new Map(examQuestions.map((eq) => [eq.questionVersionId, eq]));

    const scoredQuestionInputs: ScoredQuestionInput[] = resultQuestions.map((rq) => {
      const eq = eqByQvId.get(rq.questionVersionId);
      return {
        questionVersionId: rq.questionVersionId,
        sectionId: eq?.sectionId ?? '',
        domainTag: eq?.domainTag ?? null,
        maxMarks: Number(rq.maxMarks),
        marksAwarded: rq.marksAwarded === null ? null : Number(rq.marksAwarded),
        requiresManualReview: rq.requiresManualReview,
      };
    });
    const sectionInputs: SectionInput[] = sections.map((sec) => ({
      id: sec.id,
      passingThreshold: sec.passingThreshold ? Number(sec.passingThreshold) : null,
    }));

    const overall = scoreExamination(
      scoredQuestionInputs,
      sectionInputs,
      {
        passingThreshold: Number(version.passingThreshold),
        passingThresholdType: version.passingThresholdType,
      },
      {
        method: rule?.method ?? 'simple_pass_fail',
        domainWeights: (rule?.domainWeights as Record<string, number> | null) ?? null,
        grades: (rule?.grades as Record<string, number> | null) ?? null,
      },
    );

    // Every ExaminationSection already has a ResultSection row, created
    // during the original auto-evaluation pass — `update`, not `upsert`
    // (which would also require an INSERT grant the migration deliberately
    // withholds from app_user; see that migration's comment).
    await Promise.all(
      sections.map((sec) => {
        const s = overall.sections.find((x) => x.sectionId === sec.id);
        if (!s) return Promise.resolve();
        return tx.resultSection.update({
          where: { resultId_sectionId: { resultId, sectionId: sec.id } },
          data: {
            marksAwarded: s.marksAwarded,
            maxMarks: s.maxMarks,
            percentage: s.percentage,
            classification: s.classification,
          },
        });
      }),
    );

    return tx.examinationResult.update({
      where: { id: resultId },
      data: {
        totalMarksAwarded: overall.totalMarksAwarded,
        totalMaxMarks: overall.totalMaxMarks,
        percentage: overall.percentage,
        classification: overall.classification,
        grade: overall.grade,
        domainScores: overall.domainScores as unknown as object,
        evaluatorType: 'manual',
        evaluatedAt: new Date(),
      },
    });
  }
}
