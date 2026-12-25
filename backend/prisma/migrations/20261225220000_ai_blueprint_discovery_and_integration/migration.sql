-- Milestone 14 — AI Blueprint Discovery and AI Integration.
-- See schema.prisma's own Milestone 14 header comment and
-- MILESTONE_14_REPORT.md §0/§1/§2 for the full design-decision writeup.
-- No real AI provider credential or endpoint appears anywhere in this
-- migration — every provider/model column is a plain string identifier
-- (e.g. 'simulated'), consistent with Decision 5's "no concrete provider
-- selected, no credentials present anywhere in the design."

-- CreateEnum
CREATE TYPE "ai_task_type" AS ENUM ('blueprint_discovery', 'blueprint_analysis', 'question_generation', 'quality_review', 'evaluation_assist');

-- CreateEnum
CREATE TYPE "ai_job_status" AS ENUM ('pending', 'running', 'completed', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "ai_usage_status" AS ENUM ('succeeded', 'failed');

-- CreateEnum
CREATE TYPE "ai_prompt_template_status" AS ENUM ('draft', 'active', 'retired');

-- CreateEnum
CREATE TYPE "blueprint_source_type" AS ENUM ('official', 'customer_provided', 'platform_reference', 'unverified');

-- CreateEnum
CREATE TYPE "blueprint_source_status" AS ENUM ('pending', 'processing', 'processed', 'failed');

-- CreateEnum
CREATE TYPE "blueprint_status" AS ENUM ('draft', 'processing', 'generated', 'under_review', 'approved', 'rejected', 'failed', 'archived');

-- CreateEnum
CREATE TYPE "ai_evaluation_suggestion_status" AS ENUM ('pending', 'accepted', 'modified', 'rejected');

-- CreateTable
CREATE TABLE "ai_prompt_templates" (
    "id" TEXT NOT NULL,
    "task_type" "ai_task_type" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_prompt_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_prompt_template_versions" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "status" "ai_prompt_template_status" NOT NULL DEFAULT 'draft',
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "system_instructions" TEXT NOT NULL,
    "user_instructions_template" TEXT NOT NULL,
    "expected_output_schema" JSONB NOT NULL,
    "provider_compatibility" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "change_summary" TEXT,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_prompt_template_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_generation_jobs" (
    "id" TEXT NOT NULL,
    "task_type" "ai_task_type" NOT NULL,
    "status" "ai_job_status" NOT NULL DEFAULT 'pending',
    "related_record_type" TEXT NOT NULL,
    "related_record_id" TEXT NOT NULL,
    "requested_by_user_id" TEXT NOT NULL,
    "academy_id" TEXT,
    "payload" JSONB NOT NULL,
    "result_summary" JSONB,
    "error_message" TEXT,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_generation_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_records" (
    "id" TEXT NOT NULL,
    "job_id" TEXT,
    "task_type" "ai_task_type" NOT NULL,
    "requesting_user_id" TEXT NOT NULL,
    "academy_id" TEXT,
    "corporate_id" TEXT,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "prompt_template_version_id" TEXT,
    "tokens_prompt" INTEGER,
    "tokens_completion" INTEGER,
    "estimated_cost_amount" DECIMAL(10,4),
    "estimated_cost_currency" TEXT,
    "duration_ms" INTEGER,
    "status" "ai_usage_status" NOT NULL,
    "failure_reason" TEXT,
    "related_record_type" TEXT,
    "related_record_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blueprint_discovery_requests" (
    "id" TEXT NOT NULL,
    "certification_id" TEXT NOT NULL,
    "academy_id" TEXT,
    "requested_by_user_id" TEXT NOT NULL,
    "status" "blueprint_status" NOT NULL DEFAULT 'draft',
    "current_version_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "blueprint_discovery_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blueprint_source_documents" (
    "id" TEXT NOT NULL,
    "discovery_request_id" TEXT NOT NULL,
    "uploaded_by_user_id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_key" TEXT NOT NULL,
    "source_type" "blueprint_source_type" NOT NULL,
    "extraction_status" "blueprint_source_status" NOT NULL DEFAULT 'pending',
    "extracted_text" TEXT,
    "extraction_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blueprint_source_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blueprint_draft_versions" (
    "id" TEXT NOT NULL,
    "discovery_request_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "status" "blueprint_status" NOT NULL DEFAULT 'draft',
    "domains" JSONB NOT NULL,
    "weighting_complete" BOOLEAN NOT NULL DEFAULT false,
    "weighting_total" DECIMAL(6,2),
    "flags" JSONB NOT NULL DEFAULT '[]',
    "provider_name" TEXT,
    "model_name" TEXT,
    "prompt_template_version_id" TEXT,
    "generation_job_id" TEXT,
    "supersedes_version_id" TEXT,
    "reviewed_by_user_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "review_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "blueprint_draft_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blueprint_analysis_runs" (
    "id" TEXT NOT NULL,
    "certification_id" TEXT NOT NULL,
    "blueprint_version_id" TEXT,
    "requested_by_user_id" TEXT NOT NULL,
    "status" "ai_job_status" NOT NULL DEFAULT 'pending',
    "findings" JSONB NOT NULL DEFAULT '[]',
    "finding_decisions" JSONB NOT NULL DEFAULT '{}',
    "provider_name" TEXT,
    "model_name" TEXT,
    "generation_job_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "blueprint_analysis_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_generation_requests" (
    "id" TEXT NOT NULL,
    "requested_by_user_id" TEXT NOT NULL,
    "academy_id" TEXT,
    "bank_id" TEXT NOT NULL,
    "blueprint_version_id" TEXT,
    "domain_code" TEXT,
    "objective_code" TEXT,
    "topic" TEXT,
    "difficulty" "question_difficulty",
    "question_type" "question_type" NOT NULL,
    "requested_count" INTEGER NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "target_audience" TEXT,
    "source_material" TEXT,
    "instructions" TEXT,
    "status" "ai_job_status" NOT NULL DEFAULT 'pending',
    "generation_job_id" TEXT,
    "generated_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "question_generation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_generated_content" (
    "id" TEXT NOT NULL,
    "generation_request_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "question_version_id" TEXT NOT NULL,
    "provider_name" TEXT NOT NULL,
    "model_name" TEXT NOT NULL,
    "prompt_template_version_id" TEXT,
    "raw_output" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_generated_content_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_quality_reviews" (
    "id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "question_version_id" TEXT NOT NULL,
    "requested_by_user_id" TEXT NOT NULL,
    "status" "ai_job_status" NOT NULL DEFAULT 'pending',
    "findings" JSONB NOT NULL DEFAULT '[]',
    "finding_decisions" JSONB NOT NULL DEFAULT '{}',
    "provider_name" TEXT,
    "model_name" TEXT,
    "generation_job_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_quality_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_evaluation_suggestions" (
    "id" TEXT NOT NULL,
    "result_question_id" TEXT NOT NULL,
    "question_version_id" TEXT NOT NULL,
    "requested_by_user_id" TEXT NOT NULL,
    "status" "ai_evaluation_suggestion_status" NOT NULL DEFAULT 'pending',
    "criterion_suggestions" JSONB NOT NULL,
    "overall_suggested_score" DECIMAL(6,2),
    "strengths" TEXT,
    "weaknesses" TEXT,
    "missing_elements" TEXT,
    "suggested_feedback" TEXT,
    "confidence_note" TEXT,
    "provider_name" TEXT,
    "model_name" TEXT,
    "generation_job_id" TEXT,
    "reviewed_by_user_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "review_decision_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_evaluation_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_prompt_templates_code_key" ON "ai_prompt_templates"("code");
CREATE INDEX "ai_prompt_templates_task_type_idx" ON "ai_prompt_templates"("task_type");
CREATE INDEX "ai_prompt_template_versions_template_id_idx" ON "ai_prompt_template_versions"("template_id");
CREATE UNIQUE INDEX "ai_prompt_template_versions_template_id_version_number_key" ON "ai_prompt_template_versions"("template_id", "version_number");

-- CreateIndex
CREATE INDEX "ai_generation_jobs_task_type_idx" ON "ai_generation_jobs"("task_type");
CREATE INDEX "ai_generation_jobs_status_idx" ON "ai_generation_jobs"("status");
CREATE INDEX "ai_generation_jobs_related_record_type_related_record_id_idx" ON "ai_generation_jobs"("related_record_type", "related_record_id");
CREATE INDEX "ai_generation_jobs_academy_id_idx" ON "ai_generation_jobs"("academy_id");

-- CreateIndex
CREATE INDEX "ai_usage_records_task_type_idx" ON "ai_usage_records"("task_type");
CREATE INDEX "ai_usage_records_requesting_user_id_idx" ON "ai_usage_records"("requesting_user_id");
CREATE INDEX "ai_usage_records_academy_id_idx" ON "ai_usage_records"("academy_id");
CREATE INDEX "ai_usage_records_corporate_id_idx" ON "ai_usage_records"("corporate_id");
CREATE INDEX "ai_usage_records_job_id_idx" ON "ai_usage_records"("job_id");

-- CreateIndex
CREATE UNIQUE INDEX "blueprint_discovery_requests_current_version_id_key" ON "blueprint_discovery_requests"("current_version_id");
CREATE INDEX "blueprint_discovery_requests_certification_id_idx" ON "blueprint_discovery_requests"("certification_id");
CREATE INDEX "blueprint_discovery_requests_academy_id_idx" ON "blueprint_discovery_requests"("academy_id");

-- CreateIndex
CREATE INDEX "blueprint_source_documents_discovery_request_id_idx" ON "blueprint_source_documents"("discovery_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "blueprint_draft_versions_supersedes_version_id_key" ON "blueprint_draft_versions"("supersedes_version_id");
CREATE INDEX "blueprint_draft_versions_discovery_request_id_idx" ON "blueprint_draft_versions"("discovery_request_id");
CREATE UNIQUE INDEX "blueprint_draft_versions_discovery_request_id_version_numbe_key" ON "blueprint_draft_versions"("discovery_request_id", "version_number");

-- CreateIndex
CREATE INDEX "blueprint_analysis_runs_certification_id_idx" ON "blueprint_analysis_runs"("certification_id");

-- CreateIndex
CREATE INDEX "question_generation_requests_bank_id_idx" ON "question_generation_requests"("bank_id");
CREATE INDEX "question_generation_requests_academy_id_idx" ON "question_generation_requests"("academy_id");

-- CreateIndex
CREATE INDEX "ai_generated_content_generation_request_id_idx" ON "ai_generated_content"("generation_request_id");
CREATE INDEX "ai_generated_content_question_id_idx" ON "ai_generated_content"("question_id");

-- CreateIndex
CREATE INDEX "ai_quality_reviews_question_id_idx" ON "ai_quality_reviews"("question_id");

-- CreateIndex
CREATE INDEX "ai_evaluation_suggestions_result_question_id_idx" ON "ai_evaluation_suggestions"("result_question_id");
CREATE INDEX "ai_evaluation_suggestions_question_version_id_idx" ON "ai_evaluation_suggestions"("question_version_id");

-- AddForeignKey
ALTER TABLE "ai_prompt_template_versions" ADD CONSTRAINT "ai_prompt_template_versions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "ai_prompt_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_prompt_template_versions" ADD CONSTRAINT "ai_prompt_template_versions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generation_jobs" ADD CONSTRAINT "ai_generation_jobs_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_records" ADD CONSTRAINT "ai_usage_records_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "ai_generation_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ai_usage_records" ADD CONSTRAINT "ai_usage_records_requesting_user_id_fkey" FOREIGN KEY ("requesting_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blueprint_discovery_requests" ADD CONSTRAINT "blueprint_discovery_requests_certification_id_fkey" FOREIGN KEY ("certification_id") REFERENCES "certifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "blueprint_discovery_requests" ADD CONSTRAINT "blueprint_discovery_requests_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "blueprint_discovery_requests" ADD CONSTRAINT "blueprint_discovery_requests_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "blueprint_discovery_requests" ADD CONSTRAINT "blueprint_discovery_requests_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "blueprint_draft_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blueprint_source_documents" ADD CONSTRAINT "blueprint_source_documents_discovery_request_id_fkey" FOREIGN KEY ("discovery_request_id") REFERENCES "blueprint_discovery_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "blueprint_source_documents" ADD CONSTRAINT "blueprint_source_documents_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blueprint_draft_versions" ADD CONSTRAINT "blueprint_draft_versions_discovery_request_id_fkey" FOREIGN KEY ("discovery_request_id") REFERENCES "blueprint_discovery_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "blueprint_draft_versions" ADD CONSTRAINT "blueprint_draft_versions_supersedes_version_id_fkey" FOREIGN KEY ("supersedes_version_id") REFERENCES "blueprint_draft_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "blueprint_draft_versions" ADD CONSTRAINT "blueprint_draft_versions_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blueprint_analysis_runs" ADD CONSTRAINT "blueprint_analysis_runs_certification_id_fkey" FOREIGN KEY ("certification_id") REFERENCES "certifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "blueprint_analysis_runs" ADD CONSTRAINT "blueprint_analysis_runs_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_generation_requests" ADD CONSTRAINT "question_generation_requests_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "question_generation_requests" ADD CONSTRAINT "question_generation_requests_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "question_generation_requests" ADD CONSTRAINT "question_generation_requests_bank_id_fkey" FOREIGN KEY ("bank_id") REFERENCES "question_banks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "question_generation_requests" ADD CONSTRAINT "question_generation_requests_blueprint_version_id_fkey" FOREIGN KEY ("blueprint_version_id") REFERENCES "blueprint_draft_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generated_content" ADD CONSTRAINT "ai_generated_content_generation_request_id_fkey" FOREIGN KEY ("generation_request_id") REFERENCES "question_generation_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_generated_content" ADD CONSTRAINT "ai_generated_content_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_generated_content" ADD CONSTRAINT "ai_generated_content_question_version_id_fkey" FOREIGN KEY ("question_version_id") REFERENCES "question_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_quality_reviews" ADD CONSTRAINT "ai_quality_reviews_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_quality_reviews" ADD CONSTRAINT "ai_quality_reviews_question_version_id_fkey" FOREIGN KEY ("question_version_id") REFERENCES "question_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_quality_reviews" ADD CONSTRAINT "ai_quality_reviews_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_evaluation_suggestions" ADD CONSTRAINT "ai_evaluation_suggestions_result_question_id_fkey" FOREIGN KEY ("result_question_id") REFERENCES "result_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_evaluation_suggestions" ADD CONSTRAINT "ai_evaluation_suggestions_question_version_id_fkey" FOREIGN KEY ("question_version_id") REFERENCES "question_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_evaluation_suggestions" ADD CONSTRAINT "ai_evaluation_suggestions_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_evaluation_suggestions" ADD CONSTRAINT "ai_evaluation_suggestions_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ===========================================================================
-- Milestone 14 hand-added: partial unique index, triggers, grants, RLS.
-- See MILESTONE_14_REPORT.md §1/§2 for the full design-decision writeup.
-- ===========================================================================

-- 1. At most one "current" (active, selected-by-default) version per
-- prompt template — mirrors SubscriptionPlanVersion's own "exactly one
-- current version" pattern (Milestone 11).
CREATE UNIQUE INDEX ai_prompt_template_versions_one_current
  ON ai_prompt_template_versions(template_id) WHERE is_current;

-- 2. A blueprint draft version is immutable once rejected or archived
-- (no further change of any kind); once approved, every field is frozen
-- except the one allowed approved -> archived status transition (brief
-- §5.4: "prevent silent changes after approval," "create a new version
-- when changes are required").
CREATE OR REPLACE FUNCTION check_blueprint_draft_version_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status IN ('rejected', 'archived') THEN
    RAISE EXCEPTION 'blueprint_draft_versions: a rejected/archived version is immutable';
  END IF;
  IF OLD.status = 'approved' AND (
    NEW.domains IS DISTINCT FROM OLD.domains OR
    NEW.weighting_complete IS DISTINCT FROM OLD.weighting_complete OR
    NEW.weighting_total IS DISTINCT FROM OLD.weighting_total OR
    (NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'archived')
  ) THEN
    RAISE EXCEPTION 'blueprint_draft_versions: an approved version is immutable except archiving it';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER blueprint_draft_versions_immutability_chk
  BEFORE UPDATE ON blueprint_draft_versions
  FOR EACH ROW EXECUTE FUNCTION check_blueprint_draft_version_immutable();

-- 3. A discovery request's academy_id must agree with its certification's
-- own ownership: null for a platform-owned certification, and exactly
-- that certification's own academy_id for an academy-owned one. Belt-
-- and-suspenders alongside the service-layer check (brief §19 pattern
-- established since Milestone 07/08).
CREATE OR REPLACE FUNCTION check_blueprint_discovery_request_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_owner_type certification_owner_type;
  v_cert_academy_id TEXT;
BEGIN
  SELECT owner_type, academy_id INTO v_owner_type, v_cert_academy_id
    FROM certifications WHERE id = NEW.certification_id;
  IF v_owner_type = 'platform' AND NEW.academy_id IS NOT NULL THEN
    RAISE EXCEPTION 'blueprint_discovery_requests: a platform-owned certification cannot have an academy_id';
  END IF;
  IF v_owner_type = 'academy' AND (NEW.academy_id IS NULL OR NEW.academy_id <> v_cert_academy_id) THEN
    RAISE EXCEPTION 'blueprint_discovery_requests: academy_id must match the certification''s own owning academy';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER blueprint_discovery_requests_consistency_chk
  BEFORE INSERT OR UPDATE ON blueprint_discovery_requests
  FOR EACH ROW EXECUTE FUNCTION check_blueprint_discovery_request_consistency();

-- 4. A question-generation request's academy_id must agree with its
-- question bank's own ownership, the same shape as above.
CREATE OR REPLACE FUNCTION check_question_generation_request_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_bank_owner_type certification_owner_type;
  v_bank_academy_id TEXT;
BEGIN
  SELECT owner_type, academy_id INTO v_bank_owner_type, v_bank_academy_id
    FROM question_banks WHERE id = NEW.bank_id;
  IF v_bank_owner_type = 'platform' AND NEW.academy_id IS NOT NULL THEN
    RAISE EXCEPTION 'question_generation_requests: a platform-owned question bank cannot have an academy_id';
  END IF;
  IF v_bank_owner_type = 'academy' AND (NEW.academy_id IS NULL OR NEW.academy_id <> v_bank_academy_id) THEN
    RAISE EXCEPTION 'question_generation_requests: academy_id must match the question bank''s own owning academy';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER question_generation_requests_consistency_chk
  BEFORE INSERT OR UPDATE ON question_generation_requests
  FOR EACH ROW EXECUTE FUNCTION check_question_generation_request_consistency();

-- 5. An analysis run's optional blueprint_version_id must belong to the
-- same certification the run itself targets.
CREATE OR REPLACE FUNCTION check_blueprint_analysis_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_version_cert_id TEXT;
BEGIN
  IF NEW.blueprint_version_id IS NOT NULL THEN
    SELECT r.certification_id INTO v_version_cert_id
      FROM blueprint_draft_versions v
      JOIN blueprint_discovery_requests r ON r.id = v.discovery_request_id
      WHERE v.id = NEW.blueprint_version_id;
    IF v_version_cert_id IS DISTINCT FROM NEW.certification_id THEN
      RAISE EXCEPTION 'blueprint_analysis_runs: blueprint_version_id must belong to the same certification';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER blueprint_analysis_runs_consistency_chk
  BEFORE INSERT OR UPDATE ON blueprint_analysis_runs
  FOR EACH ROW EXECUTE FUNCTION check_blueprint_analysis_consistency();

-- 6. Generated content's question_version_id must actually belong to its
-- own question_id (never a mismatched pair written by mistake).
CREATE OR REPLACE FUNCTION check_ai_generated_content_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_qv_question_id TEXT;
BEGIN
  SELECT question_id INTO v_qv_question_id FROM question_versions WHERE id = NEW.question_version_id;
  IF v_qv_question_id IS DISTINCT FROM NEW.question_id THEN
    RAISE EXCEPTION 'ai_generated_content: question_version_id must belong to question_id';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ai_generated_content_consistency_chk
  BEFORE INSERT OR UPDATE ON ai_generated_content
  FOR EACH ROW EXECUTE FUNCTION check_ai_generated_content_consistency();

-- 7. Same shape for a quality review.
CREATE OR REPLACE FUNCTION check_ai_quality_review_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_qv_question_id TEXT;
BEGIN
  SELECT question_id INTO v_qv_question_id FROM question_versions WHERE id = NEW.question_version_id;
  IF v_qv_question_id IS DISTINCT FROM NEW.question_id THEN
    RAISE EXCEPTION 'ai_quality_reviews: question_version_id must belong to question_id';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ai_quality_reviews_consistency_chk
  BEFORE INSERT OR UPDATE ON ai_quality_reviews
  FOR EACH ROW EXECUTE FUNCTION check_ai_quality_review_consistency();

-- 8. An evaluation suggestion's question_version_id must match the exact
-- pinned version of the result_question it suggests marks for (brief
-- §9.1 "do not use mutable current question content" — this is the
-- database-level proof that the suggestion really is pinned).
CREATE OR REPLACE FUNCTION check_ai_evaluation_suggestion_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_rq_qv_id TEXT;
BEGIN
  SELECT question_version_id INTO v_rq_qv_id FROM result_questions WHERE id = NEW.result_question_id;
  IF v_rq_qv_id IS DISTINCT FROM NEW.question_version_id THEN
    RAISE EXCEPTION 'ai_evaluation_suggestions: question_version_id must match the result question''s own pinned version';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ai_evaluation_suggestions_consistency_chk
  BEFORE INSERT OR UPDATE ON ai_evaluation_suggestions
  FOR EACH ROW EXECUTE FUNCTION check_ai_evaluation_suggestion_consistency();

-- ---------------------------------------------------------------------------
-- Grants.
-- ai_prompt_templates/ai_prompt_template_versions: global reference data
-- (no tenant column at all), same shape as subscription_plans/
-- certification_authorities — no RLS, plain grants.
-- ai_usage_records/ai_generated_content: append-only audit trails — no
-- UPDATE grant for either role, mirroring usage_events/question_reviews.
-- ---------------------------------------------------------------------------

GRANT SELECT ON ai_prompt_templates, ai_prompt_template_versions TO app_user;
GRANT SELECT, INSERT, UPDATE ON ai_prompt_templates, ai_prompt_template_versions TO app_admin;

GRANT SELECT ON ai_generation_jobs TO app_user;
GRANT SELECT, INSERT, UPDATE ON ai_generation_jobs TO app_admin;

GRANT SELECT ON ai_usage_records TO app_user;
GRANT SELECT, INSERT ON ai_usage_records TO app_admin;

GRANT SELECT, INSERT, UPDATE ON blueprint_discovery_requests TO app_user;
GRANT SELECT, INSERT, UPDATE ON blueprint_discovery_requests TO app_admin;

GRANT SELECT, INSERT ON blueprint_source_documents TO app_user;
GRANT SELECT, INSERT, UPDATE ON blueprint_source_documents TO app_admin;

GRANT SELECT, UPDATE ON blueprint_draft_versions TO app_user;
GRANT SELECT, INSERT, UPDATE ON blueprint_draft_versions TO app_admin;

GRANT SELECT, INSERT, UPDATE ON blueprint_analysis_runs TO app_user;
GRANT SELECT, INSERT, UPDATE ON blueprint_analysis_runs TO app_admin;

GRANT SELECT, INSERT, UPDATE ON question_generation_requests TO app_user;
GRANT SELECT, INSERT, UPDATE ON question_generation_requests TO app_admin;

GRANT SELECT ON ai_generated_content TO app_user;
GRANT SELECT, INSERT ON ai_generated_content TO app_admin;

GRANT SELECT, INSERT, UPDATE ON ai_quality_reviews TO app_user;
GRANT SELECT, INSERT, UPDATE ON ai_quality_reviews TO app_admin;

GRANT SELECT, INSERT, UPDATE ON ai_evaluation_suggestions TO app_user;
GRANT SELECT, INSERT, UPDATE ON ai_evaluation_suggestions TO app_admin;

-- ---------------------------------------------------------------------------
-- Row Level Security.
-- ---------------------------------------------------------------------------

ALTER TABLE ai_generation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_generation_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY ai_generation_jobs_tenant_isolation ON ai_generation_jobs FOR ALL USING (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR requested_by_user_id = current_setting('app.current_user_id', true)
);

ALTER TABLE ai_usage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage_records FORCE ROW LEVEL SECURITY;
CREATE POLICY ai_usage_records_tenant_isolation ON ai_usage_records FOR ALL USING (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR (corporate_id IS NOT NULL AND corporate_id = current_setting('app.current_corporate_id', true))
  OR requesting_user_id = current_setting('app.current_user_id', true)
);

ALTER TABLE blueprint_discovery_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE blueprint_discovery_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY blueprint_discovery_requests_tenant_isolation ON blueprint_discovery_requests FOR ALL USING (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR requested_by_user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR requested_by_user_id = current_setting('app.current_user_id', true)
);

ALTER TABLE blueprint_source_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE blueprint_source_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY blueprint_source_documents_tenant_isolation ON blueprint_source_documents FOR ALL USING (
  EXISTS (
    SELECT 1 FROM blueprint_discovery_requests r
    WHERE r.id = blueprint_source_documents.discovery_request_id
    AND ((r.academy_id IS NOT NULL AND r.academy_id = current_setting('app.current_academy_id', true))
      OR r.requested_by_user_id = current_setting('app.current_user_id', true))
  )
);

ALTER TABLE blueprint_draft_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE blueprint_draft_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY blueprint_draft_versions_tenant_isolation ON blueprint_draft_versions FOR ALL USING (
  EXISTS (
    SELECT 1 FROM blueprint_discovery_requests r
    WHERE r.id = blueprint_draft_versions.discovery_request_id
    AND ((r.academy_id IS NOT NULL AND r.academy_id = current_setting('app.current_academy_id', true))
      OR r.requested_by_user_id = current_setting('app.current_user_id', true))
  )
);

ALTER TABLE blueprint_analysis_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE blueprint_analysis_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY blueprint_analysis_runs_tenant_isolation ON blueprint_analysis_runs FOR ALL USING (
  EXISTS (
    SELECT 1 FROM certifications c
    WHERE c.id = blueprint_analysis_runs.certification_id
    AND c.academy_id IS NOT NULL AND c.academy_id = current_setting('app.current_academy_id', true)
  )
  OR requested_by_user_id = current_setting('app.current_user_id', true)
);

ALTER TABLE question_generation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_generation_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY question_generation_requests_tenant_isolation ON question_generation_requests FOR ALL USING (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR requested_by_user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR requested_by_user_id = current_setting('app.current_user_id', true)
);

ALTER TABLE ai_generated_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_generated_content FORCE ROW LEVEL SECURITY;
CREATE POLICY ai_generated_content_tenant_isolation ON ai_generated_content FOR ALL USING (
  EXISTS (
    SELECT 1 FROM question_generation_requests r
    WHERE r.id = ai_generated_content.generation_request_id
    AND ((r.academy_id IS NOT NULL AND r.academy_id = current_setting('app.current_academy_id', true))
      OR r.requested_by_user_id = current_setting('app.current_user_id', true))
  )
);

ALTER TABLE ai_quality_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_quality_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY ai_quality_reviews_tenant_isolation ON ai_quality_reviews FOR ALL USING (
  EXISTS (
    SELECT 1 FROM questions q
    WHERE q.id = ai_quality_reviews.question_id
    AND q.academy_id IS NOT NULL AND q.academy_id = current_setting('app.current_academy_id', true)
  )
  OR requested_by_user_id = current_setting('app.current_user_id', true)
);

ALTER TABLE ai_evaluation_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_evaluation_suggestions FORCE ROW LEVEL SECURITY;
CREATE POLICY ai_evaluation_suggestions_tenant_isolation ON ai_evaluation_suggestions FOR ALL USING (
  EXISTS (
    SELECT 1 FROM result_questions rq
    JOIN examination_results er ON er.id = rq.result_id
    JOIN examinations e ON e.id = er.examination_id
    WHERE rq.id = ai_evaluation_suggestions.result_question_id
    AND e.academy_id = current_setting('app.current_academy_id', true)
  )
  OR requested_by_user_id = current_setting('app.current_user_id', true)
  OR reviewed_by_user_id = current_setting('app.current_user_id', true)
);
