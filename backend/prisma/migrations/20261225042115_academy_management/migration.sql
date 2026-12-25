-- CreateEnum
CREATE TYPE "membership_status" AS ENUM ('active', 'inactive', 'removed');

-- CreateEnum
CREATE TYPE "invitation_status" AS ENUM ('not_applicable', 'invited', 'accepted', 'expired', 'revoked');

-- AlterTable
ALTER TABLE "academies" ADD COLUMN     "academy_type" TEXT,
ADD COLUMN     "address_line" TEXT,
ADD COLUMN     "business_registration_ref" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "contact_email" TEXT,
ADD COLUMN     "contact_phone" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "logo_url" TEXT,
ADD COLUMN     "postal_code" TEXT,
ADD COLUMN     "primary_contact_name" TEXT,
ADD COLUMN     "region" TEXT,
ADD COLUMN     "tax_id_ref" TEXT,
ADD COLUMN     "website" TEXT;

-- AlterTable
ALTER TABLE "academy_members" ADD COLUMN     "invitation_status" "invitation_status" NOT NULL DEFAULT 'not_applicable',
ADD COLUMN     "invited_by_user_id" TEXT,
ADD COLUMN     "joined_at" TIMESTAMP(3),
ADD COLUMN     "status" "membership_status" NOT NULL DEFAULT 'active';

-- CreateTable
CREATE TABLE "academy_settings" (
    "academy_id" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "date_format" TEXT NOT NULL DEFAULT 'YYYY-MM-DD',
    "landing_page" TEXT,
    "notify_admins" BOOLEAN NOT NULL DEFAULT true,
    "preferences" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "academy_settings_pkey" PRIMARY KEY ("academy_id")
);

-- AddForeignKey
ALTER TABLE "academy_settings" ADD CONSTRAINT "academy_settings_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_members" ADD CONSTRAINT "academy_members_invited_by_user_id_fkey" FOREIGN KEY ("invited_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Milestone 05 §16/§17: `academy_settings` is a genuinely tenant-owned
-- table (unlike `academies` itself, which carries no tenant-scoping FK of
-- its own and is therefore not RLS-protected — see Milestone 03's schema
-- header comment) — RLS enabled and forced, same pattern as
-- `academy_legacy_identities`/`corporate_departments` (a single FOR ALL
-- policy, tenant match only; no self-match clause, since this is a 1:1
-- workspace-config row, not a per-user row).
GRANT SELECT, INSERT, UPDATE, DELETE ON academy_settings TO app_user;

ALTER TABLE academy_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy_settings FORCE ROW LEVEL SECURITY;

CREATE POLICY academy_settings_tenant_isolation ON academy_settings FOR ALL USING (
  academy_id = current_setting('app.current_academy_id', true)
) WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
);
