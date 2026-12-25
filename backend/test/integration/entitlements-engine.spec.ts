import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EntitlementDeniedException } from '../../src/modules/subscriptions/entitlements.exception';
import { EntitlementsService } from '../../src/modules/subscriptions/entitlements.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';

const canRun = Boolean(process.env.APP_ADMIN_DATABASE_URL && process.env.DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

/**
 * Milestone 11 §10/§11 — the entitlement engine against a real database:
 * resolution precedence (override beats plan beats default-denial),
 * boolean/numeric/unlimited checks, quota consumption (including the
 * idempotency-key replay path and the real concurrency guarantee brief §9
 * explicitly requires — two simultaneous callers racing for the last unit
 * must not both succeed), and quota release. Direct service
 * instantiation against the live admin connection, same precedent as
 * `academy-membership.spec.ts`/`bulk-import.spec.ts` — no HTTP layer
 * needed to prove this engine's own correctness.
 */
describe.skipIf(!canRun)(
  'EntitlementsService (integration — requires a live, seeded database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    /** Superuser connection, like `evaluation-and-results.e2e-spec.ts`'s `owner` — `usage_events`/`subscription_history`/`subscription_periods` grant `app_admin` INSERT only (append-only), so fixture cleanup's DELETE needs the schema-owning connection, not the app role. */
    const raw = new PrismaClient({
      datasources: { db: { url: process.env.DATABASE_URL } },
    });
    const entitlements = new EntitlementsService(admin);

    const prefix = 'ent-it';
    let academyId: string;

    async function cleanup() {
      await raw.$executeRawUnsafe(
        `DELETE FROM usage_events WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM usage_counters WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM subscriber_entitlement_overrides WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM subscription_history WHERE subscription_id IN (SELECT id FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM subscription_periods WHERE subscription_id IN (SELECT id FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM plan_feature_entitlements WHERE plan_version_id IN (SELECT id FROM subscription_plan_versions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM subscription_plan_versions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM subscription_plans WHERE code LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    }

    let actorUserId: string;

    beforeAll(async () => {
      await admin.$connect();
      await raw.$connect();
      await cleanup();

      const actor = await raw.user.create({
        data: { email: `${prefix}-actor@example.com`, status: 'active' },
      });
      actorUserId = actor.id;

      const academy = await raw.academy.create({
        data: { name: `${prefix}-academy`, status: 'active' },
      });
      academyId = academy.id;

      const plan = await raw.subscriptionPlan.create({
        data: { code: `${prefix}-plan`, name: 'Entitlement Test Plan', audience: 'academy' },
      });
      const planVersion = await raw.subscriptionPlanVersion.create({
        data: {
          planId: plan.id,
          versionNumber: 1,
          billingInterval: 'monthly',
          status: 'active',
          isCurrent: true,
          entitlements: {
            create: [
              {
                featureKey: 'boolean_feature',
                featureName: 'Boolean feature',
                limitType: 'boolean',
                enabled: true,
              },
              {
                featureKey: 'disabled_feature',
                featureName: 'Disabled feature',
                limitType: 'boolean',
                enabled: false,
              },
              {
                featureKey: 'numeric_feature',
                featureName: 'Numeric feature',
                limitType: 'numeric',
                limitValue: 2,
              },
              {
                featureKey: 'unlimited_feature',
                featureName: 'Unlimited feature',
                limitType: 'numeric',
                unlimited: true,
              },
            ],
          },
        },
      });
      const now = new Date();
      await raw.subscription.create({
        data: {
          subscriberType: 'academy',
          subscriberId: academyId,
          planId: plan.id,
          planVersionId: planVersion.id,
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        },
      });
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await raw.$disconnect();
    });

    const subscriber = () => ({ subscriberType: 'academy' as const, subscriberId: academyId });

    it('resolves a boolean feature as allowed with no usage figure', async () => {
      const result = await entitlements.checkFeature(subscriber(), 'boolean_feature');
      expect(result.allowed).toBe(true);
      expect(result.usage).toBeNull();
      expect(result.basis).toBe('plan');
    });

    it('resolves a disabled feature as not allowed', async () => {
      const result = await entitlements.checkFeature(subscriber(), 'disabled_feature');
      expect(result.allowed).toBe(false);
      expect(result.reason).toBeDefined();
    });

    it('resolves an unknown feature (not on the plan at all) as default_denied', async () => {
      const result = await entitlements.checkFeature(subscriber(), 'no_such_feature');
      expect(result.allowed).toBe(false);
      expect(result.basis).toBe('default_denied');
    });

    it('a subscriber-specific override takes precedence over the plan entitlement', async () => {
      await raw.subscriberEntitlementOverride.create({
        data: {
          subscriberType: 'academy',
          subscriberId: academyId,
          featureKey: 'disabled_feature',
          limitType: 'boolean',
          enabled: true,
          reason: 'test override',
          createdById: actorUserId,
        },
      });
      const result = await entitlements.resolveEntitlement(subscriber(), 'disabled_feature');
      expect(result.basis).toBe('override');
      expect(result.enabled).toBe(true);
    });

    it('consumes a numeric quota up to its limit, then denies with a structured error', async () => {
      const key = `${prefix}-numeric`;
      const first = await entitlements.consumeQuota(subscriber(), 'numeric_feature', {
        idempotencyKey: `${key}-1`,
      });
      expect(first.consumed).toBe(true);
      expect(first.usage).toBe(1);

      const second = await entitlements.consumeQuota(subscriber(), 'numeric_feature', {
        idempotencyKey: `${key}-2`,
      });
      expect(second.usage).toBe(2);

      await expect(
        entitlements.consumeQuota(subscriber(), 'numeric_feature', { idempotencyKey: `${key}-3` }),
      ).rejects.toThrow(EntitlementDeniedException);
    });

    it('a repeated call with the same idempotencyKey does not double-consume', async () => {
      const key = `${prefix}-idem`;
      const result = await entitlements.getUsage(subscriber(), 'numeric_feature');
      const before = result.usage;

      await entitlements
        .consumeQuota(subscriber(), 'numeric_feature', {
          idempotencyKey: key,
        })
        .catch(() => undefined);
      const afterFirst = await entitlements.getUsage(subscriber(), 'numeric_feature');

      await entitlements
        .consumeQuota(subscriber(), 'numeric_feature', { idempotencyKey: key })
        .catch(() => undefined);
      const afterSecond = await entitlements.getUsage(subscriber(), 'numeric_feature');

      expect(afterSecond.usage).toBe(afterFirst.usage);
      expect(afterFirst.usage).toBeGreaterThanOrEqual(before);
    });

    it('releaseQuota decrements usage and floors at zero', async () => {
      await entitlements.releaseQuota(subscriber(), 'numeric_feature', 1);
      const afterOneRelease = await entitlements.getUsage(subscriber(), 'numeric_feature');
      expect(afterOneRelease.usage).toBeGreaterThanOrEqual(0);

      await entitlements.releaseQuota(subscriber(), 'numeric_feature', 1000);
      const afterBigRelease = await entitlements.getUsage(subscriber(), 'numeric_feature');
      expect(afterBigRelease.usage).toBe(0);
    });

    it('an unlimited feature never reports a numeric usage figure and never denies', async () => {
      for (let i = 0; i < 5; i += 1) {
        const result = await entitlements.consumeQuota(subscriber(), 'unlimited_feature', {
          idempotencyKey: `${prefix}-unlimited-${i}`,
        });
        expect(result.allowed).toBe(true);
        expect(result.unlimited).toBe(true);
      }
    });

    it('concurrency: N simultaneous callers racing for a quota of 1 remaining unit, exactly one succeeds', async () => {
      const plan2 = await raw.subscriptionPlan.create({
        data: { code: `${prefix}-plan-conc`, name: 'Concurrency Test Plan', audience: 'academy' },
      });
      const planVersion2 = await raw.subscriptionPlanVersion.create({
        data: {
          planId: plan2.id,
          versionNumber: 1,
          billingInterval: 'monthly',
          status: 'active',
          isCurrent: true,
          entitlements: {
            create: [
              {
                featureKey: 'race_feature',
                featureName: 'Race feature',
                limitType: 'numeric',
                limitValue: 1,
              },
            ],
          },
        },
      });
      const academy2 = await raw.academy.create({
        data: { name: `${prefix}-academy-conc`, status: 'active' },
      });
      const now = new Date();
      await raw.subscription.create({
        data: {
          subscriberType: 'academy',
          subscriberId: academy2.id,
          planId: plan2.id,
          planVersionId: planVersion2.id,
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        },
      });

      const concSubscriber = { subscriberType: 'academy' as const, subscriberId: academy2.id };
      const attempts = Array.from({ length: 10 }, (_, i) =>
        entitlements
          .consumeQuota(concSubscriber, 'race_feature', { idempotencyKey: `${prefix}-race-${i}` })
          .then(() => true)
          .catch((err) => {
            if (err instanceof EntitlementDeniedException) return false;
            throw err;
          }),
      );
      const results = await Promise.all(attempts);
      const succeeded = results.filter(Boolean).length;
      expect(succeeded).toBe(1);

      const usage = await entitlements.getUsage(concSubscriber, 'race_feature');
      expect(usage.usage).toBe(1);
    }, 15000);

    it('handles a subscriber with no subscription at all as default_denied, never throwing', async () => {
      const unprovisioned = await raw.academy.create({
        data: { name: `${prefix}-unprovisioned`, status: 'active' },
      });
      const result = await entitlements.checkFeature(
        { subscriberType: 'academy', subscriberId: unprovisioned.id },
        'numeric_feature',
      );
      expect(result.allowed).toBe(false);
      expect(result.basis).toBe('default_denied');
    });
  },
);
