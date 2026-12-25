import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  SUBSCRIPTION_LIFECYCLE_QUEUE,
  type SubscriptionLifecycleJobData,
} from './subscription-lifecycle.constants';

/**
 * Brief §8/§14 — the producer half. One delayed job per subscription per
 * upcoming transition, keyed by a deterministic `jobId` so rescheduling
 * (e.g. an administrative extension moving `nextRenewalAt` out) is always
 * "remove the old job, add the new one" — the same pattern
 * `ExaminationSessionsService`'s timeout scheduling already uses — never
 * two competing delayed jobs for the same subscription/transition.
 * BullMQ persists delayed jobs in Redis, so a worker restart recovers
 * them automatically (brief §14 "Worker restart recovery") without any
 * extra sweep logic; the processor itself is additionally idempotent
 * (re-checks the subscription's current status before transitioning), so
 * a job that somehow fires twice, or late, is always a safe no-op.
 */
@Injectable()
export class SubscriptionLifecycleTriggerService {
  private readonly logger = new Logger(SubscriptionLifecycleTriggerService.name);

  constructor(
    @InjectQueue(SUBSCRIPTION_LIFECYCLE_QUEUE)
    private readonly queue: Queue<SubscriptionLifecycleJobData>,
  ) {}

  async scheduleTrialEnd(subscriptionId: string, at: Date): Promise<void> {
    await this.reschedule('trial_end', subscriptionId, at);
  }

  async scheduleRenewal(subscriptionId: string, at: Date): Promise<void> {
    await this.reschedule('renewal', subscriptionId, at);
  }

  async scheduleGracePeriodEnd(subscriptionId: string, at: Date): Promise<void> {
    await this.reschedule('grace_period_end', subscriptionId, at);
  }

  async scheduleOverrideExpiry(overrideId: string, at: Date): Promise<void> {
    const jobId = `override_expire-${overrideId}`;
    await this.queue.remove(jobId).catch(() => undefined);
    const delay = Math.max(0, at.getTime() - Date.now());
    await this.queue.add(
      'override_expire',
      { kind: 'override_expire', overrideId },
      { jobId, delay },
    );
  }

  async cancelOverrideExpiry(overrideId: string): Promise<void> {
    await this.queue.remove(`override_expire-${overrideId}`).catch(() => undefined);
  }

  async cancelAllForSubscription(subscriptionId: string): Promise<void> {
    for (const kind of ['trial_end', 'renewal', 'grace_period_end'] as const) {
      await this.queue.remove(`${kind}-${subscriptionId}`).catch(() => undefined);
    }
  }

  private async reschedule(
    kind: 'trial_end' | 'renewal' | 'grace_period_end',
    subscriptionId: string,
    at: Date,
  ): Promise<void> {
    const jobId = `${kind}-${subscriptionId}`;
    await this.queue.remove(jobId).catch(() => undefined);
    const delay = Math.max(0, at.getTime() - Date.now());
    await this.queue.add(kind, { kind, subscriptionId }, { jobId, delay });
    this.logger.log(`Scheduled ${kind} for subscription ${subscriptionId} at ${at.toISOString()}`);
  }
}
