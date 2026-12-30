-- Phase 2 Task 2.2 — Official Certification Template Library.
-- Sorts after 20270102090000 per this brief's own instruction and
-- CURRENT_STATE_RECONCILIATION.md N14. See PHASE_2_SCHEMA_DIFFERENCES.md
-- for the full rationale behind every choice below that the target
-- database design left open.

-- ---------------------------------------------------------------------------
-- 1. Enums and tables (Prisma-diff generated, matches schema.prisma exactly
--    — validated read-only against the live database before this file was
--    written; see the Phase 2 completion report).
-- ---------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "certification_template_kind" AS ENUM ('official', 'academy_custom', 'academy_adapted');

-- CreateEnum
CREATE TYPE "certification_template_status" AS ENUM ('active', 'archived');

-- CreateEnum
CREATE TYPE "template_version_status" AS ENUM ('draft', 'in_review', 'changes_requested', 'rejected', 'verified', 'published', 'superseded', 'retired', 'suspended');

-- CreateEnum
CREATE TYPE "template_field_state" AS ENUM ('known', 'unknown', 'not_disclosed', 'not_applicable', 'needs_verification');

-- CreateEnum
CREATE TYPE "template_field_origin" AS ENUM ('official_source', 'ai_extracted', 'platform_recommendation', 'academy_setting');

-- CreateEnum
CREATE TYPE "template_field_verification" AS ENUM ('unverified', 'verified', 'rejected', 'conflict');

-- CreateEnum
CREATE TYPE "template_review_decision" AS ENUM ('verify', 'request_changes', 'reject', 'publish', 'suspend', 'reinstate', 'retire');

-- CreateTable
CREATE TABLE "certification_templates" (
    "id" TEXT NOT NULL,
    "kind" "certification_template_kind" NOT NULL,
    "academy_id" TEXT,
    "certification_id" TEXT,
    "certification_exam_id" TEXT,
    "authority_id" TEXT,
    "code" TEXT,
    "title" TEXT NOT NULL,
    "status" "certification_template_status" NOT NULL DEFAULT 'active',
    "dismissed_official_version_id" TEXT,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "certification_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certification_template_versions" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "academy_id" TEXT,
    "version_number" INTEGER NOT NULL,
    "label" TEXT,
    "supersedes_version_id" TEXT,
    "copied_from_version_id" TEXT,
    "ai_draft_id" TEXT,
    "status" "template_version_status" NOT NULL DEFAULT 'draft',
    "revision_counter" INTEGER NOT NULL DEFAULT 0,
    "change_summary" TEXT,
    "effective_from" TIMESTAMP(3),
    "effective_to" TIMESTAMP(3),
    "last_verified_on" TIMESTAMP(3),
    "next_review_on" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),
    "verified_at" TIMESTAMP(3),
    "verified_by_user_id" TEXT,
    "published_at" TIMESTAMP(3),
    "published_by_user_id" TEXT,
    "total_questions" INTEGER,
    "total_marks" INTEGER,
    "min_questions" INTEGER,
    "max_questions" INTEGER,
    "scored_questions" INTEGER,
    "unscored_questions" INTEGER,
    "duration_minutes" INTEGER,
    "section_count" INTEGER,
    "question_types" "question_type"[] DEFAULT ARRAY[]::"question_type"[],
    "delivery_mode" TEXT,
    "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "navigation_mode" TEXT,
    "allow_breaks" BOOLEAN,
    "scoring_method" TEXT,
    "passing_score" DECIMAL(6,2),
    "passing_score_unit" TEXT,
    "negative_marking_enabled" BOOLEAN,
    "negative_marking_fraction" DECIMAL(4,3),
    "partial_credit_allowed" BOOLEAN,
    "frozen_sources" JSONB,
    "frozen_fields" JSONB,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "certification_template_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_domains" (
    "id" TEXT NOT NULL,
    "template_version_id" TEXT NOT NULL,
    "domain_key" TEXT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "order" INTEGER NOT NULL,
    "weight_pct" DECIMAL(5,2),
    "weight_min_pct" DECIMAL(5,2),
    "weight_max_pct" DECIMAL(5,2),
    "official_question_count" INTEGER,
    "suggested_mock_count" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "template_domains_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_topics" (
    "id" TEXT NOT NULL,
    "domain_id" TEXT NOT NULL,
    "parent_topic_id" TEXT,
    "code" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "order" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "template_topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_sections" (
    "id" TEXT NOT NULL,
    "template_version_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "duration_minutes" INTEGER,
    "question_count" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "template_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_field_records" (
    "id" TEXT NOT NULL,
    "template_version_id" TEXT NOT NULL,
    "field_path" TEXT NOT NULL,
    "state" "template_field_state" NOT NULL,
    "origin" "template_field_origin" NOT NULL,
    "verification" "template_field_verification" NOT NULL DEFAULT 'unverified',
    "verified_by_user_id" TEXT,
    "verified_at" TIMESTAMP(3),
    "ai_confidence" DECIMAL(4,3),
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "template_field_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_field_evidence" (
    "id" TEXT NOT NULL,
    "field_record_id" TEXT NOT NULL,
    "source_document_id" TEXT NOT NULL,
    "page_or_section" TEXT,
    "quotation" TEXT,
    "quotation_found" BOOLEAN NOT NULL DEFAULT false,
    "reviewer_user_id" TEXT,
    "decision" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "template_field_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_version_contributors" (
    "id" TEXT NOT NULL,
    "template_version_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "template_version_contributors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_reviews" (
    "id" TEXT NOT NULL,
    "template_version_id" TEXT NOT NULL,
    "actor_user_id" TEXT NOT NULL,
    "decision" "template_review_decision" NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "template_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "certification_templates_academy_id_idx" ON "certification_templates"("academy_id");
CREATE INDEX "certification_templates_certification_id_idx" ON "certification_templates"("certification_id");
CREATE INDEX "certification_templates_certification_exam_id_idx" ON "certification_templates"("certification_exam_id");
CREATE INDEX "certification_templates_authority_id_idx" ON "certification_templates"("authority_id");

-- CreateIndex
CREATE UNIQUE INDEX "certification_template_versions_supersedes_version_id_key" ON "certification_template_versions"("supersedes_version_id");
CREATE INDEX "certification_template_versions_template_id_idx" ON "certification_template_versions"("template_id");
CREATE INDEX "certification_template_versions_academy_id_idx" ON "certification_template_versions"("academy_id");
CREATE INDEX "certification_template_versions_status_idx" ON "certification_template_versions"("status");
CREATE UNIQUE INDEX "certification_template_versions_template_id_version_number_key" ON "certification_template_versions"("template_id", "version_number");

-- CreateIndex
CREATE INDEX "template_domains_template_version_id_idx" ON "template_domains"("template_version_id");
CREATE UNIQUE INDEX "template_domains_template_version_id_domain_key_key" ON "template_domains"("template_version_id", "domain_key");

-- CreateIndex
CREATE INDEX "template_topics_domain_id_idx" ON "template_topics"("domain_id");
CREATE INDEX "template_topics_parent_topic_id_idx" ON "template_topics"("parent_topic_id");

-- CreateIndex
CREATE INDEX "template_sections_template_version_id_idx" ON "template_sections"("template_version_id");

-- CreateIndex
CREATE INDEX "template_field_records_template_version_id_idx" ON "template_field_records"("template_version_id");
CREATE UNIQUE INDEX "template_field_records_template_version_id_field_path_key" ON "template_field_records"("template_version_id", "field_path");

-- CreateIndex
CREATE INDEX "template_field_evidence_field_record_id_idx" ON "template_field_evidence"("field_record_id");
CREATE INDEX "template_field_evidence_source_document_id_idx" ON "template_field_evidence"("source_document_id");

-- CreateIndex
CREATE INDEX "template_version_contributors_template_version_id_idx" ON "template_version_contributors"("template_version_id");
CREATE UNIQUE INDEX "template_version_contributors_template_version_id_user_id_key" ON "template_version_contributors"("template_version_id", "user_id");

-- CreateIndex
CREATE INDEX "template_reviews_template_version_id_idx" ON "template_reviews"("template_version_id");

-- AddForeignKey
ALTER TABLE "certification_templates" ADD CONSTRAINT "certification_templates_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "certification_templates" ADD CONSTRAINT "certification_templates_certification_id_fkey" FOREIGN KEY ("certification_id") REFERENCES "certifications"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "certification_templates" ADD CONSTRAINT "certification_templates_certification_exam_id_fkey" FOREIGN KEY ("certification_exam_id") REFERENCES "certification_exams"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "certification_templates" ADD CONSTRAINT "certification_templates_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "certification_authorities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "certification_templates" ADD CONSTRAINT "certification_templates_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "certification_templates" ADD CONSTRAINT "certification_templates_dismissed_official_version_id_fkey" FOREIGN KEY ("dismissed_official_version_id") REFERENCES "certification_template_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certification_template_versions" ADD CONSTRAINT "certification_template_versions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "certification_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "certification_template_versions" ADD CONSTRAINT "certification_template_versions_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "certification_template_versions" ADD CONSTRAINT "certification_template_versions_supersedes_version_id_fkey" FOREIGN KEY ("supersedes_version_id") REFERENCES "certification_template_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "certification_template_versions" ADD CONSTRAINT "certification_template_versions_copied_from_version_id_fkey" FOREIGN KEY ("copied_from_version_id") REFERENCES "certification_template_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "certification_template_versions" ADD CONSTRAINT "certification_template_versions_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "certification_template_versions" ADD CONSTRAINT "certification_template_versions_published_by_user_id_fkey" FOREIGN KEY ("published_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "certification_template_versions" ADD CONSTRAINT "certification_template_versions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_domains" ADD CONSTRAINT "template_domains_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "certification_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_topics" ADD CONSTRAINT "template_topics_domain_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "template_domains"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_topics" ADD CONSTRAINT "template_topics_parent_topic_id_fkey" FOREIGN KEY ("parent_topic_id") REFERENCES "template_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "template_sections" ADD CONSTRAINT "template_sections_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "certification_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_field_records" ADD CONSTRAINT "template_field_records_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "certification_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_field_records" ADD CONSTRAINT "template_field_records_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "template_field_evidence" ADD CONSTRAINT "template_field_evidence_field_record_id_fkey" FOREIGN KEY ("field_record_id") REFERENCES "template_field_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_field_evidence" ADD CONSTRAINT "template_field_evidence_source_document_id_fkey" FOREIGN KEY ("source_document_id") REFERENCES "blueprint_source_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_field_evidence" ADD CONSTRAINT "template_field_evidence_reviewer_user_id_fkey" FOREIGN KEY ("reviewer_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "template_version_contributors" ADD CONSTRAINT "template_version_contributors_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "certification_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_version_contributors" ADD CONSTRAINT "template_version_contributors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_reviews" ADD CONSTRAINT "template_reviews_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "certification_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "template_reviews" ADD CONSTRAINT "template_reviews_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- 2. Hand-added: check constraints, partial unique index (not expressible
--    in schema.prisma).
-- ---------------------------------------------------------------------------

-- One official template per exam. Design doc §3.3.
CREATE UNIQUE INDEX "certification_templates_official_exam_key"
  ON "certification_templates" ("certification_exam_id")
  WHERE "kind" = 'official' AND "certification_exam_id" IS NOT NULL;

-- Template codes are optional, and unique among official templates.
CREATE UNIQUE INDEX "certification_templates_official_code_key"
  ON "certification_templates" ("code")
  WHERE "kind" = 'official' AND "code" IS NOT NULL;

-- "Two published versions of one template never overlap" (design doc §6).
CREATE UNIQUE INDEX "certification_template_versions_one_published_key"
  ON "certification_template_versions" ("template_id")
  WHERE "status" = 'published';

-- Ties kind to owner: official has no academy, the other two kinds need one.
ALTER TABLE "certification_templates" ADD CONSTRAINT "certification_templates_kind_owner_chk" CHECK (
  ("kind" = 'official' AND "academy_id" IS NULL)
  OR ("kind" IN ('academy_custom', 'academy_adapted') AND "academy_id" IS NOT NULL)
);

-- ---------------------------------------------------------------------------
-- 3. Ownership consistency, mirroring
--    check_certification_exam_ownership_consistency (20270102090000).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION check_certification_template_ownership_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_certification_id TEXT;
  v_authority_id TEXT;
BEGIN
  IF NEW.kind = 'official' THEN
    IF NEW.certification_exam_id IS NULL THEN
      RAISE EXCEPTION 'certification_templates: an official template needs a certification exam';
    END IF;
    SELECT certification_id, authority_id INTO v_certification_id, v_authority_id
      FROM certification_exams WHERE id = NEW.certification_exam_id;
    IF NEW.certification_id IS DISTINCT FROM v_certification_id THEN
      RAISE EXCEPTION 'certification_templates: certification_id must match the exam''s certification';
    END IF;
    IF NEW.authority_id IS DISTINCT FROM v_authority_id THEN
      RAISE EXCEPTION 'certification_templates: authority_id must match the exam''s authority';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER certification_templates_ownership_consistency_chk
  BEFORE INSERT OR UPDATE ON certification_templates
  FOR EACH ROW EXECUTE FUNCTION check_certification_template_ownership_consistency();

CREATE OR REPLACE FUNCTION check_template_version_academy_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_academy_id TEXT;
BEGIN
  SELECT academy_id INTO v_academy_id FROM certification_templates WHERE id = NEW.template_id;
  IF NEW.academy_id IS DISTINCT FROM v_academy_id THEN
    RAISE EXCEPTION 'certification_template_versions: academy_id must match the template''s academy_id';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER certification_template_versions_academy_consistency_chk
  BEFORE INSERT OR UPDATE ON certification_template_versions
  FOR EACH ROW EXECUTE FUNCTION check_template_version_academy_consistency();

-- ---------------------------------------------------------------------------
-- 4. Immutability. "Content is editable only in draft. Submitting locks
--    it." (design doc §6) — content freezes the moment status leaves
--    draft, not only once published; from published/superseded/retired/
--    suspended on, even the transition bookkeeping columns freeze except
--    status, effective_to, last_verified_on, next_review_on. The act of
--    publishing itself writes three columns once: which version it replaces
--    and the frozen sources and field states Academies may see. These
--    triggers bind the administrator connection too, the same as
--    check_examination_version_immutable (20261225062524).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION template_version_status_of(p_version_id TEXT)
RETURNS template_version_status AS $$
  SELECT status FROM certification_template_versions WHERE id = p_version_id;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION check_template_version_immutable()
RETURNS TRIGGER AS $$
DECLARE
  content_changed BOOLEAN;
  publication_changed BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'certification_template_versions: only a draft can be deleted';
    END IF;
    RETURN OLD;
  END IF;

  content_changed := (
    NEW.template_id IS DISTINCT FROM OLD.template_id OR
    NEW.academy_id IS DISTINCT FROM OLD.academy_id OR
    NEW.version_number IS DISTINCT FROM OLD.version_number OR
    NEW.label IS DISTINCT FROM OLD.label OR
    NEW.copied_from_version_id IS DISTINCT FROM OLD.copied_from_version_id OR
    NEW.ai_draft_id IS DISTINCT FROM OLD.ai_draft_id OR
    NEW.change_summary IS DISTINCT FROM OLD.change_summary OR
    NEW.total_questions IS DISTINCT FROM OLD.total_questions OR
    NEW.total_marks IS DISTINCT FROM OLD.total_marks OR
    NEW.min_questions IS DISTINCT FROM OLD.min_questions OR
    NEW.max_questions IS DISTINCT FROM OLD.max_questions OR
    NEW.scored_questions IS DISTINCT FROM OLD.scored_questions OR
    NEW.unscored_questions IS DISTINCT FROM OLD.unscored_questions OR
    NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes OR
    NEW.section_count IS DISTINCT FROM OLD.section_count OR
    NEW.question_types IS DISTINCT FROM OLD.question_types OR
    NEW.delivery_mode IS DISTINCT FROM OLD.delivery_mode OR
    NEW.languages IS DISTINCT FROM OLD.languages OR
    NEW.navigation_mode IS DISTINCT FROM OLD.navigation_mode OR
    NEW.allow_breaks IS DISTINCT FROM OLD.allow_breaks OR
    NEW.scoring_method IS DISTINCT FROM OLD.scoring_method OR
    NEW.passing_score IS DISTINCT FROM OLD.passing_score OR
    NEW.passing_score_unit IS DISTINCT FROM OLD.passing_score_unit OR
    NEW.negative_marking_enabled IS DISTINCT FROM OLD.negative_marking_enabled OR
    NEW.negative_marking_fraction IS DISTINCT FROM OLD.negative_marking_fraction OR
    NEW.partial_credit_allowed IS DISTINCT FROM OLD.partial_credit_allowed OR
    NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id OR
    NEW.revision_counter IS DISTINCT FROM OLD.revision_counter
  );
  publication_changed := (
    NEW.supersedes_version_id IS DISTINCT FROM OLD.supersedes_version_id OR
    NEW.frozen_sources IS DISTINCT FROM OLD.frozen_sources OR
    NEW.frozen_fields IS DISTINCT FROM OLD.frozen_fields
  );

  IF OLD.status IN ('published', 'superseded', 'retired', 'suspended') AND (
    content_changed OR
    publication_changed OR
    NEW.effective_from IS DISTINCT FROM OLD.effective_from OR
    NEW.submitted_at IS DISTINCT FROM OLD.submitted_at OR
    NEW.verified_at IS DISTINCT FROM OLD.verified_at OR
    NEW.verified_by_user_id IS DISTINCT FROM OLD.verified_by_user_id OR
    NEW.published_at IS DISTINCT FROM OLD.published_at OR
    NEW.published_by_user_id IS DISTINCT FROM OLD.published_by_user_id
  ) THEN
    RAISE EXCEPTION 'certification_template_versions: a released version is immutable except status, effective_to, last_verified_on and next_review_on';
  END IF;

  IF OLD.status <> 'draft' AND content_changed THEN
    RAISE EXCEPTION 'certification_template_versions: a submitted version''s content is immutable';
  END IF;

  IF publication_changed AND NEW.status <> 'published' THEN
    RAISE EXCEPTION 'certification_template_versions: the replaced version, sources and field states are recorded only by publishing';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER certification_template_versions_immutability_chk
  BEFORE UPDATE OR DELETE ON certification_template_versions
  FOR EACH ROW EXECUTE FUNCTION check_template_version_immutable();

CREATE OR REPLACE FUNCTION check_template_domains_immutable()
RETURNS TRIGGER AS $$
BEGIN
  -- Both sides are checked, so a row cannot be moved out of a locked version either.
  IF TG_OP <> 'INSERT' AND template_version_status_of(OLD.template_version_id) <> 'draft' THEN
    RAISE EXCEPTION 'template_domains: domains of a submitted version are immutable';
  END IF;
  IF TG_OP <> 'DELETE' AND template_version_status_of(NEW.template_version_id) <> 'draft' THEN
    RAISE EXCEPTION 'template_domains: domains of a submitted version are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER template_domains_immutability_chk
  BEFORE INSERT OR UPDATE OR DELETE ON template_domains
  FOR EACH ROW EXECUTE FUNCTION check_template_domains_immutable();

CREATE OR REPLACE FUNCTION check_template_topics_immutable()
RETURNS TRIGGER AS $$
BEGIN
  -- Both sides are checked, so a row cannot be moved out of a locked version either.
  IF TG_OP <> 'INSERT' AND template_version_status_of((SELECT template_version_id FROM template_domains WHERE id = OLD.domain_id)) <> 'draft' THEN
    RAISE EXCEPTION 'template_topics: topics of a submitted version are immutable';
  END IF;
  IF TG_OP <> 'DELETE' AND template_version_status_of((SELECT template_version_id FROM template_domains WHERE id = NEW.domain_id)) <> 'draft' THEN
    RAISE EXCEPTION 'template_topics: topics of a submitted version are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER template_topics_immutability_chk
  BEFORE INSERT OR UPDATE OR DELETE ON template_topics
  FOR EACH ROW EXECUTE FUNCTION check_template_topics_immutable();

CREATE OR REPLACE FUNCTION check_template_sections_immutable()
RETURNS TRIGGER AS $$
BEGIN
  -- Both sides are checked, so a row cannot be moved out of a locked version either.
  IF TG_OP <> 'INSERT' AND template_version_status_of(OLD.template_version_id) <> 'draft' THEN
    RAISE EXCEPTION 'template_sections: sections of a submitted version are immutable';
  END IF;
  IF TG_OP <> 'DELETE' AND template_version_status_of(NEW.template_version_id) <> 'draft' THEN
    RAISE EXCEPTION 'template_sections: sections of a submitted version are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER template_sections_immutability_chk
  BEFORE INSERT OR UPDATE OR DELETE ON template_sections
  FOR EACH ROW EXECUTE FUNCTION check_template_sections_immutable();

-- template_field_records is a hybrid: fieldPath/state/origin/aiConfidence
-- are author content (locked once submitted); verification/verifiedBy/
-- verifiedAt/note are the reviewer's decision, still open while
-- in_review, and frozen from 'verified' on, same as everything else.
CREATE OR REPLACE FUNCTION check_template_field_record_immutable()
RETURNS TRIGGER AS $$
DECLARE
  v_status template_version_status;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF template_version_status_of(OLD.template_version_id) <> 'draft' THEN
      RAISE EXCEPTION 'template_field_records: a field record cannot be deleted once submitted';
    END IF;
    RETURN OLD;
  END IF;

  v_status := template_version_status_of(NEW.template_version_id);
  IF TG_OP = 'INSERT' THEN
    IF v_status <> 'draft' THEN
      RAISE EXCEPTION 'template_field_records: a field record can only be created while the version is a draft';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.template_version_id IS DISTINCT FROM OLD.template_version_id THEN
    RAISE EXCEPTION 'template_field_records: a field record cannot move to another version';
  END IF;
  IF v_status NOT IN ('draft', 'in_review') THEN
    RAISE EXCEPTION 'template_field_records: field records are locked once a version is verified or later';
  END IF;
  IF v_status = 'in_review' AND (
    NEW.field_path IS DISTINCT FROM OLD.field_path OR
    NEW.state IS DISTINCT FROM OLD.state OR
    NEW.origin IS DISTINCT FROM OLD.origin OR
    NEW.ai_confidence IS DISTINCT FROM OLD.ai_confidence
  ) THEN
    RAISE EXCEPTION 'template_field_records: only the reviewer''s decision may change while in review';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER template_field_records_immutability_chk
  BEFORE INSERT OR UPDATE OR DELETE ON template_field_records
  FOR EACH ROW EXECUTE FUNCTION check_template_field_record_immutable();

-- Evidence is the author's until submission; while in review only the
-- reviewer's own two columns (decision, reviewer_user_id) may change.
CREATE OR REPLACE FUNCTION check_template_field_evidence_immutable()
RETURNS TRIGGER AS $$
DECLARE
  v_status template_version_status;
BEGIN
  SELECT template_version_status_of(r.template_version_id) INTO v_status
    FROM template_field_records r
    WHERE r.id = CASE WHEN TG_OP = 'INSERT' THEN NEW.field_record_id ELSE OLD.field_record_id END;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.field_record_id IS DISTINCT FROM OLD.field_record_id THEN
      RAISE EXCEPTION 'template_field_evidence: evidence cannot move to another field';
    END IF;
    IF v_status = 'in_review' AND
      NEW.source_document_id IS NOT DISTINCT FROM OLD.source_document_id AND
      NEW.page_or_section IS NOT DISTINCT FROM OLD.page_or_section AND
      NEW.quotation IS NOT DISTINCT FROM OLD.quotation AND
      NEW.quotation_found IS NOT DISTINCT FROM OLD.quotation_found
    THEN
      RETURN NEW;
    END IF;
  END IF;

  IF v_status <> 'draft' THEN
    RAISE EXCEPTION 'template_field_evidence: evidence of a submitted version is immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER template_field_evidence_immutability_chk
  BEFORE INSERT OR UPDATE OR DELETE ON template_field_evidence
  FOR EACH ROW EXECUTE FUNCTION check_template_field_evidence_immutable();

-- ---------------------------------------------------------------------------
-- 5. Governance: the database-level backstop behind
--    separation-of-duties.ts. A decision row is checked when it is added,
--    and a version can only change status in the allowed order and with the
--    matching decision as its latest one — so neither an application bug nor
--    a direct UPDATE can publish a version without a separate author,
--    verifier and publisher (Q1 strict, security doc §4). Super Admins and
--    the administrator connection are bound as well.
-- ---------------------------------------------------------------------------

-- Everyone who took part in verifying: any round of review, and every field decision.
CREATE OR REPLACE FUNCTION template_version_verified_by(p_version_id TEXT, p_user_id TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM certification_template_versions
    WHERE id = p_version_id AND verified_by_user_id = p_user_id
  ) OR EXISTS (
    SELECT 1 FROM template_reviews
    WHERE template_version_id = p_version_id AND actor_user_id = p_user_id AND decision = 'verify'
  ) OR EXISTS (
    SELECT 1 FROM template_field_records
    WHERE template_version_id = p_version_id AND verified_by_user_id = p_user_id
  );
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION check_template_review_separation_of_duty()
RETURNS TRIGGER AS $$
DECLARE
  v_status template_version_status;
  v_verifier_user_id TEXT;
  v_suspended_by TEXT;
BEGIN
  SELECT status, verified_by_user_id INTO v_status, v_verifier_user_id
    FROM certification_template_versions WHERE id = NEW.template_version_id;

  IF NOT (
    (NEW.decision IN ('verify', 'reject') AND v_status = 'in_review') OR
    (NEW.decision = 'request_changes' AND v_status IN ('in_review', 'verified')) OR
    (NEW.decision = 'publish' AND v_status = 'verified') OR
    (NEW.decision = 'suspend' AND v_status = 'published') OR
    (NEW.decision = 'reinstate' AND v_status = 'suspended') OR
    (NEW.decision = 'retire' AND v_status IN ('published', 'superseded', 'suspended'))
  ) THEN
    RAISE EXCEPTION 'template_reviews: decision % is not possible while the version is %', NEW.decision, v_status;
  END IF;

  IF NEW.decision IN ('verify', 'reject', 'request_changes', 'publish', 'reinstate') AND EXISTS (
    SELECT 1 FROM template_version_contributors
    WHERE template_version_id = NEW.template_version_id AND user_id = NEW.actor_user_id
  ) THEN
    RAISE EXCEPTION 'template_reviews: a contributor to this version may not review or publish it';
  END IF;

  IF NEW.decision IN ('publish', 'reinstate') THEN
    IF NOT EXISTS (
      SELECT 1 FROM template_version_contributors WHERE template_version_id = NEW.template_version_id
    ) THEN
      RAISE EXCEPTION 'template_reviews: the author of this version is not recorded';
    END IF;
    IF v_verifier_user_id IS NULL THEN
      RAISE EXCEPTION 'template_reviews: this version has not been verified';
    END IF;
    IF template_version_verified_by(NEW.template_version_id, NEW.actor_user_id) THEN
      RAISE EXCEPTION 'template_reviews: a verifier of a version may not publish it';
    END IF;
  END IF;

  IF NEW.decision = 'reinstate' THEN
    SELECT actor_user_id INTO v_suspended_by FROM template_reviews
      WHERE template_version_id = NEW.template_version_id AND decision = 'suspend'
      ORDER BY created_at DESC, id DESC LIMIT 1;
    IF v_suspended_by = NEW.actor_user_id THEN
      RAISE EXCEPTION 'template_reviews: the person who suspended a version may not reinstate it';
    END IF;
  END IF;

  -- The time of the decision itself, not of the transaction's start: decisions on one
  -- version are made one after another, and the latest one decides its status below.
  NEW.created_at := clock_timestamp() AT TIME ZONE 'UTC';
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER template_reviews_separation_of_duty_chk
  BEFORE INSERT ON template_reviews
  FOR EACH ROW EXECUTE FUNCTION check_template_review_separation_of_duty();

-- Academy versions follow a shorter path that Phase 3B defines; nothing writes one yet.
CREATE OR REPLACE FUNCTION check_template_version_status()
RETURNS TRIGGER AS $$
DECLARE
  v_needed template_review_decision;
  v_decision template_review_decision;
  v_actor TEXT;
BEGIN
  IF NEW.academy_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'certification_template_versions: a version starts as a draft';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status = OLD.status THEN
    IF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at OR
      NEW.verified_at IS DISTINCT FROM OLD.verified_at OR
      NEW.verified_by_user_id IS DISTINCT FROM OLD.verified_by_user_id OR
      NEW.published_at IS DISTINCT FROM OLD.published_at OR
      NEW.published_by_user_id IS DISTINCT FROM OLD.published_by_user_id
    THEN
      RAISE EXCEPTION 'certification_template_versions: decisions are recorded only by a change of status';
    END IF;
    RETURN NEW;
  END IF;

  -- The three steps that need no decision.
  IF (OLD.status = 'draft' AND NEW.status = 'in_review')
    OR (OLD.status = 'changes_requested' AND NEW.status = 'draft')
    OR (OLD.status = 'published' AND NEW.status = 'superseded')
  THEN
    RETURN NEW;
  END IF;

  v_needed := CASE
    WHEN OLD.status = 'in_review' AND NEW.status = 'verified' THEN 'verify'
    WHEN OLD.status = 'in_review' AND NEW.status = 'rejected' THEN 'reject'
    WHEN OLD.status IN ('in_review', 'verified') AND NEW.status = 'changes_requested' THEN 'request_changes'
    WHEN OLD.status = 'verified' AND NEW.status = 'published' THEN 'publish'
    WHEN OLD.status = 'published' AND NEW.status = 'suspended' THEN 'suspend'
    WHEN OLD.status = 'suspended' AND NEW.status = 'published' THEN 'reinstate'
    WHEN OLD.status IN ('published', 'superseded', 'suspended') AND NEW.status = 'retired' THEN 'retire'
  END::template_review_decision;
  IF v_needed IS NULL THEN
    RAISE EXCEPTION 'certification_template_versions: a version cannot go from % to %', OLD.status, NEW.status;
  END IF;

  SELECT decision, actor_user_id INTO v_decision, v_actor FROM template_reviews
    WHERE template_version_id = NEW.id ORDER BY created_at DESC, id DESC LIMIT 1;
  IF v_decision IS DISTINCT FROM v_needed THEN
    RAISE EXCEPTION 'certification_template_versions: % needs a recorded % decision', NEW.status, v_needed;
  END IF;
  IF (v_needed = 'verify' AND NEW.verified_by_user_id IS DISTINCT FROM v_actor)
    OR (v_needed = 'publish' AND NEW.published_by_user_id IS DISTINCT FROM v_actor)
  THEN
    RAISE EXCEPTION 'certification_template_versions: the recorded person is not the one who decided';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER certification_template_versions_status_chk
  BEFORE INSERT OR UPDATE ON certification_template_versions
  FOR EACH ROW EXECUTE FUNCTION check_template_version_status();

-- Decisions and contributors are history: added, never changed or removed.
CREATE OR REPLACE FUNCTION refuse_template_history_change()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '%: rows can only be added', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER template_reviews_append_only_chk
  BEFORE UPDATE OR DELETE ON template_reviews
  FOR EACH ROW EXECUTE FUNCTION refuse_template_history_change();
CREATE TRIGGER template_version_contributors_append_only_chk
  BEFORE UPDATE OR DELETE ON template_version_contributors
  FOR EACH ROW EXECUTE FUNCTION refuse_template_history_change();

-- ---------------------------------------------------------------------------
-- 6. Grants. Official templates have no Academy write path at all (design
--    doc §5/§8): app_user never gets INSERT/UPDATE/DELETE on any of these
--    tables. template_version_contributors/template_reviews are
--    append-only, the same as audit_logs — UPDATE/DELETE revoked from
--    every role. template_field_records/template_field_evidence are
--    platform-only, no app_user grant at all, the same as
--    authority_source_policies (20270102090000).
-- ---------------------------------------------------------------------------

GRANT SELECT ON certification_templates TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON certification_templates TO app_admin;

GRANT SELECT ON certification_template_versions TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON certification_template_versions TO app_admin;

GRANT SELECT ON template_domains, template_topics, template_sections TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON template_domains, template_topics, template_sections TO app_admin;

GRANT SELECT, INSERT, UPDATE, DELETE ON template_field_records, template_field_evidence TO app_admin;

GRANT SELECT, INSERT ON template_version_contributors, template_reviews TO app_admin;
REVOKE UPDATE, DELETE ON template_version_contributors, template_reviews FROM app_user, app_admin, PUBLIC;

-- ---------------------------------------------------------------------------
-- 7. Row-level security. "An Academy reads another Academy's template:
--    forced RLS; answers 404" / "sees unreleased drafts or evidence: No"
--    (design doc §5). academy_id branches exist now so Phase 3B's
--    academy_custom/academy_adapted rows need no RLS change — nothing
--    this phase writes a row that takes that branch.
-- ---------------------------------------------------------------------------

ALTER TABLE certification_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE certification_templates FORCE ROW LEVEL SECURITY;
-- An official template exists for an Academy only once a version was released:
-- otherwise the title alone would reveal unpublished work.
CREATE POLICY certification_templates_tenant_isolation ON certification_templates FOR SELECT USING (
  (kind = 'official' AND status = 'active' AND EXISTS (
    SELECT 1 FROM certification_template_versions v
    WHERE v.template_id = certification_templates.id
      AND v.status IN ('published', 'superseded', 'retired', 'suspended')
  ))
  OR (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
);

ALTER TABLE certification_template_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE certification_template_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY certification_template_versions_tenant_isolation ON certification_template_versions FOR SELECT USING (
  (academy_id IS NULL AND status IN ('published', 'superseded', 'retired', 'suspended'))
  OR (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
);

ALTER TABLE template_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE template_domains FORCE ROW LEVEL SECURITY;
CREATE POLICY template_domains_tenant_isolation ON template_domains FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM certification_template_versions v
    WHERE v.id = template_domains.template_version_id
      AND (
        (v.academy_id IS NULL AND v.status IN ('published', 'superseded', 'retired', 'suspended'))
        OR (v.academy_id IS NOT NULL AND v.academy_id = current_setting('app.current_academy_id', true))
      )
  )
);

ALTER TABLE template_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE template_topics FORCE ROW LEVEL SECURITY;
CREATE POLICY template_topics_tenant_isolation ON template_topics FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM template_domains d
    JOIN certification_template_versions v ON v.id = d.template_version_id
    WHERE d.id = template_topics.domain_id
      AND (
        (v.academy_id IS NULL AND v.status IN ('published', 'superseded', 'retired', 'suspended'))
        OR (v.academy_id IS NOT NULL AND v.academy_id = current_setting('app.current_academy_id', true))
      )
  )
);

ALTER TABLE template_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE template_sections FORCE ROW LEVEL SECURITY;
CREATE POLICY template_sections_tenant_isolation ON template_sections FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM certification_template_versions v
    WHERE v.id = template_sections.template_version_id
      AND (
        (v.academy_id IS NULL AND v.status IN ('published', 'superseded', 'retired', 'suspended'))
        OR (v.academy_id IS NOT NULL AND v.academy_id = current_setting('app.current_academy_id', true))
      )
  )
);

-- template_field_records, template_field_evidence, template_version_contributors
-- and template_reviews are platform-only (no app_user grant at all): no
-- RLS policy is needed for them, the same reasoning authority_source_policies
-- already documents.
