-- CreateEnum
CREATE TYPE "certification_authority_status" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "certification_authority_type" AS ENUM ('professional_body', 'technology_vendor', 'certification_body', 'standards_org');

-- CreateEnum
CREATE TYPE "certification_owner_type" AS ENUM ('platform', 'academy');

-- CreateEnum
CREATE TYPE "certification_status" AS ENUM ('draft', 'active', 'inactive', 'archived');

-- CreateEnum
CREATE TYPE "academy_certification_association_status" AS ENUM ('active', 'inactive');

-- CreateTable
CREATE TABLE "certification_authorities" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "short_name" TEXT,
    "type" "certification_authority_type",
    "description" TEXT,
    "official_website" TEXT,
    "logo_url" TEXT,
    "country" TEXT,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "status" "certification_authority_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "certification_authorities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "industries" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "industries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" TEXT NOT NULL,
    "industry_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certification_levels" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "certification_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certifications" (
    "id" TEXT NOT NULL,
    "owner_type" "certification_owner_type" NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "authority_id" TEXT,
    "academy_id" TEXT,
    "category_id" TEXT,
    "level" TEXT,
    "certification_type" TEXT,
    "description" TEXT,
    "official_url" TEXT,
    "official_exam_url" TEXT,
    "validity_info" TEXT,
    "prerequisites" TEXT,
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "certification_status" NOT NULL DEFAULT 'draft',
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "certifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_certification_associations" (
    "id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "certification_id" TEXT NOT NULL,
    "status" "academy_certification_association_status" NOT NULL DEFAULT 'active',
    "offering_description" TEXT,
    "format" TEXT,
    "language" TEXT,
    "availability" TEXT,
    "reference_url" TEXT,
    "internal_notes" TEXT,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "academy_certification_associations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "certification_authorities_code_key" ON "certification_authorities"("code");

-- CreateIndex
CREATE UNIQUE INDEX "industries_code_key" ON "industries"("code");

-- CreateIndex
CREATE UNIQUE INDEX "categories_code_key" ON "categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "certification_levels_code_key" ON "certification_levels"("code");

-- CreateIndex
CREATE INDEX "certifications_owner_type_idx" ON "certifications"("owner_type");

-- CreateIndex
CREATE INDEX "certifications_academy_id_idx" ON "certifications"("academy_id");

-- CreateIndex
CREATE INDEX "certifications_authority_id_idx" ON "certifications"("authority_id");

-- CreateIndex
CREATE INDEX "certifications_category_id_idx" ON "certifications"("category_id");

-- CreateIndex
CREATE INDEX "academy_certification_associations_academy_id_idx" ON "academy_certification_associations"("academy_id");

-- CreateIndex
CREATE INDEX "academy_certification_associations_certification_id_idx" ON "academy_certification_associations"("certification_id");

-- CreateIndex
CREATE UNIQUE INDEX "academy_certification_associations_academy_id_certification_key" ON "academy_certification_associations"("academy_id", "certification_id");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_industry_id_fkey" FOREIGN KEY ("industry_id") REFERENCES "industries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certifications" ADD CONSTRAINT "certifications_authority_id_fkey" FOREIGN KEY ("authority_id") REFERENCES "certification_authorities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certifications" ADD CONSTRAINT "certifications_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certifications" ADD CONSTRAINT "certifications_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certifications" ADD CONSTRAINT "certifications_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_certification_associations" ADD CONSTRAINT "academy_certification_associations_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_certification_associations" ADD CONSTRAINT "academy_certification_associations_certification_id_fkey" FOREIGN KEY ("certification_id") REFERENCES "certifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_certification_associations" ADD CONSTRAINT "academy_certification_associations_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Milestone 06 §6/§14: the "platform row needs an authority and no academy;
-- an academy row needs an academy and no authority" invariant
-- (DATABASE_DESIGN.md §2.A) cannot be expressed as a plain Prisma
-- `@@unique`/FK, since it is a cross-column conditional rule — enforced
-- here as a real database CHECK constraint, not only in application code.
ALTER TABLE certifications ADD CONSTRAINT certifications_ownership_chk CHECK (
  (owner_type = 'platform' AND authority_id IS NOT NULL AND academy_id IS NULL)
  OR (owner_type = 'academy' AND academy_id IS NOT NULL AND authority_id IS NULL)
);

-- Milestone 06 §6: "unique certification codes where appropriate" — a
-- platform-owned certification's code (PMP, CCNA, ...) must be globally
-- unique, but an Academy's own custom code must not be forced into that
-- same namespace (two unrelated Academies may each use the same code for
-- their own offering) — a **partial** unique index, not a plain
-- `@@unique`, which Prisma's schema language cannot express.
CREATE UNIQUE INDEX certifications_platform_code_key ON certifications (code)
  WHERE owner_type = 'platform' AND code IS NOT NULL;

-- Milestone 06 §10: "An Academy must not be able to modify the original
-- Certification Authority or platform certification record through this
-- association" — the structural half of that guarantee is that this table
-- has no column referencing CertificationAuthority at all; this trigger
-- closes the remaining gap a plain FK cannot express: certification_id
-- must resolve to an owner_type='platform' row (an Academy may only
-- associate itself with the *global* catalog, never with another
-- Academy's own certification).
CREATE OR REPLACE FUNCTION check_academy_certification_association_target()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM certifications
    WHERE id = NEW.certification_id AND owner_type = 'platform'
  ) THEN
    RAISE EXCEPTION 'academy_certification_associations.certification_id must reference a platform-owned certification';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER academy_certification_associations_target_chk
  BEFORE INSERT OR UPDATE OF certification_id ON academy_certification_associations
  FOR EACH ROW EXECUTE FUNCTION check_academy_certification_association_target();

-- Row-Level Security. `certification_authorities`, `industries`,
-- `categories` and `certification_levels` are global, platform-only
-- reference data (no tenant-scoping column of their own) — read-only
-- grant for app_user, no RLS needed, same pattern as `academies` itself.
GRANT SELECT ON certification_authorities, industries, categories, certification_levels TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON certification_authorities, industries, categories, certification_levels TO app_admin;

-- `certifications` carries both platform rows (visible to everyone) and
-- Academy-owned rows (tenant-scoped) in one table — RLS mirrors the
-- existing `roles_tenant_isolation` policy's exact shape (the same "global
-- row OR my own tenant's row" pattern already used for `roles`).
GRANT SELECT, INSERT, UPDATE ON certifications TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON certifications TO app_admin;

ALTER TABLE certifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE certifications FORCE ROW LEVEL SECURITY;

CREATE POLICY certifications_tenant_isolation ON certifications FOR ALL USING (
  owner_type = 'platform'
  OR (owner_type = 'academy' AND academy_id = current_setting('app.current_academy_id', true))
);

-- `academy_certification_associations` is always Academy-owned — the
-- same simple `FOR ALL` tenant-isolation pattern as `academy_settings`.
-- "Remove" (§10) is a real DELETE on this table, unlike most of this
-- schema's soft-delete convention, so app_user needs the DELETE grant too.
GRANT SELECT, INSERT, UPDATE, DELETE ON academy_certification_associations TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON academy_certification_associations TO app_admin;

ALTER TABLE academy_certification_associations ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy_certification_associations FORCE ROW LEVEL SECURITY;

CREATE POLICY academy_certification_associations_tenant_isolation ON academy_certification_associations FOR ALL USING (
  academy_id = current_setting('app.current_academy_id', true)
) WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
);
