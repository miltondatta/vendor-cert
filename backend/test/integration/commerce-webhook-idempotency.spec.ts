import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PaymentProviderRegistry } from '../../src/modules/commerce/payment-provider.registry';
import { ManualPaymentProvider } from '../../src/modules/commerce/payment-providers/manual-payment.provider';
import { MockPaymentProvider } from '../../src/modules/commerce/payment-providers/mock-payment.provider';
import { PaymentsService } from '../../src/modules/commerce/payments.service';
import { OrderExpirationTriggerService } from '../../src/modules/commerce/order-expiration-trigger.service';
import { WebhooksService } from '../../src/modules/commerce/webhooks.service';
import { InvoicesService } from '../../src/modules/finance/invoices.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';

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

/**
 * Milestone 12 §7/§8 — the mock gateway's signature verification and the
 * webhook idempotency boundary against a real database. "Never activate
 * [a payment] because the browser redirects to a success URL" is proven
 * the other way around here: the only path that ever marks a payment
 * `successful` is `WebhooksService.process` → a *signature-verified*
 * event, never a bare status string. Duplicate delivery of the exact same
 * provider event id must not re-run fulfillment/invoice generation a
 * second time; an invalid signature must be rejected and recorded, never
 * trusted.
 */
describe.skipIf(!canRun)(
  'Webhook signature verification and idempotency (integration — requires a live database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const raw = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const audit = new AuditService(admin);
    const invoices = new InvoicesService(admin, audit);
    const registry = new PaymentProviderRegistry(
      new ManualPaymentProvider(),
      new MockPaymentProvider(),
    );
    const mockProvider = new MockPaymentProvider();
    const payments = new PaymentsService(admin, audit, registry, noopExpirationTrigger(), invoices);
    const webhooks = new WebhooksService(admin, registry, payments);

    const prefix = 'wh-it';
    let orderId: string;
    let transactionId: string;
    let providerTransactionId: string;

    async function cleanup() {
      await raw.$executeRawUnsafe(
        `DELETE FROM webhook_events WHERE provider_event_id LIKE '${prefix}-%'`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM payment_allocations WHERE payment_transaction_id IN (SELECT id FROM payment_transactions WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM payment_transactions WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM invoices WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM orders WHERE order_number LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}%'`);
    }

    beforeAll(async () => {
      await admin.$connect();
      await raw.$connect();
      await cleanup();

      const buyer = await raw.user.create({
        data: { email: `${prefix}-buyer@example.com`, status: 'active' },
      });

      const order = await raw.order.create({
        data: {
          orderNumber: `${prefix}-order-1`,
          buyerType: 'candidate',
          buyerId: buyer.id,
          currency: 'USD',
          subtotalAmount: 75,
          totalAmount: 75,
          status: 'payment_processing',
        },
      });
      orderId = order.id;

      providerTransactionId = `mock_${prefix}-idem-1`;
      const transaction = await raw.paymentTransaction.create({
        data: {
          orderId,
          provider: 'mock',
          providerTransactionId,
          idempotencyKey: `${prefix}-idem-1`,
          amount: 75,
          currency: 'USD',
          status: 'requires_action',
        },
      });
      transactionId = transaction.id;
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await raw.$disconnect();
    });

    it('rejects a webhook with an invalid signature, and records it as unverified', async () => {
      const { rawBody } = mockProvider.signPayload({
        eventId: `${prefix}-evt-bad-sig`,
        type: 'payment.succeeded',
        providerTransactionId,
      });

      await expect(
        webhooks.process('mock', { 'x-mock-signature': 'not-the-real-signature' }, rawBody),
      ).rejects.toThrow();

      const transaction = await admin.paymentTransaction.findUniqueOrThrow({
        where: { id: transactionId },
      });
      expect(transaction.status).toBe('requires_action');

      // The unverified payload's own claimed eventId is never trusted as a
      // dedup key (it could be forged) — `WebhooksService` records a
      // synthetic id for a rejected signature instead, so look the row up
      // by provider/outcome rather than by the payload's own claim.
      const event = await admin.webhookEvent.findFirst({
        where: { provider: 'mock', signatureVerified: false },
        orderBy: { receivedAt: 'desc' },
      });
      expect(event?.signatureVerified).toBe(false);
      expect(event?.processingStatus).toBe('ignored');
    });

    it('a correctly signed webhook marks the payment successful exactly once, even when delivered twice', async () => {
      const { rawBody, signature } = mockProvider.signPayload({
        eventId: `${prefix}-evt-success-1`,
        type: 'payment.succeeded',
        providerTransactionId,
      });
      const headers = { 'x-mock-signature': signature };

      await webhooks.process('mock', headers, rawBody);

      const afterFirst = await admin.paymentTransaction.findUniqueOrThrow({
        where: { id: transactionId },
      });
      expect(afterFirst.status).toBe('successful');
      const order = await admin.order.findUniqueOrThrow({ where: { id: orderId } });
      expect(order.status).toBe('paid');

      // Replay the identical event (the gateway redelivering, or a network
      // retry) — must not throw, must not re-run confirmation, and must
      // leave exactly one webhook_events row for this provider event id.
      await webhooks.process('mock', headers, rawBody);

      const eventCount = await admin.webhookEvent.count({
        where: { providerEventId: `${prefix}-evt-success-1` },
      });
      expect(eventCount).toBe(1);

      const stillSuccessful = await admin.paymentTransaction.findUniqueOrThrow({
        where: { id: transactionId },
      });
      expect(stillSuccessful.status).toBe('successful');
      expect(stillSuccessful.confirmedAt?.getTime()).toBe(afterFirst.confirmedAt?.getTime());
    });

    it('generated exactly one invoice for the order despite the duplicate delivery', async () => {
      const invoiceCount = await admin.invoice.count({ where: { orderId } });
      expect(invoiceCount).toBe(1);
    });

    it('an out-of-order "failed" event arriving after "successful" cannot flip an already-successful payment back', async () => {
      const { rawBody, signature } = mockProvider.signPayload({
        eventId: `${prefix}-evt-late-failure`,
        type: 'payment.failed',
        providerTransactionId,
      });

      await webhooks.process('mock', { 'x-mock-signature': signature }, rawBody);

      const transaction = await admin.paymentTransaction.findUniqueOrThrow({
        where: { id: transactionId },
      });
      expect(transaction.status).toBe('successful');
      const order = await admin.order.findUniqueOrThrow({ where: { id: orderId } });
      expect(order.status).toBe('paid');
    });
  },
);
