-- CreateEnum
CREATE TYPE "order_buyer_type" AS ENUM ('candidate', 'academy', 'corporate');

-- CreateEnum
CREATE TYPE "product_seller_type" AS ENUM ('platform', 'academy');

-- CreateEnum
CREATE TYPE "product_type" AS ENUM ('subscription_plan', 'examination_package', 'exam_attempt_credit', 'certification_prep_package', 'digital_service');

-- CreateEnum
CREATE TYPE "product_status" AS ENUM ('draft', 'active', 'inactive', 'archived');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('draft', 'pending_payment', 'payment_processing', 'paid', 'partially_refunded', 'refunded', 'cancelled', 'expired', 'failed');

-- CreateEnum
CREATE TYPE "order_line_fulfillment_status" AS ENUM ('pending', 'fulfilled', 'failed', 'reversed');

-- CreateEnum
CREATE TYPE "payment_transaction_status" AS ENUM ('pending', 'requires_action', 'successful', 'failed', 'cancelled', 'refunded', 'partially_refunded', 'chargeback');

-- CreateEnum
CREATE TYPE "webhook_processing_status" AS ENUM ('received', 'verified', 'processed', 'failed', 'ignored');

-- CreateEnum
CREATE TYPE "discount_type" AS ENUM ('fixed', 'percentage');

-- CreateEnum
CREATE TYPE "discount_status" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "commission_scope" AS ENUM ('global', 'industry', 'academy');

-- CreateEnum
CREATE TYPE "commission_basis" AS ENUM ('percentage', 'fixed', 'tiered');

-- CreateEnum
CREATE TYPE "commission_status" AS ENUM ('pending', 'finalized', 'reversed');

-- CreateEnum
CREATE TYPE "refund_status" AS ENUM ('requested', 'approved', 'processing', 'completed', 'failed', 'rejected');

-- CreateEnum
CREATE TYPE "payout_status" AS ENUM ('pending', 'approved', 'processing', 'paid', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "invoice_status" AS ENUM ('issued', 'paid', 'void', 'refunded');

-- CreateEnum
CREATE TYPE "ledger_entry_type" AS ENUM ('order_payment', 'refund', 'commission', 'commission_reversal', 'payout', 'adjustment');

-- CreateEnum
CREATE TYPE "reconciliation_status" AS ENUM ('pending', 'reconciled', 'discrepancy');

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "product_type" "product_type" NOT NULL,
    "seller_type" "product_seller_type" NOT NULL,
    "seller_academy_id" TEXT,
    "allowed_buyer_types" "order_buyer_type"[],
    "subscription_plan_id" TEXT,
    "examination_id" TEXT,
    "attempt_credits" INTEGER,
    "price_amount" DECIMAL(10,2),
    "price_currency" TEXT DEFAULT 'USD',
    "tax_config_ref" TEXT,
    "status" "product_status" NOT NULL DEFAULT 'draft',
    "valid_from" TIMESTAMP(3),
    "valid_to" TIMESTAMP(3),
    "metadata" JSONB,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "archived_at" TIMESTAMP(3),

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "order_number" TEXT NOT NULL,
    "buyer_type" "order_buyer_type" NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "placed_by_id" TEXT,
    "currency" TEXT NOT NULL,
    "subtotal_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "order_status" NOT NULL DEFAULT 'draft',
    "coupon_id" TEXT,
    "expires_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancellation_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_lines" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "product_name_snapshot" TEXT NOT NULL,
    "product_code_snapshot" TEXT NOT NULL,
    "product_type_snapshot" "product_type" NOT NULL,
    "seller_academy_id" TEXT,
    "unit_price_amount" DECIMAL(12,2) NOT NULL,
    "unit_price_currency" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "discount_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tax_basis" TEXT,
    "line_total_amount" DECIMAL(12,2) NOT NULL,
    "fulfillment_status" "order_line_fulfillment_status" NOT NULL DEFAULT 'pending',
    "fulfilled_at" TIMESTAMP(3),
    "fulfillment_reference" TEXT,
    "config_snapshot" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_transactions" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_transaction_id" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "payment_transaction_status" NOT NULL DEFAULT 'pending',
    "failure_reason" TEXT,
    "raw_provider_status" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "confirmed_at" TIMESTAMP(3),

    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" TEXT NOT NULL,
    "payment_transaction_id" TEXT NOT NULL,
    "order_line_id" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_events" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "signature_verified" BOOLEAN NOT NULL,
    "processing_status" "webhook_processing_status" NOT NULL DEFAULT 'received',
    "payload_sanitized" JSONB,
    "processing_result" TEXT,
    "error_message" TEXT,
    "payment_transaction_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupons" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "discount_type" "discount_type" NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "valid_from" TIMESTAMP(3),
    "valid_to" TIMESTAMP(3),
    "usage_limit" INTEGER,
    "usage_count" INTEGER NOT NULL DEFAULT 0,
    "min_purchase_amount" DECIMAL(12,2),
    "max_discount_amount" DECIMAL(12,2),
    "eligible_buyer_types" "order_buyer_type"[],
    "eligible_product_ids" TEXT[],
    "status" "discount_status" NOT NULL DEFAULT 'active',
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupon_redemptions" (
    "id" TEXT NOT NULL,
    "coupon_id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "buyer_type" "order_buyer_type" NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "discount_amount" DECIMAL(12,2) NOT NULL,
    "redeemed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_rules" (
    "id" TEXT NOT NULL,
    "scope" "commission_scope" NOT NULL,
    "academy_id" TEXT,
    "industry_id" TEXT,
    "basis" "commission_basis" NOT NULL,
    "rate" DECIMAL(6,4),
    "fixed_amount" DECIMAL(12,2),
    "tiers" JSONB,
    "product_types" "product_type"[],
    "priority" INTEGER NOT NULL DEFAULT 0,
    "status" "discount_status" NOT NULL DEFAULT 'active',
    "effective_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_to" TIMESTAMP(3),
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "commission_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commissions" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "order_line_id" TEXT NOT NULL,
    "seller_academy_id" TEXT NOT NULL,
    "commission_rule_id" TEXT,
    "basis_snapshot" JSONB NOT NULL,
    "currency" TEXT NOT NULL,
    "gross_amount" DECIMAL(12,2) NOT NULL,
    "commission_amount" DECIMAL(12,2) NOT NULL,
    "seller_net_amount" DECIMAL(12,2) NOT NULL,
    "status" "commission_status" NOT NULL DEFAULT 'pending',
    "calculated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversed_at" TIMESTAMP(3),
    "reversal_reason" TEXT,
    "payout_id" TEXT,

    CONSTRAINT "commissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" TEXT NOT NULL,
    "payment_transaction_id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "order_line_id" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "refund_status" NOT NULL DEFAULT 'requested',
    "requested_by_id" TEXT NOT NULL,
    "approved_by_id" TEXT,
    "provider_refund_id" TEXT,
    "failure_reason" TEXT,
    "entitlement_action_taken" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payouts" (
    "id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "requested_amount" DECIMAL(12,2) NOT NULL,
    "payable_amount" DECIMAL(12,2),
    "fee_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL,
    "status" "payout_status" NOT NULL DEFAULT 'pending',
    "requested_by_id" TEXT,
    "approved_by_id" TEXT,
    "provider_payout_reference" TEXT,
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "approved_at" TIMESTAMP(3),
    "paid_at" TIMESTAMP(3),

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "order_id" TEXT,
    "payout_id" TEXT,
    "seller_snapshot" JSONB NOT NULL,
    "buyer_snapshot" JSONB NOT NULL,
    "currency" TEXT NOT NULL,
    "subtotal_amount" DECIMAL(12,2) NOT NULL,
    "discount_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(12,2) NOT NULL,
    "payment_status" TEXT NOT NULL,
    "status" "invoice_status" NOT NULL DEFAULT 'issued',
    "refund_id" TEXT,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" TEXT NOT NULL,
    "entry_type" "ledger_entry_type" NOT NULL,
    "reference_type" TEXT NOT NULL,
    "reference_id" TEXT NOT NULL,
    "academy_id" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "description" TEXT,
    "reversal_of_entry_id" TEXT,
    "payout_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_records" (
    "id" TEXT NOT NULL,
    "reference_type" TEXT NOT NULL,
    "reference_id" TEXT NOT NULL,
    "status" "reconciliation_status" NOT NULL DEFAULT 'pending',
    "discrepancy_notes" TEXT,
    "reconciled_at" TIMESTAMP(3),
    "reconciled_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reconciliation_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "products_code_key" ON "products"("code");

-- CreateIndex
CREATE INDEX "products_seller_academy_id_idx" ON "products"("seller_academy_id");

-- CreateIndex
CREATE INDEX "products_product_type_status_idx" ON "products"("product_type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "orders_order_number_key" ON "orders"("order_number");

-- CreateIndex
CREATE INDEX "orders_buyer_type_buyer_id_idx" ON "orders"("buyer_type", "buyer_id");

-- CreateIndex
CREATE INDEX "orders_status_idx" ON "orders"("status");

-- CreateIndex
CREATE INDEX "order_lines_order_id_idx" ON "order_lines"("order_id");

-- CreateIndex
CREATE INDEX "order_lines_product_id_idx" ON "order_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_provider_transaction_id_key" ON "payment_transactions"("provider_transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_idempotency_key_key" ON "payment_transactions"("idempotency_key");

-- CreateIndex
CREATE INDEX "payment_transactions_order_id_idx" ON "payment_transactions"("order_id");

-- CreateIndex
CREATE INDEX "payment_transactions_status_idx" ON "payment_transactions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_allocations_payment_transaction_id_order_line_id_key" ON "payment_allocations"("payment_transaction_id", "order_line_id");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_events_provider_provider_event_id_key" ON "webhook_events"("provider", "provider_event_id");

-- CreateIndex
CREATE UNIQUE INDEX "coupons_code_key" ON "coupons"("code");

-- CreateIndex
CREATE UNIQUE INDEX "coupon_redemptions_order_id_key" ON "coupon_redemptions"("order_id");

-- CreateIndex
CREATE INDEX "commission_rules_scope_status_priority_idx" ON "commission_rules"("scope", "status", "priority");

-- CreateIndex
CREATE UNIQUE INDEX "commissions_order_line_id_key" ON "commissions"("order_line_id");

-- CreateIndex
CREATE INDEX "commissions_seller_academy_id_status_idx" ON "commissions"("seller_academy_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_provider_refund_id_key" ON "refunds"("provider_refund_id");

-- CreateIndex
CREATE INDEX "refunds_payment_transaction_id_idx" ON "refunds"("payment_transaction_id");

-- CreateIndex
CREATE INDEX "refunds_order_id_idx" ON "refunds"("order_id");

-- CreateIndex
CREATE INDEX "payouts_academy_id_status_idx" ON "payouts"("academy_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoice_number_key" ON "invoices"("invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_order_id_key" ON "invoices"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_payout_id_key" ON "invoices"("payout_id");

-- CreateIndex
CREATE INDEX "ledger_entries_academy_id_idx" ON "ledger_entries"("academy_id");

-- CreateIndex
CREATE INDEX "ledger_entries_reference_type_reference_id_idx" ON "ledger_entries"("reference_type", "reference_id");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliation_records_reference_type_reference_id_key" ON "reconciliation_records"("reference_type", "reference_id");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_seller_academy_id_fkey" FOREIGN KEY ("seller_academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_subscription_plan_id_fkey" FOREIGN KEY ("subscription_plan_id") REFERENCES "subscription_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_examination_id_fkey" FOREIGN KEY ("examination_id") REFERENCES "examinations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_placed_by_id_fkey" FOREIGN KEY ("placed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_transaction_id_fkey" FOREIGN KEY ("payment_transaction_id") REFERENCES "payment_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_payment_transaction_id_fkey" FOREIGN KEY ("payment_transaction_id") REFERENCES "payment_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_industry_id_fkey" FOREIGN KEY ("industry_id") REFERENCES "industries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_seller_academy_id_fkey" FOREIGN KEY ("seller_academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_commission_rule_id_fkey" FOREIGN KEY ("commission_rule_id") REFERENCES "commission_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "payouts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_transaction_id_fkey" FOREIGN KEY ("payment_transaction_id") REFERENCES "payment_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "order_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "payouts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_reversal_of_entry_id_fkey" FOREIGN KEY ("reversal_of_entry_id") REFERENCES "ledger_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_records" ADD CONSTRAINT "reconciliation_records_reconciled_by_id_fkey" FOREIGN KEY ("reconciled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Milestone 12 — Commerce, Payments and Financial Management.
-- See prisma/schema.prisma's own Milestone 12 header comment immediately
-- above `OrderBuyerType` for the full design rationale.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Partial unique indexes — real business-rule enforcement.
-- ---------------------------------------------------------------------------

-- Brief §8 idempotency mechanism (DATABASE_DESIGN.md §2.C): one row per
-- gateway event id, scoped per provider (two different providers could in
-- principle reuse the same event-id shape).
CREATE UNIQUE INDEX "webhook_events_provider_event" ON "webhook_events"("provider", "provider_event_id");

-- ---------------------------------------------------------------------------
-- Polymorphic buyer reference integrity (same documented trade-off as
-- Milestone 11's `check_subscriber_reference` — Postgres has no native
-- polymorphic FK). `order_buyer_type='candidate'` resolves against `users`,
-- not a separate candidate table (Milestone 09 never created one — a
-- candidate is a `users` row with a `candidate_profiles` row, and
-- `buyer_id` only needs the stable identity, same as every other
-- candidate-id FK in this schema).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION check_order_buyer_reference()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.buyer_type = 'candidate' THEN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.buyer_id) THEN
      RAISE EXCEPTION 'buyer_id % does not reference an existing user (buyer_type=candidate).', NEW.buyer_id;
    END IF;
  ELSIF NEW.buyer_type = 'academy' THEN
    IF NOT EXISTS (SELECT 1 FROM academies WHERE id = NEW.buyer_id) THEN
      RAISE EXCEPTION 'buyer_id % does not reference an existing academy (buyer_type=academy).', NEW.buyer_id;
    END IF;
  ELSIF NEW.buyer_type = 'corporate' THEN
    IF NOT EXISTS (SELECT 1 FROM corporate_accounts WHERE id = NEW.buyer_id) THEN
      RAISE EXCEPTION 'buyer_id % does not reference an existing corporate account (buyer_type=corporate).', NEW.buyer_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_orders_buyer_reference
BEFORE INSERT OR UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION check_order_buyer_reference();

-- ---------------------------------------------------------------------------
-- Grants.
--
-- `products`: both app_user (tenant-scoped, academy-owned rows only, gated
-- by `mkt.manage`) and app_admin (platform-owned rows, gated by
-- `financial.manage`) may write — the same dual-writer, RLS-distinguished
-- shape `certifications` already established in Milestone 06.
--
-- Every other table here is a cross-tenant financial-transaction record
-- (an order can span several academies' products in one checkout,
-- DATABASE_DESIGN.md §8) or has no tenant context at all (a webhook
-- delivery) — written exclusively by app_admin, the same write-ownership
-- split Milestone 11 established for its own cross-tenant tables, with
-- app_user given real, RLS-enforced SELECT-only self-service reads where a
-- tenant genuinely owns a slice of the data (orders, order lines,
-- payments, commissions, refunds, payouts, invoices, ledger entries).
--
-- `coupons`/`coupon_redemptions`/`commission_rules`/`webhook_events`/
-- `reconciliation_records` carry no app_user grant at all (no tenant
-- self-service need exists for any of them) — the same "no RLS, no
-- app_user grant, reachable only through the permission-gated admin
-- service" pattern `academy_applications` already established in
-- Milestone 04. `ledger_entries` is genuinely append-only for app_admin
-- too (brief §17: "do not silently modify completed financial entries") —
-- INSERT only, never UPDATE/DELETE.
-- ---------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE ON products TO app_user;
GRANT SELECT, INSERT, UPDATE ON products TO app_admin;

GRANT SELECT ON orders TO app_user;
GRANT SELECT, INSERT, UPDATE ON orders TO app_admin;

GRANT SELECT ON order_lines TO app_user;
GRANT SELECT, INSERT, UPDATE ON order_lines TO app_admin;

GRANT SELECT ON payment_transactions TO app_user;
GRANT SELECT, INSERT, UPDATE ON payment_transactions TO app_admin;

GRANT SELECT ON payment_allocations TO app_user;
GRANT SELECT, INSERT ON payment_allocations TO app_admin;

GRANT SELECT, INSERT, UPDATE ON webhook_events TO app_admin;

GRANT SELECT, INSERT, UPDATE ON coupons TO app_admin;
GRANT SELECT, INSERT ON coupon_redemptions TO app_admin;
GRANT SELECT, INSERT, UPDATE ON commission_rules TO app_admin;

GRANT SELECT ON commissions TO app_user;
GRANT SELECT, INSERT, UPDATE ON commissions TO app_admin;

GRANT SELECT ON refunds TO app_user;
GRANT SELECT, INSERT, UPDATE ON refunds TO app_admin;

GRANT SELECT ON payouts TO app_user;
GRANT SELECT, INSERT, UPDATE ON payouts TO app_admin;

GRANT SELECT ON invoices TO app_user;
GRANT SELECT, INSERT, UPDATE ON invoices TO app_admin;

GRANT SELECT ON ledger_entries TO app_user;
GRANT SELECT, INSERT ON ledger_entries TO app_admin;

GRANT SELECT, INSERT, UPDATE ON reconciliation_records TO app_admin;

-- ---------------------------------------------------------------------------
-- Row-Level Security.
-- ---------------------------------------------------------------------------

-- `products`: owner_type-aware, the same shape `certifications` (Milestone
-- 06) already established — a platform-owned row is visible unconditionally,
-- an academy-owned row only within that academy's own tenant context.
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;

CREATE POLICY products_select ON products FOR SELECT USING (
  seller_type = 'platform'
  OR (seller_type = 'academy' AND seller_academy_id = current_setting('app.current_academy_id', true))
);

CREATE POLICY products_insert ON products FOR INSERT WITH CHECK (
  seller_type = 'platform'
  OR (seller_type = 'academy' AND seller_academy_id = current_setting('app.current_academy_id', true))
);

CREATE POLICY products_update ON products FOR UPDATE USING (
  seller_type = 'platform'
  OR (seller_type = 'academy' AND seller_academy_id = current_setting('app.current_academy_id', true))
);

-- `orders`: buyer-only visibility (candidate/academy/corporate). A seller
-- Academy never sees another party's whole order through this table — it
-- sees its own slice of a sale through `order_lines`/`commissions`/
-- `ledger_entries` instead (see below), so an order spanning several
-- academies' products never leaks one seller's totals to another.
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;

CREATE POLICY orders_select ON orders FOR SELECT USING (
  (buyer_type = 'academy' AND buyer_id = current_setting('app.current_academy_id', true))
  OR (buyer_type = 'corporate' AND buyer_id = current_setting('app.current_corporate_id', true))
  OR (buyer_type = 'candidate' AND buyer_id = current_setting('app.current_user_id', true))
);

-- `order_lines`: visible via the parent order's buyer, OR directly to the
-- line's own seller Academy (its own line only, never a sibling line sold
-- by a different academy in the same order).
ALTER TABLE order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_lines FORCE ROW LEVEL SECURITY;

CREATE POLICY order_lines_select ON order_lines FOR SELECT USING (
  (seller_academy_id IS NOT NULL AND seller_academy_id = current_setting('app.current_academy_id', true))
  OR EXISTS (
    SELECT 1 FROM orders o
    WHERE o.id = order_lines.order_id
      AND ((o.buyer_type = 'academy' AND o.buyer_id = current_setting('app.current_academy_id', true))
           OR (o.buyer_type = 'corporate' AND o.buyer_id = current_setting('app.current_corporate_id', true))
           OR (o.buyer_type = 'candidate' AND o.buyer_id = current_setting('app.current_user_id', true)))
  )
);

-- `payment_transactions`/`payment_allocations`: buyer-only (joined through
-- orders) — a seller Academy's own financial picture comes from
-- `commissions`/`ledger_entries`, which carry its own `academy_id`
-- directly, not from the buyer's raw payment detail.
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_transactions FORCE ROW LEVEL SECURITY;

CREATE POLICY payment_transactions_select ON payment_transactions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM orders o
    WHERE o.id = payment_transactions.order_id
      AND ((o.buyer_type = 'academy' AND o.buyer_id = current_setting('app.current_academy_id', true))
           OR (o.buyer_type = 'corporate' AND o.buyer_id = current_setting('app.current_corporate_id', true))
           OR (o.buyer_type = 'candidate' AND o.buyer_id = current_setting('app.current_user_id', true)))
  )
);

ALTER TABLE payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_allocations FORCE ROW LEVEL SECURITY;

CREATE POLICY payment_allocations_select ON payment_allocations FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM payment_transactions pt
    JOIN orders o ON o.id = pt.order_id
    WHERE pt.id = payment_allocations.payment_transaction_id
      AND ((o.buyer_type = 'academy' AND o.buyer_id = current_setting('app.current_academy_id', true))
           OR (o.buyer_type = 'corporate' AND o.buyer_id = current_setting('app.current_corporate_id', true))
           OR (o.buyer_type = 'candidate' AND o.buyer_id = current_setting('app.current_user_id', true)))
  )
);

-- `commissions`/`payouts`/`ledger_entries`: direct academy_id match — the
-- seller Academy's own "my sales/payouts/balance" record, no join needed.
ALTER TABLE commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE commissions FORCE ROW LEVEL SECURITY;

CREATE POLICY commissions_select ON commissions FOR SELECT USING (
  seller_academy_id = current_setting('app.current_academy_id', true)
);

ALTER TABLE payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payouts FORCE ROW LEVEL SECURITY;

CREATE POLICY payouts_select ON payouts FOR SELECT USING (
  academy_id = current_setting('app.current_academy_id', true)
);

ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_entries FORCE ROW LEVEL SECURITY;

CREATE POLICY ledger_entries_select ON ledger_entries FOR SELECT USING (
  academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true)
);

-- `refunds`: visible via the parent order's buyer, OR via the refunded
-- line's own seller Academy (so a seller can see a refund that reversed
-- its own commission).
ALTER TABLE refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE refunds FORCE ROW LEVEL SECURITY;

CREATE POLICY refunds_select ON refunds FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM orders o
    WHERE o.id = refunds.order_id
      AND ((o.buyer_type = 'academy' AND o.buyer_id = current_setting('app.current_academy_id', true))
           OR (o.buyer_type = 'corporate' AND o.buyer_id = current_setting('app.current_corporate_id', true))
           OR (o.buyer_type = 'candidate' AND o.buyer_id = current_setting('app.current_user_id', true)))
  )
  OR EXISTS (
    SELECT 1 FROM order_lines ol
    WHERE ol.id = refunds.order_line_id
      AND ol.seller_academy_id = current_setting('app.current_academy_id', true)
  )
);

-- `invoices`: buyer-only (joined through orders).
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;

CREATE POLICY invoices_select ON invoices FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM orders o
    WHERE o.id = invoices.order_id
      AND ((o.buyer_type = 'academy' AND o.buyer_id = current_setting('app.current_academy_id', true))
           OR (o.buyer_type = 'corporate' AND o.buyer_id = current_setting('app.current_corporate_id', true))
           OR (o.buyer_type = 'candidate' AND o.buyer_id = current_setting('app.current_user_id', true)))
  )
);
