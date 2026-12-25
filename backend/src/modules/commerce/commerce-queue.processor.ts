import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { COMMERCE_QUEUE, type CommerceJobData } from './commerce-queue.constants';
import { OrderFulfillmentService } from './order-fulfillment.service';
import { OrdersService } from './orders.service';

/**
 * Brief §20 — the worker-only consumer half of both commerce background
 * jobs. Both handlers are idempotent by construction (re-check current
 * state before acting — `OrdersService.expireIfDue`,
 * `OrderFulfillmentService.fulfillOrder`'s own per-line
 * `fulfillmentStatus` check), so a redelivered or late job is always safe,
 * the same pattern `SubscriptionLifecycleProcessor` already established.
 */
@Processor(COMMERCE_QUEUE)
export class CommerceQueueProcessor extends WorkerHost {
  private readonly logger = new Logger(CommerceQueueProcessor.name);

  constructor(
    private readonly orders: OrdersService,
    private readonly fulfillment: OrderFulfillmentService,
  ) {
    super();
  }

  async process(job: Job<CommerceJobData>): Promise<void> {
    this.logger.log(`Processing commerce job "${job.data.kind}" for order ${job.data.orderId}`);
    switch (job.data.kind) {
      case 'order_expire':
        await this.orders.expireIfDue(job.data.orderId);
        return;
      case 'order_fulfill':
        await this.fulfillment.fulfillOrder(job.data.orderId);
        return;
      default:
        this.logger.warn(`Unknown commerce job kind: ${(job.data as CommerceJobData).kind}`);
    }
  }
}
