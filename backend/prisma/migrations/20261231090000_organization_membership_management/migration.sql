-- User Management Milestone 06. Additive, except that one unique index on
-- academy_members is replaced by a wider one. No row is changed or removed.
-- See rollback.sql.

-- Until now an Academy membership could only be deactivated.
ALTER TYPE "membership_status" ADD VALUE IF NOT EXISTS 'suspended' BEFORE 'removed';

-- Whether Keycloak holds the groups this membership calls for. `pending`
-- gives no access. `not_required`: VCS was not connected to Keycloak
-- administration when the membership last changed.
CREATE TYPE "membership_provisioning_status" AS ENUM ('not_required', 'pending', 'confirmed');

ALTER TABLE "academy_members"
  ADD COLUMN "updated_by_user_id" TEXT,
  ADD COLUMN "activated_at" TIMESTAMP(3),
  ADD COLUMN "deactivated_at" TIMESTAMP(3),
  ADD COLUMN "status_reason" TEXT,
  ADD COLUMN "provisioning_status" "membership_provisioning_status" NOT NULL DEFAULT 'not_required',
  ADD COLUMN "provisioning_requested_at" TIMESTAMP(3),
  ADD COLUMN "provisioning_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "invitation_role_id" TEXT,
  ADD COLUMN "invitation_token_hash" TEXT,
  ADD COLUMN "invitation_sent_at" TIMESTAMP(3),
  ADD COLUMN "invitation_send_count" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "academy_members_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id")
    REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "academy_members_invitation_role_id_fkey" FOREIGN KEY ("invitation_role_id")
    REFERENCES "roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "corporate_employees"
  ADD COLUMN "updated_by_user_id" TEXT,
  ADD COLUMN "activated_at" TIMESTAMP(3),
  ADD COLUMN "deactivated_at" TIMESTAMP(3),
  ADD COLUMN "status_reason" TEXT,
  ADD COLUMN "provisioning_status" "membership_provisioning_status" NOT NULL DEFAULT 'not_required',
  ADD COLUMN "provisioning_requested_at" TIMESTAMP(3),
  ADD COLUMN "provisioning_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "invitation_role_id" TEXT,
  ADD COLUMN "invitation_token_hash" TEXT,
  ADD COLUMN "invitation_sent_at" TIMESTAMP(3),
  ADD COLUMN "invitation_send_count" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "corporate_employees_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id")
    REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "corporate_employees_invitation_role_id_fkey" FOREIGN KEY ("invitation_role_id")
    REFERENCES "roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "academy_members_invitation_token_hash_key" ON "academy_members"("invitation_token_hash");
CREATE UNIQUE INDEX "corporate_employees_invitation_token_hash_key" ON "corporate_employees"("invitation_token_hash");
CREATE INDEX "academy_members_provisioning_status_idx" ON "academy_members"("provisioning_status");
CREATE INDEX "corporate_employees_provisioning_status_idx" ON "corporate_employees"("provisioning_status");

-- A candidate of an Academy can also work for it. Still at most one staff
-- membership and one candidate entry per person and Academy.
CREATE UNIQUE INDEX "academy_members_user_id_academy_id_member_kind_key"
  ON "academy_members"("user_id", "academy_id", "member_kind");
DROP INDEX "academy_members_user_id_academy_id_key";

CREATE TYPE "ownership_transfer_status" AS ENUM ('pending', 'completed', 'rejected', 'cancelled', 'expired');

CREATE TABLE "ownership_transfers" (
  "id" TEXT NOT NULL,
  "academy_id" TEXT,
  "corporate_id" TEXT,
  "from_user_id" TEXT NOT NULL,
  "to_user_id" TEXT NOT NULL,
  "status" "ownership_transfer_status" NOT NULL DEFAULT 'pending',
  "reason" TEXT,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" TEXT,
  "resolved_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ownership_transfers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ownership_transfers_one_organization" CHECK (num_nonnulls("academy_id", "corporate_id") = 1),
  CONSTRAINT "ownership_transfers_two_people" CHECK ("from_user_id" <> "to_user_id"),
  CONSTRAINT "ownership_transfers_academy_id_fkey" FOREIGN KEY ("academy_id")
    REFERENCES "academies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ownership_transfers_corporate_id_fkey" FOREIGN KEY ("corporate_id")
    REFERENCES "corporate_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ownership_transfers_from_user_id_fkey" FOREIGN KEY ("from_user_id")
    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ownership_transfers_to_user_id_fkey" FOREIGN KEY ("to_user_id")
    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ownership_transfers_academy_id_idx" ON "ownership_transfers"("academy_id");
CREATE INDEX "ownership_transfers_corporate_id_idx" ON "ownership_transfers"("corporate_id");
CREATE INDEX "ownership_transfers_to_user_id_status_idx" ON "ownership_transfers"("to_user_id", "status");
-- One open request per organization, whatever the application does.
CREATE UNIQUE INDEX "uq_ownership_transfers_open_academy" ON "ownership_transfers"("academy_id") WHERE "status" = 'pending';
CREATE UNIQUE INDEX "uq_ownership_transfers_open_corporate" ON "ownership_transfers"("corporate_id") WHERE "status" = 'pending';

GRANT SELECT, INSERT, UPDATE ON "ownership_transfers" TO app_user, app_admin;
ALTER TABLE "ownership_transfers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ownership_transfers" FORCE ROW LEVEL SECURITY;
CREATE POLICY ownership_transfers_tenant_isolation ON "ownership_transfers" FOR ALL USING (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR (corporate_id IS NOT NULL AND corporate_id = current_setting('app.current_corporate_id', true))
) WITH CHECK (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR (corporate_id IS NOT NULL AND corporate_id = current_setting('app.current_corporate_id', true))
);
