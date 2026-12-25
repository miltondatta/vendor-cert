import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CorporateDepartment, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { EntitlementsService } from '../subscriptions/entitlements.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import type { CreateDepartmentDto } from './dto/create-department.dto';
import type { UpdateDepartmentDto } from './dto/update-department.dto';

/**
 * Brief §5. Hierarchy/cross-tenant integrity (no cycle, parent in the
 * same Corporate account) is enforced at the database level by
 * `check_corporate_department_hierarchy()` (Milestone 13 migration) — this
 * service never re-implements that check, only surfaces the resulting
 * Postgres error as a normal `BadRequestException`.
 */
@Injectable()
export class CorporateDepartmentsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async list(actorUserId: string, corporateId: string, query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const where = { corporateId, deletedAt: null };
        const [data, total] = await Promise.all([
          tx.corporateDepartment.findMany({ where, skip, take, orderBy: { name: 'asc' } }),
          tx.corporateDepartment.count({ where }),
        ]);
        return paginate(data, total, query);
      },
    );
  }

  async getById(
    actorUserId: string,
    corporateId: string,
    departmentId: string,
  ): Promise<CorporateDepartment> {
    return this.tenantContext.withTenantContext({ userId: actorUserId, corporateId }, (tx) =>
      this.requireDepartment(tx, corporateId, departmentId),
    );
  }

  async create(
    actorUserId: string,
    corporateId: string,
    dto: CreateDepartmentDto,
  ): Promise<CorporateDepartment> {
    const department = await this.withDepartmentQuota(corporateId, () =>
      this.tenantContext.withTenantContext({ userId: actorUserId, corporateId }, (tx) =>
        tx.corporateDepartment.create({
          data: {
            corporateId,
            code: dto.code,
            name: dto.name,
            description: dto.description,
            parentDepartmentId: dto.parentDepartmentId,
            managerId: dto.managerId,
          },
        }),
      ),
    );

    await this.audit.record({
      actorUserId,
      action: 'corporate.department.create',
      targetType: 'corporate_department',
      targetId: department.id,
      corporateId,
      metadata: { code: dto.code },
    });

    return department;
  }

  async update(
    actorUserId: string,
    corporateId: string,
    departmentId: string,
    dto: UpdateDepartmentDto,
  ): Promise<CorporateDepartment> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        await this.requireDepartment(tx, corporateId, departmentId);
        return tx.corporateDepartment.update({
          where: { id: departmentId },
          data: { ...dto },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'corporate.department.update',
      targetType: 'corporate_department',
      targetId: departmentId,
      corporateId,
      metadata: { fields: Object.keys(dto) },
    });

    return updated;
  }

  async deactivate(
    actorUserId: string,
    corporateId: string,
    departmentId: string,
  ): Promise<CorporateDepartment> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const department = await this.requireDepartment(tx, corporateId, departmentId);
        const activeEmployees = await tx.corporateEmployee.count({
          where: { departmentId, status: { not: 'terminated' }, deletedAt: null },
        });
        if (activeEmployees > 0) {
          throw new BadRequestException(
            'Cannot deactivate a department that still has active employees — transfer them first.',
          );
        }
        if (department.deletedAt) {
          throw new BadRequestException('This department is already deactivated.');
        }
        return tx.corporateDepartment.update({
          where: { id: departmentId },
          data: { deletedAt: new Date() },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'corporate.department.deactivate',
      targetType: 'corporate_department',
      targetId: departmentId,
      corporateId,
    });

    return updated;
  }

  /** Brief §9 example feature — `corporate_departments` quota, fail-open for no subscription, same pattern `MembershipService.withStaffSeat` established. */
  private async withDepartmentQuota<T>(corporateId: string, fn: () => Promise<T>): Promise<T> {
    const subscriber = { subscriberType: 'corporate' as const, subscriberId: corporateId };
    const subscription = await this.entitlements.resolveActiveSubscription(subscriber);
    if (!subscription) {
      return fn();
    }
    await this.entitlements.consumeQuota(subscriber, FEATURE_KEYS.CORPORATE_DEPARTMENTS);
    try {
      return await fn();
    } catch (err) {
      await this.entitlements.releaseQuota(subscriber, FEATURE_KEYS.CORPORATE_DEPARTMENTS);
      throw err;
    }
  }

  private async requireDepartment(
    tx: Prisma.TransactionClient,
    corporateId: string,
    departmentId: string,
  ): Promise<CorporateDepartment> {
    const department = await tx.corporateDepartment.findUnique({ where: { id: departmentId } });
    if (!department || department.corporateId !== corporateId) {
      throw new NotFoundException('Department not found.');
    }
    return department;
  }
}
