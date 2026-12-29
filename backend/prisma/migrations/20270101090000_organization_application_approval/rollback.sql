-- Manual rollback; Prisma never runs this file. It loses drafts, Corporate
-- applications, submission history, internal notes and activation state.
-- Academy applications, organizations, memberships and audit entries stay.
--
-- 1. Take a backup, and settle every open application first.
-- 2. The added enum values stay, because PostgreSQL cannot drop them. Rows
--    that use them have to be changed before the previous version runs:
--    'draft', 'resubmitted', 'withdrawn' in academy_applications.status,
--    'withdrawn' in academies.status, and 'rejected', 'withdrawn' in
--    corporate_accounts.status.
-- 3. Archive and delete the rows with academy_id IS NULL, with their events
--    and documents; SET NOT NULL below fails on purpose until that is done.
ALTER TABLE "academy_applications" ALTER COLUMN "academy_id" SET NOT NULL;
DROP TABLE "academy_application_submissions";
ALTER TABLE "academy_application_events"
  DROP COLUMN "internal", DROP COLUMN "previous_status", DROP COLUMN "new_status";
ALTER TABLE "academy_application_documents"
  DROP COLUMN "content_type", DROP COLUMN "size_bytes", DROP COLUMN "uploaded_by_user_id",
  DROP COLUMN "submitted_in_version", DROP COLUMN "superseded_at", DROP COLUMN "reviewed_by_user_id",
  DROP COLUMN "reviewed_at", DROP COLUMN "review_note";
DROP INDEX "uq_academy_applications_open";
ALTER TABLE "academy_applications"
  DROP CONSTRAINT "academy_applications_organization",
  DROP COLUMN "reference", DROP COLUMN "kind", DROP COLUMN "corporate_id", DROP COLUMN "version",
  DROP COLUMN "organization_name", DROP COLUMN "organization_code", DROP COLUMN "organization_size",
  DROP COLUMN "city", DROP COLUMN "region", DROP COLUMN "postal_code",
  DROP COLUMN "business_registration_ref", DROP COLUMN "tax_id_ref", DROP COLUMN "review_started_at",
  DROP COLUMN "decided_by_user_id", DROP COLUMN "withdrawn_at", DROP COLUMN "activation_status",
  DROP COLUMN "activation_attempts", DROP COLUMN "activation_error", DROP COLUMN "activated_at",
  ALTER COLUMN "submitted_at" SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "submitted_at" SET NOT NULL;
DROP TYPE "application_activation_status";
DROP TYPE "organization_kind";
