-- User Management Milestone 07. The Academy application tables now hold
-- Corporate applications as well; they keep their names. Additive: no row
-- is removed, and existing rows only get values for the new columns.
-- See rollback.sql.

ALTER TYPE "academy_application_status" ADD VALUE IF NOT EXISTS 'draft' BEFORE 'pending_review';
ALTER TYPE "academy_application_status" ADD VALUE IF NOT EXISTS 'resubmitted' AFTER 'more_info_required';
ALTER TYPE "academy_application_status" ADD VALUE IF NOT EXISTS 'withdrawn';
ALTER TYPE "academy_status" ADD VALUE IF NOT EXISTS 'withdrawn';
ALTER TYPE "corporate_account_status" ADD VALUE IF NOT EXISTS 'rejected';
ALTER TYPE "corporate_account_status" ADD VALUE IF NOT EXISTS 'withdrawn';

CREATE TYPE "organization_kind" AS ENUM ('academy', 'corporate');
CREATE TYPE "application_activation_status" AS ENUM ('not_started', 'pending', 'completed');

ALTER TABLE "academy_applications"
  ALTER COLUMN "academy_id" DROP NOT NULL,
  ALTER COLUMN "submitted_at" DROP NOT NULL,
  ALTER COLUMN "submitted_at" DROP DEFAULT,
  ADD COLUMN "reference" TEXT,
  ADD COLUMN "kind" "organization_kind",
  ADD COLUMN "corporate_id" TEXT,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "organization_name" TEXT,
  ADD COLUMN "organization_code" TEXT,
  ADD COLUMN "organization_size" TEXT,
  ADD COLUMN "city" TEXT,
  ADD COLUMN "region" TEXT,
  ADD COLUMN "postal_code" TEXT,
  ADD COLUMN "business_registration_ref" TEXT,
  ADD COLUMN "tax_id_ref" TEXT,
  ADD COLUMN "review_started_at" TIMESTAMP(3),
  ADD COLUMN "decided_by_user_id" TEXT,
  ADD COLUMN "withdrawn_at" TIMESTAMP(3),
  ADD COLUMN "activation_status" "application_activation_status" NOT NULL DEFAULT 'not_started',
  ADD COLUMN "activation_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "activation_error" TEXT,
  ADD COLUMN "activated_at" TIMESTAMP(3);

UPDATE "academy_applications" AS app SET
  "kind" = 'academy',
  "version" = 1,
  "organization_name" = academy."name",
  "reference" = 'APP-' || upper(substr(md5(app."id"), 1, 8)),
  "activation_status" = (CASE
    WHEN app."status" = 'approved' AND academy."status" = 'pending' THEN 'pending'
    WHEN app."status" = 'approved' THEN 'completed'
    ELSE 'not_started' END)::"application_activation_status"
FROM "academies" AS academy WHERE academy."id" = app."academy_id";

-- A Corporate waiting for approval had no application to decide on.
INSERT INTO "academy_applications" (
  "id", "reference", "kind", "corporate_id", "applicant_user_id", "status", "version",
  "organization_name", "organization_code", "organization_size", "contact_email", "contact_phone",
  "address_line", "city", "region", "country", "postal_code", "submitted_at", "created_at", "updated_at")
SELECT 'app' || md5("id"), 'APP-' || upper(substr(md5("id"), 1, 8)), 'corporate', "id",
  "primary_admin_user_id", 'pending_review', 1, "legal_name", "code", "organization_size",
  "contact_email", "contact_phone", "address_line", "city", "region", "country", "postal_code",
  "created_at", "created_at", CURRENT_TIMESTAMP
FROM "corporate_accounts" WHERE "status" = 'pending_approval';

ALTER TABLE "academy_applications"
  ALTER COLUMN "reference" SET NOT NULL,
  ALTER COLUMN "kind" SET NOT NULL,
  ALTER COLUMN "organization_name" SET NOT NULL,
  -- Submitted means that there is an organization, of the right kind.
  ADD CONSTRAINT "academy_applications_organization" CHECK (
    ("submitted_at" IS NULL AND "academy_id" IS NULL AND "corporate_id" IS NULL)
    OR ("submitted_at" IS NOT NULL
      AND ("kind" = 'academy') = ("academy_id" IS NOT NULL)
      AND ("kind" = 'corporate') = ("corporate_id" IS NOT NULL))),
  ADD CONSTRAINT "academy_applications_corporate_id_fkey" FOREIGN KEY ("corporate_id")
    REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "academy_applications_decided_by_user_id_fkey" FOREIGN KEY ("decided_by_user_id")
    REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "academy_applications_reference_key" ON "academy_applications"("reference");
CREATE INDEX "academy_applications_corporate_id_idx" ON "academy_applications"("corporate_id");
CREATE INDEX "academy_applications_applicant_user_id_idx" ON "academy_applications"("applicant_user_id");
CREATE INDEX "academy_applications_activation_status_idx" ON "academy_applications"("activation_status");
-- One open application per person and kind, whatever the application does.
CREATE UNIQUE INDEX "uq_academy_applications_open" ON "academy_applications"("applicant_user_id", "kind")
  WHERE "status" NOT IN ('approved', 'rejected') AND "withdrawn_at" IS NULL;

ALTER TABLE "academy_application_documents"
  ADD COLUMN "content_type" TEXT,
  ADD COLUMN "size_bytes" INTEGER,
  ADD COLUMN "uploaded_by_user_id" TEXT,
  ADD COLUMN "submitted_in_version" INTEGER,
  ADD COLUMN "superseded_at" TIMESTAMP(3),
  ADD COLUMN "reviewed_by_user_id" TEXT,
  ADD COLUMN "reviewed_at" TIMESTAMP(3),
  ADD COLUMN "review_note" TEXT,
  ADD CONSTRAINT "academy_application_documents_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id")
    REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "academy_application_documents_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id")
    REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
UPDATE "academy_application_documents" SET "submitted_in_version" = 1;

ALTER TABLE "academy_application_events"
  ADD COLUMN "internal" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "previous_status" "academy_application_status",
  ADD COLUMN "new_status" "academy_application_status";

CREATE TABLE "academy_application_submissions" (
  "id" TEXT NOT NULL,
  "application_id" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "data" JSONB NOT NULL,
  "documents" JSONB NOT NULL,
  "message" TEXT,
  "submitted_by_user_id" TEXT NOT NULL,
  "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "academy_application_submissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "academy_application_submissions_application_id_fkey" FOREIGN KEY ("application_id")
    REFERENCES "academy_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "academy_application_submissions_submitted_by_user_id_fkey" FOREIGN KEY ("submitted_by_user_id")
    REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "academy_application_submissions_application_id_version_key"
  ON "academy_application_submissions"("application_id", "version");
-- Like the other application tables: only app_admin, and here without UPDATE.
GRANT SELECT, INSERT ON "academy_application_submissions" TO app_admin;
