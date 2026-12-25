import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';

/**
 * Brief §14: "Corporate reporting and analytics... database-aggregated,
 * never recomputed in application code from raw rows pulled client-side."
 * Every aggregate here is a Prisma `groupBy`/`count`, mirroring
 * `FinancialReportsService`'s own DB-aggregation pattern (Milestone 12).
 */
@Injectable()
export class CorporateReportsService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async orgOverview(actorUserId: string, corporateId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const [employeesByStatus, departmentCount, campaignsByStatus, assignmentsByStatus] =
          await Promise.all([
            tx.corporateEmployee.groupBy({
              by: ['status'],
              where: { corporateId, deletedAt: null },
              _count: { _all: true },
            }),
            tx.corporateDepartment.count({ where: { corporateId, deletedAt: null } }),
            tx.corporateCampaign.groupBy({
              by: ['status'],
              where: { corporateId, deletedAt: null },
              _count: { _all: true },
            }),
            tx.employeeTrainingAssignment.groupBy({
              by: ['status'],
              where: { corporateId },
              _count: { _all: true },
            }),
          ]);

        return {
          employeesByStatus: employeesByStatus.map((r) => ({
            status: r.status,
            count: r._count._all,
          })),
          departmentCount,
          campaignsByStatus: campaignsByStatus.map((r) => ({
            status: r.status,
            count: r._count._all,
          })),
          assignmentsByStatus: assignmentsByStatus.map((r) => ({
            status: r.status,
            count: r._count._all,
          })),
        };
      },
    );
  }

  async departmentReport(actorUserId: string, corporateId: string, departmentId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const department = await tx.corporateDepartment.findUnique({ where: { id: departmentId } });
        if (!department || department.corporateId !== corporateId) {
          throw new NotFoundException('Department not found.');
        }

        const [employeeCount, assignmentsByStatus] = await Promise.all([
          tx.corporateEmployee.count({ where: { departmentId, deletedAt: null } }),
          tx.employeeTrainingAssignment.groupBy({
            by: ['status'],
            where: { corporateId, departmentIdSnapshot: departmentId },
            _count: { _all: true },
          }),
        ]);

        return {
          department: { id: department.id, code: department.code, name: department.name },
          employeeCount,
          assignmentsByStatus: assignmentsByStatus.map((r) => ({
            status: r.status,
            count: r._count._all,
          })),
        };
      },
    );
  }

  async campaignReport(actorUserId: string, corporateId: string, campaignId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const campaign = await tx.corporateCampaign.findUnique({ where: { id: campaignId } });
        if (!campaign || campaign.corporateId !== corporateId) {
          throw new NotFoundException('Campaign not found.');
        }

        const [employeesByStatus, assignmentsByStatus] = await Promise.all([
          tx.campaignEmployee.groupBy({
            by: ['status'],
            where: { campaignId },
            _count: { _all: true },
          }),
          tx.employeeTrainingAssignment.groupBy({
            by: ['status'],
            where: { corporateId, campaignId },
            _count: { _all: true },
          }),
        ]);

        return {
          campaign: {
            id: campaign.id,
            code: campaign.code,
            name: campaign.name,
            status: campaign.status,
          },
          employeesByStatus: employeesByStatus.map((r) => ({
            status: r.status,
            count: r._count._all,
          })),
          assignmentsByStatus: assignmentsByStatus.map((r) => ({
            status: r.status,
            count: r._count._all,
          })),
        };
      },
    );
  }
}
