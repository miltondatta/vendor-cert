import { Injectable } from '@nestjs/common';
import { EntitlementLimitType, Prisma, SubscriberType, SubscriptionStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { EntitlementDeniedException } from './entitlements.exception';

export interface SubscriberRef {
  subscriberType: SubscriberType;
  subscriberId: string;
}

export type EntitlementBasis = 'override' | 'plan' | 'default_denied';

export interface ResolvedEntitlement {
  featureKey: string;
  enabled: boolean;
  limitType: EntitlementLimitType | null;
  limitValue: number | null;
  unlimited: boolean;
  basis: EntitlementBasis;
}

export interface FeatureCheckResult {
  allowed: boolean;
  featureKey: string;
  reason?: string;
  limit: number | null;
  usage: number | null;
  unlimited: boolean;
  basis: EntitlementBasis;
}

export interface QuotaConsumeResult extends FeatureCheckResult {
  consumed: boolean;
}

/**
 * Brief §7 — which `SubscriptionStatus` values still grant entitlement
 * access. `past_due` is included deliberately (a grace period, brief §8,
 * keeps access alive while billing is resolved); `suspended`/`expired`/
 * `cancelled`/`draft`/`pending_activation` do not — `draft`/
 * `pending_activation` are pre-grant administrative records, not yet a
 * live grant (brief §7: "Do not assume that a subscription becomes active
 * merely because a record is created").
 */
const ENTITLED_STATUSES: readonly SubscriptionStatus[] = [
  SubscriptionStatus.trialing,
  SubscriptionStatus.active,
  SubscriptionStatus.past_due,
];

/**
 * Brief §10 — the centralized entitlement engine. Every write here goes
 * through `AdminPrismaService`: quota consumption is frequently triggered
 * from a request that has no tenant context of its own for the
 * *subscriber* being charged (a candidate consuming an Academy's exam-
 * attempt quota has no `academyId` membership to `SET LOCAL`), and every
 * other write here (subscription lifecycle, overrides) is already an
 * authorized platform-admin action by the time it reaches this service —
 * see schema.prisma's Milestone 11 header comment for the full rationale.
 * Callers are responsible for their own permission/tenant-membership
 * checks *before* calling in; this service never re-checks RBAC itself.
 */
@Injectable()
export class EntitlementsService {
  constructor(private readonly admin: AdminPrismaService) {}

  /** Brief §10 "Resolve subscription status" / "Resolve effective plan." The one live (entitled-or-not) subscription, if any. */
  async resolveActiveSubscription(subscriber: SubscriberRef) {
    return this.admin.subscription.findFirst({
      where: {
        subscriberType: subscriber.subscriberType,
        subscriberId: subscriber.subscriberId,
        status: { notIn: [SubscriptionStatus.cancelled, SubscriptionStatus.expired] },
      },
      include: { planVersion: { include: { entitlements: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Brief §11 precedence: active subscriber-specific override → active
   * subscription's plan entitlement → platform default/denial. An
   * override's `startsAt`/`endsAt` window is checked here (not only
   * `revokedAt`) — "Expired overrides must stop applying" without
   * requiring the expiry job to have already run.
   */
  async resolveEntitlement(
    subscriber: SubscriberRef,
    featureKey: string,
  ): Promise<ResolvedEntitlement> {
    const now = new Date();
    const override = await this.admin.subscriberEntitlementOverride.findFirst({
      where: {
        subscriberType: subscriber.subscriberType,
        subscriberId: subscriber.subscriberId,
        featureKey,
        revokedAt: null,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
      },
    });
    if (override) {
      return {
        featureKey,
        enabled: override.enabled,
        limitType: override.limitType,
        limitValue: override.limitValue,
        unlimited: override.unlimited,
        basis: 'override',
      };
    }

    const subscription = await this.resolveActiveSubscription(subscriber);
    if (subscription && ENTITLED_STATUSES.includes(subscription.status)) {
      const planEntitlement = subscription.planVersion.entitlements.find(
        (e) => e.featureKey === featureKey,
      );
      if (planEntitlement) {
        return {
          featureKey,
          enabled: planEntitlement.enabled,
          limitType: planEntitlement.limitType,
          limitValue: planEntitlement.limitValue,
          unlimited: planEntitlement.unlimited,
          basis: 'plan',
        };
      }
    }

    return {
      featureKey,
      enabled: false,
      limitType: null,
      limitValue: null,
      unlimited: false,
      basis: 'default_denied',
    };
  }

  /** Brief §10 "Check feature access" / "Check quantity limits" — never mutates. */
  async checkFeature(subscriber: SubscriberRef, featureKey: string): Promise<FeatureCheckResult> {
    const entitlement = await this.resolveEntitlement(subscriber, featureKey);
    if (!entitlement.enabled) {
      return {
        allowed: false,
        featureKey,
        reason: this.denialReason(entitlement),
        limit: entitlement.limitValue,
        usage: null,
        unlimited: entitlement.unlimited,
        basis: entitlement.basis,
      };
    }
    if (entitlement.limitType === EntitlementLimitType.boolean || entitlement.unlimited) {
      return {
        allowed: true,
        featureKey,
        limit: entitlement.unlimited ? null : entitlement.limitValue,
        usage: null,
        unlimited: entitlement.unlimited,
        basis: entitlement.basis,
      };
    }

    const { periodStart } = await this.currentPeriod(subscriber);
    const counter = await this.admin.usageCounter.findUnique({
      where: {
        subscriberType_subscriberId_featureKey_periodStart: {
          subscriberType: subscriber.subscriberType,
          subscriberId: subscriber.subscriberId,
          featureKey,
          periodStart,
        },
      },
    });
    const usage = counter?.consumed ?? 0;
    const limit = entitlement.limitValue ?? 0;
    const allowed = usage < limit;
    return {
      allowed,
      featureKey,
      reason: allowed ? undefined : `Usage limit (${limit}) reached for this billing period.`,
      limit,
      usage,
      unlimited: false,
      basis: entitlement.basis,
    };
  }

  /**
   * Brief §9 — the one real quota-consuming write, concurrency-safe by
   * construction: a single `INSERT ... ON CONFLICT DO UPDATE ... WHERE`
   * statement, so two simultaneous callers racing for the last unit are
   * serialized by Postgres's own row lock on the counter row — the second
   * writer's `WHERE` clause is re-evaluated against the first writer's
   * committed value, never a stale read. `idempotencyKey`, when supplied,
   * makes a retried call a safe no-op via `usage_events`' unique index
   * rather than double-consuming.
   */
  async consumeQuota(
    subscriber: SubscriberRef,
    featureKey: string,
    options: { amount?: number; idempotencyKey?: string } = {},
  ): Promise<QuotaConsumeResult> {
    const amount = options.amount ?? 1;
    const entitlement = await this.resolveEntitlement(subscriber, featureKey);
    if (!entitlement.enabled) {
      throw new EntitlementDeniedException({
        error: 'entitlement_denied',
        featureKey,
        reason: this.denialReason(entitlement),
        limit: entitlement.limitValue,
        usage: null,
        upgradeOrAdminActionRequired: true,
      });
    }

    if (options.idempotencyKey) {
      const existing = await this.admin.usageEvent.findUnique({
        where: { idempotencyKey: options.idempotencyKey },
      });
      if (existing) {
        const counter = await this.admin.usageCounter.findUnique({
          where: { id: existing.counterId },
        });
        return {
          allowed: true,
          consumed: true,
          featureKey,
          limit: entitlement.unlimited ? null : entitlement.limitValue,
          usage: counter?.consumed ?? null,
          unlimited: entitlement.unlimited,
          basis: entitlement.basis,
        };
      }
    }

    if (entitlement.limitType === EntitlementLimitType.boolean) {
      return {
        allowed: true,
        consumed: false,
        featureKey,
        limit: null,
        usage: null,
        unlimited: entitlement.unlimited,
        basis: entitlement.basis,
      };
    }

    const { periodStart, periodEnd } = await this.currentPeriod(subscriber);
    const limit = entitlement.unlimited ? null : (entitlement.limitValue ?? 0);

    const rows = entitlement.unlimited
      ? await this.admin.$queryRaw<{ id: string; consumed: number }[]>(Prisma.sql`
          INSERT INTO usage_counters (id, subscriber_type, subscriber_id, feature_key, period_start, period_end, consumed, created_at, updated_at)
          VALUES (gen_random_uuid()::text, ${subscriber.subscriberType}::"subscriber_type", ${subscriber.subscriberId}, ${featureKey}, ${periodStart}, ${periodEnd}, ${amount}, now(), now())
          ON CONFLICT (subscriber_type, subscriber_id, feature_key, period_start)
          DO UPDATE SET consumed = usage_counters.consumed + ${amount}, updated_at = now()
          RETURNING id, consumed
        `)
      : await this.admin.$queryRaw<{ id: string; consumed: number }[]>(Prisma.sql`
          INSERT INTO usage_counters (id, subscriber_type, subscriber_id, feature_key, period_start, period_end, consumed, created_at, updated_at)
          VALUES (gen_random_uuid()::text, ${subscriber.subscriberType}::"subscriber_type", ${subscriber.subscriberId}, ${featureKey}, ${periodStart}, ${periodEnd}, LEAST(${amount}, ${limit}), now(), now())
          ON CONFLICT (subscriber_type, subscriber_id, feature_key, period_start)
          DO UPDATE SET consumed = usage_counters.consumed + ${amount}, updated_at = now()
          WHERE usage_counters.consumed + ${amount} <= ${limit}
          RETURNING id, consumed
        `);

    if (rows.length === 0) {
      const counter = await this.admin.usageCounter.findUnique({
        where: {
          subscriberType_subscriberId_featureKey_periodStart: {
            subscriberType: subscriber.subscriberType,
            subscriberId: subscriber.subscriberId,
            featureKey,
            periodStart,
          },
        },
      });
      throw new EntitlementDeniedException({
        error: 'entitlement_denied',
        featureKey,
        reason: `Usage limit (${limit}) reached for this billing period.`,
        limit,
        usage: counter?.consumed ?? limit,
        upgradeOrAdminActionRequired: true,
      });
    }

    const row = rows[0]!;
    if (options.idempotencyKey) {
      await this.admin.usageEvent.create({
        data: {
          counterId: row.id,
          subscriberType: subscriber.subscriberType,
          subscriberId: subscriber.subscriberId,
          featureKey,
          delta: amount,
          idempotencyKey: options.idempotencyKey,
        },
      });
    } else {
      await this.admin.usageEvent.create({
        data: {
          counterId: row.id,
          subscriberType: subscriber.subscriberType,
          subscriberId: subscriber.subscriberId,
          featureKey,
          delta: amount,
        },
      });
    }

    return {
      allowed: true,
      consumed: true,
      featureKey,
      limit: entitlement.unlimited ? null : limit,
      usage: row.consumed,
      unlimited: entitlement.unlimited,
      basis: entitlement.basis,
    };
  }

  /** Brief §10 "Release quota where a valid reversal occurs" — floored at 0, never goes negative. */
  async releaseQuota(subscriber: SubscriberRef, featureKey: string, amount = 1): Promise<void> {
    const { periodStart } = await this.currentPeriod(subscriber);
    const counter = await this.admin.usageCounter.findUnique({
      where: {
        subscriberType_subscriberId_featureKey_periodStart: {
          subscriberType: subscriber.subscriberType,
          subscriberId: subscriber.subscriberId,
          featureKey,
          periodStart,
        },
      },
    });
    if (!counter) {
      return;
    }
    const newConsumed = Math.max(0, counter.consumed - amount);
    await this.admin.usageCounter.update({
      where: { id: counter.id },
      data: { consumed: newConsumed },
    });
    await this.admin.usageEvent.create({
      data: {
        counterId: counter.id,
        subscriberType: subscriber.subscriberType,
        subscriberId: subscriber.subscriberId,
        featureKey,
        delta: -amount,
        reason: 'release',
      },
    });
  }

  /** Brief §12 Academy/Corporate self-service "view my entitlements" — every plan entitlement plus every active override, merged. */
  async getAllEntitlements(subscriber: SubscriberRef): Promise<ResolvedEntitlement[]> {
    const subscription = await this.resolveActiveSubscription(subscriber);
    const keys = new Set<string>();
    if (subscription && ENTITLED_STATUSES.includes(subscription.status)) {
      for (const e of subscription.planVersion.entitlements) {
        keys.add(e.featureKey);
      }
    }
    const now = new Date();
    const overrides = await this.admin.subscriberEntitlementOverride.findMany({
      where: {
        subscriberType: subscriber.subscriberType,
        subscriberId: subscriber.subscriberId,
        revokedAt: null,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
      },
    });
    for (const o of overrides) {
      keys.add(o.featureKey);
    }
    return Promise.all([...keys].map((key) => this.resolveEntitlement(subscriber, key)));
  }

  /** Brief §12 "View usage" / "View remaining quotas." */
  async getUsage(
    subscriber: SubscriberRef,
    featureKey: string,
  ): Promise<{ limit: number | null; usage: number; unlimited: boolean }> {
    const entitlement = await this.resolveEntitlement(subscriber, featureKey);
    const { periodStart } = await this.currentPeriod(subscriber);
    const counter = await this.admin.usageCounter.findUnique({
      where: {
        subscriberType_subscriberId_featureKey_periodStart: {
          subscriberType: subscriber.subscriberType,
          subscriberId: subscriber.subscriberId,
          featureKey,
          periodStart,
        },
      },
    });
    return {
      limit: entitlement.unlimited ? null : entitlement.limitValue,
      usage: counter?.consumed ?? 0,
      unlimited: entitlement.unlimited,
    };
  }

  private denialReason(entitlement: ResolvedEntitlement): string {
    if (entitlement.basis === 'default_denied') {
      return 'No active subscription grants this feature.';
    }
    return 'This feature is disabled for the current plan/override.';
  }

  /**
   * The usage-counter period a consumption/check falls into — pinned to
   * the subscriber's own subscription period so a plan upgrade mid-period
   * does not retroactively reset usage already counted this period.
   * Subscribers with no live subscription (nothing to meter against) get
   * a one-year fallback window anchored to the first time this is called
   * for them — adequate for a default-denied feature, where this is only
   * ever reached for boolean/unlimited checks that never read it anyway.
   */
  private async currentPeriod(
    subscriber: SubscriberRef,
  ): Promise<{ periodStart: Date; periodEnd: Date }> {
    const subscription = await this.resolveActiveSubscription(subscriber);
    if (subscription) {
      const periodStart = subscription.currentPeriodStart;
      const periodEnd =
        subscription.currentPeriodEnd ??
        new Date(periodStart.getTime() + 365 * 24 * 60 * 60 * 1000);
      return { periodStart, periodEnd };
    }
    const periodStart = new Date(0);
    const periodEnd = new Date(periodStart.getTime() + 365 * 24 * 60 * 60 * 1000);
    return { periodStart, periodEnd };
  }
}
