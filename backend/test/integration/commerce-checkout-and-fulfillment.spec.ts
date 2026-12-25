import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import type { EnrollmentsService } from '../../src/modules/candidates/enrollments.service';
import type { CorporateEntitlementAllocationService } from '../../src/modules/corporate/corporate-entitlement-allocation.service';
import { PaymentProviderRegistry } from '../../src/modules/commerce/payment-provider.registry';
import { ManualPaymentProvider } from '../../src/modules/commerce/payment-providers/manual-payment.provider';
import { MockPaymentProvider } from '../../src/modules/commerce/payment-providers/mock-payment.provider';
import { OrderExpirationTriggerService } from '../../src/modules/commerce/order-expiration-trigger.service';
import { OrderFulfillmentService } from '../../src/modules/commerce/order-fulfillment.service';
import { OrdersService } from '../../src/modules/commerce/orders.service';
import { PaymentsService } from '../../src/modules/commerce/payments.service';
import { CommissionRulesService } from '../../src/modules/finance/commission-rules.service';
import { CommissionService } from '../../src/modules/finance/commission.service';
import { InvoicesService } from '../../src/modules/finance/invoices.service';
import { LedgerService } from '../../src/modules/finance/ledger.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { EntitlementsService } from '../../src/modules/subscriptions/entitlements.service';
import { SubscriptionLifecycleTriggerService } from '../../src/modules/subscriptions/subscription-lifecycle-trigger.service';
import { SubscriptionsAdminService } from '../../src/modules/subscriptions/subscriptions-admin.service';

const canRun = Boolean(process.env.APP_ADMIN_DATABASE_URL && process.env.DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

function noopExpirationTrigger(): OrderExpirationTriggerService {
  return {
    scheduleExpiration: async () => undefined,
    cancelExpiration: async () => undefined,
    scheduleFulfillment: async () => undefined,
  } as unknown as OrderExpirationTriggerService;
}

function noopLifecycleTrigger(): SubscriptionLifecycleTriggerService {
  return {
    scheduleTrialEnd: async () => undefined,
    scheduleRenewal: async () => undefined,
    scheduleGracePeriodEnd: async () => undefined,
    scheduleOverrideExpiry: async () => undefined,
    cancelOverrideExpiry: async () => undefined,
    cancelAllForSubscription: async () => undefined,
  } as unknown as SubscriptionLifecycleTriggerService;
}

/** `fulfillLine`'s subscription_plan branch never reaches `EnrollmentsService` — this fixture only needs to satisfy the constructor's type. */
function unusedEnrollmentsService(): EnrollmentsService {
  return {
    enroll: async () => {
      throw new Error('should not be called for a subscription_plan line');
    },
  } as unknown as EnrollmentsService;
}

/** Same reasoning as `unusedEnrollmentsService` — this test only exercises the subscription_plan branch, never the Milestone 13 corporate exam-credit branch. */
function unusedCorporateAllocations(): CorporateEntitlementAllocationService {
  return {
    allocateFromOrder: async () => {
      throw new Error('should not be called for a subscription_plan line');
    },
  } as unknown as CorporateEntitlementAllocationService;
}

/**
 * Milestone 12 §6/§7/§9 — the full checkout → payment → fulfillment chain
 * against a real database, for an Academy purchasing a `subscription_plan`
 * product: server-side price snapshotting from the plan's own current
 * version (never a client-submitted amount), the "manual" provider's
 * zero-action synchronous confirmation path, and fulfillment calling
 * straight into M11's real `SubscriptionsAdminService` (brief §9 "do not
 * duplicate subscription lifecycle logic inside commerce").
 */
describe.skipIf(!canRun)(
  'Commerce checkout, payment and subscription fulfillment (integration — requires a live database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const raw = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const audit = new AuditService(admin);
    const expirationTrigger = noopExpirationTrigger();
    const invoices = new InvoicesService(admin, audit);
    const registry = new PaymentProviderRegistry(
      new ManualPaymentProvider(),
      new MockPaymentProvider(),
    );
    const orders = new OrdersService(admin, audit, expirationTrigger);
    const payments = new PaymentsService(admin, audit, registry, expirationTrigger, invoices);
    const entitlements = new EntitlementsService(admin);
    const subscriptionsAdmin = new SubscriptionsAdminService(admin, audit, noopLifecycleTrigger());
    const ledger = new LedgerService(admin);
    const commissionRules = new CommissionRulesService(admin, audit);
    const commission = new CommissionService(admin, audit, commissionRules, ledger);
    const fulfillment = new OrderFulfillmentService(
      admin,
      audit,
      entitlements,
      subscriptionsAdmin,
      unusedEnrollmentsService(),
      commission,
      unusedCorporateAllocations(),
    );

    const prefix = 'checkout-it';
    let academyId: string;
    let actorUserId: string;
    let planId: string;
    let planVersionId: string;
    let productId: string;

    async function cleanup() {
      await raw.$executeRawUnsafe(
        `DELETE FROM subscription_history WHERE subscription_id IN (SELECT id FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM subscription_periods WHERE subscription_id IN (SELECT id FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      // The generated order number has no `prefix` in it (`OrdersService`
      // mints its own `ORD-...` number), so the order ids are resolved
      // once, up front, through the order_line → product → code chain —
      // captured into a literal list before anything is deleted, since
      // deleting `order_lines` would otherwise make that chain
      // unresolvable for the final `orders` delete.
      const orderRows = await raw.$queryRawUnsafe<{ order_id: string }[]>(
        `SELECT DISTINCT order_id FROM order_lines WHERE product_id IN (SELECT id FROM products WHERE code LIKE '${prefix}-%')`,
      );
      const orderIds = orderRows.map((r) => r.order_id);
      const orderIdList = orderIds.length
        ? orderIds.map((id) => `'${id}'`).join(',')
        : "'__none__'";
      await raw.$executeRawUnsafe(
        `DELETE FROM payment_allocations WHERE order_line_id IN (SELECT id FROM order_lines WHERE order_id IN (${orderIdList}))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM payment_transactions WHERE order_id IN (${orderIdList})`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM invoices WHERE order_id IN (${orderIdList})`);
      await raw.$executeRawUnsafe(`DELETE FROM order_lines WHERE order_id IN (${orderIdList})`);
      await raw.$executeRawUnsafe(`DELETE FROM orders WHERE id IN (${orderIdList})`);
      await raw.$executeRawUnsafe(`DELETE FROM products WHERE code LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(
        `DELETE FROM plan_feature_entitlements WHERE plan_version_id IN (SELECT id FROM subscription_plan_versions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM subscription_plan_versions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM subscription_plans WHERE code LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}%'`);
    }

    beforeAll(async () => {
      await admin.$connect();
      await raw.$connect();
      await cleanup();

      const academy = await raw.academy.create({ data: { name: `${prefix}-academy` } });
      academyId = academy.id;
      const actor = await raw.user.create({
        data: { email: `${prefix}-actor@example.com`, status: 'active' },
      });
      actorUserId = actor.id;

      const plan = await raw.subscriptionPlan.create({
        data: { code: `${prefix}-plan`, name: 'Checkout Test Plan', audience: 'academy' },
      });
      planId = plan.id;
      const planVersion = await raw.subscriptionPlanVersion.create({
        data: {
          planId: plan.id,
          versionNumber: 1,
          billingInterval: 'monthly',
          status: 'active',
          isCurrent: true,
          priceAmount: 199,
          priceCurrency: 'USD',
        },
      });
      planVersionId = planVersion.id;

      const product = await raw.product.create({
        data: {
          code: `${prefix}-prod`,
          name: 'Academy plan product',
          productType: 'subscription_plan',
          sellerType: 'platform',
          allowedBuyerTypes: ['academy'],
          subscriptionPlanId: planId,
          priceCurrency: 'USD',
          status: 'active',
          createdById: actorUserId,
        },
      });
      productId = product.id;
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await raw.$disconnect();
    });

    it("checkout snapshots the plan version's own price onto the order line, never a client-submitted amount", async () => {
      const order = await orders.createOrder(
        actorUserId,
        { buyerType: 'academy', buyerId: academyId },
        { lines: [{ productId }] },
      );
      const orderLine = order.lines[0]!;
      expect(order.totalAmount.toString()).toBe('199');
      expect(orderLine.unitPriceAmount.toString()).toBe('199');
      expect(
        (orderLine.configSnapshot as { subscriptionPlanVersionId: string })
          .subscriptionPlanVersionId,
      ).toBe(planVersionId);

      const { transaction } = await payments.createPaymentAttempt(actorUserId, order.id, 'manual');
      expect(transaction.status).toBe('requires_action');

      const confirmed = await payments.confirmManualPayment(actorUserId, transaction.id);
      expect(confirmed.status).toBe('successful');

      const paidOrder = await admin.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(paidOrder.status).toBe('paid');

      await fulfillment.fulfillOrder(order.id);

      const line = await admin.orderLine.findUniqueOrThrow({ where: { id: orderLine.id } });
      expect(line.fulfillmentStatus).toBe('fulfilled');

      const subscription = await admin.subscription.findFirstOrThrow({
        where: { subscriberType: 'academy', subscriberId: academyId },
      });
      expect(subscription.status).toBe('active');
      expect(subscription.planId).toBe(planId);

      // Platform-owned product: no commission, since there is no seller academy to pay out.
      const commissionRow = await admin.commission.findUnique({ where: { orderLineId: line.id } });
      expect(commissionRow).toBeNull();
    });

    it('a retried fulfillment job is a safe no-op: the subscription is not duplicated', async () => {
      const order = await admin.order.findFirstOrThrow({
        where: { buyerType: 'academy', buyerId: academyId, status: 'paid' },
      });
      await fulfillment.fulfillOrder(order.id);

      const subscriptions = await admin.subscription.findMany({
        where: { subscriberType: 'academy', subscriberId: academyId },
      });
      expect(subscriptions).toHaveLength(1);
    });
  },
);
