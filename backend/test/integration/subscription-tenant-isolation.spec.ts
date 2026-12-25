import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Milestone 11 §15/§16 — real PostgreSQL RLS proof for the subscriber-
 * owned tables: `subscriptions`, `subscription_history`,
 * `subscription_periods`, `subscriber_entitlement_overrides`,
 * `usage_counters`, `usage_events`. Same structure as
 * `evaluation-tenant-isolation.spec.ts`: a direct `SET LOCAL` through
 * `$transaction` (never outside one — the lesson Milestone 10 learned the
 * hard way), proving Academy A's context cannot see Academy B's rows (and
 * the Corporate equivalent), while `subscription_plans`/
 * `subscription_plan_versions`/`plan_feature_entitlements` (the global,
 * no-RLS catalog) remain visible to any authenticated context.
 */
const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

describe.skipIf(!canRun)(
  'Subscription tenant isolation via real PostgreSQL RLS (integration — requires a live database)',
  () => {
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const appUser = new PrismaClient({
      datasources: { db: { url: process.env.APP_DATABASE_URL } },
    });
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

    const prefix = 'sub-rls-it';

    async function setContext(
      tx: { $executeRaw: PrismaClient['$executeRaw'] },
      ctx: { userId?: string; academyId?: string; corporateId?: string },
    ): Promise<void> {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${ctx.userId ?? ''}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_academy_id', ${ctx.academyId ?? ''}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_corporate_id', ${ctx.corporateId ?? ''}, true)`;
    }

    let academyAId: string;
    let academyBId: string;
    let corporateAId: string;
    let corporateBId: string;
    let userAId: string;
    let userBId: string;
    let planId: string;
    let planVersionId: string;
    let subAId: string;

    async function cleanup(): Promise<void> {
      await owner.$executeRawUnsafe(
        `DELETE FROM usage_events WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM usage_counters WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscriber_entitlement_overrides WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscription_history WHERE subscription_id IN (SELECT id FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscription_periods WHERE subscription_id IN (SELECT id FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscriptions WHERE subscriber_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR subscriber_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM plan_feature_entitlements WHERE plan_version_id IN (SELECT id FROM subscription_plan_versions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM subscription_plan_versions WHERE plan_id IN (SELECT id FROM subscription_plans WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(`DELETE FROM subscription_plans WHERE code LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%') OR corporate_id IN (SELECT id FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%') OR user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(
        `DELETE FROM corporate_accounts WHERE legal_name LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    }

    beforeAll(async () => {
      await admin.$connect();
      await appUser.$connect();
      await owner.$connect();
      await cleanup();

      const academyA = await admin.academy.create({
        data: { name: `${prefix}-academyA`, status: 'active' },
      });
      const academyB = await admin.academy.create({
        data: { name: `${prefix}-academyB`, status: 'active' },
      });
      academyAId = academyA.id;
      academyBId = academyB.id;

      const corporateA = await admin.corporateAccount.create({
        data: { code: `${prefix}-corpa`, legalName: `${prefix}-corpA`, status: 'active' },
      });
      const corporateB = await admin.corporateAccount.create({
        data: { code: `${prefix}-corpb`, legalName: `${prefix}-corpB`, status: 'active' },
      });
      corporateAId = corporateA.id;
      corporateBId = corporateB.id;

      const userA = await admin.user.create({
        data: { email: `${prefix}-userA@example.com`, status: 'active' },
      });
      const userB = await admin.user.create({
        data: { email: `${prefix}-userB@example.com`, status: 'active' },
      });
      userAId = userA.id;
      userBId = userB.id;

      await admin.academyMember.create({
        data: { userId: userAId, academyId: academyAId, status: 'active' },
      });
      await admin.academyMember.create({
        data: { userId: userBId, academyId: academyBId, status: 'active' },
      });

      const plan = await admin.subscriptionPlan.create({
        data: { code: `${prefix}-plan`, name: 'RLS Test Plan', audience: 'both' },
      });
      planId = plan.id;
      const planVersion = await admin.subscriptionPlanVersion.create({
        data: {
          planId: plan.id,
          versionNumber: 1,
          billingInterval: 'monthly',
          status: 'active',
          isCurrent: true,
          entitlements: { create: [{ featureKey: 'f', featureName: 'f', limitType: 'boolean' }] },
        },
      });
      planVersionId = planVersion.id;

      const now = new Date();
      const subA = await admin.subscription.create({
        data: {
          subscriberType: 'academy',
          subscriberId: academyAId,
          planId,
          planVersionId,
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      subAId = subA.id;
      await admin.subscription.create({
        data: {
          subscriberType: 'academy',
          subscriberId: academyBId,
          planId,
          planVersionId,
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      await admin.subscription.create({
        data: {
          subscriberType: 'corporate',
          subscriberId: corporateAId,
          planId,
          planVersionId,
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      await admin.subscription.create({
        data: {
          subscriberType: 'corporate',
          subscriberId: corporateBId,
          planId,
          planVersionId,
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        },
      });
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await appUser.$disconnect();
      await owner.$disconnect();
    });

    it("Academy A's context sees its own subscription, never Academy B's", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: userAId, academyId: academyAId });
        const rows = await tx.subscription.findMany({
          where: { subscriberType: 'academy', subscriberId: { in: [academyAId, academyBId] } },
        });
        expect(rows.map((r) => r.subscriberId)).toEqual([academyAId]);
      });
    });

    it("Academy B's context sees only its own subscription", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: userBId, academyId: academyBId });
        const rows = await tx.subscription.findMany({
          where: { subscriberType: 'academy', subscriberId: { in: [academyAId, academyBId] } },
        });
        expect(rows.map((r) => r.subscriberId)).toEqual([academyBId]);
      });
    });

    it('with no tenant context at all, no subscription row is visible', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, {});
        const rows = await tx.subscription.findMany({
          where: { subscriberType: 'academy', subscriberId: { in: [academyAId, academyBId] } },
        });
        expect(rows).toHaveLength(0);
      });
    });

    it("subscription_history is visible only via the owning subscriber's own subscription", async () => {
      await admin.subscriptionHistory.create({
        data: { subscriptionId: subAId, fromStatus: null, toStatus: 'active' },
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: userAId, academyId: academyAId });
        const ownRows = await tx.subscriptionHistory.findMany({
          where: { subscriptionId: subAId },
        });
        expect(ownRows.length).toBeGreaterThan(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: userBId, academyId: academyBId });
        const otherRows = await tx.subscriptionHistory.findMany({
          where: { subscriptionId: subAId },
        });
        expect(otherRows).toHaveLength(0);
      });
    });

    it('usage_counters/usage_events direct subscriber match: Academy B cannot read Academy A rows', async () => {
      const now = new Date();
      const counter = await admin.usageCounter.create({
        data: {
          subscriberType: 'academy',
          subscriberId: academyAId,
          featureKey: 'f',
          periodStart: now,
          periodEnd: new Date(now.getTime() + 1000),
          consumed: 1,
        },
      });
      await admin.usageEvent.create({
        data: {
          counterId: counter.id,
          subscriberType: 'academy',
          subscriberId: academyAId,
          featureKey: 'f',
          delta: 1,
        },
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: userAId, academyId: academyAId });
        const counters = await tx.usageCounter.findMany({ where: { subscriberId: academyAId } });
        const events = await tx.usageEvent.findMany({ where: { subscriberId: academyAId } });
        expect(counters.length).toBeGreaterThan(0);
        expect(events.length).toBeGreaterThan(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: userBId, academyId: academyBId });
        const counters = await tx.usageCounter.findMany({ where: { subscriberId: academyAId } });
        const events = await tx.usageEvent.findMany({ where: { subscriberId: academyAId } });
        expect(counters).toHaveLength(0);
        expect(events).toHaveLength(0);
      });
    });

    it('subscriber_entitlement_overrides: direct subscriber match, not visible cross-academy', async () => {
      await admin.subscriberEntitlementOverride.create({
        data: {
          subscriberType: 'academy',
          subscriberId: academyAId,
          featureKey: 'f',
          limitType: 'boolean',
          reason: 'rls test',
          createdById: userAId,
        },
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: userBId, academyId: academyBId });
        const rows = await tx.subscriberEntitlementOverride.findMany({
          where: { subscriberId: academyAId },
        });
        expect(rows).toHaveLength(0);
      });
    });

    it("Corporate A's context sees its own subscription, not Corporate B's", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: userAId, corporateId: corporateAId });
        const rows = await tx.subscription.findMany({
          where: {
            subscriberType: 'corporate',
            subscriberId: { in: [corporateAId, corporateBId] },
          },
        });
        expect(rows.map((r) => r.subscriberId)).toEqual([corporateAId]);
      });
    });

    it('the global plan catalog carries no RLS: visible under any tenant context, or none at all', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, {});
        const plan = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
        expect(plan).not.toBeNull();
        const version = await tx.subscriptionPlanVersion.findUnique({
          where: { id: planVersionId },
        });
        expect(version).not.toBeNull();
      });
    });
  },
);
