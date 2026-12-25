import { Module } from '@nestjs/common';
import { AcademyWebhookSubscriptionsController } from './academy-webhook-subscriptions.controller';
import { CorporateWebhookSubscriptionsController } from './corporate-webhook-subscriptions.controller';
import { PlatformWebhookSubscriptionsController } from './platform-webhook-subscriptions.controller';
import { WebhookSubscriptionsService } from './webhook-subscriptions.service';
import { WebhooksDispatchService } from './webhooks-dispatch.service';
import { QueueModule } from '../../queue/queue.module';

/**
 * Milestone 15 Part C — External Integrations (outbound webhooks). The
 * BullMQ queue itself is registered in `QueueModule`/`QueueWorkerModule`
 * (same split as every other queue in this codebase: the API process only
 * ever enqueues via `WebhooksDispatchService`; `WebhooksProcessor` runs
 * only in the worker process — see `queue-worker.module.ts`).
 */
@Module({
  imports: [QueueModule],
  controllers: [
    AcademyWebhookSubscriptionsController,
    CorporateWebhookSubscriptionsController,
    PlatformWebhookSubscriptionsController,
  ],
  providers: [WebhookSubscriptionsService, WebhooksDispatchService],
  exports: [WebhooksDispatchService],
})
export class IntegrationsModule {}
