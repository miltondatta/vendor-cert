import { Injectable, Logger } from '@nestjs/common';
import type { Prisma, QuestionType } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { isObjectiveQuestionType, type EvaluationJobData } from './evaluation.constants';
import {
  scoreFillBlank,
  scoreMatching,
  scoreMultipleSelect,
  scoreOrdering,
  scoreSingleChoice,
  scoreTrueFalse,
  type ObjectiveScoreResult,
  type ScoringPolicy,
} from './scoring/objective-scoring';
import {
  scoreExamination,
  type EvaluationRuleConfig,
  type ScoredQuestionInput,
  type SectionInput,
} from './scoring/scoring-engine';

/**
 * Milestone 10 §4.1-§4.6 — the one place a terminal
 * (submitted/timed_out) `ExaminationAttempt` is actually turned into an
 * `ExaminationResult`. Runs entirely via `AdminPrismaService` (BYPASSRLS),
 * the same class of trusted-system-component write as
 * `ExaminationTimeoutProcessor`/`BulkImportProcessor` — this is never
 * invoked from a request handler acting on a specific user's behalf, only
 * from the BullMQ processor and the re-evaluation-approval path, both of
 * which have already done their own permission check before enqueueing.
 *
 * Idempotent by construction (brief §4.1/§6 "safe retries without
 * creating duplicate results"): if the `Evaluation` row is already
 * `completed`, `runEvaluation` is a no-op; the one-current-result and
 * one-active-evaluation-per-attempt partial unique indexes (migration SQL)
 * are the database-level backstop if two workers ever raced on the same
 * row.
 */
@Injectable()
export class EvaluationEngineService {
  private readonly logger = new Logger(EvaluationEngineService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async runEvaluation(data: EvaluationJobData): Promise<void> {
    const { evaluationId, reEvaluationRequestId } = data;

    const outcome = await this.admin.$transaction(async (tx) => {
      const evaluation = await tx.evaluation.findUnique({ where: { id: evaluationId } });
      if (!evaluation) {
        this.logger.warn(`Evaluation ${evaluationId} no longer exists; skipping.`);
        return null;
      }
      if (evaluation.status === 'completed') {
        return null; // Already done — a retried/duplicate job is a no-op.
      }

      const attempt = await tx.examinationAttempt.findUniqueOrThrow({
        where: { id: evaluation.attemptId },
      });

      if (!['submitted', 'timed_out'].includes(attempt.status)) {
        await tx.evaluation.update({
          where: { id: evaluationId },
          data: {
            status: 'cancelled',
            failureReason: `Attempt status is "${attempt.status}", not a terminal evaluable state.`,
            completedAt: new Date(),
          },
        });
        return null;
      }

      await tx.evaluation.update({
        where: { id: evaluationId },
        data: {
          status: 'processing',
          startedAt: evaluation.startedAt ?? new Date(),
          attemptCount: { increment: 1 },
        },
      });

      const [version, rule, sections, examQuestions, responses] = await Promise.all([
        tx.examinationVersion.findUniqueOrThrow({ where: { id: attempt.examinationVersionId } }),
        tx.examinationEvaluationRule.findUnique({
          where: { examinationVersionId: attempt.examinationVersionId },
        }),
        tx.examinationSection.findMany({
          where: { examinationVersionId: attempt.examinationVersionId },
        }),
        tx.examinationQuestion.findMany({
          where: { examinationVersionId: attempt.examinationVersionId },
          include: {
            questionVersion: {
              include: { options: true, question: { select: { id: true, type: true } } },
            },
          },
        }),
        tx.candidateResponse.findMany({ where: { attemptId: attempt.id } }),
      ]);

      const eqByQvId = new Map(examQuestions.map((eq) => [eq.questionVersionId, eq]));
      const responseByQvId = new Map(responses.map((r) => [r.questionVersionId, r]));
      const orderedQvIds = attempt.questionOrder as string[];

      const policy: ScoringPolicy = {
        allowPartialCredit: version.allowPartialCredit,
        negativeMarkingEnabled: version.negativeMarkingEnabled,
        negativeMarkingFraction: version.negativeMarkingFraction
          ? Number(version.negativeMarkingFraction)
          : 0,
      };

      const scored: Array<{
        questionVersionId: string;
        questionId: string;
        sectionId: string;
        domainTag: string | null;
        maxMarks: number;
        result: ObjectiveScoreResult | null;
        type: QuestionType;
      }> = [];

      for (const qvId of orderedQvIds) {
        const eq = eqByQvId.get(qvId);
        if (!eq) continue; // Defensive — every pinned question must still resolve; see MILESTONE_10_REPORT.md §3 if this ever fires.
        const type = eq.questionVersion.question.type;
        const maxMarks = Number(eq.marks);
        const response = responseByQvId.get(qvId)?.response;

        let result: ObjectiveScoreResult | null = null;
        if (isObjectiveQuestionType(type)) {
          result = this.scoreObjective(
            type,
            response,
            eq.questionVersion.options,
            eq.questionVersion.content as Record<string, unknown>,
            maxMarks,
            policy,
          );
        }

        scored.push({
          questionVersionId: qvId,
          questionId: eq.questionId,
          sectionId: eq.sectionId,
          domainTag: eq.domainTag,
          maxMarks,
          result,
          type,
        });
      }

      const scoredQuestionInputs: ScoredQuestionInput[] = scored.map((s) => ({
        questionVersionId: s.questionVersionId,
        sectionId: s.sectionId,
        domainTag: s.domainTag,
        maxMarks: s.maxMarks,
        marksAwarded: s.result ? s.result.marksAwarded : null,
        requiresManualReview: s.result === null,
      }));
      const sectionInputs: SectionInput[] = sections.map((sec) => ({
        id: sec.id,
        passingThreshold: sec.passingThreshold ? Number(sec.passingThreshold) : null,
      }));
      const ruleConfig: EvaluationRuleConfig = {
        method: rule?.method ?? 'simple_pass_fail',
        domainWeights: (rule?.domainWeights as Record<string, number> | null) ?? null,
        grades: (rule?.grades as Record<string, number> | null) ?? null,
      };

      const overall = scoreExamination(
        scoredQuestionInputs,
        sectionInputs,
        {
          passingThreshold: Number(version.passingThreshold),
          passingThresholdType: version.passingThresholdType,
        },
        ruleConfig,
      );

      const previousCurrent = await tx.examinationResult.findFirst({
        where: { attemptId: attempt.id, isCurrent: true },
      });
      const latestVersion = await tx.examinationResult.aggregate({
        where: { attemptId: attempt.id },
        _max: { resultVersion: true },
      });
      const resultVersion = (latestVersion._max.resultVersion ?? 0) + 1;

      if (previousCurrent) {
        await tx.examinationResult.update({
          where: { id: previousCurrent.id },
          data: { isCurrent: false, supersededAt: new Date() },
        });
      }

      const scoringConfigSnapshot = {
        passingThreshold: Number(version.passingThreshold),
        passingThresholdType: version.passingThresholdType,
        allowPartialCredit: version.allowPartialCredit,
        negativeMarkingEnabled: version.negativeMarkingEnabled,
        negativeMarkingFraction: policy.negativeMarkingFraction,
        evaluationMethod: ruleConfig.method,
        domainWeights: ruleConfig.domainWeights,
        grades: ruleConfig.grades,
      };

      const result = await tx.examinationResult.create({
        data: {
          evaluationId,
          attemptId: attempt.id,
          candidateId: attempt.candidateId,
          examinationId: attempt.examinationId,
          examinationVersionId: attempt.examinationVersionId,
          academyId: attempt.academyId,
          resultVersion,
          isCurrent: true,
          totalMarksAwarded: overall.totalMarksAwarded,
          totalMaxMarks: overall.totalMaxMarks,
          percentage: overall.percentage,
          classification: overall.classification,
          grade: overall.grade,
          domainScores: overall.domainScores as unknown as Prisma.InputJsonValue,
          scoringConfigSnapshot: scoringConfigSnapshot as unknown as Prisma.InputJsonValue,
          evaluatorType: 'auto',
          evaluatedAt: new Date(),
          releaseStatus: 'pending_review',
          reEvaluationReason: reEvaluationRequestId
            ? (previousCurrent?.reEvaluationReason ?? null)
            : null,
          reEvaluationRequestedBy: reEvaluationRequestId
            ? (previousCurrent?.reEvaluationRequestedBy ?? null)
            : null,
          sections: {
            create: overall.sections.map((s) => ({
              sectionId: s.sectionId,
              marksAwarded: s.marksAwarded,
              maxMarks: s.maxMarks,
              percentage: s.percentage,
              classification: s.classification,
            })),
          },
          questions: {
            create: scored.map((s, index) => ({
              questionId: s.questionId,
              questionVersionId: s.questionVersionId,
              sequence: index,
              marksAwarded: s.result ? s.result.marksAwarded : null,
              maxMarks: s.maxMarks,
              isCorrect: s.result ? s.result.isCorrect : null,
              requiresManualReview: s.result === null,
              manualEvaluationStatus: s.result === null ? 'pending' : null,
            })),
          },
        },
      });

      for (const s of scored) {
        if (!s.result || !s.result.answered) continue;
        const response = responseByQvId.get(s.questionVersionId);
        if (!response) continue;
        await tx.candidateResponse.update({
          where: { id: response.id },
          data: { markedScore: s.result.marksAwarded },
        });
      }

      await tx.evaluation.update({
        where: { id: evaluationId },
        data: { status: 'completed', completedAt: new Date(), failureReason: null },
      });

      if (reEvaluationRequestId) {
        await tx.reEvaluationRequest.update({
          where: { id: reEvaluationRequestId },
          data: { status: 'completed', newResultId: result.id, completedAt: new Date() },
        });
      }

      return { attempt, result };
    });

    if (outcome) {
      await this.audit.record({
        actorUserId: outcome.attempt.candidateId,
        action: reEvaluationRequestId ? 'evaluation.re_evaluated' : 'evaluation.completed',
        targetType: 'examination_result',
        targetId: outcome.result.id,
        academyId: outcome.attempt.academyId,
        metadata: { attemptId: outcome.attempt.id, resultVersion: outcome.result.resultVersion },
      });
    }
  }

  private scoreObjective(
    type: QuestionType,
    response: unknown,
    options: Array<{
      id: string;
      isCorrect: boolean;
      order: number;
      matchKey: string | null;
      questionVersionId: string;
      label: string;
      createdAt: Date;
    }>,
    content: Record<string, unknown>,
    maxMarks: number,
    policy: ScoringPolicy,
  ): ObjectiveScoreResult {
    switch (type) {
      case 'single_choice':
        return scoreSingleChoice(response, options, maxMarks, policy);
      case 'multiple_select':
        return scoreMultipleSelect(response, options, maxMarks, policy);
      case 'true_false':
        return scoreTrueFalse(response, content as { correctAnswer?: boolean }, maxMarks, policy);
      case 'fill_blank':
        return scoreFillBlank(
          response,
          content as { acceptedAnswers?: string[] },
          maxMarks,
          policy,
        );
      case 'matching':
        return scoreMatching(response, options, maxMarks, policy);
      case 'ordering':
        return scoreOrdering(response, options, maxMarks, policy);
      default:
        throw new Error(`Question type "${type}" has no objective scoring rule.`);
    }
  }
}
