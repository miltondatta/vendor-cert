-- CreateEnum
CREATE TYPE "examination_type" AS ENUM ('mock', 'practice', 'topic_based', 'full_length_simulation', 'assessment_test');

-- CreateEnum
CREATE TYPE "examination_status" AS ENUM ('draft', 'active', 'inactive', 'archived');

-- CreateEnum
CREATE TYPE "examination_version_status" AS ENUM ('draft', 'in_review', 'changes_requested', 'approved', 'published', 'superseded', 'rejected', 'archived');

-- CreateEnum
CREATE TYPE "examination_difficulty" AS ENUM ('easy', 'medium', 'hard', 'mixed');

-- CreateEnum
CREATE TYPE "passing_threshold_type" AS ENUM ('marks', 'percentage');

-- CreateEnum
CREATE TYPE "examination_review_kind" AS ENUM ('submitted', 'approved', 'rejected', 'changes_requested', 'published', 'unpublished', 'archived');

-- CreateEnum
CREATE TYPE "question_selection_method" AS ENUM ('manual', 'rule_based');

-- CreateEnum
CREATE TYPE "evaluation_method" AS ENUM ('simple_pass_fail', 'weighted_domain');

-- CreateTable
CREATE TABLE "examinations" (
    "id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "certification_id" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "reviewer_id" TEXT,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "description" TEXT,
    "examination_type" "examination_type" NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "status" "examination_status" NOT NULL DEFAULT 'draft',
    "current_version_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "examinations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_versions" (
    "id" TEXT NOT NULL,
    "examination_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "previous_version_id" TEXT,
    "author_id" TEXT NOT NULL,
    "reviewer_id" TEXT,
    "status" "examination_version_status" NOT NULL DEFAULT 'draft',
    "total_questions" INTEGER NOT NULL,
    "total_marks" DECIMAL(8,2) NOT NULL,
    "total_duration_minutes" INTEGER NOT NULL,
    "passing_threshold" DECIMAL(6,2) NOT NULL,
    "passing_threshold_type" "passing_threshold_type" NOT NULL,
    "difficulty" "examination_difficulty" NOT NULL DEFAULT 'mixed',
    "randomize_question_order" BOOLEAN NOT NULL DEFAULT false,
    "randomize_option_order" BOOLEAN NOT NULL DEFAULT false,
    "max_attempts" INTEGER,
    "retake_eligible" BOOLEAN NOT NULL DEFAULT true,
    "attempt_policy_note" TEXT,
    "allow_partial_credit" BOOLEAN NOT NULL DEFAULT false,
    "instructions" TEXT,
    "official_blueprint_snapshot" JSONB,
    "revision_reason" TEXT,
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "examination_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_sections" (
    "id" TEXT NOT NULL,
    "examination_version_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "domain_tag" TEXT,
    "sequence" INTEGER NOT NULL,
    "question_count" INTEGER NOT NULL,
    "marks" DECIMAL(7,2) NOT NULL,
    "difficulty_distribution" JSONB,
    "question_type_restrictions" "question_type"[] DEFAULT ARRAY[]::"question_type"[],
    "duration_minutes" INTEGER,
    "mandatory" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "examination_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_questions" (
    "id" TEXT NOT NULL,
    "examination_version_id" TEXT NOT NULL,
    "section_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "question_version_id" TEXT NOT NULL,
    "marks" DECIMAL(6,2) NOT NULL,
    "domain_tag" TEXT,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "selection_method" "question_selection_method" NOT NULL DEFAULT 'manual',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "examination_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_question_pools" (
    "id" TEXT NOT NULL,
    "examination_version_id" TEXT NOT NULL,
    "section_id" TEXT,
    "label" TEXT,
    "bank_ids" TEXT[],
    "domain_tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "difficulties" "question_difficulty"[] DEFAULT ARRAY[]::"question_difficulty"[],
    "types" "question_type"[] DEFAULT ARRAY[]::"question_type"[],
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "draw_count" INTEGER NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'random',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "examination_question_pools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_question_pool_pins" (
    "id" TEXT NOT NULL,
    "pool_id" TEXT NOT NULL,
    "pin_key" TEXT,
    "question_version_ids" TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "examination_question_pool_pins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_evaluation_rules" (
    "id" TEXT NOT NULL,
    "examination_version_id" TEXT NOT NULL,
    "method" "evaluation_method" NOT NULL DEFAULT 'simple_pass_fail',
    "domain_weights" JSONB,
    "grades" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "examination_evaluation_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_reviews" (
    "id" TEXT NOT NULL,
    "examination_id" TEXT NOT NULL,
    "examination_version_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "kind" "examination_review_kind" NOT NULL,
    "version_number_at_action" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "examination_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "examinations_current_version_id_key" ON "examinations"("current_version_id");

-- CreateIndex
CREATE INDEX "examinations_academy_id_idx" ON "examinations"("academy_id");

-- CreateIndex
CREATE INDEX "examinations_certification_id_idx" ON "examinations"("certification_id");

-- CreateIndex
CREATE INDEX "examinations_status_idx" ON "examinations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "examination_versions_previous_version_id_key" ON "examination_versions"("previous_version_id");

-- CreateIndex
CREATE INDEX "examination_versions_examination_id_idx" ON "examination_versions"("examination_id");

-- CreateIndex
CREATE UNIQUE INDEX "examination_versions_examination_id_version_number_key" ON "examination_versions"("examination_id", "version_number");

-- CreateIndex
CREATE INDEX "examination_sections_examination_version_id_idx" ON "examination_sections"("examination_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "examination_sections_examination_version_id_sequence_key" ON "examination_sections"("examination_version_id", "sequence");

-- CreateIndex
CREATE INDEX "examination_questions_examination_version_id_idx" ON "examination_questions"("examination_version_id");

-- CreateIndex
CREATE INDEX "examination_questions_section_id_idx" ON "examination_questions"("section_id");

-- CreateIndex
CREATE INDEX "examination_questions_question_id_idx" ON "examination_questions"("question_id");

-- CreateIndex
CREATE INDEX "examination_questions_question_version_id_idx" ON "examination_questions"("question_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "examination_questions_examination_version_id_question_id_key" ON "examination_questions"("examination_version_id", "question_id");

-- CreateIndex
CREATE INDEX "examination_question_pools_examination_version_id_idx" ON "examination_question_pools"("examination_version_id");

-- CreateIndex
CREATE INDEX "examination_question_pool_pins_pool_id_idx" ON "examination_question_pool_pins"("pool_id");

-- CreateIndex
CREATE UNIQUE INDEX "examination_evaluation_rules_examination_version_id_key" ON "examination_evaluation_rules"("examination_version_id");

-- CreateIndex
CREATE INDEX "examination_reviews_examination_id_idx" ON "examination_reviews"("examination_id");

-- AddForeignKey
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_certification_id_fkey" FOREIGN KEY ("certification_id") REFERENCES "certifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examinations" ADD CONSTRAINT "examinations_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "examination_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_versions" ADD CONSTRAINT "examination_versions_examination_id_fkey" FOREIGN KEY ("examination_id") REFERENCES "examinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_versions" ADD CONSTRAINT "examination_versions_previous_version_id_fkey" FOREIGN KEY ("previous_version_id") REFERENCES "examination_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_versions" ADD CONSTRAINT "examination_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_versions" ADD CONSTRAINT "examination_versions_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_sections" ADD CONSTRAINT "examination_sections_examination_version_id_fkey" FOREIGN KEY ("examination_version_id") REFERENCES "examination_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_questions" ADD CONSTRAINT "examination_questions_examination_version_id_fkey" FOREIGN KEY ("examination_version_id") REFERENCES "examination_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_questions" ADD CONSTRAINT "examination_questions_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "examination_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_questions" ADD CONSTRAINT "examination_questions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_questions" ADD CONSTRAINT "examination_questions_question_version_id_fkey" FOREIGN KEY ("question_version_id") REFERENCES "question_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_question_pools" ADD CONSTRAINT "examination_question_pools_examination_version_id_fkey" FOREIGN KEY ("examination_version_id") REFERENCES "examination_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_question_pools" ADD CONSTRAINT "examination_question_pools_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "examination_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_question_pool_pins" ADD CONSTRAINT "examination_question_pool_pins_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "examination_question_pools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_evaluation_rules" ADD CONSTRAINT "examination_evaluation_rules_examination_version_id_fkey" FOREIGN KEY ("examination_version_id") REFERENCES "examination_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_reviews" ADD CONSTRAINT "examination_reviews_examination_id_fkey" FOREIGN KEY ("examination_id") REFERENCES "examinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_reviews" ADD CONSTRAINT "examination_reviews_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Milestone 08 hand-added: triggers, grants, RLS. See MILESTONE_08_REPORT.md
-- §1/§2 for the full design-decision writeup.

-- 1. Published/superseded/archived examination_versions are immutable
-- (brief §16: "published versions must never be overwritten"). Status
-- itself (and reviewer_id) may still change — e.g. published -> superseded
-- when a newer version publishes — only the authored blueprint content is
-- locked.
CREATE OR REPLACE FUNCTION check_examination_version_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status IN ('published', 'superseded', 'archived') AND (
    NEW.total_questions IS DISTINCT FROM OLD.total_questions OR
    NEW.total_marks IS DISTINCT FROM OLD.total_marks OR
    NEW.total_duration_minutes IS DISTINCT FROM OLD.total_duration_minutes OR
    NEW.passing_threshold IS DISTINCT FROM OLD.passing_threshold OR
    NEW.passing_threshold_type IS DISTINCT FROM OLD.passing_threshold_type OR
    NEW.difficulty IS DISTINCT FROM OLD.difficulty OR
    NEW.randomize_question_order IS DISTINCT FROM OLD.randomize_question_order OR
    NEW.randomize_option_order IS DISTINCT FROM OLD.randomize_option_order OR
    NEW.max_attempts IS DISTINCT FROM OLD.max_attempts OR
    NEW.retake_eligible IS DISTINCT FROM OLD.retake_eligible OR
    NEW.allow_partial_credit IS DISTINCT FROM OLD.allow_partial_credit OR
    NEW.instructions IS DISTINCT FROM OLD.instructions
  ) THEN
    RAISE EXCEPTION 'examination_versions: a published/superseded/archived version is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examination_versions_immutability_chk
  BEFORE UPDATE ON examination_versions
  FOR EACH ROW EXECUTE FUNCTION check_examination_version_immutable();

-- 2. Child rows (sections/question allocations/pools/the evaluation rule)
-- of a locked examination_version are themselves immutable — no
-- insert/update/delete once the parent version is published/superseded/
-- archived. One function per table (not a single dynamic/generic one),
-- matching question_options_immutability_chk's precedent for clarity.
CREATE OR REPLACE FUNCTION check_examination_section_immutable()
RETURNS TRIGGER AS $$
DECLARE
  v_status examination_version_status;
BEGIN
  SELECT status INTO v_status FROM examination_versions WHERE id = COALESCE(NEW.examination_version_id, OLD.examination_version_id);
  IF v_status IN ('published', 'superseded', 'archived') THEN
    RAISE EXCEPTION 'examination_sections: sections of a published/superseded/archived version are immutable';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examination_sections_immutability_chk
  BEFORE INSERT OR UPDATE OR DELETE ON examination_sections
  FOR EACH ROW EXECUTE FUNCTION check_examination_section_immutable();

CREATE OR REPLACE FUNCTION check_examination_question_immutable()
RETURNS TRIGGER AS $$
DECLARE
  v_status examination_version_status;
BEGIN
  SELECT status INTO v_status FROM examination_versions WHERE id = COALESCE(NEW.examination_version_id, OLD.examination_version_id);
  IF v_status IN ('published', 'superseded', 'archived') THEN
    RAISE EXCEPTION 'examination_questions: allocations of a published/superseded/archived version are immutable';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examination_questions_immutability_chk
  BEFORE INSERT OR UPDATE OR DELETE ON examination_questions
  FOR EACH ROW EXECUTE FUNCTION check_examination_question_immutable();

CREATE OR REPLACE FUNCTION check_examination_pool_immutable()
RETURNS TRIGGER AS $$
DECLARE
  v_status examination_version_status;
BEGIN
  SELECT status INTO v_status FROM examination_versions WHERE id = COALESCE(NEW.examination_version_id, OLD.examination_version_id);
  IF v_status IN ('published', 'superseded', 'archived') THEN
    RAISE EXCEPTION 'examination_question_pools: pools of a published/superseded/archived version are immutable';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examination_question_pools_immutability_chk
  BEFORE INSERT OR UPDATE OR DELETE ON examination_question_pools
  FOR EACH ROW EXECUTE FUNCTION check_examination_pool_immutable();

CREATE OR REPLACE FUNCTION check_examination_evaluation_rule_immutable()
RETURNS TRIGGER AS $$
DECLARE
  v_status examination_version_status;
BEGIN
  SELECT status INTO v_status FROM examination_versions WHERE id = COALESCE(NEW.examination_version_id, OLD.examination_version_id);
  IF v_status IN ('published', 'superseded', 'archived') THEN
    RAISE EXCEPTION 'examination_evaluation_rules: the evaluation rule of a published/superseded/archived version is immutable';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examination_evaluation_rules_immutability_chk
  BEFORE INSERT OR UPDATE OR DELETE ON examination_evaluation_rules
  FOR EACH ROW EXECUTE FUNCTION check_examination_evaluation_rule_immutable();

-- 3. Cross-tenant / referential-integrity guard on examination_questions
-- (brief §19 "critical cross-tenant integrity" — belt-and-suspenders,
-- not relying on application checks alone): on INSERT or UPDATE, reject a
-- row whose question_version_id does not actually belong to question_id;
-- whose question_version is not (yet, or no longer at allocation time)
-- "published" (eligibility — checked only at write time, never re-checked
-- afterward, so a published exam stays reproducible even if the question
-- is later unpublished for unrelated reasons); whose question belongs to a
-- different, non-null academy than this exam's own academy (tenant
-- isolation — a platform-owned/shared question with a null academy_id is
-- allowed); or whose section_id does not belong to this same
-- examination_version_id (structural consistency).
CREATE OR REPLACE FUNCTION check_examination_question_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_question_academy_id TEXT;
  v_question_version_question_id TEXT;
  v_question_version_status question_version_status;
  v_exam_academy_id TEXT;
  v_section_version_id TEXT;
BEGIN
  SELECT academy_id INTO v_question_academy_id FROM questions WHERE id = NEW.question_id;
  SELECT question_id, status INTO v_question_version_question_id, v_question_version_status
    FROM question_versions WHERE id = NEW.question_version_id;
  SELECT e.academy_id INTO v_exam_academy_id
    FROM examination_versions ev JOIN examinations e ON e.id = ev.examination_id
    WHERE ev.id = NEW.examination_version_id;
  SELECT examination_version_id INTO v_section_version_id FROM examination_sections WHERE id = NEW.section_id;

  IF v_question_version_question_id IS DISTINCT FROM NEW.question_id THEN
    RAISE EXCEPTION 'examination_questions: question_version_id does not belong to question_id';
  END IF;
  IF v_question_version_status != 'published' THEN
    RAISE EXCEPTION 'examination_questions: question_version_id must be a published version';
  END IF;
  IF v_question_academy_id IS NOT NULL AND v_question_academy_id IS DISTINCT FROM v_exam_academy_id THEN
    RAISE EXCEPTION 'examination_questions: question belongs to a different Academy than this examination';
  END IF;
  IF v_section_version_id IS DISTINCT FROM NEW.examination_version_id THEN
    RAISE EXCEPTION 'examination_questions: section_id does not belong to this examination_version_id';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examination_questions_consistency_chk
  BEFORE INSERT OR UPDATE ON examination_questions
  FOR EACH ROW EXECUTE FUNCTION check_examination_question_consistency();

-- 4. Grants. examination_versions gets no DELETE grant for either role
-- (append-only, same precedent as question_versions); examination_reviews
-- gets only SELECT/INSERT for either role (append-only audit record, same
-- precedent as question_reviews/audit_logs); examination_question_pool_pins
-- is likewise append-only (SELECT/INSERT only). Everything else (the
-- examination row itself, and the still-editable-while-draft child tables)
-- gets full CRUD for app_user, matching the brief's own explicit DELETE
-- endpoints for sections and question allocations — the immutability
-- triggers above are what actually stop a write once a version is locked,
-- not the grant.
GRANT SELECT, INSERT, UPDATE ON examinations TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON examinations TO app_admin;

GRANT SELECT, INSERT, UPDATE ON examination_versions TO app_user;
GRANT SELECT, INSERT, UPDATE ON examination_versions TO app_admin;

GRANT SELECT, INSERT, UPDATE, DELETE ON examination_sections TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON examination_sections TO app_admin;

GRANT SELECT, INSERT, UPDATE, DELETE ON examination_questions TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON examination_questions TO app_admin;

GRANT SELECT, INSERT, UPDATE, DELETE ON examination_question_pools TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON examination_question_pools TO app_admin;

GRANT SELECT, INSERT ON examination_question_pool_pins TO app_user;
GRANT SELECT, INSERT ON examination_question_pool_pins TO app_admin;

GRANT SELECT, INSERT, UPDATE ON examination_evaluation_rules TO app_user;
GRANT SELECT, INSERT, UPDATE ON examination_evaluation_rules TO app_admin;

GRANT SELECT, INSERT ON examination_reviews TO app_user;
GRANT SELECT, INSERT ON examination_reviews TO app_admin;

-- 5. Row Level Security. examinations carries its own (always-required)
-- academy_id and uses a direct policy — no "platform visible
-- unconditionally" branch is needed this milestone, since no platform-owned
-- Examination row exists (see schema.prisma's file-level note above
-- examinations). Every child table carries no academy_id of its own and
-- uses a parent-derived policy per brief §19's explicit instruction for
-- child tables without a direct tenant column.

ALTER TABLE examinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE examinations FORCE ROW LEVEL SECURITY;
CREATE POLICY examinations_tenant_isolation ON examinations FOR ALL USING (
  academy_id = current_setting('app.current_academy_id', true)
) WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
);

ALTER TABLE examination_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE examination_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY examination_versions_tenant_isolation ON examination_versions FOR ALL USING (
  EXISTS (
    SELECT 1 FROM examinations e
    WHERE e.id = examination_versions.examination_id
      AND e.academy_id = current_setting('app.current_academy_id', true)
  )
);

ALTER TABLE examination_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE examination_sections FORCE ROW LEVEL SECURITY;
CREATE POLICY examination_sections_tenant_isolation ON examination_sections FOR ALL USING (
  EXISTS (
    SELECT 1 FROM examination_versions ev
    JOIN examinations e ON e.id = ev.examination_id
    WHERE ev.id = examination_sections.examination_version_id
      AND e.academy_id = current_setting('app.current_academy_id', true)
  )
);

ALTER TABLE examination_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE examination_questions FORCE ROW LEVEL SECURITY;
CREATE POLICY examination_questions_tenant_isolation ON examination_questions FOR ALL USING (
  EXISTS (
    SELECT 1 FROM examination_versions ev
    JOIN examinations e ON e.id = ev.examination_id
    WHERE ev.id = examination_questions.examination_version_id
      AND e.academy_id = current_setting('app.current_academy_id', true)
  )
);

ALTER TABLE examination_question_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE examination_question_pools FORCE ROW LEVEL SECURITY;
CREATE POLICY examination_question_pools_tenant_isolation ON examination_question_pools FOR ALL USING (
  EXISTS (
    SELECT 1 FROM examination_versions ev
    JOIN examinations e ON e.id = ev.examination_id
    WHERE ev.id = examination_question_pools.examination_version_id
      AND e.academy_id = current_setting('app.current_academy_id', true)
  )
);

ALTER TABLE examination_question_pool_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE examination_question_pool_pins FORCE ROW LEVEL SECURITY;
CREATE POLICY examination_question_pool_pins_tenant_isolation ON examination_question_pool_pins FOR ALL USING (
  EXISTS (
    SELECT 1 FROM examination_question_pools p
    JOIN examination_versions ev ON ev.id = p.examination_version_id
    JOIN examinations e ON e.id = ev.examination_id
    WHERE p.id = examination_question_pool_pins.pool_id
      AND e.academy_id = current_setting('app.current_academy_id', true)
  )
);

ALTER TABLE examination_evaluation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE examination_evaluation_rules FORCE ROW LEVEL SECURITY;
CREATE POLICY examination_evaluation_rules_tenant_isolation ON examination_evaluation_rules FOR ALL USING (
  EXISTS (
    SELECT 1 FROM examination_versions ev
    JOIN examinations e ON e.id = ev.examination_id
    WHERE ev.id = examination_evaluation_rules.examination_version_id
      AND e.academy_id = current_setting('app.current_academy_id', true)
  )
);

ALTER TABLE examination_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE examination_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY examination_reviews_tenant_isolation ON examination_reviews FOR ALL USING (
  EXISTS (
    SELECT 1 FROM examinations e
    WHERE e.id = examination_reviews.examination_id
      AND e.academy_id = current_setting('app.current_academy_id', true)
  )
);
