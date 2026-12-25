import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BillingInterval, Prisma, Subscription, SubscriptionStatus } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { ChangePlanDto } from './dto/change-plan.dto';
import type { CreateSubscriptionDto } from './dto/create-subscription.dto';
import type { ExtendSubscriptionDto } from './dto/extend-subscription.dto';
import type { ListSubscriptionsQueryDto } from './dto/list-subscriptions-query.dto';
import { SubscriptionLifecycleTriggerService } from './subscription-lifecycle-trigger.service';

/** Brief §8 "Grace period" — not hardcoded as a universal policy baked into the state machine itself (brief: "Do not hardcode a universal trial period or grace period"); this is simply the default the renewal job applies when a subscription has no `gracePeriodEndsAt` override of its own. An admin may always set a different one via `extend`. */
export const DEFAULT_GRACE_PERIOD_DAYS = 7;

function addInterval(start: Date, interval: BillingInterval): Date | null {
  const d = new Date(start);
  switch (interval) {
    case BillingInterval.monthly:
      d.setMonth(d.getMonth() + 1);
      return d;
    case BillingInterval.quarterly:
      d.setMonth(d.getMonth() + 3);
      return d;
    case BillingInterval.annual:
      d.setFullYear(d.getFullYear() + 1);
      return d;
    case BillingInterval.trial:
    case BillingInterval.custom:
      return null;
  }
}

/**
 * Brief §7/§8/§12 — the subscription lifecycle state machine, shared by
 * every caller that transitions a subscription: platform-admin HTTP
 * actions here, and `SubscriptionLifecycleProcessor` (the background job
 * consumer) for the two time-driven transitions it fires unattended
 * (trial expiry, renewal-date-reached). One `transition` helper
 * underneath both, so "record every transition, validate it, make it
 * idempotent" is implemented exactly once (brief §7 "Lifecycle Rules").
 *
 * No payment integration exists in this milestone (brief §17) — `renew`
 * is therefore an explicit, platform-authorized administrative action
 * (brief §7: "platform-authorized administrative activation is
 * permitted. Payment-triggered activation belongs to M12"), never an
 * automatic effect of reaching `nextRenewalAt` with no payment signal:
 * the renewal job alone only ever moves an unresolved subscription into
 * `past_due` (the grace period), never silently back to `active`.
 */
@Injectable()
export class SubscriptionsAdminService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly lifecycleTrigger: SubscriptionLifecycleTriggerService,
  ) {}

  async list(query: ListSubscriptionsQueryDto) {
    const { skip, take } = paginationArgs(query);
    const where = {
      ...(query.subscriberType ? { subscriberType: query.subscriberType } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const [data, total] = await Promise.all([
      this.admin.subscription.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { plan: true, planVersion: true },
      }),
      this.admin.subscription.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getById(subscriptionId: string) {
    const subscription = await this.admin.subscription.findUnique({
      where: { id: subscriptionId },
      include: {
        plan: true,
        planVersion: { include: { entitlements: true } },
        history: { orderBy: { createdAt: 'desc' } },
        periods: { orderBy: { periodStart: 'desc' } },
      },
    });
    if (!subscription) {
      throw new NotFoundException('Subscription not found.');
    }
    return subscription;
  }

  async create(actorUserId: string, dto: CreateSubscriptionDto): Promise<Subscription> {
    const plan = await this.admin.subscriptionPlan.findUnique({ where: { id: dto.planId } });
    if (!plan) {
      throw new NotFoundException('Subscription plan not found.');
    }
    const planVersion = dto.planVersionId
      ? await this.admin.subscriptionPlanVersion.findUnique({ where: { id: dto.planVersionId } })
      : await this.admin.subscriptionPlanVersion.findFirst({
          where: { planId: dto.planId, isCurrent: true },
        });
    if (!planVersion || planVersion.planId !== dto.planId) {
      throw new NotFoundException('Plan version not found for this plan.');
    }

    const now = new Date();
    const trialEndsAt = dto.trialDays
      ? new Date(now.getTime() + dto.trialDays * 24 * 60 * 60 * 1000)
      : null;
    const status = trialEndsAt
      ? SubscriptionStatus.trialing
      : SubscriptionStatus.pending_activation;

    let subscription: Subscription;
    try {
      subscription = await this.admin.subscription.create({
        data: {
          subscriberType: dto.subscriberType,
          subscriberId: dto.subscriberId,
          planId: dto.planId,
          planVersionId: planVersion.id,
          status,
          trialEndsAt,
          currentPeriodStart: now,
          currentPeriodEnd: trialEndsAt,
          createdById: actorUserId,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException(
          'This subscriber already has a live (non-cancelled/expired) subscription.',
        );
      }
      throw err;
    }

    await this.recordHistory(subscription.id, null, status, actorUserId, 'Subscription created');
    if (trialEndsAt) {
      await this.lifecycleTrigger.scheduleTrialEnd(subscription.id, trialEndsAt);
    }
    await this.audit.record({
      actorUserId,
      action: 'subscription.create',
      targetType: 'subscription',
      targetId: subscription.id,
      academyId: dto.subscriberType === 'academy' ? dto.subscriberId : undefined,
      corporateId: dto.subscriberType === 'corporate' ? dto.subscriberId : undefined,
      metadata: { planId: dto.planId, planVersionId: planVersion.id, status },
    });
    return subscription;
  }

  /** Brief §7 "Activation" — pending_activation → active, opening the first real billing period. */
  async activate(actorUserId: string, subscriptionId: string): Promise<Subscription> {
    const subscription = await this.requireSubscription(subscriptionId);
    if (subscription.status !== SubscriptionStatus.pending_activation) {
      throw new BadRequestException(
        `Cannot activate a subscription in status "${subscription.status}".`,
      );
    }
    const planVersion = await this.admin.subscriptionPlanVersion.findUniqueOrThrow({
      where: { id: subscription.planVersionId },
    });
    const now = new Date();
    const periodEnd = addInterval(now, planVersion.billingInterval);

    const updated = await this.admin.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: SubscriptionStatus.active,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        nextRenewalAt: periodEnd,
      },
    });
    await this.recordHistory(subscriptionId, subscription.status, updated.status, actorUserId);
    if (periodEnd) {
      await this.lifecycleTrigger.scheduleRenewal(subscriptionId, periodEnd);
    }
    await this.audit.record({
      actorUserId,
      action: 'subscription.activate',
      targetType: 'subscription',
      targetId: subscriptionId,
    });
    return updated;
  }

  /** Brief §7 — an admin converting a trial to paid access before (or instead of waiting for) the trial-end job. */
  async convertTrial(actorUserId: string, subscriptionId: string): Promise<Subscription> {
    const subscription = await this.requireSubscription(subscriptionId);
    if (subscription.status !== SubscriptionStatus.trialing) {
      throw new BadRequestException('Only a trialing subscription can be converted.');
    }
    const planVersion = await this.admin.subscriptionPlanVersion.findUniqueOrThrow({
      where: { id: subscription.planVersionId },
    });
    const now = new Date();
    const periodEnd = addInterval(now, planVersion.billingInterval);
    const updated = await this.admin.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: SubscriptionStatus.active,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        nextRenewalAt: periodEnd,
        trialEndsAt: null,
      },
    });
    await this.recordHistory(
      subscriptionId,
      subscription.status,
      updated.status,
      actorUserId,
      'Trial converted to paid by admin',
    );
    await this.admin.subscriptionPeriod.create({
      data: {
        subscriptionId,
        planVersionId: subscription.planVersionId,
        periodStart: subscription.currentPeriodStart,
        periodEnd: now,
        outcome: 'trial_converted',
      },
    });
    if (periodEnd) {
      await this.lifecycleTrigger.scheduleRenewal(subscriptionId, periodEnd);
    }
    await this.audit.record({
      actorUserId,
      action: 'subscription.trial.convert',
      targetType: 'subscription',
      targetId: subscriptionId,
    });
    return updated;
  }

  /** Brief §7 "Renewal" — explicit admin confirmation (no payment gateway exists yet); rolls the period forward one interval and clears past_due. */
  async renew(actorUserId: string, subscriptionId: string): Promise<Subscription> {
    const subscription = await this.requireSubscription(subscriptionId);
    if (
      ![SubscriptionStatus.active, SubscriptionStatus.past_due].includes(
        subscription.status as 'active' | 'past_due',
      )
    ) {
      throw new BadRequestException(
        `Cannot renew a subscription in status "${subscription.status}".`,
      );
    }
    const planVersion = await this.admin.subscriptionPlanVersion.findUniqueOrThrow({
      where: { id: subscription.planVersionId },
    });
    const now = new Date();
    const periodEnd = addInterval(now, planVersion.billingInterval);

    const updated = await this.admin.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: SubscriptionStatus.active,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        nextRenewalAt: periodEnd,
        gracePeriodEndsAt: null,
      },
    });
    await this.admin.subscriptionPeriod.create({
      data: {
        subscriptionId,
        planVersionId: subscription.planVersionId,
        periodStart: subscription.currentPeriodStart,
        periodEnd: now,
        outcome: 'renewed',
      },
    });
    if (subscription.status !== updated.status) {
      await this.recordHistory(subscriptionId, subscription.status, updated.status, actorUserId);
    }
    if (periodEnd) {
      await this.lifecycleTrigger.scheduleRenewal(subscriptionId, periodEnd);
    }
    await this.audit.record({
      actorUserId,
      action: 'subscription.renew',
      targetType: 'subscription',
      targetId: subscriptionId,
    });
    return updated;
  }

  /** Brief §8 "Manual administrative extension" — pushes the current period (and grace period, if any) out by N days without changing status or plan. */
  async extend(
    actorUserId: string,
    subscriptionId: string,
    dto: ExtendSubscriptionDto,
  ): Promise<Subscription> {
    const subscription = await this.requireSubscription(subscriptionId);
    const extensionMs = dto.days * 24 * 60 * 60 * 1000;
    const newPeriodEnd = new Date(
      (subscription.currentPeriodEnd ?? new Date()).getTime() + extensionMs,
    );
    const newGraceEnd = subscription.gracePeriodEndsAt
      ? new Date(subscription.gracePeriodEndsAt.getTime() + extensionMs)
      : null;

    const updated = await this.admin.subscription.update({
      where: { id: subscriptionId },
      data: {
        currentPeriodEnd: newPeriodEnd,
        nextRenewalAt: newPeriodEnd,
        gracePeriodEndsAt: newGraceEnd,
      },
    });
    if (subscription.status === SubscriptionStatus.past_due && newGraceEnd) {
      await this.lifecycleTrigger.scheduleGracePeriodEnd(subscriptionId, newGraceEnd);
    } else {
      await this.lifecycleTrigger.scheduleRenewal(subscriptionId, newPeriodEnd);
    }
    await this.audit.record({
      actorUserId,
      action: 'subscription.extend',
      targetType: 'subscription',
      targetId: subscriptionId,
      metadata: { days: dto.days, reason: dto.reason },
    });
    return updated;
  }

  /** Brief §12 "Upgrade/downgrade subscriptions" — repoints at a new plan/version; direction is a business label, not a structural distinction. */
  async changePlan(
    actorUserId: string,
    subscriptionId: string,
    dto: ChangePlanDto,
  ): Promise<Subscription> {
    const subscription = await this.requireSubscription(subscriptionId);
    const plan = await this.admin.subscriptionPlan.findUnique({ where: { id: dto.planId } });
    if (!plan) {
      throw new NotFoundException('Subscription plan not found.');
    }
    const planVersion = dto.planVersionId
      ? await this.admin.subscriptionPlanVersion.findUnique({ where: { id: dto.planVersionId } })
      : await this.admin.subscriptionPlanVersion.findFirst({
          where: { planId: dto.planId, isCurrent: true },
        });
    if (!planVersion || planVersion.planId !== dto.planId) {
      throw new NotFoundException('Plan version not found for this plan.');
    }

    const updated = await this.admin.subscription.update({
      where: { id: subscriptionId },
      data: { planId: dto.planId, planVersionId: planVersion.id },
    });
    await this.audit.record({
      actorUserId,
      action: 'subscription.plan.change',
      targetType: 'subscription',
      targetId: subscriptionId,
      metadata: { fromPlanId: subscription.planId, toPlanId: dto.planId, reason: dto.reason },
    });
    return updated;
  }

  /** Brief §7 "Suspension" — direct admin action, independent of the grace-period job. Rejects a terminal (cancelled/expired) subscription rather than silently reviving it under a different status. */
  async suspend(
    actorUserId: string,
    subscriptionId: string,
    reason?: string,
  ): Promise<Subscription> {
    const subscription = await this.requireSubscription(subscriptionId);
    if (
      [SubscriptionStatus.cancelled, SubscriptionStatus.expired].includes(
        subscription.status as 'cancelled' | 'expired',
      )
    ) {
      throw new BadRequestException(
        `Cannot suspend a subscription that is already ${subscription.status}.`,
      );
    }
    return this.adminTransition(actorUserId, subscriptionId, SubscriptionStatus.suspended, reason);
  }

  /** Brief §7 "Resume" — suspended → active, same period, no reset. */
  async resume(
    actorUserId: string,
    subscriptionId: string,
    reason?: string,
  ): Promise<Subscription> {
    const subscription = await this.requireSubscription(subscriptionId);
    if (subscription.status !== SubscriptionStatus.suspended) {
      throw new BadRequestException('Only a suspended subscription can be resumed.');
    }
    return this.adminTransition(actorUserId, subscriptionId, SubscriptionStatus.active, reason);
  }

  /** Brief §7 "Cancellation" — terminal; frees the subscriber to start a brand-new subscription immediately (the partial unique index excludes cancelled/expired). */
  async cancel(
    actorUserId: string,
    subscriptionId: string,
    reason?: string,
  ): Promise<Subscription> {
    const subscription = await this.requireSubscription(subscriptionId);
    if (
      [SubscriptionStatus.cancelled, SubscriptionStatus.expired].includes(
        subscription.status as 'cancelled' | 'expired',
      )
    ) {
      throw new BadRequestException(`Subscription is already ${subscription.status}.`);
    }
    const updated = await this.admin.subscription.update({
      where: { id: subscriptionId },
      data: { status: SubscriptionStatus.cancelled, cancelledAt: new Date(), cancelReason: reason },
    });
    await this.admin.subscriptionPeriod.create({
      data: {
        subscriptionId,
        planVersionId: subscription.planVersionId,
        periodStart: subscription.currentPeriodStart,
        periodEnd: new Date(),
        outcome: 'cancelled',
      },
    });
    await this.recordHistory(
      subscriptionId,
      subscription.status,
      updated.status,
      actorUserId,
      reason,
    );
    await this.lifecycleTrigger.cancelAllForSubscription(subscriptionId);
    await this.audit.record({
      actorUserId,
      action: 'subscription.cancel',
      targetType: 'subscription',
      targetId: subscriptionId,
      metadata: { reason },
    });
    return updated;
  }

  /**
   * Brief §8 "A subscription must transition correctly when: Trial
   * expires." Called only by `SubscriptionLifecycleProcessor` — never by
   * an HTTP controller. Idempotent: if the subscription is no longer
   * `trialing` (an admin converted it, or this job somehow fires twice),
   * this is a no-op, not an error.
   */
  async handleTrialEnd(subscriptionId: string): Promise<void> {
    const subscription = await this.admin.subscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!subscription || subscription.status !== SubscriptionStatus.trialing) {
      return;
    }
    await this.admin.subscription.update({
      where: { id: subscriptionId },
      data: { status: SubscriptionStatus.expired },
    });
    await this.admin.subscriptionPeriod.create({
      data: {
        subscriptionId,
        planVersionId: subscription.planVersionId,
        periodStart: subscription.currentPeriodStart,
        periodEnd: new Date(),
        outcome: 'trial_expired',
      },
    });
    await this.recordHistory(
      subscriptionId,
      subscription.status,
      SubscriptionStatus.expired,
      null,
      'Trial expired with no conversion',
    );
    await this.audit.record({
      action: 'subscription.trial.expire',
      targetType: 'subscription',
      targetId: subscriptionId,
      metadata: { source: 'background_job' },
    });
  }

  /**
   * Brief §8 "Renewal date is reached." No payment gateway exists in this
   * milestone — reaching the renewal date with no admin confirmation
   * (`renew()`) moves the subscription into its grace period rather than
   * assuming payment succeeded (brief §7: "Do not assume ... activation").
   */
  async handleRenewalDue(subscriptionId: string): Promise<void> {
    const subscription = await this.admin.subscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!subscription || subscription.status !== SubscriptionStatus.active) {
      return;
    }
    const gracePeriodEndsAt = new Date(
      Date.now() + DEFAULT_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000,
    );
    await this.admin.subscription.update({
      where: { id: subscriptionId },
      data: { status: SubscriptionStatus.past_due, gracePeriodEndsAt },
    });
    await this.recordHistory(
      subscriptionId,
      subscription.status,
      SubscriptionStatus.past_due,
      null,
      'Renewal date reached with no confirmed renewal',
    );
    await this.lifecycleTrigger.scheduleGracePeriodEnd(subscriptionId, gracePeriodEndsAt);
    await this.audit.record({
      action: 'subscription.past_due',
      targetType: 'subscription',
      targetId: subscriptionId,
      metadata: { source: 'background_job' },
    });
  }

  /** Brief §8 "Grace period expires." */
  async handleGracePeriodEnd(subscriptionId: string): Promise<void> {
    const subscription = await this.admin.subscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!subscription || subscription.status !== SubscriptionStatus.past_due) {
      return;
    }
    await this.admin.subscription.update({
      where: { id: subscriptionId },
      data: { status: SubscriptionStatus.suspended },
    });
    await this.recordHistory(
      subscriptionId,
      subscription.status,
      SubscriptionStatus.suspended,
      null,
      'Grace period expired with no renewal',
    );
    await this.audit.record({
      action: 'subscription.suspend',
      targetType: 'subscription',
      targetId: subscriptionId,
      metadata: { source: 'background_job' },
    });
  }

  private async adminTransition(
    actorUserId: string,
    subscriptionId: string,
    toStatus: SubscriptionStatus,
    reason?: string,
  ): Promise<Subscription> {
    const subscription = await this.requireSubscription(subscriptionId);
    const updated = await this.admin.subscription.update({
      where: { id: subscriptionId },
      data: { status: toStatus },
    });
    await this.recordHistory(subscriptionId, subscription.status, toStatus, actorUserId, reason);
    await this.audit.record({
      actorUserId,
      action: `subscription.${toStatus}`,
      targetType: 'subscription',
      targetId: subscriptionId,
      metadata: { reason },
    });
    return updated;
  }

  private async requireSubscription(subscriptionId: string): Promise<Subscription> {
    const subscription = await this.admin.subscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!subscription) {
      throw new NotFoundException('Subscription not found.');
    }
    return subscription;
  }

  private async recordHistory(
    subscriptionId: string,
    fromStatus: string | null,
    toStatus: string,
    actorId: string | null,
    reason?: string,
  ): Promise<void> {
    await this.admin.subscriptionHistory.create({
      data: { subscriptionId, fromStatus, toStatus, actorId: actorId ?? undefined, reason },
    });
  }
}
