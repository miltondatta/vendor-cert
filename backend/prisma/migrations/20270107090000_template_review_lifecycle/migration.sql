-- Phase 5A: scheduled review dates and reminders for published official
-- templates, a human review record distinct from the existing verify/
-- publish/retire decisions, and Academy change reports.
--
-- Nothing existing is changed or removed. `certification_template_versions`
-- already had `next_review_on`/`last_verified_on` (Phase 2) — this migration
-- only adds the decision history and the reminder/report tables around them.
--
-- Rollback: see docs/PHASE_5A_COMPLETION_REPORT.md.

-- ---------------------------------------------------------------------------
-- 1. Two new review decisions, distinct from verify/publish/retire/etc.
--    `review_confirmed` is a completed scheduled review; `schedule_review`
--    is setting or rescheduling a date without a full review. Postgres
--    allows ADD VALUE inside a transaction as long as it is not used by the
--    same transaction, which this migration never does.
-- ---------------------------------------------------------------------------

ALTER TYPE "template_review_decision" ADD VALUE IF NOT EXISTS 'review_confirmed';
ALTER TYPE "template_review_decision" ADD VALUE IF NOT EXISTS 'schedule_review';

-- ---------------------------------------------------------------------------
-- 2. What one of those two decisions found: whether a change is needed, and
--    the review date it set. `template_reviews` is already append-only
--    (20270103090000 revoked UPDATE/DELETE from every role) — these columns
--    inherit that; no grant changes needed.
-- ---------------------------------------------------------------------------

ALTER TABLE "template_reviews" ADD COLUMN "change_required" BOOLEAN;
ALTER TABLE "template_reviews" ADD COLUMN "next_review_on" TIMESTAMP(3);

-- ---------------------------------------------------------------------------
-- 3. One deterministic key per (recipient, kind, version, review date) so
--    the idempotent daily reminder sweep can skip what it already wrote.
--    Every other notification leaves this null; Postgres treats multiple
--    NULLs as distinct, so the unique index never blocks ordinary events.
-- ---------------------------------------------------------------------------

ALTER TABLE "notification_events" ADD COLUMN "dedupe_key" TEXT;
CREATE UNIQUE INDEX "notification_events_dedupe_key_key" ON "notification_events"("dedupe_key");

-- ---------------------------------------------------------------------------
-- 4. An Academy's report that something about a published official template
--    may no longer be accurate. Platform-read evidence, never a write path
--    to the official template itself (security doc §5/§11 reuse rule).
-- ---------------------------------------------------------------------------

CREATE TYPE "template_change_report_category" AS ENUM ('requirement_changed', 'exam_structure_changed', 'retirement_suspected', 'inconsistency', 'incorrect_value');
CREATE TYPE "template_change_report_status" AS ENUM ('submitted', 'clarification_requested', 'accepted', 'rejected', 'draft_created', 'closed');

CREATE TABLE "template_change_reports" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "template_version_id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "reported_by_user_id" TEXT NOT NULL,
    "category" "template_change_report_category" NOT NULL,
    "description" TEXT NOT NULL,
    "reference_note" TEXT,
    "document_name" TEXT,
    "document_mime_type" TEXT,
    "document_size_bytes" INTEGER,
    "document_storage_key" TEXT,
    "status" "template_change_report_status" NOT NULL DEFAULT 'submitted',
    "reviewer_user_id" TEXT,
    "review_note" TEXT,
    "resulting_version_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "template_change_reports_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "template_change_reports_template_id_idx" ON "template_change_reports"("template_id");
CREATE INDEX "template_change_reports_academy_id_idx" ON "template_change_reports"("academy_id");
CREATE INDEX "template_change_reports_status_idx" ON "template_change_reports"("status");

ALTER TABLE "template_change_reports" ADD CONSTRAINT "template_change_reports_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "certification_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_change_reports" ADD CONSTRAINT "template_change_reports_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "certification_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_change_reports" ADD CONSTRAINT "template_change_reports_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_change_reports" ADD CONSTRAINT "template_change_reports_reported_by_user_id_fkey" FOREIGN KEY ("reported_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_change_reports" ADD CONSTRAINT "template_change_reports_reviewer_user_id_fkey" FOREIGN KEY ("reviewer_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "template_change_reports" ADD CONSTRAINT "template_change_reports_resulting_version_id_fkey" FOREIGN KEY ("resulting_version_id") REFERENCES "certification_template_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- What was reported, by whom and about what never changes once written;
-- only the platform's own review columns (status, reviewer, note, draft) do.
CREATE FUNCTION check_template_change_report_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.template_id IS DISTINCT FROM OLD.template_id OR
     NEW.template_version_id IS DISTINCT FROM OLD.template_version_id OR
     NEW.academy_id IS DISTINCT FROM OLD.academy_id OR
     NEW.reported_by_user_id IS DISTINCT FROM OLD.reported_by_user_id OR
     NEW.category IS DISTINCT FROM OLD.category OR
     NEW.description IS DISTINCT FROM OLD.description OR
     NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'template_change_reports: what was reported, by whom and about what never changes';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER template_change_reports_immutable_chk
  BEFORE UPDATE ON template_change_reports
  FOR EACH ROW EXECUTE FUNCTION check_template_change_report_immutable();

-- Grants: an Academy may create its own report and read it back; closing or
-- deciding it is the platform's alone. Never DELETE, for either role.
GRANT SELECT, INSERT ON template_change_reports TO app_user;
GRANT SELECT, INSERT, UPDATE ON template_change_reports TO app_admin;

ALTER TABLE template_change_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE template_change_reports FORCE ROW LEVEL SECURITY;

CREATE POLICY template_change_reports_tenant_isolation ON template_change_reports FOR SELECT USING (
  academy_id = current_setting('app.current_academy_id', true)
);
CREATE POLICY template_change_reports_academy_insert ON template_change_reports FOR INSERT WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
  AND reported_by_user_id = current_setting('app.current_user_id', true)
);
