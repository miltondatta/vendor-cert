import { Injectable } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';

/**
 * Milestone 15 Part B §12 — Candidate Analytics. Self-service only: no
 * permission check, just authentication — mirrors `/me/notifications`
 * (Milestone 13/15). `withTenantContext({ userId })` with no academy/
 * corporate id relies on each table's own `candidate_id = current_user_id`
 * RLS clause (the same self-row-only shape `notification_preferences`
 * uses) — a candidate can only ever see their own attempts/results.
 */
@Injectable()
export class CandidateAnalyticsService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async overview(candidateUserId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateUserId }, async (tx) => {
      const [
        attemptsByStatus,
        resultsByClassification,
        avgPercentage,
        passedExaminations,
        recentResults,
      ] = await Promise.all([
        tx.examinationAttempt.groupBy({
          by: ['status'],
          where: { candidateId: candidateUserId },
          _count: { _all: true },
        }),
        tx.examinationResult.groupBy({
          by: ['classification'],
          where: { candidateId: candidateUserId, isCurrent: true },
          _count: { _all: true },
        }),
        tx.examinationResult.aggregate({
          where: { candidateId: candidateUserId, isCurrent: true },
          _avg: { percentage: true },
        }),
        tx.examinationResult.findMany({
          where: {
            candidateId: candidateUserId,
            isCurrent: true,
            classification: 'pass',
            releaseStatus: 'released',
          },
          distinct: ['examinationId'],
          select: { examinationId: true },
        }),
        tx.examinationResult.findMany({
          where: { candidateId: candidateUserId, isCurrent: true, releaseStatus: 'released' },
          orderBy: { evaluatedAt: 'desc' },
          take: 10,
          select: {
            id: true,
            examinationId: true,
            classification: true,
            percentage: true,
            grade: true,
            evaluatedAt: true,
          },
        }),
      ]);

      return {
        attemptsByStatus: attemptsByStatus.map((r) => ({
          status: r.status,
          count: r._count._all,
        })),
        results: {
          byClassification: resultsByClassification.map((r) => ({
            classification: r.classification,
            count: r._count._all,
          })),
          averagePercentage: avgPercentage._avg.percentage,
        },
        // No separate certificate-issuance table exists in this schema — a
        // released, passed result is the closest real proxy for "earned."
        examinationsPassed: passedExaminations.length,
        recentResults,
      };
    });
  }
}
