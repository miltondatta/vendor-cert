import { Injectable } from '@nestjs/common';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import type { AcademyAuditQueryDto } from './dto/academy-audit-query.dto';

/**
 * Brief §14: "Reuse the existing audit infrastructure... do not create a
 * second competing audit system." Unlike Platform Administration's own
 * `AuditQueryService` (which reads via `AdminPrismaService`, since a
 * platform admin's view spans every tenant), this is read through
 * `TenantContextService.withTenantContext` — `audit_logs`' own RLS policy
 * (`academy_id` match, or `actor_user_id` self-match) is the real
 * enforcement that one academy cannot read another academy's audit trail,
 * not an application-level filter — see MILESTONE_05 test suite for the
 * cross-tenant proof this is required to have.
 */
@Injectable()
export class AcademyAuditService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async list(actorUserId: string, academyId: string, query: AcademyAuditQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const where: Record<string, unknown> = { academyId };
      if (query.actorUserId) where.actorUserId = query.actorUserId;
      if (query.action) where.action = query.action;
      if (query.targetType) where.targetType = query.targetType;
      if (query.targetId) where.targetId = query.targetId;
      if (query.dateFrom || query.dateTo) {
        where.createdAt = {
          ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
          ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
        };
      }

      const [data, total] = await Promise.all([
        tx.auditLog.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
        tx.auditLog.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }
}
