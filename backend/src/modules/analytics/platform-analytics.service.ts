import { Injectable } from '@nestjs/common';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';

/**
 * Milestone 15 Part B §9 — Platform Analytics. Everything here is a real
 * DB aggregate (`groupBy`/`count`/`aggregate`) against the live tables,
 * mirroring `DashboardService`'s own `AdminPrismaService`-based,
 * cross-tenant aggregation pattern (Milestone 03) — this is a platform-wide
 * read, not a tenant one, so it runs outside RLS by the same precedent.
 * Deliberately does not duplicate `DashboardService.overview()`'s user/
 * academy counts; it covers what that endpoint does not: examinations,
 * corporate accounts, subscriptions and AI usage.
 */
@Injectable()
export class PlatformAnalyticsService {
  constructor(private readonly admin: AdminPrismaService) {}

  async overview() {
    const sixMonthsAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);

    const [
      examinationsByStatus,
      attemptsByStatus,
      resultsByClassification,
      avgResultPercentage,
      corporateByStatus,
      subscriptionsByStatus,
      aiJobsByStatus,
      aiUsageByStatus,
      registrationTrend,
    ] = await Promise.all([
      this.admin.examination.groupBy({ by: ['status'], _count: { _all: true } }),
      this.admin.examinationAttempt.groupBy({ by: ['status'], _count: { _all: true } }),
      this.admin.examinationResult.groupBy({
        by: ['classification'],
        where: { isCurrent: true },
        _count: { _all: true },
      }),
      this.admin.examinationResult.aggregate({
        where: { isCurrent: true },
        _avg: { percentage: true },
      }),
      this.admin.corporateAccount.groupBy({ by: ['status'], _count: { _all: true } }),
      this.admin.subscription.groupBy({ by: ['status'], _count: { _all: true } }),
      this.admin.aiGenerationJob.groupBy({ by: ['taskType', 'status'], _count: { _all: true } }),
      this.admin.aiUsageRecord.groupBy({ by: ['status'], _count: { _all: true } }),
      this.admin.$queryRaw<{ month: Date; count: bigint }[]>`
        SELECT date_trunc('month', created_at) AS month, COUNT(*)::bigint AS count
        FROM users
        WHERE created_at >= ${sixMonthsAgo}
        GROUP BY 1
        ORDER BY 1
      `,
    ]);

    return {
      examinations: {
        byStatus: examinationsByStatus.map((r) => ({ status: r.status, count: r._count._all })),
      },
      attempts: {
        byStatus: attemptsByStatus.map((r) => ({ status: r.status, count: r._count._all })),
      },
      results: {
        byClassification: resultsByClassification.map((r) => ({
          classification: r.classification,
          count: r._count._all,
        })),
        averagePercentage: avgResultPercentage._avg.percentage,
      },
      corporateAccounts: {
        byStatus: corporateByStatus.map((r) => ({ status: r.status, count: r._count._all })),
      },
      subscriptions: {
        byStatus: subscriptionsByStatus.map((r) => ({ status: r.status, count: r._count._all })),
      },
      ai: {
        jobsByTaskTypeAndStatus: aiJobsByStatus.map((r) => ({
          taskType: r.taskType,
          status: r.status,
          count: r._count._all,
        })),
        usageByStatus: aiUsageByStatus.map((r) => ({ status: r.status, count: r._count._all })),
      },
      userRegistrationTrend: registrationTrend.map((r) => ({
        month: r.month,
        count: Number(r.count),
      })),
    };
  }
}
