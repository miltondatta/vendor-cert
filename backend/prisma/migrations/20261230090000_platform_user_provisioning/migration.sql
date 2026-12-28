-- User Management Milestone 05. Additive only: one nullable column and one
-- new table. No existing row is changed or removed. See rollback.sql.

ALTER TABLE "users" ADD COLUMN "phone" TEXT;

CREATE TYPE "UserProvisioningStatus" AS ENUM ('pending', 'completed', 'cancelled');

-- How far the creation of a platform user in Keycloak has come. Never a
-- source of authorization.
CREATE TABLE "user_provisioning_jobs" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "role_id" TEXT NOT NULL,
  "requested_by" TEXT,
  "notes" TEXT,
  "status" "UserProvisioningStatus" NOT NULL DEFAULT 'pending',
  "identity_created_at" TIMESTAMP(3),
  "role_assigned_at" TIMESTAMP(3),
  "email_sent_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" TEXT,
  "next_attempt_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "user_provisioning_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_provisioning_jobs_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "user_provisioning_jobs_role_id_fkey" FOREIGN KEY ("role_id")
    REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "user_provisioning_jobs_requested_by_fkey" FOREIGN KEY ("requested_by")
    REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "user_provisioning_jobs_user_id_key" ON "user_provisioning_jobs"("user_id");
CREATE INDEX "user_provisioning_jobs_status_next_attempt_at_idx"
  ON "user_provisioning_jobs"("status", "next_attempt_at");

-- Platform administration only: the tenant-scoped app_user gets nothing.
GRANT SELECT, INSERT, UPDATE ON "user_provisioning_jobs" TO app_admin;
