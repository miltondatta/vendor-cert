-- Milestone 15 Part C — Controlled External Integration Framework.
-- CreateEnum
CREATE TYPE "webhook_owner_type" AS ENUM ('platform', 'academy', 'corporate');

-- CreateEnum
CREATE TYPE "webhook_subscription_status" AS ENUM ('active', 'disabled');

-- CreateEnum
CREATE TYPE "webhook_delivery_status" AS ENUM ('pending', 'delivered', 'failed', 'abandoned');

-- CreateTable
CREATE TABLE "webhook_subscriptions" (
    "id" TEXT NOT NULL,
    "owner_type" "webhook_owner_type" NOT NULL,
    "academy_id" TEXT,
    "corporate_id" TEXT,
    "url" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "event_types" TEXT[],
    "status" "webhook_subscription_status" NOT NULL DEFAULT 'active',
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "webhook_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_deliveries" (
    "id" TEXT NOT NULL,
    "subscription_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "webhook_delivery_status" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "response_status" INTEGER,
    "delivered_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "webhook_subscriptions_academy_id_idx" ON "webhook_subscriptions"("academy_id");

-- CreateIndex
CREATE INDEX "webhook_subscriptions_corporate_id_idx" ON "webhook_subscriptions"("corporate_id");

-- CreateIndex
CREATE INDEX "webhook_deliveries_subscription_id_idx" ON "webhook_deliveries"("subscription_id");

-- AddForeignKey
ALTER TABLE "webhook_subscriptions" ADD CONSTRAINT "webhook_subscriptions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "webhook_subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Brief §16 — a subscription belongs to exactly one owner; ownerType and
-- which nullable id is populated must always agree (a plain CHECK, not a
-- trigger, since both columns live on the same row).
ALTER TABLE "webhook_subscriptions" ADD CONSTRAINT "webhook_subscriptions_owner_shape" CHECK (
  (owner_type = 'platform' AND academy_id IS NULL AND corporate_id IS NULL)
  OR (owner_type = 'academy' AND academy_id IS NOT NULL AND corporate_id IS NULL)
  OR (owner_type = 'corporate' AND corporate_id IS NOT NULL AND academy_id IS NULL)
);

-- RLS: a platform-owned subscription (both ids null) is reachable only
-- through AdminPrismaService (BYPASSRLS), the same precedent every other
-- platform-only table in this schema uses — no tenant-context GUC exists
-- for "platform" the way app.current_academy_id/app.current_corporate_id do.
ALTER TABLE "webhook_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "webhook_subscriptions" FORCE ROW LEVEL SECURITY;

CREATE POLICY webhook_subscriptions_select ON webhook_subscriptions FOR SELECT USING (
  academy_id = current_setting('app.current_academy_id', true)
  OR corporate_id = current_setting('app.current_corporate_id', true)
);
CREATE POLICY webhook_subscriptions_insert ON webhook_subscriptions FOR INSERT WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
  OR corporate_id = current_setting('app.current_corporate_id', true)
);
CREATE POLICY webhook_subscriptions_update ON webhook_subscriptions FOR UPDATE USING (
  academy_id = current_setting('app.current_academy_id', true)
  OR corporate_id = current_setting('app.current_corporate_id', true)
) WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
  OR corporate_id = current_setting('app.current_corporate_id', true)
);

ALTER TABLE "webhook_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "webhook_deliveries" FORCE ROW LEVEL SECURITY;

CREATE POLICY webhook_deliveries_select ON webhook_deliveries FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM webhook_subscriptions s
    WHERE s.id = webhook_deliveries.subscription_id
      AND (s.academy_id = current_setting('app.current_academy_id', true)
           OR s.corporate_id = current_setting('app.current_corporate_id', true))
  )
);

GRANT SELECT, INSERT, UPDATE ON webhook_subscriptions TO app_user, app_admin;
GRANT SELECT, INSERT, UPDATE ON webhook_deliveries TO app_user, app_admin;
