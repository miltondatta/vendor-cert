-- Phase 5B: controlled official source monitoring. Adds the authorization
-- fields a monitoring check must pass before any request leaves the
-- platform, a record of each check's result, and the human review task a
-- possible change creates. Nothing existing is changed or removed, and
-- nothing here lets any process modify, suspend, retire or publish an
-- official template on its own.
--
-- Written by hand: the SSH tunnel to `vendor_cert_test` was unreachable
-- while this migration was authored, so it was not produced by
-- `prisma migrate diff` against a live database. It mirrors the exact shape
-- and style of 20270107090000's hand-reviewed migration and was validated
-- with `prisma validate` against the schema (DB-unreachable at the time);
-- it must still be run and the fixture-table assertions in
-- `certification-templates.db-spec.ts` re-checked once the tunnel is back,
-- before this is trusted as applied correctly — see
-- docs/PHASE_5B_COMPLETION_REPORT.md.
--
-- Rollback: see docs/PHASE_5B_COMPLETION_REPORT.md.

-- ---------------------------------------------------------------------------
-- 1. The monitoring-specific half of an authority's source policy. Phase 1's
--    `monitoringAllowed` was a placeholder with nothing yet to check besides
--    itself; these five columns are the actual gate §3 requires: the exact
--    URL (not just a domain), how often a check may run, an optional
--    processing-region note, whether a fingerprint may even be stored for
--    comparison, and a hard expiry distinct from `next_check_due` (which is
--    an informational terms-recheck reminder, not an enforcement cutoff).
-- ---------------------------------------------------------------------------

ALTER TABLE "authority_source_policies" ADD COLUMN "monitoring_source_url" TEXT;
ALTER TABLE "authority_source_policies" ADD COLUMN "monitoring_frequency_hours" INTEGER;
ALTER TABLE "authority_source_policies" ADD COLUMN "processing_region" TEXT;
ALTER TABLE "authority_source_policies" ADD COLUMN "content_storage_allowed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "authority_source_policies" ADD COLUMN "policy_expires_on" TIMESTAMP(3);

-- ---------------------------------------------------------------------------
-- 2. One record of one attempt to check one authorized source. Platform-only
--    (no app_user grant at all, same as authority_source_policies — an
--    Academy has no reason to see this). `dedupe_key` is unique so a worker
--    retry of the same day's job can never create a second row.
-- ---------------------------------------------------------------------------

CREATE TYPE "source_check_result" AS ENUM ('unchanged', 'possible_change', 'unavailable', 'access_denied', 'invalid_response', 'policy_expired', 'monitoring_disabled');

CREATE TABLE "source_checks" (
    "id" TEXT NOT NULL,
    "authority_id" TEXT NOT NULL,
    "policy_id" TEXT NOT NULL,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "result" "source_check_result" NOT NULL,
    "http_status" INTEGER,
    "source_url_checked" TEXT NOT NULL,
    "method_used" "source_collection_mode" NOT NULL,
    "fingerprint" TEXT,
    "error_summary" TEXT,
    "dedupe_key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_checks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "source_checks_dedupe_key_key" ON "source_checks"("dedupe_key");
CREATE INDEX "source_checks_authority_id_checked_at_idx" ON "source_checks"("authority_id", "checked_at");
CREATE INDEX "source_checks_result_idx" ON "source_checks"("result");

ALTER TABLE "source_checks" ADD CONSTRAINT "source_checks_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "certification_authorities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "source_checks" ADD CONSTRAINT "source_checks_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "authority_source_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

GRANT SELECT, INSERT ON source_checks TO app_admin;

-- ---------------------------------------------------------------------------
-- 3. A human review task, created only when a check comes back
--    possible_change — one per currently active official template under
--    that authority, since a policy covers a whole authority and the
--    platform cannot assume which template a detected difference concerns.
--    Platform-only, same reasoning as source_checks.
-- ---------------------------------------------------------------------------

CREATE TYPE "source_review_task_status" AS ENUM ('open', 'relevant', 'irrelevant', 'investigating', 'draft_started', 'closed');

CREATE TABLE "source_review_tasks" (
    "id" TEXT NOT NULL,
    "source_check_id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "status" "source_review_task_status" NOT NULL DEFAULT 'open',
    "reviewer_user_id" TEXT,
    "review_note" TEXT,
    "linked_change_report_id" TEXT,
    "resulting_version_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "source_review_tasks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "source_review_tasks_source_check_id_idx" ON "source_review_tasks"("source_check_id");
CREATE INDEX "source_review_tasks_template_id_idx" ON "source_review_tasks"("template_id");
CREATE INDEX "source_review_tasks_status_idx" ON "source_review_tasks"("status");

ALTER TABLE "source_review_tasks" ADD CONSTRAINT "source_review_tasks_source_check_id_fkey" FOREIGN KEY ("source_check_id") REFERENCES "source_checks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "source_review_tasks" ADD CONSTRAINT "source_review_tasks_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "certification_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "source_review_tasks" ADD CONSTRAINT "source_review_tasks_reviewer_user_id_fkey" FOREIGN KEY ("reviewer_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "source_review_tasks" ADD CONSTRAINT "source_review_tasks_linked_change_report_id_fkey" FOREIGN KEY ("linked_change_report_id") REFERENCES "template_change_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "source_review_tasks" ADD CONSTRAINT "source_review_tasks_resulting_version_id_fkey" FOREIGN KEY ("resulting_version_id") REFERENCES "certification_template_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE ON source_review_tasks TO app_admin;
