import { PrismaClient, SubscriptionStatus } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { SubscriptionLifecycleTriggerService } from '../../src/modules/subscriptions/subscription-lifecycle-trigger.service';
import { SubscriptionsAdminService } from '../../src/modules/subscriptions/subscriptions-admin.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';

const canRun = Boolean(process.env.APP_ADMIN_DATABASE_URL && process.env.DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

/** A no-op stand-in for the BullMQ trigger — these tests exercise the state machine directly, not the queue. */
function noopTrigger(): SubscriptionLifecycleTriggerService {
  return {
    scheduleTrialEnd: async () => undefined,
    scheduleRenewal: async () => undefined,
    scheduleGracePeriodEnd: async () => undefined,
    scheduleOverrideExpiry: async () => undefined,
    cancelOverrideExpiry: async () => undefined,
    cancelAllForSubscription: async () => undefined,
  } as unknown as SubscriptionLifecycleTriggerService;
}

/**
 * Milestone 11 §7/§8 — the subscription status-transition state machine
 * against a real database: administrative create/activate/convertTrial/
 * renew/extend/changePlan/suspend/resume/cancel, plus the three
 * time-driven transitions a background job would otherwise trigger
 * (`handleTrialEnd`/`handleRenewalDue`/`handleGracePeriodEnd`), called
 * directly here exactly as `academy-membership.spec.ts`/
 * `bulk-import.spec.ts` call their own services directly rather than
 * going through BullMQ for a unit-level proof.
 */
describe.skipIf(!canRun)(
  'SubscriptionsAdminService lifecycle (integration — requires a live, seeded database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    /** Superuser connection — `subscription_history`/`subscription_periods` grant `app_admin` INSERT only (append-only), so fixture cleanup's DELETE needs the schema-owning connection. */
    const raw = new PrismaClient({
      datasources: { db: { url: process.env.DATABASE_URL } },
    });
    const audit = new AuditService(admin);
    const service = new SubscriptionsAdminService(admin, audit, noopTrigger());

    const prefix = 'sub-lc-it';
    let planId: string;
    let actorUserId: string;

    async function cleanup() {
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

    beforeAll(async () => {
      await admin.$connect();
      await raw.$connect();
      await cleanup();

      const actor = await raw.user.create({
        data: { email: `${prefix}-actor@example.com`, status: 'active' },
      });
      actorUserId = actor.id;

      const plan = await raw.subscriptionPlan.create({
        data: { code: `${prefix}-plan`, name: 'Lifecycle Test Plan', audience: 'academy' },
      });
      planId = plan.id;
      await raw.subscriptionPlanVersion.create({
        data: {
          planId: plan.id,
          versionNumber: 1,
          billingInterval: 'monthly',
          status: 'active',
          isCurrent: true,
          entitlements: { create: [{ featureKey: 'f', featureName: 'f', limitType: 'boolean' }] },
        },
      });
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await raw.$disconnect();
    });

    async function newAcademy(suffix: string) {
      const academy = await raw.academy.create({
        data: { name: `${prefix}-${suffix}`, status: 'active' },
      });
      return academy.id;
    }

    it('create → activate moves pending_activation to active and opens a billing period', async () => {
      const academyId = await newAcademy('activate');
      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
      });
      expect(sub.status).toBe(SubscriptionStatus.pending_activation);

      const activated = await service.activate(actorUserId, sub.id);
      expect(activated.status).toBe(SubscriptionStatus.active);
      expect(activated.currentPeriodEnd).not.toBeNull();

      const history = await raw.subscriptionHistory.findMany({ where: { subscriptionId: sub.id } });
      expect(history.map((h) => h.toStatus)).toEqual(
        expect.arrayContaining(['pending_activation', 'active']),
      );
    });

    it('activate rejects a subscription that is not pending_activation', async () => {
      const academyId = await newAcademy('activate-twice');
      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
      });
      await service.activate(actorUserId, sub.id);
      await expect(service.activate(actorUserId, sub.id)).rejects.toThrow();
    });

    it('a trial subscription that is never converted expires via handleTrialEnd', async () => {
      const academyId = await newAcademy('trial-expire');
      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
        trialDays: 7,
      });
      expect(sub.status).toBe(SubscriptionStatus.trialing);

      await service.handleTrialEnd(sub.id);
      const after = await raw.subscription.findUniqueOrThrow({ where: { id: sub.id } });
      expect(after.status).toBe(SubscriptionStatus.expired);

      const periods = await raw.subscriptionPeriod.findMany({ where: { subscriptionId: sub.id } });
      expect(periods.some((p) => p.outcome === 'trial_expired')).toBe(true);
    });

    it('convertTrial moves trialing straight to active, and handleTrialEnd is then a no-op', async () => {
      const academyId = await newAcademy('trial-convert');
      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
        trialDays: 7,
      });
      const converted = await service.convertTrial(actorUserId, sub.id);
      expect(converted.status).toBe(SubscriptionStatus.active);

      await service.handleTrialEnd(sub.id);
      const after = await raw.subscription.findUniqueOrThrow({ where: { id: sub.id } });
      expect(after.status).toBe(SubscriptionStatus.active);
    });

    it('handleRenewalDue moves an active subscription to past_due with a grace period, not silently back to active', async () => {
      const academyId = await newAcademy('renewal-due');
      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
      });
      await service.activate(actorUserId, sub.id);

      await service.handleRenewalDue(sub.id);
      const after = await raw.subscription.findUniqueOrThrow({ where: { id: sub.id } });
      expect(after.status).toBe(SubscriptionStatus.past_due);
      expect(after.gracePeriodEndsAt).not.toBeNull();
    });

    it('renew() clears past_due back to active and rolls the period forward', async () => {
      const academyId = await newAcademy('renew-admin');
      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
      });
      await service.activate(actorUserId, sub.id);
      await service.handleRenewalDue(sub.id);

      const renewed = await service.renew(actorUserId, sub.id);
      expect(renewed.status).toBe(SubscriptionStatus.active);
      expect(renewed.gracePeriodEndsAt).toBeNull();
    });

    it('handleGracePeriodEnd suspends an unresolved past_due subscription', async () => {
      const academyId = await newAcademy('grace-end');
      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
      });
      await service.activate(actorUserId, sub.id);
      await service.handleRenewalDue(sub.id);
      await service.handleGracePeriodEnd(sub.id);

      const after = await raw.subscription.findUniqueOrThrow({ where: { id: sub.id } });
      expect(after.status).toBe(SubscriptionStatus.suspended);
    });

    it('resume brings a suspended subscription back to active; resume rejects anything else', async () => {
      const academyId = await newAcademy('resume');
      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
      });
      await service.activate(actorUserId, sub.id);
      await service.suspend(actorUserId, sub.id, 'manual test suspension');

      const resumed = await service.resume(actorUserId, sub.id);
      expect(resumed.status).toBe(SubscriptionStatus.active);

      await expect(service.resume(actorUserId, sub.id)).rejects.toThrow();
    });

    it('cancel is terminal: no further activate/renew/suspend/resume is accepted', async () => {
      const academyId = await newAcademy('cancel');
      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
      });
      await service.activate(actorUserId, sub.id);
      const cancelled = await service.cancel(actorUserId, sub.id, 'test cancellation');
      expect(cancelled.status).toBe(SubscriptionStatus.cancelled);

      await expect(service.cancel(actorUserId, sub.id)).rejects.toThrow();
      await expect(service.renew(actorUserId, sub.id)).rejects.toThrow();
      await expect(service.suspend(actorUserId, sub.id)).rejects.toThrow();
      await expect(service.resume(actorUserId, sub.id)).rejects.toThrow();
    });

    it('a subscriber cannot hold two simultaneous live subscriptions (the partial unique index)', async () => {
      const academyId = await newAcademy('one-live');
      await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
      });
      await expect(
        service.create(actorUserId, { subscriberType: 'academy', subscriberId: academyId, planId }),
      ).rejects.toThrow();
    });

    it('extend pushes the current period end (and grace period, if any) out by N days', async () => {
      const academyId = await newAcademy('extend');
      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
      });
      const activated = await service.activate(actorUserId, sub.id);
      const before = activated.currentPeriodEnd as Date;

      const extended = await service.extend(actorUserId, sub.id, { days: 10 });
      const after = extended.currentPeriodEnd as Date;
      expect(after.getTime() - before.getTime()).toBe(10 * 24 * 60 * 60 * 1000);
    });

    it('changePlan repoints the subscription at a new plan/version', async () => {
      const academyId = await newAcademy('change-plan');
      const otherPlan = await raw.subscriptionPlan.create({
        data: { code: `${prefix}-plan-alt`, name: 'Alt Plan', audience: 'academy' },
      });
      const otherVersion = await raw.subscriptionPlanVersion.create({
        data: {
          planId: otherPlan.id,
          versionNumber: 1,
          billingInterval: 'annual',
          status: 'active',
          isCurrent: true,
          entitlements: { create: [{ featureKey: 'g', featureName: 'g', limitType: 'boolean' }] },
        },
      });

      const sub = await service.create(actorUserId, {
        subscriberType: 'academy',
        subscriberId: academyId,
        planId,
      });
      const changed = await service.changePlan(actorUserId, sub.id, { planId: otherPlan.id });
      expect(changed.planId).toBe(otherPlan.id);
      expect(changed.planVersionId).toBe(otherVersion.id);
    });
  },
);
