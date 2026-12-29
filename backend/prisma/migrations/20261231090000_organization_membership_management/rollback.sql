-- Manual rollback; Prisma never runs this file. Discards only what this
-- migration added: transfer requests, lifecycle dates and reasons, and
-- provisioning state. Memberships, roles and audit entries stay.
--
-- 1. Fails on purpose if someone is both staff and candidate of one Academy:
--    decide which entry to keep first.
-- 2. The value 'suspended' stays in membership_status, because PostgreSQL
--    cannot drop one. Change rows that use it to 'inactive' first:
--      UPDATE academy_members SET status = 'inactive' WHERE status = 'suspended';
CREATE UNIQUE INDEX "academy_members_user_id_academy_id_key" ON "academy_members"("user_id", "academy_id");
DROP INDEX "academy_members_user_id_academy_id_member_kind_key";
DROP TABLE "ownership_transfers";
DROP TYPE "ownership_transfer_status";
ALTER TABLE "academy_members"
  DROP COLUMN "updated_by_user_id", DROP COLUMN "activated_at", DROP COLUMN "deactivated_at",
  DROP COLUMN "status_reason", DROP COLUMN "provisioning_status", DROP COLUMN "provisioning_requested_at",
  DROP COLUMN "provisioning_attempts", DROP COLUMN "invitation_role_id", DROP COLUMN "invitation_token_hash",
  DROP COLUMN "invitation_sent_at", DROP COLUMN "invitation_send_count";
ALTER TABLE "corporate_employees"
  DROP COLUMN "updated_by_user_id", DROP COLUMN "activated_at", DROP COLUMN "deactivated_at",
  DROP COLUMN "status_reason", DROP COLUMN "provisioning_status", DROP COLUMN "provisioning_requested_at",
  DROP COLUMN "provisioning_attempts", DROP COLUMN "invitation_role_id", DROP COLUMN "invitation_token_hash",
  DROP COLUMN "invitation_sent_at", DROP COLUMN "invitation_send_count";
DROP TYPE "membership_provisioning_status";
