-- Manual rollback; Prisma never runs this file. Discards only what this
-- migration added: phone numbers and provisioning records. The accounts,
-- their roles and their audit entries stay.
DROP TABLE "user_provisioning_jobs";
DROP TYPE "UserProvisioningStatus";
ALTER TABLE "users" DROP COLUMN "phone";
