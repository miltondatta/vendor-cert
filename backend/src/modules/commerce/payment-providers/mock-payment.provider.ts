import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  PaymentProvider,
  PaymentSession,
  PaymentStatusResult,
  RefundResult,
  VerifiedWebhookEvent,
} from '../payment-provider.interface';

/**
 * Brief §7/§8 — a deterministic, in-process sandbox provider so this
 * milestone's webhook-signature-verification, idempotency, and async
 * fulfillment plumbing can be exercised end to end against a real HTTP
 * request/response cycle, without a real gateway's credentials. This is
 * explicitly a **sandbox** provider, not a production integration — see
 * `MILESTONE_12_REPORT.md` §1 for why no real gateway could be integrated
 * (none is configured in `.env`), and never claim this provider's tests
 * as "real payment integration tests" (brief §26's own explicit
 * distinction between unit/integration/sandbox/production verification).
 *
 * The signing secret (`MOCK_PAYMENT_WEBHOOK_SECRET`) is a sandbox-only
 * value, never a real gateway credential — it exists purely so
 * `verifyWebhook` has a genuine signature check to perform, proving the
 * platform's own verification code path actually rejects a bad signature,
 * not just "trusts whatever arrives."
 */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';

  private readonly secret =
    process.env.MOCK_PAYMENT_WEBHOOK_SECRET ?? 'mock-sandbox-secret-not-for-production';

  async createSession(params: {
    paymentTransactionId: string;
    idempotencyKey: string;
    amount: string;
    currency: string;
  }): Promise<PaymentSession> {
    return {
      providerTransactionId: `mock_${params.idempotencyKey}`,
      status: 'requires_action',
      clientPayload: {
        redirectUrl: `https://mock-gateway.invalid/checkout/${params.idempotencyKey}`,
        amount: params.amount,
        currency: params.currency,
      },
    };
  }

  async getStatus(providerTransactionId: string): Promise<PaymentStatusResult> {
    return { status: 'pending', rawProviderStatus: `mock:${providerTransactionId}` };
  }

  async cancel(): Promise<void> {
    // Sandbox provider: nothing remote to cancel.
  }

  async initiateRefund(params: { providerTransactionId: string }): Promise<RefundResult> {
    return {
      providerRefundId: `mock_refund_${params.providerTransactionId}`,
      status: 'processing',
    };
  }

  async getRefundStatus(): Promise<{ status: 'processing' | 'completed' | 'failed' }> {
    return { status: 'completed' };
  }

  /** The sandbox-only counterpart to `verifyWebhook`, used by tests and `/commerce/mock-gateway/simulate` to build a signed payload exactly the way the (fictitious) gateway would. */
  signPayload(payload: Record<string, unknown>): { rawBody: string; signature: string } {
    const rawBody = JSON.stringify(payload);
    const signature = createHmac('sha256', this.secret).update(rawBody).digest('hex');
    return { rawBody, signature };
  }

  verifyWebhook(params: {
    headers: Record<string, string | string[] | undefined>;
    rawBody: Buffer | string;
  }): VerifiedWebhookEvent {
    const signatureHeader = params.headers['x-mock-signature'];
    const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
    const rawBody = params.rawBody.toString();
    const expected = createHmac('sha256', this.secret).update(rawBody).digest('hex');
    const provided = Buffer.from(signature ?? '', 'utf8');
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (provided.length !== expectedBuf.length || !timingSafeEqual(provided, expectedBuf)) {
      throw new Error('Invalid mock-gateway webhook signature.');
    }

    const payload = JSON.parse(rawBody) as {
      eventId: string;
      type: string;
      providerTransactionId?: string;
      [key: string]: unknown;
    };
    const outcome: VerifiedWebhookEvent['outcome'] =
      payload.type === 'payment.succeeded'
        ? 'payment_succeeded'
        : payload.type === 'payment.failed'
          ? 'payment_failed'
          : payload.type === 'refund.updated'
            ? 'refund_updated'
            : 'unknown';

    return {
      providerEventId: payload.eventId,
      eventType: payload.type,
      providerTransactionId: payload.providerTransactionId,
      outcome,
      sanitizedPayload: payload,
    };
  }
}
