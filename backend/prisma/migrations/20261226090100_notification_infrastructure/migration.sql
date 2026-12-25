-- Milestone 15 Part A — Centralized Notification Infrastructure.
--
-- `NotificationEvent` (Milestone 13) is extended, not replaced: it becomes
-- the one delivery-record table every module's notification goes through.
-- `NotificationTemplate`/`NotificationTemplateVersion` mirror Milestone 14's
-- `AiPromptTemplate`/`AiPromptTemplateVersion` split exactly (centralized,
-- versioned, platform-admin-managed, no tenant RLS). `NotificationPreference`
-- mirrors `candidate_profiles`' own self-row RLS/grant shape exactly.

-- CreateEnum
CREATE TYPE "notification_channel" AS ENUM ('email', 'in_app', 'sms');

-- CreateEnum
CREATE TYPE "notification_template_status" AS ENUM ('draft', 'active', 'archived');

-- AlterTable
ALTER TABLE "notification_events" ADD COLUMN     "academy_id" TEXT,
ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "channel" "notification_channel" NOT NULL DEFAULT 'in_app',
ADD COLUMN     "correlation_id" TEXT,
ADD COLUMN     "delivered_at" TIMESTAMP(3),
ADD COLUMN     "last_error" TEXT,
ADD COLUMN     "provider" TEXT,
ADD COLUMN     "template_id" TEXT;

-- CreateTable
CREATE TABLE "notification_templates" (
    "id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "channel" "notification_channel" NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_template_versions" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "status" "notification_template_status" NOT NULL DEFAULT 'draft',
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "subject_template" TEXT,
    "body_template" TEXT NOT NULL,
    "variables" JSONB,
    "change_summary" TEXT,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_template_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "event_category" TEXT NOT NULL,
    "channel" "notification_channel" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notification_templates_event_type_channel_language_key" ON "notification_templates"("event_type", "channel", "language");

-- CreateIndex
CREATE INDEX "notification_template_versions_template_id_idx" ON "notification_template_versions"("template_id");

-- CreateIndex
CREATE UNIQUE INDEX "notification_template_versions_template_id_version_number_key" ON "notification_template_versions"("template_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_user_id_event_category_channel_key" ON "notification_preferences"("user_id", "event_category", "channel");

-- CreateIndex
CREATE INDEX "notification_events_academy_id_idx" ON "notification_events"("academy_id");

-- CreateIndex
CREATE INDEX "notification_events_status_idx" ON "notification_events"("status");

-- AddForeignKey
ALTER TABLE "notification_events" ADD CONSTRAINT "notification_events_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "notification_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_template_versions" ADD CONSTRAINT "notification_template_versions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "notification_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_template_versions" ADD CONSTRAINT "notification_template_versions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Constraints beyond Prisma's own reach.
-- ===========================================================================

-- At most one "current" version per notification template — mirrors
-- ai_prompt_template_versions_one_current exactly.
CREATE UNIQUE INDEX notification_template_versions_one_current
  ON notification_template_versions(template_id) WHERE is_current;

-- ===========================================================================
-- Row-Level Security.
--
-- notification_templates/notification_template_versions: platform-wide
-- content, not tenant data — no RLS, the same no-RLS/permission-gated shape
-- ai_prompt_templates/ai_prompt_template_versions already established.
--
-- notification_preferences: self-row only, mirrors candidate_profiles'
-- user_id = current_setting('app.current_user_id', true) policy exactly —
-- a user manages their own notification preferences regardless of any
-- tenant context.
--
-- notification_events' own existing recipient-only SELECT policy
-- (Milestone 13) is untouched by this migration — the new columns do not
-- change its predicate.
-- ===========================================================================

ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences FORCE ROW LEVEL SECURITY;

CREATE POLICY notification_preferences_select ON notification_preferences FOR SELECT USING (
  user_id = current_setting('app.current_user_id', true)
);
CREATE POLICY notification_preferences_insert ON notification_preferences FOR INSERT WITH CHECK (
  user_id = current_setting('app.current_user_id', true)
);
CREATE POLICY notification_preferences_update ON notification_preferences FOR UPDATE USING (
  user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  user_id = current_setting('app.current_user_id', true)
);

-- ===========================================================================
-- Grants.
-- ===========================================================================

GRANT SELECT ON notification_templates, notification_template_versions TO app_user;
GRANT SELECT, INSERT, UPDATE ON notification_templates, notification_template_versions TO app_admin;

GRANT SELECT, INSERT, UPDATE ON notification_preferences TO app_user, app_admin;
