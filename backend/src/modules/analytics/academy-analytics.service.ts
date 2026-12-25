import { Injectable } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';

/**
 * Milestone 15 Part B §10 — Academy Analytics. Reads via
 * `TenantContextService.withTenantContext` (same precedent as
 * `AcademyAuditService`/`CorporateReportsService`): RLS on each table, not
 * an application-level filter, is what actually confines one academy to
 * its own data.
 */
@Injectable()
export class AcademyAnalyticsService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async overview(actorUserId: string, academyId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const [
        staffCount,
        candidateCount,
        certificationCount,
        questionsByStatus,
        examinationsByStatus,
        attemptsByStatus,
        resultsByClassification,
        avgResultPercentage,
        subscriptions,
      ] = await Promise.all([
        tx.academyMember.count({ where: { academyId, status: 'active', deletedAt: null } }),
        tx.enrollment.findMany({
          where: { academyId },
          distinct: ['candidateId'],
          select: { candidateId: true },
        }),
        tx.certification.count({ where: { academyId } }),
        tx.question.groupBy({
          by: ['status'],
          where: { academyId, deletedAt: null },
          _count: { _all: true },
        }),
        tx.examination.groupBy({
          by: ['status'],
          where: { academyId, deletedAt: null },
          _count: { _all: true },
        }),
        tx.examinationAttempt.groupBy({
          by: ['status'],
          where: { academyId },
          _count: { _all: true },
        }),
        tx.examinationResult.groupBy({
          by: ['classification'],
          where: { academyId, isCurrent: true },
          _count: { _all: true },
        }),
        tx.examinationResult.aggregate({
          where: { academyId, isCurrent: true },
          _avg: { percentage: true },
        }),
        tx.subscription.findMany({
          where: { subscriberType: 'academy', subscriberId: academyId },
          select: { id: true, status: true, planId: true, currentPeriodEnd: true },
        }),
      ]);

      return {
        staffCount,
        candidateCount: candidateCount.length,
        certificationCount,
        questionsByStatus: questionsByStatus.map((r) => ({
          status: r.status,
          count: r._count._all,
        })),
        examinationsByStatus: examinationsByStatus.map((r) => ({
          status: r.status,
          count: r._count._all,
        })),
        attemptsByStatus: attemptsByStatus.map((r) => ({
          status: r.status,
          count: r._count._all,
        })),
        results: {
          byClassification: resultsByClassification.map((r) => ({
            classification: r.classification,
            count: r._count._all,
          })),
          averagePercentage: avgResultPercentage._avg.percentage,
        },
        subscriptions,
      };
    });
  }
}
