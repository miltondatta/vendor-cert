-- CreateEnum
CREATE TYPE "template_assignment_status" AS ENUM ('active', 'ended');

-- CreateTable
CREATE TABLE "template_assignments" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "assigned_to_user_id" TEXT NOT NULL,
    "assigned_by_user_id" TEXT NOT NULL,
    "status" "template_assignment_status" NOT NULL DEFAULT 'active',
    "note" TEXT,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    "ended_by_user_id" TEXT,
    "end_reason" TEXT,

    CONSTRAINT "template_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "template_assignments_template_id_status_idx" ON "template_assignments"("template_id", "status");

-- CreateIndex
CREATE INDEX "template_assignments_assigned_to_user_id_status_idx" ON "template_assignments"("assigned_to_user_id", "status");

-- AddForeignKey
ALTER TABLE "template_assignments" ADD CONSTRAINT "template_assignments_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "certification_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_assignments" ADD CONSTRAINT "template_assignments_assigned_to_user_id_fkey" FOREIGN KEY ("assigned_to_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_assignments" ADD CONSTRAINT "template_assignments_assigned_by_user_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_assignments" ADD CONSTRAINT "template_assignments_ended_by_user_id_fkey" FOREIGN KEY ("ended_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Milestone 01 §5 — "prevent duplicate active assignments": at most one active assignment per
-- template. A plain `@@unique` cannot express "unique only while active" (NULL/non-NULL status
-- values aren't distinct rows to Postgres the way a WHERE clause is) — same reason `user_roles`
-- uses partial indexes (uq_user_roles_global/academy/corporate) instead of a declared `@@unique`.
CREATE UNIQUE INDEX "template_assignments_one_active_per_template" ON "template_assignments"("template_id") WHERE "status" = 'active';

-- Platform-admin-only, same as template_field_records/template_version_contributors/
-- template_reviews (20270103090000): no app_user grant at all, no RLS — Academies never read
-- who a template is assigned to for review. DELETE is withheld: assignment history is never
-- deleted, only ended (status -> 'ended').
GRANT SELECT, INSERT, UPDATE ON "template_assignments" TO app_admin;
