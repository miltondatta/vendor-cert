import { Injectable } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';

/**
 * Milestone 10 §4.11 — the reporting foundation. Every aggregate is
 * computed with Prisma's `groupBy`/`aggregate`/`count` (real database
 * aggregation — brief: "avoid loading all candidate records into
 * application memory for large reports"), scoped to one examination's
 * *current* results only (a superseded result version never counts twice
 * towards these numbers).
 */
@Injectable()
export class ReportingService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async examinationPerformance(actorUserId: string, academyId: string, examinationId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const where = { academyId, examinationId, isCurrent: true };
      const [overall, byClassification] = await Promise.all([
        tx.examinationResult.aggregate({
          where,
          _avg: { percentage: true },
          _count: { _all: true },
        }),
        tx.examinationResult.groupBy({ by: ['classification'], where, _count: { _all: true } }),
      ]);
      const total = overall._count._all;
      const countOf = (classification: string) =>
        byClassification.find((c) => c.classification === classification)?._count._all ?? 0;
      const pass = countOf('pass');
      const fail = countOf('fail');
      return {
        totalResults: total,
        averagePercentage: overall._avg.percentage,
        passCount: pass,
        failCount: fail,
        pendingManualEvaluationCount: countOf('pending_manual_evaluation'),
        incompleteCount: countOf('incomplete'),
        passPercentage: total > 0 ? Math.round((pass / total) * 10000) / 100 : 0,
        failPercentage: total > 0 ? Math.round((fail / total) * 10000) / 100 : 0,
      };
    });
  }

  async attemptStatistics(actorUserId: string, academyId: string, examinationId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const byStatus = await tx.examinationAttempt.groupBy({
        by: ['status'],
        where: { academyId, examinationId },
        _count: { _all: true },
      });
      return byStatus.map((s) => ({ status: s.status, count: s._count._all }));
    });
  }

  async sectionPerformance(actorUserId: string, academyId: string, examinationId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      return tx.resultSection.groupBy({
        by: ['sectionId'],
        where: { result: { academyId, examinationId, isCurrent: true } },
        _avg: { marksAwarded: true, percentage: true },
        _count: { _all: true },
      });
    });
  }

  async questionPerformance(actorUserId: string, academyId: string, examinationId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const where = { result: { academyId, examinationId, isCurrent: true } };
      const [totals, correct] = await Promise.all([
        tx.resultQuestion.groupBy({
          by: ['questionId'],
          where,
          _avg: { marksAwarded: true, maxMarks: true },
          _count: { _all: true },
        }),
        tx.resultQuestion.groupBy({
          by: ['questionId'],
          where: { ...where, isCorrect: true },
          _count: { _all: true },
        }),
      ]);
      const correctByQuestion = new Map(correct.map((c) => [c.questionId, c._count._all]));
      return totals.map((t) => ({
        questionId: t.questionId,
        responseCount: t._count._all,
        averageMarksAwarded: t._avg.marksAwarded,
        averageMaxMarks: t._avg.maxMarks,
        correctCount: correctByQuestion.get(t.questionId) ?? 0,
      }));
    });
  }

  async evaluationStatus(actorUserId: string, academyId: string, examinationId?: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const byStatus = await tx.evaluation.groupBy({
        by: ['status'],
        where: { attempt: { academyId, ...(examinationId ? { examinationId } : {}) } },
        _count: { _all: true },
      });
      return byStatus.map((s) => ({ status: s.status, count: s._count._all }));
    });
  }
}
