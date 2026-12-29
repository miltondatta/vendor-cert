import { Injectable, NotFoundException } from '@nestjs/common';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { AuditQueryDto } from './dto/audit-query.dto';

/**
 * Brief §11: "Reuse the security audit infrastructure from Milestone 03.
 * Do not create a second competing audit system." This is a read-only
 * query surface over the one `audit_logs` table — no new audit-writing
 * path exists here, only filters/pagination over the existing one.
 */
@Injectable()
export class AuditQueryService {
  constructor(private readonly admin: AdminPrismaService) {}

  async list(query: AuditQueryDto) {
    const where: Record<string, unknown> = {};
    if (query.actorUserId) where.actorUserId = query.actorUserId;
    if (query.action) where.action = query.action;
    else if (query.area) where.action = { startsWith: `${query.area}.` };
    if (query.targetType) where.targetType = query.targetType;
    if (query.targetId) where.targetId = query.targetId;
    if (query.academyId) where.academyId = query.academyId;
    if (query.corporateId) where.corporateId = query.corporateId;
    if (query.correlationId) where.correlationId = query.correlationId;
    if (query.dateFrom || query.dateTo) {
      where.createdAt = {
        ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
        ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
      };
    }

    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.auditLog.findMany({
        where,
        skip,
        take,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          actor: {
            select: { id: true, email: true, firstName: true, lastName: true, displayName: true },
          },
        },
      }),
      this.admin.auditLog.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getById(id: string) {
    const entry = await this.admin.auditLog.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Audit entry not found.');
    return entry;
  }
}
