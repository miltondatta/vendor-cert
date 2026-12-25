-- CreateEnum
CREATE TYPE "question_bank_status" AS ENUM ('active', 'inactive', 'archived');

-- CreateEnum
CREATE TYPE "question_type" AS ENUM ('single_choice', 'multiple_select', 'true_false', 'fill_blank', 'short_answer', 'scenario', 'matching', 'ordering', 'case_study');

-- CreateEnum
CREATE TYPE "question_difficulty" AS ENUM ('easy', 'medium', 'hard', 'expert');

-- CreateEnum
CREATE TYPE "question_status" AS ENUM ('draft', 'in_review', 'changes_requested', 'approved', 'published', 'rejected', 'archived');

-- CreateEnum
CREATE TYPE "question_version_status" AS ENUM ('draft', 'in_review', 'changes_requested', 'approved', 'published', 'superseded', 'rejected', 'archived');

-- CreateEnum
CREATE TYPE "question_review_kind" AS ENUM ('submitted', 'approved', 'rejected', 'changes_requested', 'published', 'unpublished', 'archived');

-- CreateEnum
CREATE TYPE "question_import_job_status" AS ENUM ('validating', 'awaiting_confirmation', 'processing', 'completed', 'completed_with_errors', 'failed');

-- CreateEnum
CREATE TYPE "question_import_row_status" AS ENUM ('valid', 'invalid', 'duplicate', 'imported', 'failed');

-- CreateTable
CREATE TABLE "question_banks" (
    "id" TEXT NOT NULL,
    "owner_type" "certification_owner_type" NOT NULL,
    "academy_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category_id" TEXT,
    "certification_id" TEXT,
    "default_difficulty" "question_difficulty",
    "min_reviewers" INTEGER,
    "status" "question_bank_status" NOT NULL DEFAULT 'active',
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "question_banks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions" (
    "id" TEXT NOT NULL,
    "bank_id" TEXT NOT NULL,
    "academy_id" TEXT,
    "author_id" TEXT NOT NULL,
    "reviewer_id" TEXT,
    "type" "question_type" NOT NULL,
    "status" "question_status" NOT NULL DEFAULT 'draft',
    "domain_tag" TEXT,
    "current_version_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_versions" (
    "id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "previous_version_id" TEXT,
    "author_id" TEXT NOT NULL,
    "reviewer_id" TEXT,
    "status" "question_version_status" NOT NULL DEFAULT 'draft',
    "title" TEXT,
    "content" JSONB NOT NULL,
    "scenario_content" TEXT,
    "explanation" TEXT,
    "reference_source" TEXT,
    "marks" DECIMAL(6,2),
    "difficulty" "question_difficulty",
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "media_refs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "estimated_time_seconds" INTEGER,
    "language" TEXT NOT NULL DEFAULT 'en',
    "normalized_text_hash" TEXT,
    "revision_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "question_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_options" (
    "id" TEXT NOT NULL,
    "question_version_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "is_correct" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "match_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_reviews" (
    "id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "question_version_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "kind" "question_review_kind" NOT NULL,
    "version_number_at_action" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_import_jobs" (
    "id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "bank_id" TEXT NOT NULL,
    "created_by_user_id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "status" "question_import_job_status" NOT NULL DEFAULT 'validating',
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "valid_rows" INTEGER NOT NULL DEFAULT 0,
    "invalid_rows" INTEGER NOT NULL DEFAULT 0,
    "duplicate_rows" INTEGER NOT NULL DEFAULT 0,
    "imported_rows" INTEGER NOT NULL DEFAULT 0,
    "correlation_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "question_import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_import_rows" (
    "id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "row_number" INTEGER NOT NULL,
    "raw_data" JSONB NOT NULL,
    "status" "question_import_row_status" NOT NULL DEFAULT 'valid',
    "error_message" TEXT,
    "potential_duplicate_question_id" TEXT,
    "result_question_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "question_import_rows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "question_banks_owner_type_idx" ON "question_banks"("owner_type");

-- CreateIndex
CREATE INDEX "question_banks_academy_id_idx" ON "question_banks"("academy_id");

-- CreateIndex
CREATE INDEX "question_banks_certification_id_idx" ON "question_banks"("certification_id");

-- CreateIndex
CREATE UNIQUE INDEX "questions_current_version_id_key" ON "questions"("current_version_id");

-- CreateIndex
CREATE INDEX "questions_bank_id_idx" ON "questions"("bank_id");

-- CreateIndex
CREATE INDEX "questions_academy_id_idx" ON "questions"("academy_id");

-- CreateIndex
CREATE INDEX "questions_status_idx" ON "questions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "question_versions_previous_version_id_key" ON "question_versions"("previous_version_id");

-- CreateIndex
CREATE INDEX "question_versions_question_id_idx" ON "question_versions"("question_id");

-- CreateIndex
CREATE INDEX "question_versions_normalized_text_hash_idx" ON "question_versions"("normalized_text_hash");

-- CreateIndex
CREATE UNIQUE INDEX "question_versions_question_id_version_number_key" ON "question_versions"("question_id", "version_number");

-- CreateIndex
CREATE INDEX "question_options_question_version_id_idx" ON "question_options"("question_version_id");

-- CreateIndex
CREATE INDEX "question_reviews_question_id_idx" ON "question_reviews"("question_id");

-- CreateIndex
CREATE INDEX "question_import_jobs_academy_id_idx" ON "question_import_jobs"("academy_id");

-- CreateIndex
CREATE INDEX "question_import_rows_job_id_idx" ON "question_import_rows"("job_id");

-- CreateIndex
CREATE INDEX "question_import_rows_job_id_status_idx" ON "question_import_rows"("job_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "question_import_rows_job_id_row_number_key" ON "question_import_rows"("job_id", "row_number");

-- AddForeignKey
ALTER TABLE "question_banks" ADD CONSTRAINT "question_banks_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_banks" ADD CONSTRAINT "question_banks_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_banks" ADD CONSTRAINT "question_banks_certification_id_fkey" FOREIGN KEY ("certification_id") REFERENCES "certifications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_banks" ADD CONSTRAINT "question_banks_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_bank_id_fkey" FOREIGN KEY ("bank_id") REFERENCES "question_banks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "question_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_versions" ADD CONSTRAINT "question_versions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_versions" ADD CONSTRAINT "question_versions_previous_version_id_fkey" FOREIGN KEY ("previous_version_id") REFERENCES "question_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_versions" ADD CONSTRAINT "question_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_versions" ADD CONSTRAINT "question_versions_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_options" ADD CONSTRAINT "question_options_question_version_id_fkey" FOREIGN KEY ("question_version_id") REFERENCES "question_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_reviews" ADD CONSTRAINT "question_reviews_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_reviews" ADD CONSTRAINT "question_reviews_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_import_jobs" ADD CONSTRAINT "question_import_jobs_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_import_jobs" ADD CONSTRAINT "question_import_jobs_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_import_rows" ADD CONSTRAINT "question_import_rows_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "question_import_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Milestone 07 hand-added: ownership invariant, consistency and
-- immutability triggers, grants and RLS policies (same pattern as
-- Milestone 06's certifications_ownership_chk / certifications_tenant_isolation).

-- 1. question_banks ownership invariant (mirrors certifications_ownership_chk).
ALTER TABLE question_banks ADD CONSTRAINT question_banks_ownership_chk CHECK (
  (owner_type = 'platform' AND academy_id IS NULL)
  OR (owner_type = 'academy' AND academy_id IS NOT NULL)
);

-- 2. questions.academy_id must always mirror its bank's academy_id — set
-- once server-side at creation (never client-settable), checked here as a
-- database-level guarantee against drift (e.g. a bank later being
-- re-parented, which this milestone's API never exposes, but the DB still
-- guards against).
CREATE OR REPLACE FUNCTION check_question_academy_consistency()
RETURNS TRIGGER AS $$
DECLARE
  bank_academy_id TEXT;
BEGIN
  SELECT academy_id INTO bank_academy_id FROM question_banks WHERE id = NEW.bank_id;
  IF bank_academy_id IS DISTINCT FROM NEW.academy_id THEN
    RAISE EXCEPTION 'questions.academy_id must match its question_banks.academy_id';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER questions_academy_consistency_chk
  BEFORE INSERT OR UPDATE OF bank_id, academy_id ON questions
  FOR EACH ROW EXECUTE FUNCTION check_question_academy_consistency();

-- 3. Published/superseded/archived question_versions are immutable
-- (brief §10: "do not overwrite... historical question versions"). Status
-- itself (and reviewer_id) may still change — e.g. published -> superseded
-- when a newer version publishes — only the authored content is locked.
CREATE OR REPLACE FUNCTION check_question_version_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status IN ('published', 'superseded', 'archived') AND (
    NEW.content IS DISTINCT FROM OLD.content OR
    NEW.title IS DISTINCT FROM OLD.title OR
    NEW.scenario_content IS DISTINCT FROM OLD.scenario_content OR
    NEW.explanation IS DISTINCT FROM OLD.explanation OR
    NEW.reference_source IS DISTINCT FROM OLD.reference_source OR
    NEW.marks IS DISTINCT FROM OLD.marks OR
    NEW.difficulty IS DISTINCT FROM OLD.difficulty OR
    NEW.tags IS DISTINCT FROM OLD.tags OR
    NEW.media_refs IS DISTINCT FROM OLD.media_refs OR
    NEW.estimated_time_seconds IS DISTINCT FROM OLD.estimated_time_seconds OR
    NEW.language IS DISTINCT FROM OLD.language
  ) THEN
    RAISE EXCEPTION 'question_versions: a published/superseded/archived version is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER question_versions_immutability_chk
  BEFORE UPDATE ON question_versions
  FOR EACH ROW EXECUTE FUNCTION check_question_version_immutable();

-- 4. Options of an immutable version are themselves immutable (no
-- insert/update/delete once the parent version is locked).
CREATE OR REPLACE FUNCTION check_question_option_immutable()
RETURNS TRIGGER AS $$
DECLARE
  v_status question_version_status;
BEGIN
  SELECT status INTO v_status FROM question_versions WHERE id = COALESCE(NEW.question_version_id, OLD.question_version_id);
  IF v_status IN ('published', 'superseded', 'archived') THEN
    RAISE EXCEPTION 'question_options: options of a published/superseded/archived version are immutable';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER question_options_immutability_chk
  BEFORE INSERT OR UPDATE OR DELETE ON question_options
  FOR EACH ROW EXECUTE FUNCTION check_question_option_immutable();

-- 5. Grants. question_versions/question_reviews get no DELETE grant for
-- app_user at all (append-only, same precedent as audit_logs/roles);
-- app_admin also never gets DELETE on question_reviews (it is "the audit
-- record" for this workflow, exactly like audit_logs).
GRANT SELECT, INSERT, UPDATE ON question_banks TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON question_banks TO app_admin;

GRANT SELECT, INSERT, UPDATE ON questions TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON questions TO app_admin;

GRANT SELECT, INSERT, UPDATE ON question_versions TO app_user;
GRANT SELECT, INSERT, UPDATE ON question_versions TO app_admin;

GRANT SELECT, INSERT, UPDATE, DELETE ON question_options TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON question_options TO app_admin;

GRANT SELECT, INSERT ON question_reviews TO app_user;
GRANT SELECT, INSERT ON question_reviews TO app_admin;

GRANT SELECT, INSERT, UPDATE ON question_import_jobs TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON question_import_jobs TO app_admin;

GRANT SELECT, INSERT, UPDATE ON question_import_rows TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON question_import_rows TO app_admin;

-- 6. Row Level Security. question_banks/questions carry their own
-- (possibly-null-for-platform) academy_id and use a direct policy, same
-- shape as certifications. question_versions/question_options/
-- question_reviews have no academy_id of their own (matching
-- DATABASE_DESIGN.md §5's FK list) and use a parent-derived policy per
-- brief §17's explicit instruction for child tables without a direct
-- tenant column. question_import_jobs/rows are always academy-scoped
-- (platform bulk import is out of scope this milestone).

ALTER TABLE question_banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_banks FORCE ROW LEVEL SECURITY;
CREATE POLICY question_banks_tenant_isolation ON question_banks FOR ALL USING (
  owner_type = 'platform' OR (owner_type = 'academy' AND academy_id = current_setting('app.current_academy_id', true))
);

ALTER TABLE questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE questions FORCE ROW LEVEL SECURITY;
CREATE POLICY questions_tenant_isolation ON questions FOR ALL USING (
  academy_id IS NULL OR academy_id = current_setting('app.current_academy_id', true)
);

ALTER TABLE question_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY question_versions_tenant_isolation ON question_versions FOR ALL USING (
  EXISTS (
    SELECT 1 FROM questions q
    WHERE q.id = question_versions.question_id
      AND (q.academy_id IS NULL OR q.academy_id = current_setting('app.current_academy_id', true))
  )
);

ALTER TABLE question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_options FORCE ROW LEVEL SECURITY;
CREATE POLICY question_options_tenant_isolation ON question_options FOR ALL USING (
  EXISTS (
    SELECT 1 FROM question_versions v
    JOIN questions q ON q.id = v.question_id
    WHERE v.id = question_options.question_version_id
      AND (q.academy_id IS NULL OR q.academy_id = current_setting('app.current_academy_id', true))
  )
);

ALTER TABLE question_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY question_reviews_tenant_isolation ON question_reviews FOR ALL USING (
  EXISTS (
    SELECT 1 FROM questions q
    WHERE q.id = question_reviews.question_id
      AND (q.academy_id IS NULL OR q.academy_id = current_setting('app.current_academy_id', true))
  )
);

ALTER TABLE question_import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_import_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY question_import_jobs_tenant_isolation ON question_import_jobs FOR ALL USING (
  academy_id = current_setting('app.current_academy_id', true)
) WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
);

ALTER TABLE question_import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_import_rows FORCE ROW LEVEL SECURITY;
CREATE POLICY question_import_rows_tenant_isolation ON question_import_rows FOR ALL USING (
  EXISTS (
    SELECT 1 FROM question_import_jobs j
    WHERE j.id = question_import_rows.job_id
      AND j.academy_id = current_setting('app.current_academy_id', true)
  )
);
