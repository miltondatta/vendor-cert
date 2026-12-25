-- CreateEnum
CREATE TYPE "academy_status" AS ENUM ('pending', 'active', 'suspended', 'rejected', 'terminated');

-- CreateEnum
CREATE TYPE "academy_application_status" AS ENUM ('pending_review', 'under_review', 'more_info_required', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "academy_document_status" AS ENUM ('verified', 'pending_check', 'missing', 'needs_replacement');

-- CreateEnum
CREATE TYPE "bulk_import_job_status" AS ENUM ('pending', 'validating', 'awaiting_confirmation', 'processing', 'completed', 'completed_with_errors', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "bulk_import_row_status" AS ENUM ('pending', 'valid', 'invalid', 'created', 'linked_existing', 'failed', 'skipped');

-- AlterTable
-- Non-destructive type change (the generated migration proposed a DROP+ADD,
-- which would discard any existing value; this preserves it instead,
-- casting the old free-text "active"/"pending"/"suspended" strings this
-- column already allowed in Milestone 03 onto the new enum's matching
-- values).
ALTER TABLE "academies"
  ALTER COLUMN "status" DROP DEFAULT,
  ALTER COLUMN "status" TYPE "academy_status" USING ("status"::"academy_status"),
  ALTER COLUMN "status" SET DEFAULT 'active';

-- CreateTable
CREATE TABLE "academy_applications" (
    "id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "applicant_user_id" TEXT,
    "reviewer_user_id" TEXT,
    "status" "academy_application_status" NOT NULL DEFAULT 'pending_review',
    "academy_type" TEXT,
    "contact_name" TEXT,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "address_line" TEXT,
    "country" TEXT,
    "website" TEXT,
    "registration_notes" TEXT,
    "priority" TEXT,
    "checklist" JSONB,
    "deadline" TIMESTAMP(3),
    "decision_reason" TEXT,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "academy_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_application_documents" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "storage_key" TEXT,
    "status" "academy_document_status" NOT NULL DEFAULT 'pending_check',
    "pages" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "academy_application_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_application_events" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "kind" TEXT NOT NULL,
    "text" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "academy_application_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bulk_import_jobs" (
    "id" TEXT NOT NULL,
    "actor_user_id" TEXT NOT NULL,
    "status" "bulk_import_job_status" NOT NULL DEFAULT 'pending',
    "filename" TEXT NOT NULL,
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "valid_rows" INTEGER NOT NULL DEFAULT 0,
    "invalid_rows" INTEGER NOT NULL DEFAULT 0,
    "processed_rows" INTEGER NOT NULL DEFAULT 0,
    "succeeded_rows" INTEGER NOT NULL DEFAULT 0,
    "failed_rows" INTEGER NOT NULL DEFAULT 0,
    "correlation_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "bulk_import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bulk_import_rows" (
    "id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "row_number" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "first_name" TEXT,
    "last_name" TEXT,
    "user_context" TEXT,
    "academy_id" TEXT,
    "corporate_id" TEXT,
    "role_id" TEXT,
    "status" "bulk_import_row_status" NOT NULL DEFAULT 'pending',
    "error_message" TEXT,
    "result_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bulk_import_rows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "academy_applications_academy_id_idx" ON "academy_applications"("academy_id");

-- CreateIndex
CREATE INDEX "academy_applications_status_idx" ON "academy_applications"("status");

-- CreateIndex
CREATE INDEX "academy_application_documents_application_id_idx" ON "academy_application_documents"("application_id");

-- CreateIndex
CREATE INDEX "academy_application_events_application_id_idx" ON "academy_application_events"("application_id");

-- CreateIndex
CREATE INDEX "bulk_import_jobs_actor_user_id_idx" ON "bulk_import_jobs"("actor_user_id");

-- CreateIndex
CREATE INDEX "bulk_import_rows_job_id_idx" ON "bulk_import_rows"("job_id");

-- CreateIndex
CREATE INDEX "bulk_import_rows_job_id_status_idx" ON "bulk_import_rows"("job_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "bulk_import_rows_job_id_row_number_key" ON "bulk_import_rows"("job_id", "row_number");

-- AddForeignKey
ALTER TABLE "academy_applications" ADD CONSTRAINT "academy_applications_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_applications" ADD CONSTRAINT "academy_applications_applicant_user_id_fkey" FOREIGN KEY ("applicant_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_applications" ADD CONSTRAINT "academy_applications_reviewer_user_id_fkey" FOREIGN KEY ("reviewer_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_application_documents" ADD CONSTRAINT "academy_application_documents_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "academy_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_application_events" ADD CONSTRAINT "academy_application_events_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "academy_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_application_events" ADD CONSTRAINT "academy_application_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bulk_import_jobs" ADD CONSTRAINT "bulk_import_jobs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bulk_import_rows" ADD CONSTRAINT "bulk_import_rows_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "bulk_import_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Milestone 04 §13: these five tables are Platform-Admin-only administrative
-- tooling, not tenant-owned in the RLS sense (a single bulk-import job's
-- rows, or an academy's own application, are read/written exclusively
-- through the already permission-gated Platform Administration module, via
-- AdminPrismaService) — the same pattern already used for `users` and
-- `audit_logs` in Milestone 03's migration: app_admin gets explicit grants,
-- app_user gets none at all, so RLS policies would be moot (no grant to
-- police) and are deliberately not added. See MILESTONE_04_REPORT.md.
GRANT SELECT, INSERT, UPDATE ON
  academy_applications, academy_application_documents, academy_application_events,
  bulk_import_jobs, bulk_import_rows
  TO app_admin;
