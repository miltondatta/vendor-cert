import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { WebhookProcessingStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { PaymentProviderRegistry } from './payment-provider.registry';
import { PaymentsService } from './payments.service';

/**
 * Brief §8 — the auditable webhook-event record and the idempotency
 * boundary. Every inbound call is written to `webhook_events` *before* any
 * side effect runs, inside the same insert that enforces the partial
 * unique index on `(provider, provider_event_id)`
 * (migration `20261225112146`) — a duplicate delivery of the same gateway
 * event hits that constraint and is reported as already-processed,
 * never re-running `PaymentsService.confirmFromVerifiedEvent` a second
 * time. An invalid signature is rejected (and still recorded, with
 * `signatureVerified=false`) before the payload is trusted for anything.
 */
@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly providers: PaymentProviderRegistry,
    private readonly payments: PaymentsService,
  ) {}

  async process(
    providerName: string,
    headers: Record<string, string | string[] | undefined>,
    rawBody: Buffer | string,
  ) {
    const provider = this.providers.get(providerName);

    let verified;
    try {
      verified = provider.verifyWebhook({ headers, rawBody });
    } catch (error) {
      await this.admin.webhookEvent.create({
        data: {
          provider: providerName,
          providerEventId: `invalid_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          eventType: 'unknown',
          signatureVerified: false,
          processingStatus: WebhookProcessingStatus.ignored,
          errorMessage: (error as Error).message,
          payloadSanitized: {},
        },
      });
      throw new BadRequestException('Webhook signature verification failed.');
    }

    const relatedTransaction = verified.providerTransactionId
      ? await this.admin.paymentTransaction.findUnique({
          where: { providerTransactionId: verified.providerTransactionId },
        })
      : null;

    let eventRow;
    try {
      eventRow = await this.admin.webhookEvent.create({
        data: {
          provider: providerName,
          providerEventId: verified.providerEventId,
          eventType: verified.eventType,
          signatureVerified: true,
          processingStatus: WebhookProcessingStatus.received,
          payloadSanitized: verified.sanitizedPayload as object,
          paymentTransactionId: relatedTransaction?.id,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        this.logger.log(
          `Duplicate webhook event ${providerName}/${verified.providerEventId} — already processed, ignoring.`,
        );
        return;
      }
      throw error;
    }

    try {
      await this.payments.confirmFromVerifiedEvent(verified);
      await this.admin.webhookEvent.update({
        where: { id: eventRow.id },
        data: {
          processingStatus: WebhookProcessingStatus.processed,
          processingResult: verified.outcome,
        },
      });
    } catch (error) {
      await this.admin.webhookEvent.update({
        where: { id: eventRow.id },
        data: {
          processingStatus: WebhookProcessingStatus.failed,
          errorMessage: (error as Error).message,
        },
      });
      throw error;
    }
  }
}
