/**
 * Brief §7 — provider-agnostic payment abstraction. No real gateway
 * (Stripe, PayPal, Razorpay, ...) is configured anywhere in this project's
 * `.env` (checked directly — see MILESTONE_12_REPORT.md §1), and
 * `SECURITY_REQUIREMENTS.md` §12 only names Stripe's signature-header
 * convention as an illustrative example, never a binding provider choice.
 * Per brief §7 ("if no provider is configured, implement the provider
 * interface and integration framework without inventing credentials or
 * claiming a live integration"), this interface is the integration point a
 * real gateway adapter would implement later — `ManualPaymentProvider` and
 * `MockPaymentProvider` are the only two implementations shipped with this
 * milestone, and neither is a real gateway integration (see each file's
 * own header comment).
 */
export interface PaymentSession {
  providerTransactionId: string;
  status: 'pending' | 'requires_action' | 'successful' | 'failed';
  /** Non-secret, provider-specific detail a client needs to complete payment (e.g. a redirect URL, a client secret). Never a raw card number/CVV or a provider API key. */
  clientPayload?: Record<string, unknown>;
}

export interface PaymentStatusResult {
  status: 'pending' | 'requires_action' | 'successful' | 'failed' | 'cancelled';
  rawProviderStatus?: string;
}

export interface RefundResult {
  providerRefundId: string;
  status: 'processing' | 'completed' | 'failed';
}

export interface VerifiedWebhookEvent {
  providerEventId: string;
  eventType: string;
  providerTransactionId?: string;
  outcome: 'payment_succeeded' | 'payment_failed' | 'refund_updated' | 'unknown';
  sanitizedPayload: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly name: string;
  createSession(params: {
    paymentTransactionId: string;
    idempotencyKey: string;
    amount: string;
    currency: string;
  }): Promise<PaymentSession>;
  getStatus(providerTransactionId: string): Promise<PaymentStatusResult>;
  cancel(providerTransactionId: string): Promise<void>;
  initiateRefund(params: {
    providerTransactionId: string;
    amount: string;
    currency: string;
  }): Promise<RefundResult>;
  getRefundStatus(
    providerRefundId: string,
  ): Promise<{ status: 'processing' | 'completed' | 'failed' }>;
  /** Throws if the signature is invalid; never processes an unverified payload. */
  verifyWebhook(params: {
    headers: Record<string, string | string[] | undefined>;
    rawBody: Buffer | string;
  }): VerifiedWebhookEvent;
}
