-- User Management Milestone 04. Additive only: nullable columns and
-- indexes. No existing row is changed or removed. See rollback.sql.

ALTER TABLE "users"
  ADD COLUMN "last_activity_at" TIMESTAMP(3),
  ADD COLUMN "status_reason" TEXT,
  ADD COLUMN "status_changed_at" TIMESTAMP(3),
  ADD COLUMN "status_changed_by" TEXT,
  ADD COLUMN "deleted_by" TEXT;

ALTER TABLE "users"
  ADD CONSTRAINT "users_status_changed_by_fkey" FOREIGN KEY ("status_changed_by")
    REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "users_deleted_by_fkey" FOREIGN KEY ("deleted_by")
    REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The directory's default order and status filter, and one person's activity.
CREATE INDEX "users_deleted_at_status_created_at_idx" ON "users"("deleted_at", "status", "created_at");
CREATE INDEX "users_last_activity_at_idx" ON "users"("last_activity_at");
CREATE INDEX "audit_logs_target_type_target_id_created_at_idx" ON "audit_logs"("target_type", "target_id", "created_at");
