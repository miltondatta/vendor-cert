-- Phase 1 Task 1.1/1.2/1.3/1.4 — certification exam foundation and
-- authority source-policy governance. Named after 20270101090000 per
-- CERTIFICATION_TEMPLATE_CURRENT_STATE_RECONCILIATION.md N14.

-- CreateEnum
CREATE TYPE "certification_exam_status" AS ENUM ('planned', 'active', 'retiring', 'retired');

-- CreateEnum
CREATE TYPE "source_collection_mode" AS ENUM ('manual_only', 'api', 'approved_fetch');

-- CreateEnum
CREATE TYPE "source_ai_mode" AS ENUM ('not_allowed', 'allowed', 'with_permission');

-- DropForeignKey
ALTER TABLE "blueprint_source_documents" DROP CONSTRAINT "blueprint_source_documents_discovery_request_id_fkey";

-- AlterTable
ALTER TABLE "blueprint_source_documents" ADD COLUMN     "authority_id" TEXT,
ADD COLUMN     "certification_exam_id" TEXT,
ADD COLUMN     "file_hash" TEXT,
ADD COLUMN     "page_map" JSONB,
ADD COLUMN     "published_on" TIMESTAMP(3),
ADD COLUMN     "publisher" TEXT,
ADD COLUMN     "retrieved_at" TIMESTAMP(3),
ADD COLUMN     "revision_label" TEXT,
ADD COLUMN     "source_policy_id" TEXT,
ADD COLUMN     "title" TEXT,
ADD COLUMN     "web_address" TEXT,
ALTER COLUMN "discovery_request_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "certification_exams" (
    "id" TEXT NOT NULL,
    "certification_id" TEXT NOT NULL,
    "owner_type" "certification_owner_type" NOT NULL,
    "academy_id" TEXT,
    "authority_id" TEXT,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "variant_label" TEXT,
    "status" "certification_exam_status" NOT NULL DEFAULT 'planned',
    "available_from" TIMESTAMP(3),
    "retires_on" TIMESTAMP(3),
    "official_exam_url" TEXT,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "certification_exams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "authority_source_policies" (
    "id" TEXT NOT NULL,
    "authority_id" TEXT NOT NULL,
    "web_domain" TEXT,
    "collection_mode" "source_collection_mode" NOT NULL DEFAULT 'manual_only',
    "ai_extraction_mode" "source_ai_mode" NOT NULL DEFAULT 'not_allowed',
    "ai_question_gen_mode" "source_ai_mode" NOT NULL DEFAULT 'not_allowed',
    "monitoring_allowed" BOOLEAN NOT NULL DEFAULT false,
    "permission_reference" TEXT,
    "licence_note" TEXT,
    "terms_link" TEXT,
    "terms_checked_by_user_id" TEXT,
    "terms_checked_on" TIMESTAMP(3),
    "next_check_due" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "authority_source_policies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "certification_exams_certification_id_idx" ON "certification_exams"("certification_id");

-- CreateIndex
CREATE INDEX "certification_exams_academy_id_idx" ON "certification_exams"("academy_id");

-- CreateIndex
CREATE INDEX "certification_exams_authority_id_idx" ON "certification_exams"("authority_id");

-- CreateIndex
CREATE UNIQUE INDEX "authority_source_policies_authority_id_key" ON "authority_source_policies"("authority_id");

-- CreateIndex
CREATE INDEX "blueprint_source_documents_authority_id_idx" ON "blueprint_source_documents"("authority_id");

-- CreateIndex
CREATE INDEX "blueprint_source_documents_certification_exam_id_idx" ON "blueprint_source_documents"("certification_exam_id");

-- AddForeignKey
ALTER TABLE "certification_exams" ADD CONSTRAINT "certification_exams_certification_id_fkey" FOREIGN KEY ("certification_id") REFERENCES "certifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certification_exams" ADD CONSTRAINT "certification_exams_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certification_exams" ADD CONSTRAINT "certification_exams_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "certification_authorities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certification_exams" ADD CONSTRAINT "certification_exams_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "authority_source_policies" ADD CONSTRAINT "authority_source_policies_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "certification_authorities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "authority_source_policies" ADD CONSTRAINT "authority_source_policies_terms_checked_by_user_id_fkey" FOREIGN KEY ("terms_checked_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blueprint_source_documents" ADD CONSTRAINT "blueprint_source_documents_discovery_request_id_fkey" FOREIGN KEY ("discovery_request_id") REFERENCES "blueprint_discovery_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blueprint_source_documents" ADD CONSTRAINT "blueprint_source_documents_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "certification_authorities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blueprint_source_documents" ADD CONSTRAINT "blueprint_source_documents_certification_exam_id_fkey" FOREIGN KEY ("certification_exam_id") REFERENCES "certification_exams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blueprint_source_documents" ADD CONSTRAINT "blueprint_source_documents_source_policy_id_fkey" FOREIGN KEY ("source_policy_id") REFERENCES "authority_source_policies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-added below: ownership invariant, authority-scoped code uniqueness,
-- the "active certification + active authority" eligibility stays
-- service-level (DATABASE_DESIGN.md §1 list — it is a create-time business
-- rule about two joined tables' mutable status, not a structural
-- invariant), grants and RLS (same pattern as Milestone 06/07's
-- certifications_ownership_chk / certifications_tenant_isolation,
-- question_banks_tenant_isolation).

-- 1. certification_exams.owner_type/academy_id/authority_id are
-- denormalized copies of the parent certification's — set once
-- server-side at creation (CertificationExamsService), never
-- client-settable, checked here as a database-level guarantee against
-- drift (e.g. the parent certification's own authority later changing,
-- which this milestone's API never exposes, but the DB still guards
-- against), exactly the shape of questions_academy_consistency_chk.
CREATE OR REPLACE FUNCTION check_certification_exam_ownership_consistency()
RETURNS TRIGGER AS $$
DECLARE
  parent_owner_type certification_owner_type;
  parent_academy_id TEXT;
  parent_authority_id TEXT;
BEGIN
  SELECT owner_type, academy_id, authority_id INTO parent_owner_type, parent_academy_id, parent_authority_id
    FROM certifications WHERE id = NEW.certification_id;
  IF parent_owner_type IS DISTINCT FROM NEW.owner_type
    OR parent_academy_id IS DISTINCT FROM NEW.academy_id
    OR parent_authority_id IS DISTINCT FROM NEW.authority_id THEN
    RAISE EXCEPTION 'certification_exams.owner_type/academy_id/authority_id must match its certifications row';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER certification_exams_ownership_consistency_chk
  BEFORE INSERT OR UPDATE OF certification_id, owner_type, academy_id, authority_id ON certification_exams
  FOR EACH ROW EXECUTE FUNCTION check_certification_exam_ownership_consistency();

-- 2. DATABASE_DESIGN.md §3.1 "code unique within an authority where
-- present" — a partial unique index on the denormalized authority_id,
-- mirroring certifications_platform_code_key's own partial-unique shape.
-- An academy-owned certification's exam has no authority_id and so is
-- never constrained by this index (an Academy's own exam codes are not
-- forced into any shared namespace).
CREATE UNIQUE INDEX certification_exams_authority_code_key ON certification_exams (authority_id, code)
  WHERE authority_id IS NOT NULL AND code IS NOT NULL;

-- 3. Grants. certification_exams has no physical delete anywhere in its
-- service (retirement is a status, not a row removal) — same "no DELETE
-- grant for app_user" shape as certifications itself.
GRANT SELECT, INSERT, UPDATE ON certification_exams TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON certification_exams TO app_admin;

ALTER TABLE certification_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE certification_exams FORCE ROW LEVEL SECURITY;
CREATE POLICY certification_exams_tenant_isolation ON certification_exams FOR ALL USING (
  owner_type = 'platform' OR (owner_type = 'academy' AND academy_id = current_setting('app.current_academy_id', true))
);

-- 4. authority_source_policies is platform-only reference data governing
-- what the platform may do with an authority's material
-- (CERTIFICATION_TEMPLATE_TARGET_DATABASE_DESIGN.md §3.2) — Task 1.3's own
-- "Academies cannot read policies" is enforced here the simplest possible
-- way: no GRANT of any privilege to app_user at all (same "withheld grant"
-- shape already used for template_field_evidence's platform-only design),
-- so the tenant-scoped connection cannot see this table even with RLS
-- disabled. Only app_admin (platform administration routes, via
-- AdminPrismaService) may read or write it.
GRANT SELECT, INSERT, UPDATE ON authority_source_policies TO app_admin;

-- 5. blueprint_source_documents: discovery_request_id is now optional (a
-- document may instead be cited directly against an authority/exam, ahead
-- of Phase 2's template evidence). A platform-direct document (no
-- discovery request) is visible like any other platform-global row — the
-- same "global row OR my own tenant's row" shape as certifications_tenant_
-- isolation's own `owner_type = 'platform'` branch. The existing
-- discovery-request branch (academy match OR original requester match) is
-- unchanged.
DROP POLICY blueprint_source_documents_tenant_isolation ON blueprint_source_documents;
CREATE POLICY blueprint_source_documents_tenant_isolation ON blueprint_source_documents FOR ALL USING (
  discovery_request_id IS NULL
  OR EXISTS (
    SELECT 1 FROM blueprint_discovery_requests r
    WHERE r.id = blueprint_source_documents.discovery_request_id
    AND ((r.academy_id IS NOT NULL AND r.academy_id = current_setting('app.current_academy_id', true))
      OR r.requested_by_user_id = current_setting('app.current_user_id', true))
  )
);
