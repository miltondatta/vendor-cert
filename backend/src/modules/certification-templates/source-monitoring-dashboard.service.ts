import { Injectable } from '@nestjs/common';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { SourceCheckQueryDto } from './dto/source-check-query.dto';

const OPEN_TASK_STATUSES = ['open', 'investigating', 'relevant'] as const;

/**
 * Phase 5B §11 — the read-only monitoring overview, the source-monitoring
 * counterpart to `TemplateReviewMonitoringService`. Reads only; every
 * number comes from `authority_source_policies`/`source_checks`/
 * `source_review_tasks`, which the engine and the review-task service
 * already write. No new table.
 */
@Injectable()
export class SourceMonitoringDashboardService {
  constructor(private readonly admin: AdminPrismaService) {}

  async summary(authorityId?: string) {
    const now = new Date();
    const [policies, possibleChanges, unavailable, openTasks, resolvedTasks] = await Promise.all([
      this.admin.authoritySourcePolicy.findMany({ where: { authorityId } }),
      this.admin.sourceCheck.count({ where: { authorityId, result: 'possible_change' } }),
      this.admin.sourceCheck.count({ where: { authorityId, result: { in: ['unavailable', 'access_denied', 'invalid_response'] } } }),
      this.admin.sourceReviewTask.count({ where: { status: { in: [...OPEN_TASK_STATUSES] } } }),
      this.admin.sourceReviewTask.count({ where: { status: { in: ['irrelevant', 'draft_started', 'closed'] } } }),
    ]);
    const approved = policies.filter((p) => p.monitoringAllowed);
    const expired = policies.filter((p) => p.policyExpiresOn && p.policyExpiresOn.getTime() < now.getTime());
    return {
      approvedSources: approved.length,
      disabledSources: policies.length - approved.length,
      expiredPolicies: expired.length,
      possibleChanges,
      unavailable,
      openReviewTasks: openTasks,
      resolvedReviewTasks: resolvedTasks,
    };
  }

  /** One row per authority that has a source policy row at all — "approved" means `monitoringAllowed`. */
  async sources(authorityId?: string) {
    const policies = await this.admin.authoritySourcePolicy.findMany({ where: { authorityId } });
    const authorities = await this.admin.certificationAuthority.findMany({
      where: { id: { in: policies.map((p) => p.authorityId) } },
    });
    const rows = await Promise.all(
      policies.map(async (policy) => {
        const last = await this.admin.sourceCheck.findFirst({
          where: { authorityId: policy.authorityId },
          orderBy: { checkedAt: 'desc' },
        });
        const nextCheckDue =
          last && policy.monitoringFrequencyHours
            ? new Date(last.checkedAt.getTime() + policy.monitoringFrequencyHours * 3_600_000)
            : null;
        return {
          authorityId: policy.authorityId,
          authorityName: authorities.find((a) => a.id === policy.authorityId)?.name ?? null,
          monitoringAllowed: policy.monitoringAllowed,
          collectionMode: policy.collectionMode,
          monitoringFrequencyHours: policy.monitoringFrequencyHours,
          policyExpiresOn: policy.policyExpiresOn,
          lastCheckedAt: last?.checkedAt ?? null,
          lastCheckResult: last?.result ?? null,
          nextCheckDue,
        };
      }),
    );
    return rows;
  }

  async listChecks(query: SourceCheckQueryDto) {
    const where = { authorityId: query.authorityId, result: query.result };
    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.sourceCheck.findMany({ where, skip, take, orderBy: { checkedAt: 'desc' } }),
      this.admin.sourceCheck.count({ where }),
    ]);
    const authorities = await this.admin.certificationAuthority.findMany({
      where: { id: { in: data.map((c) => c.authorityId) } },
    });
    const rows = data.map((c) => ({
      ...c,
      authorityName: authorities.find((a) => a.id === c.authorityId)?.name ?? null,
    }));
    return paginate(rows, total, query);
  }
}
