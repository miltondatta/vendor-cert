import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type CorporateEntitlementAllocation } from '@prisma/client';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { AuditService } from '../audit/audit.service';

/**
 * Brief §10. A purchased exam-attempt credit pool for one Corporate
 * account + one examination, sourced from an M12 `OrderLine` (see
 * `OrderFulfillmentService`'s new corporate branch). Balance bookkeeping
 * uses the same atomic conditional-`UPDATE ... RETURNING` pattern
 * `OrdersService.redeemCoupon` already established for concurrency-safe
 * counters — never a read-then-write check. Every change is also written
 * to `CorporateEntitlementConsumption`, an append-only audit ledger
 * mirroring `LedgerEntry`'s own role.
 */
@Injectable()
export class CorporateEntitlementAllocationService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  /** Called only from `OrderFulfillmentService` — a corporate buyer's purchase creates or tops up a pool, never a direct admin-facing "grant credits" endpoint (not in brief's scope). */
  async allocateFromOrder(
    tx: Prisma.TransactionClient,
    params: {
      corporateId: string;
      examinationId: string;
      sourceOrderLineId: string;
      totalQuantity: number;
    },
  ): Promise<CorporateEntitlementAllocation> {
    return tx.corporateEntitlementAllocation.create({
      data: {
        corporateId: params.corporateId,
        examinationId: params.examinationId,
        sourceOrderLineId: params.sourceOrderLineId,
        totalQuantity: params.totalQuantity,
      },
    });
  }

  async list(actorUserId: string, corporateId: string, query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const where = { corporateId };
        const [data, total] = await Promise.all([
          tx.corporateEntitlementAllocation.findMany({
            where,
            skip,
            take,
            orderBy: { createdAt: 'desc' },
            include: { examination: { select: { id: true, name: true } } },
          }),
          tx.corporateEntitlementAllocation.count({ where }),
        ]);
        return paginate(
          data.map((a) => ({
            ...a,
            availableQuantity: a.totalQuantity - a.consumedQuantity - a.revokedQuantity,
          })),
          total,
          query,
        );
      },
    );
  }

  async getById(actorUserId: string, corporateId: string, allocationId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const allocation = await this.requireAllocation(tx, corporateId, allocationId);
        return {
          ...allocation,
          availableQuantity:
            allocation.totalQuantity - allocation.consumedQuantity - allocation.revokedQuantity,
        };
      },
    );
  }

  async history(actorUserId: string, corporateId: string, allocationId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        await this.requireAllocation(tx, corporateId, allocationId);
        return tx.corporateEntitlementConsumption.findMany({
          where: { allocationId },
          orderBy: { createdAt: 'desc' },
        });
      },
    );
  }

  /** One credit consumed when an employee is assigned an examination against this allocation — see `EmployeeAssignmentsService`. */
  async consume(
    tx: Prisma.TransactionClient,
    params: {
      allocationId: string;
      actorUserId: string;
      employeeId: string;
      assignmentId?: string;
      amount?: number;
    },
  ): Promise<void> {
    const amount = params.amount ?? 1;
    const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      UPDATE corporate_entitlement_allocations
      SET consumed_quantity = consumed_quantity + ${amount}, updated_at = now(),
          status = CASE WHEN consumed_quantity + ${amount} + revoked_quantity >= total_quantity THEN 'exhausted'::corporate_allocation_status ELSE status END
      WHERE id = ${params.allocationId} AND status = 'active'
        AND consumed_quantity + revoked_quantity + ${amount} <= total_quantity
      RETURNING id
    `);
    if (rows.length === 0) {
      throw new ConflictException('This entitlement allocation has no remaining credits.');
    }
    await tx.corporateEntitlementConsumption.create({
      data: {
        allocationId: params.allocationId,
        action: 'consume',
        amount,
        employeeId: params.employeeId,
        assignmentId: params.assignmentId,
        actorUserId: params.actorUserId,
      },
    });
  }

  /** Releases one credit back (e.g. a training assignment was cancelled before use). */
  async release(
    tx: Prisma.TransactionClient,
    params: {
      allocationId: string;
      actorUserId: string;
      employeeId?: string;
      assignmentId?: string;
      amount?: number;
    },
  ): Promise<void> {
    const amount = params.amount ?? 1;
    const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      UPDATE corporate_entitlement_allocations
      SET consumed_quantity = GREATEST(consumed_quantity - ${amount}, 0), updated_at = now(),
          status = CASE WHEN status = 'exhausted' THEN 'active'::corporate_allocation_status ELSE status END
      WHERE id = ${params.allocationId}
      RETURNING id
    `);
    if (rows.length === 0) {
      throw new NotFoundException('Entitlement allocation not found.');
    }
    await tx.corporateEntitlementConsumption.create({
      data: {
        allocationId: params.allocationId,
        action: 'release',
        amount,
        employeeId: params.employeeId,
        assignmentId: params.assignmentId,
        actorUserId: params.actorUserId,
      },
    });
  }

  /** Brief §10 "revoke unused entitlements" — an HR/Finance action reducing the usable pool without consuming it on behalf of an employee. */
  async revoke(
    actorUserId: string,
    corporateId: string,
    allocationId: string,
    amount: number,
    note?: string,
  ) {
    if (amount <= 0) throw new BadRequestException('amount must be positive.');

    await this.tenantContext.withTenantContext({ userId: actorUserId, corporateId }, async (tx) => {
      await this.requireAllocation(tx, corporateId, allocationId);
      const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
        UPDATE corporate_entitlement_allocations
        SET revoked_quantity = revoked_quantity + ${amount}, updated_at = now(),
            status = CASE WHEN consumed_quantity + revoked_quantity + ${amount} >= total_quantity THEN 'exhausted'::corporate_allocation_status ELSE status END
        WHERE id = ${allocationId} AND corporate_id = ${corporateId}
          AND consumed_quantity + revoked_quantity + ${amount} <= total_quantity
        RETURNING id
      `);
      if (rows.length === 0) {
        throw new ConflictException('Not enough unused credits remain to revoke that amount.');
      }
      await tx.corporateEntitlementConsumption.create({
        data: { allocationId, action: 'revoke', amount, actorUserId, note },
      });
    });

    await this.audit.record({
      actorUserId,
      action: 'corporate.entitlement.revoke',
      targetType: 'corporate_entitlement_allocation',
      targetId: allocationId,
      corporateId,
      metadata: { amount, note },
    });
  }

  private async requireAllocation(
    tx: Prisma.TransactionClient,
    corporateId: string,
    allocationId: string,
  ): Promise<CorporateEntitlementAllocation> {
    const allocation = await tx.corporateEntitlementAllocation.findUnique({
      where: { id: allocationId },
    });
    if (!allocation || allocation.corporateId !== corporateId) {
      throw new NotFoundException('Entitlement allocation not found.');
    }
    return allocation;
  }
}
