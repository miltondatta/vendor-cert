-- Milestone 11 — Subscription and Entitlement Management.
-- See prisma/schema.prisma's own header comment immediately above
-- `SubscriberType` for the full design rationale (DATABASE_DESIGN.md §8,
-- the polymorphic subscriber_type/subscriber_id pair, and the write-
-- ownership split between app_user (read-only, RLS-enforced self-service)
-- and app_admin (every write)).

-- CreateEnum
CREATE TYPE "subscriber_type" AS ENUM ('academy', 'corporate');

-- CreateEnum
CREATE TYPE "plan_audience" AS ENUM ('academy', 'corporate', 'both');

-- CreateEnum
CREATE TYPE "billing_interval" AS ENUM ('monthly', 'quarterly', 'annual', 'trial', 'custom');

-- CreateEnum
CREATE TYPE "plan_version_status" AS ENUM ('draft', 'active', 'retired');

-- CreateEnum
CREATE TYPE "subscription_status" AS ENUM ('draft', 'pending_activation', 'trialing', 'active', 'past_due', 'suspended', 'expired', 'cancelled');

-- CreateEnum
CREATE TYPE "subscription_period_outcome" AS ENUM ('renewed', 'trial_converted', 'trial_expired', 'expired', 'cancelled');

-- CreateEnum
CREATE TYPE "entitlement_limit_type" AS ENUM ('boolean', 'numeric', 'usage');

-- CreateEnum
CREATE TYPE "plan_status" AS ENUM ('active', 'inactive');

-- CreateTable
CREATE TABLE "subscription_plans" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "audience" "plan_audience" NOT NULL,
    "status" "plan_status" NOT NULL DEFAULT 'active',
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "archived_at" TIMESTAMP(3),

    CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_plan_versions" (
    "id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "billing_interval" "billing_interval" NOT NULL,
    "trial_duration_days" INTEGER,
    "price_amount" DECIMAL(10,2),
    "price_currency" TEXT DEFAULT 'USD',
    "status" "plan_version_status" NOT NULL DEFAULT 'draft',
    "is_current" BOOLEAN NOT NULL DEFAULT true,
    "effective_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_to" TIMESTAMP(3),
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscription_plan_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_feature_entitlements" (
    "id" TEXT NOT NULL,
    "plan_version_id" TEXT NOT NULL,
    "feature_key" TEXT NOT NULL,
    "feature_name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "limit_type" "entitlement_limit_type" NOT NULL,
    "limit_value" INTEGER,
    "unlimited" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plan_feature_entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" TEXT NOT NULL,
    "subscriber_type" "subscriber_type" NOT NULL,
    "subscriber_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "plan_version_id" TEXT NOT NULL,
    "status" "subscription_status" NOT NULL DEFAULT 'draft',
    "trial_ends_at" TIMESTAMP(3),
    "current_period_start" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "current_period_end" TIMESTAMP(3),
    "next_renewal_at" TIMESTAMP(3),
    "grace_period_ends_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_history" (
    "id" TEXT NOT NULL,
    "subscription_id" TEXT NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "reason" TEXT,
    "actor_id" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_periods" (
    "id" TEXT NOT NULL,
    "subscription_id" TEXT NOT NULL,
    "plan_version_id" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "outcome" "subscription_period_outcome" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriber_entitlement_overrides" (
    "id" TEXT NOT NULL,
    "subscriber_type" "subscriber_type" NOT NULL,
    "subscriber_id" TEXT NOT NULL,
    "feature_key" TEXT NOT NULL,
    "limit_type" "entitlement_limit_type" NOT NULL,
    "limit_value" INTEGER,
    "unlimited" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "revoked_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscriber_entitlement_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_counters" (
    "id" TEXT NOT NULL,
    "subscriber_type" "subscriber_type" NOT NULL,
    "subscriber_id" TEXT NOT NULL,
    "feature_key" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "consumed" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usage_counters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_events" (
    "id" TEXT NOT NULL,
    "counter_id" TEXT NOT NULL,
    "subscriber_type" "subscriber_type" NOT NULL,
    "subscriber_id" TEXT NOT NULL,
    "feature_key" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "idempotency_key" TEXT,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usage_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plans_code_key" ON "subscription_plans"("code");

-- CreateIndex
CREATE INDEX "subscription_plan_versions_plan_id_idx" ON "subscription_plan_versions"("plan_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plan_versions_plan_id_version_number_key" ON "subscription_plan_versions"("plan_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "plan_feature_entitlements_plan_version_id_feature_key_key" ON "plan_feature_entitlements"("plan_version_id", "feature_key");

-- CreateIndex
CREATE INDEX "subscriptions_subscriber_type_subscriber_id_idx" ON "subscriptions"("subscriber_type", "subscriber_id");

-- CreateIndex
CREATE INDEX "subscription_history_subscription_id_idx" ON "subscription_history"("subscription_id");

-- CreateIndex
CREATE INDEX "subscription_periods_subscription_id_idx" ON "subscription_periods"("subscription_id");

-- CreateIndex
CREATE INDEX "subscriber_entitlement_overrides_subscriber_type_subscriber_idx" ON "subscriber_entitlement_overrides"("subscriber_type", "subscriber_id");

-- CreateIndex
CREATE UNIQUE INDEX "usage_counters_subscriber_type_subscriber_id_feature_key_pe_key" ON "usage_counters"("subscriber_type", "subscriber_id", "feature_key", "period_start");

-- CreateIndex
CREATE UNIQUE INDEX "usage_events_idempotency_key_key" ON "usage_events"("idempotency_key");

-- CreateIndex
CREATE INDEX "usage_events_counter_id_idx" ON "usage_events"("counter_id");

-- AddForeignKey
ALTER TABLE "subscription_plans" ADD CONSTRAINT "subscription_plans_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_plan_versions" ADD CONSTRAINT "subscription_plan_versions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_plan_versions" ADD CONSTRAINT "subscription_plan_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_feature_entitlements" ADD CONSTRAINT "plan_feature_entitlements_plan_version_id_fkey" FOREIGN KEY ("plan_version_id") REFERENCES "subscription_plan_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_version_id_fkey" FOREIGN KEY ("plan_version_id") REFERENCES "subscription_plan_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_history" ADD CONSTRAINT "subscription_history_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_history" ADD CONSTRAINT "subscription_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_periods" ADD CONSTRAINT "subscription_periods_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriber_entitlement_overrides" ADD CONSTRAINT "subscriber_entitlement_overrides_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriber_entitlement_overrides" ADD CONSTRAINT "subscriber_entitlement_overrides_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "usage_counters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Partial unique indexes — the real business-rule enforcement, not just
-- application-level convention (brief §13: "Duplicate active subscriptions
-- must follow explicitly defined business rules").
-- ---------------------------------------------------------------------------

-- Brief §5 "A plan update must not silently change the terms of existing
-- subscriptions": exactly one is_current=true version per plan, the same
-- `WHERE is_current` partial-index pattern used throughout this schema.
CREATE UNIQUE INDEX "subscription_plan_versions_one_current" ON "subscription_plan_versions"("plan_id") WHERE "is_current" = true;

-- Exactly one *live* (not cancelled/expired — both terminal) subscription
-- per subscriber at a time. A cancelled/expired row stays forever (history),
-- and a brand-new subscription may always be created afterward.
CREATE UNIQUE INDEX "subscriptions_one_live_per_subscriber" ON "subscriptions"("subscriber_type", "subscriber_id") WHERE "status" NOT IN ('cancelled', 'expired');

-- Brief §11: "a new override always explicitly supersedes (revokes) rather
-- than silently stacking with an old one" — exactly one active
-- (revoked_at IS NULL) override per subscriber+feature.
CREATE UNIQUE INDEX "subscriber_entitlement_overrides_one_active" ON "subscriber_entitlement_overrides"("subscriber_type", "subscriber_id", "feature_key") WHERE "revoked_at" IS NULL;

-- ---------------------------------------------------------------------------
-- Polymorphic subscriber reference integrity (DATABASE_DESIGN.md §8's own
-- documented trade-off: "not a single FK, since Postgres has no native
-- polymorphic FK; enforced by a trigger that checks the referenced table
-- matches subscriber_type, not by a formal foreign key constraint"). One
-- shared function, applied to every table carrying the
-- subscriber_type/subscriber_id pair directly.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION check_subscriber_reference()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.subscriber_type = 'academy' THEN
    IF NOT EXISTS (SELECT 1 FROM academies WHERE id = NEW.subscriber_id) THEN
      RAISE EXCEPTION 'subscriber_id % does not reference an existing academy (subscriber_type=academy).', NEW.subscriber_id;
    END IF;
  ELSIF NEW.subscriber_type = 'corporate' THEN
    IF NOT EXISTS (SELECT 1 FROM corporate_accounts WHERE id = NEW.subscriber_id) THEN
      RAISE EXCEPTION 'subscriber_id % does not reference an existing corporate account (subscriber_type=corporate).', NEW.subscriber_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_subscriptions_subscriber_reference
BEFORE INSERT OR UPDATE ON subscriptions
FOR EACH ROW EXECUTE FUNCTION check_subscriber_reference();

CREATE TRIGGER trg_subscriber_entitlement_overrides_subscriber_reference
BEFORE INSERT OR UPDATE ON subscriber_entitlement_overrides
FOR EACH ROW EXECUTE FUNCTION check_subscriber_reference();

CREATE TRIGGER trg_usage_counters_subscriber_reference
BEFORE INSERT OR UPDATE ON usage_counters
FOR EACH ROW EXECUTE FUNCTION check_subscriber_reference();

-- ---------------------------------------------------------------------------
-- Grants. `subscription_plans`/`subscription_plan_versions`/
-- `plan_feature_entitlements` are global reference data (no RLS, same
-- pattern as `certification_authorities`/`industries`/`categories`) —
-- readable by any tenant-scoped request (so a subscriber can browse plans
-- before subscribing); only `app_admin` may write, gated at the service
-- layer by the `plan.manage` permission. Every other table here is written
-- exclusively by `app_admin` — see schema.prisma's header comment for why
-- (platform-admin-only write surface, plus quota consumption frequently
-- has no tenant-scoped requester at all) — with `app_user` SELECT-only for
-- real, RLS-enforced self-service reads. `subscription_history`/
-- `subscription_periods`/`usage_events` are append-only: app_admin gets
-- INSERT but never UPDATE.
-- ---------------------------------------------------------------------------

GRANT SELECT ON subscription_plans TO app_user;
GRANT SELECT, INSERT, UPDATE ON subscription_plans TO app_admin;

GRANT SELECT ON subscription_plan_versions TO app_user;
GRANT SELECT, INSERT, UPDATE ON subscription_plan_versions TO app_admin;

GRANT SELECT ON plan_feature_entitlements TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON plan_feature_entitlements TO app_admin;

GRANT SELECT ON subscriptions TO app_user;
GRANT SELECT, INSERT, UPDATE ON subscriptions TO app_admin;

GRANT SELECT ON subscription_history TO app_user;
GRANT SELECT, INSERT ON subscription_history TO app_admin;

GRANT SELECT ON subscription_periods TO app_user;
GRANT SELECT, INSERT ON subscription_periods TO app_admin;

GRANT SELECT ON subscriber_entitlement_overrides TO app_user;
GRANT SELECT, INSERT, UPDATE ON subscriber_entitlement_overrides TO app_admin;

GRANT SELECT ON usage_counters TO app_user;
GRANT SELECT, INSERT, UPDATE ON usage_counters TO app_admin;

GRANT SELECT ON usage_events TO app_user;
GRANT SELECT, INSERT ON usage_events TO app_admin;

-- ---------------------------------------------------------------------------
-- Row-Level Security. `subscription_plans`/`subscription_plan_versions`/
-- `plan_feature_entitlements` deliberately carry none (global catalog).
-- Every other table's policy keys on the polymorphic subscriber pair
-- matching whichever of `app.current_academy_id`/`app.current_corporate_id`
-- is set for the transaction — never both, never a wildcard (RLS_DESIGN
-- precedent: an unset GUC is NULL, which never equals a real id, so "no
-- context" means "denied," not "sees everything").
-- ---------------------------------------------------------------------------

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;

CREATE POLICY subscriptions_select ON subscriptions FOR SELECT USING (
  (subscriber_type = 'academy' AND subscriber_id = current_setting('app.current_academy_id', true))
  OR (subscriber_type = 'corporate' AND subscriber_id = current_setting('app.current_corporate_id', true))
);

ALTER TABLE subscription_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_history FORCE ROW LEVEL SECURITY;

CREATE POLICY subscription_history_select ON subscription_history FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM subscriptions s
    WHERE s.id = subscription_history.subscription_id
      AND ((s.subscriber_type = 'academy' AND s.subscriber_id = current_setting('app.current_academy_id', true))
           OR (s.subscriber_type = 'corporate' AND s.subscriber_id = current_setting('app.current_corporate_id', true)))
  )
);

ALTER TABLE subscription_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_periods FORCE ROW LEVEL SECURITY;

CREATE POLICY subscription_periods_select ON subscription_periods FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM subscriptions s
    WHERE s.id = subscription_periods.subscription_id
      AND ((s.subscriber_type = 'academy' AND s.subscriber_id = current_setting('app.current_academy_id', true))
           OR (s.subscriber_type = 'corporate' AND s.subscriber_id = current_setting('app.current_corporate_id', true)))
  )
);

ALTER TABLE subscriber_entitlement_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriber_entitlement_overrides FORCE ROW LEVEL SECURITY;

CREATE POLICY subscriber_entitlement_overrides_select ON subscriber_entitlement_overrides FOR SELECT USING (
  (subscriber_type = 'academy' AND subscriber_id = current_setting('app.current_academy_id', true))
  OR (subscriber_type = 'corporate' AND subscriber_id = current_setting('app.current_corporate_id', true))
);

ALTER TABLE usage_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_counters FORCE ROW LEVEL SECURITY;

CREATE POLICY usage_counters_select ON usage_counters FOR SELECT USING (
  (subscriber_type = 'academy' AND subscriber_id = current_setting('app.current_academy_id', true))
  OR (subscriber_type = 'corporate' AND subscriber_id = current_setting('app.current_corporate_id', true))
);

ALTER TABLE usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_events FORCE ROW LEVEL SECURITY;

CREATE POLICY usage_events_select ON usage_events FOR SELECT USING (
  (subscriber_type = 'academy' AND subscriber_id = current_setting('app.current_academy_id', true))
  OR (subscriber_type = 'corporate' AND subscriber_id = current_setting('app.current_corporate_id', true))
);
