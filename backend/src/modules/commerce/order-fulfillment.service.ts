import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { OrderLineFulfillmentStatus, OrderStatus, ProductType } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { EnrollmentsService } from '../candidates/enrollments.service';
import { CorporateEntitlementAllocationService } from '../corporate/corporate-entitlement-allocation.service';
import { EntitlementsService } from '../subscriptions/entitlements.service';
import { SubscriptionsAdminService } from '../subscriptions/subscriptions-admin.service';
import { CommissionService } from '../finance/commission.service';

/**
 * Brief §9/§10 — the one place a verified payment turns into real access.
 * Never duplicates M11's subscription lifecycle logic and never writes to
 * entitlement tables directly (brief §9: "do not duplicate subscription
 * lifecycle logic inside commerce... do not directly modify entitlement
 * tables from the payment module when a subscription service operation is
 * available") — every subscription-type line calls straight into
 * `SubscriptionsAdminService`, the same service Platform Administration
 * itself uses. Idempotent per line (`fulfillmentStatus` is checked first
 * and skipped if already `fulfilled`), so a retried fulfillment job (brief
 * §9.7 "failed fulfillment can be retried safely") never double-fulfills.
 */
@Injectable()
export class OrderFulfillmentService {
  private readonly logger = new Logger(OrderFulfillmentService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
    private readonly subscriptionsAdmin: SubscriptionsAdminService,
    private readonly enrollments: EnrollmentsService,
    private readonly commission: CommissionService,
    private readonly corporateAllocations: CorporateEntitlementAllocationService,
  ) {}

  async fulfillOrder(orderId: string): Promise<void> {
    const order = await this.admin.order.findUnique({
      where: { id: orderId },
      include: { lines: true },
    });
    if (!order || order.status !== OrderStatus.paid) {
      this.logger.warn(`fulfillOrder called for order ${orderId} not in status "paid" — skipping.`);
      return;
    }

    for (const line of order.lines) {
      if (line.fulfillmentStatus === OrderLineFulfillmentStatus.fulfilled) {
        continue;
      }
      try {
        const reference = await this.fulfillLine(order, line);
        await this.admin.orderLine.update({
          where: { id: line.id },
          data: {
            fulfillmentStatus: OrderLineFulfillmentStatus.fulfilled,
            fulfilledAt: new Date(),
            fulfillmentReference: reference,
          },
        });
        if (line.sellerAcademyId) {
          await this.commission.calculateForLine(line.id);
        }
        await this.audit.record({
          actorUserId: order.placedById ?? undefined,
          action: 'order_line.fulfill',
          targetType: 'order_line',
          targetId: line.id,
          academyId: line.sellerAcademyId ?? undefined,
          metadata: { orderId, productType: line.productTypeSnapshot, reference },
        });
      } catch (error) {
        this.logger.error(
          `Fulfillment failed for order line ${line.id}: ${(error as Error).message}`,
        );
        await this.admin.orderLine.update({
          where: { id: line.id },
          data: { fulfillmentStatus: OrderLineFulfillmentStatus.failed },
        });
      }
    }
  }

  private async fulfillLine(
    order: { buyerType: string; buyerId: string; placedById: string | null },
    line: {
      id: string;
      productId: string;
      productTypeSnapshot: ProductType;
      configSnapshot: unknown;
      quantity: number;
    },
  ): Promise<string> {
    const config = (line.configSnapshot ?? {}) as Record<string, unknown>;

    switch (line.productTypeSnapshot) {
      case ProductType.subscription_plan: {
        if (order.buyerType !== 'academy' && order.buyerType !== 'corporate') {
          throw new Error(
            'A subscription_plan product can only be fulfilled for an academy or corporate buyer.',
          );
        }
        const subscriberType = order.buyerType as 'academy' | 'corporate';
        const subscriberId = order.buyerId;
        const actorUserId = order.placedById ?? subscriberId;
        const existing = await this.entitlements.resolveActiveSubscription({
          subscriberType,
          subscriberId,
        });
        if (existing) {
          const updated = await this.subscriptionsAdmin.changePlan(actorUserId, existing.id, {
            planId: config.subscriptionPlanId as string,
            planVersionId: config.subscriptionPlanVersionId as string,
          });
          return updated.id;
        }
        const created = await this.subscriptionsAdmin.create(actorUserId, {
          subscriberType,
          subscriberId,
          planId: config.subscriptionPlanId as string,
          planVersionId: config.subscriptionPlanVersionId as string,
        });
        const activated = await this.subscriptionsAdmin.activate(actorUserId, created.id);
        return activated.id;
      }

      case ProductType.examination_package:
      case ProductType.exam_attempt_credit: {
        const examinationId = config.examinationId as string | undefined;
        if (!examinationId) {
          throw new Error('Order line is missing its examinationId configuration snapshot.');
        }

        // Brief §9/§10 (Milestone 13) — a corporate buyer has no specific
        // employee/candidate known at purchase time, so the purchase
        // credits a `CorporateEntitlementAllocation` pool instead of
        // enrolling anyone directly; an HR/Training Manager later
        // allocates individual credits to specific employees
        // (`EmployeeAssignmentsService`, the actual `enroll()` call site
        // for that path).
        if (order.buyerType === 'corporate') {
          const product = await this.admin.product.findUnique({ where: { id: line.productId } });
          const totalQuantity = line.quantity * (product?.attemptCredits ?? 1);
          const allocation = await this.admin.$transaction((tx) =>
            this.corporateAllocations.allocateFromOrder(tx, {
              corporateId: order.buyerId,
              examinationId,
              sourceOrderLineId: line.id,
              totalQuantity,
            }),
          );
          return allocation.id;
        }

        if (order.buyerType !== 'candidate') {
          throw new Error(
            `A ${line.productTypeSnapshot} product can only be fulfilled for a candidate or corporate buyer.`,
          );
        }
        try {
          const enrollment = await this.enrollments.enroll(
            order.buyerId,
            examinationId,
            'purchase',
          );
          return enrollment.id;
        } catch (error) {
          if (error instanceof ConflictException) {
            // Already enrolled (e.g. a retried fulfillment job) — treat as
            // already fulfilled, never a failure.
            return 'already_enrolled';
          }
          throw error;
        }
      }

      case ProductType.certification_prep_package:
      case ProductType.digital_service:
      default:
        // Brief §10's own permissive language ("where the underlying
        // examination and entitlement models permit it") — no existing
        // system model grants automated access for these two types yet.
        // The purchase is still recorded as fulfilled (the financial
        // record is complete and auditable); automated downstream access
        // is a documented, deliberate deferral, not a silent gap — see
        // MILESTONE_12_REPORT.md §7.
        return 'recorded_no_automated_grant';
    }
  }
}
