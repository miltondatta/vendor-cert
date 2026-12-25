import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import {
  SUBSCRIPTION_LIFECYCLE_QUEUE,
  type SubscriptionLifecycleJobData,
} from './subscription-lifecycle.constants';
import { SubscriptionsAdminService } from './subscriptions-admin.service';

/**
 * Brief §14 — the worker-only consumer half of the three time-driven
 * lifecycle transitions (trial expiry, renewal-date-reached, grace-period
 * expiry) and the one usage-adjacent cleanup job (override expiry). Each
 * handler is idempotent by construction (re-reads current state before
 * acting — see `SubscriptionsAdminService.handle*`), so a job that fires
 * twice (BullMQ redelivery after a worker crash) or late (worker was down
 * when it should have fired) is always safe.
 */
@Processor(SUBSCRIPTION_LIFECYCLE_QUEUE)
export class SubscriptionLifecycleProcessor extends WorkerHost {
  private readonly logger = new Logger(SubscriptionLifecycleProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly subscriptionsAdmin: SubscriptionsAdminService,
  ) {
    super();
  }

  async process(job: Job<SubscriptionLifecycleJobData>): Promise<void> {
    const { kind } = job.data;
    switch (kind) {
      case 'trial_end':
        await this.subscriptionsAdmin.handleTrialEnd(job.data.subscriptionId as string);
        return;
      case 'renewal':
        await this.subscriptionsAdmin.handleRenewalDue(job.data.subscriptionId as string);
        return;
      case 'grace_period_end':
        await this.subscriptionsAdmin.handleGracePeriodEnd(job.data.subscriptionId as string);
        return;
      case 'override_expire':
        await this.handleOverrideExpire(job.data.overrideId as string);
        return;
      default:
        this.logger.warn(`Unknown subscription-lifecycle job kind: ${String(kind)}`);
    }
  }

  /** Brief §11 "Expired overrides must stop applying" — sets `revokedAt` so `EntitlementsService` stops resolving it even without re-checking `endsAt` on every read. */
  private async handleOverrideExpire(overrideId: string): Promise<void> {
    const override = await this.admin.subscriberEntitlementOverride.findUnique({
      where: { id: overrideId },
    });
    if (!override || override.revokedAt) {
      return;
    }
    await this.admin.subscriberEntitlementOverride.update({
      where: { id: overrideId },
      data: { revokedAt: new Date() },
    });
  }
}
