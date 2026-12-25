import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { COMMERCE_QUEUE, type CommerceJobData } from './commerce-queue.constants';

/**
 * Brief §6/§20 — the producer half for both commerce background jobs.
 * Deterministic `jobId` per order per kind, so rescheduling is always
 * "remove the old job, add the new one" (the same pattern Milestone 11's
 * `SubscriptionLifecycleTriggerService` already established, itself
 * copying `ExaminationSessionsService`'s timeout-rescheduling convention).
 * Important: a hyphen separator, never a colon — Milestone 11 discovered
 * BullMQ rejects any custom `jobId` containing `:` outright
 * (`Error: Custom Id cannot contain :`).
 */
@Injectable()
export class OrderExpirationTriggerService {
  constructor(
    @InjectQueue(COMMERCE_QUEUE)
    private readonly queue: Queue<CommerceJobData>,
  ) {}

  async scheduleExpiration(orderId: string, at: Date): Promise<void> {
    const jobId = `order_expire-${orderId}`;
    await this.queue.remove(jobId).catch(() => undefined);
    await this.queue.add(
      'commerce',
      { kind: 'order_expire', orderId },
      { jobId, delay: Math.max(0, at.getTime() - Date.now()) },
    );
  }

  async cancelExpiration(orderId: string): Promise<void> {
    await this.queue.remove(`order_expire-${orderId}`).catch(() => undefined);
  }

  /**
   * Brief §9.3/§20 — fulfillment is its own retryable job (not inline in
   * the payment-confirm request/webhook handler), so a transient failure
   * is retried by BullMQ's own backoff, never silently dropped. The
   * `jobId` is deterministic per order (no timestamp suffix): BullMQ's own
   * `add` is a safe no-op against an already-waiting/active job with the
   * same id, which is exactly the "duplicate-job protection" brief §20
   * asks for if a retried webhook schedules fulfillment twice for the same
   * order before the first run finishes.
   */
  async scheduleFulfillment(orderId: string): Promise<void> {
    await this.queue.add(
      'commerce',
      { kind: 'order_fulfill', orderId },
      { jobId: `order_fulfill-${orderId}` },
    );
  }
}
