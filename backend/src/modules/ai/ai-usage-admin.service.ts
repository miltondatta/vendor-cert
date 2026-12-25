import { Injectable } from '@nestjs/common';
import { AiJobStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import {
  paginate,
  paginationArgs,
  type PaginationQueryDto,
} from '../../common/pagination/pagination-query.dto';
import { AiProviderRegistry } from './provider/ai-provider-registry.service';

/** Milestone 14 §13 — AI Usage Administration, platform-wide, read-only. Never exposes another tenant's data to a non-platform caller (this entire controller is platform-scope-gated) and never exposes a provider credential (there is none for the simulated provider). */
@Injectable()
export class AiUsageAdminService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly registry: AiProviderRegistry,
  ) {}

  providerStatus() {
    return this.registry.describeStatus();
  }

  async summary() {
    const [byTaskType, byStatus, totalUsage, failedUsage] = await Promise.all([
      this.admin.aiGenerationJob.groupBy({ by: ['taskType'], _count: { _all: true } }),
      this.admin.aiGenerationJob.groupBy({ by: ['status'], _count: { _all: true } }),
      this.admin.aiUsageRecord.count(),
      this.admin.aiUsageRecord.count({ where: { status: 'failed' } }),
    ]);
    return {
      jobsByTaskType: byTaskType.map((r) => ({ taskType: r.taskType, count: r._count._all })),
      jobsByStatus: byStatus.map((r) => ({ status: r.status, count: r._count._all })),
      totalUsageRecords: totalUsage,
      failedUsageRecords: failedUsage,
    };
  }

  async byProviderModel() {
    const grouped = await this.admin.aiUsageRecord.groupBy({
      by: ['provider', 'model', 'taskType'],
      _count: { _all: true },
    });
    return grouped.map((g) => ({
      provider: g.provider,
      model: g.model,
      taskType: g.taskType,
      count: g._count._all,
    }));
  }

  async failedJobs(query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.aiGenerationJob.findMany({
        where: { status: AiJobStatus.failed },
        skip,
        take,
        orderBy: { completedAt: 'desc' },
      }),
      this.admin.aiGenerationJob.count({ where: { status: AiJobStatus.failed } }),
    ]);
    return paginate(data, total, query);
  }

  async usageRecords(query: PaginationQueryDto & { taskType?: string; academyId?: string }) {
    const { skip, take } = paginationArgs(query);
    const where = {
      ...(query.taskType ? { taskType: query.taskType as never } : {}),
      ...(query.academyId ? { academyId: query.academyId } : {}),
    };
    const [data, total] = await Promise.all([
      this.admin.aiUsageRecord.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.admin.aiUsageRecord.count({ where }),
    ]);
    return paginate(data, total, query);
  }
}
