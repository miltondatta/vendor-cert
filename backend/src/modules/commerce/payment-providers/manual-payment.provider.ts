import { Injectable } from '@nestjs/common';
import type {
  PaymentProvider,
  PaymentSession,
  PaymentStatusResult,
  RefundResult,
  VerifiedWebhookEvent,
} from '../payment-provider.interface';

/**
 * Brief §15 "do not initiate real money transfers unless a supported
 * payout provider is configured and explicitly authorized" and §7's own
 * "do not claim a live integration" — this is NOT a payment gateway. It
 * models a platform-admin-recorded offline/administrative payment (a free
 * subscription's zero-value order, brief §9 "Free Subscriptions"; or an
 * admin manually recording a bank-transfer/invoice payment that happened
 * outside this platform). `createSession` resolves immediately as
 * `'successful'` for a zero amount, or `'requires_action'` otherwise
 * (an admin must separately call `PaymentsService.confirmManualPayment`,
 * gated by `financial.manage`, to record that the off-platform payment
 * was actually received — never auto-confirmed).
 */
@Injectable()
export class ManualPaymentProvider implements PaymentProvider {
  readonly name = 'manual';

  async createSession(params: {
    paymentTransactionId: string;
    idempotencyKey: string;
    amount: string;
    currency: string;
  }): Promise<PaymentSession> {
    const isZero = Number(params.amount) === 0;
    return {
      providerTransactionId: `manual_${params.idempotencyKey}`,
      status: isZero ? 'successful' : 'requires_action',
      clientPayload: {
        note: isZero
          ? 'Zero-amount order, no payment required.'
          : 'Awaiting administrative confirmation of an off-platform payment.',
      },
    };
  }

  async getStatus(providerTransactionId: string): Promise<PaymentStatusResult> {
    return { status: 'pending', rawProviderStatus: `manual:${providerTransactionId}` };
  }

  async cancel(): Promise<void> {
    // No remote state to cancel for a manual transaction.
  }

  async initiateRefund(params: { providerTransactionId: string }): Promise<RefundResult> {
    return {
      providerRefundId: `manual_refund_${params.providerTransactionId}`,
      status: 'completed',
    };
  }

  async getRefundStatus(): Promise<{ status: 'processing' | 'completed' | 'failed' }> {
    return { status: 'completed' };
  }

  verifyWebhook(): VerifiedWebhookEvent {
    throw new Error(
      'The manual provider never sends webhooks — there is no remote gateway to call back.',
    );
  }
}
