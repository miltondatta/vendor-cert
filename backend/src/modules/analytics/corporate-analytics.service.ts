import { Injectable } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';

/**
 * Milestone 15 Part B §11 — Corporate Analytics. Deliberately does not
 * duplicate `CorporateReportsService` (Milestone 13: employee/department/
 * campaign/assignment rollups already exist there) — this covers what that
 * service does not: overdue assignments, entitlement utilization,
 * subscription usage, and examination pass/fail distribution. The last of
 * these needed a new, narrowly-scoped RLS policy (migration
 * `20261226100000_analytics_corporate_exam_visibility`) because
 * `examination_attempts`/`examination_results` previously granted no read
 * path to a corporate buyer at all, even in aggregate — see that
 * migration's own comment for the exact visibility rule it adds.
 */
@Injectable()
export class CorporateAnalyticsService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async overview(actorUserId: string, corporateId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const [
          overdueAssignments,
          entitlementUtilization,
          subscriptions,
          resultsByClassification,
          avgResultPercentage,
        ] = await Promise.all([
          tx.employeeTrainingAssignment.count({ where: { corporateId, status: 'overdue' } }),
          tx.corporateEntitlementAllocation.groupBy({
            by: ['status'],
            where: { corporateId },
            _sum: { totalQuantity: true, consumedQuantity: true, revokedQuantity: true },
          }),
          tx.subscription.findMany({
            where: { subscriberType: 'corporate', subscriberId: corporateId },
            select: { id: true, status: true, planId: true, currentPeriodEnd: true },
          }),
          tx.examinationResult.groupBy({
            by: ['classification'],
            where: {
              isCurrent: true,
              attempt: { enrollment: { trainingAssignments: { some: { corporateId } } } },
            },
            _count: { _all: true },
          }),
          tx.examinationResult.aggregate({
            where: {
              isCurrent: true,
              attempt: { enrollment: { trainingAssignments: { some: { corporateId } } } },
            },
            _avg: { percentage: true },
          }),
        ]);

        return {
          overdueAssignments,
          entitlementUtilization: entitlementUtilization.map((r) => ({
            status: r.status,
            totalQuantity: r._sum.totalQuantity ?? 0,
            consumedQuantity: r._sum.consumedQuantity ?? 0,
            revokedQuantity: r._sum.revokedQuantity ?? 0,
            available:
              (r._sum.totalQuantity ?? 0) -
              (r._sum.consumedQuantity ?? 0) -
              (r._sum.revokedQuantity ?? 0),
          })),
          subscriptions,
          examinationResults: {
            byClassification: resultsByClassification.map((r) => ({
              classification: r.classification,
              count: r._count._all,
            })),
            averagePercentage: avgResultPercentage._avg.percentage,
          },
        };
      },
    );
  }
}
