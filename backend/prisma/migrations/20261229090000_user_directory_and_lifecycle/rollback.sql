-- Manual rollback; Prisma never runs this file. Discards only what this
-- migration added: activity times, status reasons and who deleted whom.
-- users.deleted_at is older, so deleted accounts stay deleted.
DROP INDEX "audit_logs_target_type_target_id_created_at_idx";
DROP INDEX "users_last_activity_at_idx";
DROP INDEX "users_deleted_at_status_created_at_idx";
ALTER TABLE "users"
  DROP CONSTRAINT "users_deleted_by_fkey",
  DROP CONSTRAINT "users_status_changed_by_fkey",
  DROP COLUMN "deleted_by",
  DROP COLUMN "status_changed_by",
  DROP COLUMN "status_changed_at",
  DROP COLUMN "status_reason",
  DROP COLUMN "last_activity_at";
