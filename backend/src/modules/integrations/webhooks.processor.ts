import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { SsrfBlockedError } from '../../common/security/ssrf-guard';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { deliverWebhook } from './webhook-http-client';
import {
  MAX_WEBHOOK_ATTEMPTS,
  WEBHOOKS_QUEUE,
  type WebhookDeliverJobData,
} from './webhooks.constants';

/**
 * Milestone 15 Part C — delivers one `WebhookDelivery`. A 2xx response
 * marks it `delivered`; anything else (non-2xx response, network error,
 * timeout, or the SSRF guard itself rejecting the URL) is a failure. The
 * SSRF guard's rejection is terminal immediately (the URL will never
 * become safe by retrying); every other failure is retried through
 * BullMQ's own backoff by rethrowing, up to the subscription-wide
 * `MAX_WEBHOOK_ATTEMPTS` — the same rethrow-unless-last-attempt shape
 * `NotificationsProcessor` already established.
 */
@Processor(WEBHOOKS_QUEUE)
export class WebhooksProcessor extends WorkerHost {
  private readonly logger = new Logger(WebhooksProcessor.name);

  constructor(private readonly admin: AdminPrismaService) {
    super();
  }

  async process(job: Job<WebhookDeliverJobData>): Promise<void> {
    const delivery = await this.admin.webhookDelivery.findUnique({
      where: { id: job.data.deliveryId },
      include: { subscription: true },
    });
    if (!delivery) return;

    const attempts = delivery.attempts + 1;
    await this.admin.webhookDelivery.update({
      where: { id: delivery.id },
      data: { attempts },
    });

    try {
      const result = await deliverWebhook({
        url: delivery.subscription.url,
        eventId: delivery.id,
        eventType: delivery.eventType,
        payload: delivery.payload,
        secret: delivery.subscription.secret,
      });

      if (result.status >= 200 && result.status < 300) {
        await this.admin.webhookDelivery.update({
          where: { id: delivery.id },
          data: { status: 'delivered', responseStatus: result.status, deliveredAt: new Date() },
        });
        return;
      }

      const error = `Non-2xx response: ${result.status} ${result.bodySnippet}`;
      await this.failOrRetry(delivery.id, attempts, result.status, error, job, false);
    } catch (error) {
      if (error instanceof SsrfBlockedError) {
        // The URL itself is the problem — no number of retries makes it
        // safe, so this is terminal on the very first attempt.
        await this.failOrRetry(delivery.id, attempts, null, error.message, job, true);
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      await this.failOrRetry(delivery.id, attempts, null, message, job, false);
    }
  }

  private async failOrRetry(
    deliveryId: string,
    attempts: number,
    responseStatus: number | null,
    error: string,
    job: Job<WebhookDeliverJobData>,
    forceTerminal: boolean,
  ): Promise<void> {
    const maxAttempts = job.opts.attempts ?? MAX_WEBHOOK_ATTEMPTS;
    const isLastAttempt = forceTerminal || attempts >= maxAttempts;

    await this.admin.webhookDelivery.update({
      where: { id: deliveryId },
      data: {
        status: isLastAttempt ? 'abandoned' : 'failed',
        lastError: error,
        responseStatus: responseStatus ?? undefined,
      },
    });

    if (!isLastAttempt) {
      this.logger.warn(`Webhook delivery ${deliveryId} failed (attempt ${attempts}): ${error}`);
      throw new Error(error);
    }
    this.logger.error(
      `Webhook delivery ${deliveryId} abandoned after ${attempts} attempts: ${error}`,
    );
  }
}
