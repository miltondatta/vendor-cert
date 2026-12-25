import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Prisma } from '@prisma/client';
import type { Queue } from 'bullmq';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { WebhookJobName, WEBHOOKS_QUEUE, type WebhookDeliverJobData } from './webhooks.constants';

export interface DispatchWebhookParams {
  academyId?: string;
  corporateId?: string;
  eventType: string;
  payload: Record<string, unknown>;
}

/**
 * Milestone 15 Part C — the single entry point every module calls to
 * notify external subscribers of a real business event, mirroring
 * `NotificationsService.send()`'s role for internal notifications. Finds
 * every *active* subscription for the event's owner whose `eventTypes`
 * contains this exact event type, creates one `WebhookDelivery` row per
 * match (status `pending`), and enqueues one BullMQ job per delivery. A
 * platform-owned subscription is matched to every event regardless of
 * academyId/corporateId (it is the platform-wide catch-all scope).
 */
@Injectable()
export class WebhooksDispatchService {
  constructor(
    private readonly admin: AdminPrismaService,
    @InjectQueue(WEBHOOKS_QUEUE) private readonly queue: Queue<WebhookDeliverJobData>,
  ) {}

  async dispatch(params: DispatchWebhookParams): Promise<void> {
    const ownerFilters: Record<string, unknown>[] = [{ ownerType: 'platform' }];
    if (params.academyId) ownerFilters.push({ ownerType: 'academy', academyId: params.academyId });
    if (params.corporateId) {
      ownerFilters.push({ ownerType: 'corporate', corporateId: params.corporateId });
    }

    const subscriptions = await this.admin.webhookSubscription.findMany({
      where: {
        status: 'active',
        eventTypes: { has: params.eventType },
        OR: ownerFilters,
      },
    });

    for (const subscription of subscriptions) {
      const delivery = await this.admin.webhookDelivery.create({
        data: {
          subscriptionId: subscription.id,
          eventType: params.eventType,
          payload: params.payload as Prisma.InputJsonValue,
          status: 'pending',
        },
      });
      await this.queue.add(
        WebhookJobName.Deliver,
        { deliveryId: delivery.id },
        { jobId: delivery.id },
      );
    }
  }
}
