-- Milestone 13 — Corporate Management and Employee Training.
-- Additive only. No existing row is modified or deleted; corporate_accounts/
-- corporate_departments/corporate_employees had zero rows at the time this
-- migration was written (confirmed by direct query before writing it), so
-- the new NOT NULL columns on them need no backfill.

-- ---------------------------------------------------------------------------
-- Enums.
-- ---------------------------------------------------------------------------

CREATE TYPE "corporate_account_status" AS ENUM ('pending_approval', 'active', 'suspended', 'inactive', 'terminated');

CREATE TYPE "employee_status" AS ENUM ('invited', 'active', 'inactive', 'suspended', 'terminated');

CREATE TYPE "campaign_status" AS ENUM ('draft', 'scheduled', 'active', 'paused', 'completed', 'cancelled');

CREATE TYPE "campaign_employee_status" AS ENUM ('assigned', 'in_progress', 'completed', 'cancelled');

CREATE TYPE "training_assignment_type" AS ENUM ('examination', 'certification_prep');

CREATE TYPE "training_assignment_status" AS ENUM ('assigned', 'in_progress', 'completed', 'overdue', 'cancelled');

CREATE TYPE "corporate_allocation_status" AS ENUM ('active', 'exhausted', 'revoked');

CREATE TYPE "corporate_entitlement_action" AS ENUM ('consume', 'release', 'revoke');

CREATE TYPE "notification_event_status" AS ENUM ('pending', 'sent', 'failed', 'unavailable');

-- ---------------------------------------------------------------------------
-- Extend the Milestone 03 stand-ins.
-- ---------------------------------------------------------------------------

ALTER TABLE "corporate_accounts" ADD COLUMN     "address_line" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "code" TEXT NOT NULL,
ADD COLUMN     "contact_email" TEXT,
ADD COLUMN     "contact_phone" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "industry_id" TEXT,
ADD COLUMN     "organization_size" TEXT,
ADD COLUMN     "postal_code" TEXT,
ADD COLUMN     "primary_admin_user_id" TEXT,
ADD COLUMN     "region" TEXT,
DROP COLUMN "status",
ADD COLUMN     "status" "corporate_account_status" NOT NULL DEFAULT 'active';

ALTER TABLE "corporate_departments" ADD COLUMN     "code" TEXT NOT NULL,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "parent_department_id" TEXT;

ALTER TABLE "corporate_employees" ADD COLUMN     "employee_code" TEXT,
ADD COLUMN     "invitation_status" "invitation_status" NOT NULL DEFAULT 'not_applicable',
ADD COLUMN     "invited_by_user_id" TEXT,
ADD COLUMN     "joined_at" TIMESTAMP(3),
ADD COLUMN     "reports_to_employee_id" TEXT,
DROP COLUMN "status",
ADD COLUMN     "status" "employee_status" NOT NULL DEFAULT 'active';

-- ---------------------------------------------------------------------------
-- New tables.
-- ---------------------------------------------------------------------------

CREATE TABLE "corporate_settings" (
    "corporate_id" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "date_format" TEXT NOT NULL DEFAULT 'YYYY-MM-DD',
    "notify_admins" BOOLEAN NOT NULL DEFAULT true,
    "preferences" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "corporate_settings_pkey" PRIMARY KEY ("corporate_id")
);

CREATE TABLE "employee_import_jobs" (
    "id" TEXT NOT NULL,
    "corporate_id" TEXT NOT NULL,
    "actor_user_id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'create_or_link',
    "status" "bulk_import_job_status" NOT NULL DEFAULT 'validating',
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "valid_rows" INTEGER NOT NULL DEFAULT 0,
    "invalid_rows" INTEGER NOT NULL DEFAULT 0,
    "processed_rows" INTEGER NOT NULL DEFAULT 0,
    "succeeded_rows" INTEGER NOT NULL DEFAULT 0,
    "failed_rows" INTEGER NOT NULL DEFAULT 0,
    "correlation_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "employee_import_jobs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "employee_import_rows" (
    "id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "row_number" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "first_name" TEXT,
    "last_name" TEXT,
    "employee_code" TEXT,
    "department_code" TEXT,
    "title" TEXT,
    "role_id" TEXT,
    "status" "bulk_import_row_status" NOT NULL DEFAULT 'pending',
    "error_message" TEXT,
    "result_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_import_rows_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "corporate_campaigns" (
    "id" TEXT NOT NULL,
    "corporate_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "objective" TEXT,
    "target_certification_id" TEXT,
    "owner_user_id" TEXT NOT NULL,
    "status" "campaign_status" NOT NULL DEFAULT 'draft',
    "start_date" TIMESTAMP(3),
    "end_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "corporate_campaigns_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "campaign_departments" (
    "campaign_id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_departments_pkey" PRIMARY KEY ("campaign_id","department_id")
);

CREATE TABLE "campaign_employees" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "status" "campaign_employee_status" NOT NULL DEFAULT 'assigned',
    "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaign_employees_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "employee_training_assignments" (
    "id" TEXT NOT NULL,
    "corporate_id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "department_id_snapshot" TEXT,
    "campaign_id" TEXT,
    "assignment_type" "training_assignment_type" NOT NULL,
    "examination_id" TEXT,
    "certification_id" TEXT,
    "entitlement_allocation_id" TEXT,
    "assigned_by_user_id" TEXT NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_date" TIMESTAMP(3),
    "status" "training_assignment_status" NOT NULL DEFAULT 'assigned',
    "enrollment_id" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_training_assignments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "corporate_entitlement_allocations" (
    "id" TEXT NOT NULL,
    "corporate_id" TEXT NOT NULL,
    "examination_id" TEXT NOT NULL,
    "source_order_line_id" TEXT,
    "total_quantity" INTEGER NOT NULL,
    "consumed_quantity" INTEGER NOT NULL DEFAULT 0,
    "revoked_quantity" INTEGER NOT NULL DEFAULT 0,
    "status" "corporate_allocation_status" NOT NULL DEFAULT 'active',
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "corporate_entitlement_allocations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "corporate_entitlement_allocations_bounds_chk" CHECK (
      "total_quantity" >= 0 AND "consumed_quantity" >= 0 AND "revoked_quantity" >= 0
      AND "consumed_quantity" + "revoked_quantity" <= "total_quantity"
    )
);

CREATE TABLE "corporate_entitlement_consumptions" (
    "id" TEXT NOT NULL,
    "allocation_id" TEXT NOT NULL,
    "action" "corporate_entitlement_action" NOT NULL,
    "amount" INTEGER NOT NULL,
    "employee_id" TEXT,
    "assignment_id" TEXT,
    "actor_user_id" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "corporate_entitlement_consumptions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notification_events" (
    "id" TEXT NOT NULL,
    "recipient_user_id" TEXT NOT NULL,
    "corporate_id" TEXT,
    "event_type" TEXT NOT NULL,
    "payload" JSONB,
    "status" "notification_event_status" NOT NULL DEFAULT 'pending',
    "reference_type" TEXT,
    "reference_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),

    CONSTRAINT "notification_events_pkey" PRIMARY KEY ("id")
);

-- ---------------------------------------------------------------------------
-- Indexes.
-- ---------------------------------------------------------------------------

CREATE INDEX "employee_import_jobs_corporate_id_idx" ON "employee_import_jobs"("corporate_id");
CREATE INDEX "employee_import_rows_job_id_idx" ON "employee_import_rows"("job_id");
CREATE INDEX "employee_import_rows_job_id_status_idx" ON "employee_import_rows"("job_id", "status");
CREATE UNIQUE INDEX "employee_import_rows_job_id_row_number_key" ON "employee_import_rows"("job_id", "row_number");

CREATE INDEX "corporate_campaigns_corporate_id_idx" ON "corporate_campaigns"("corporate_id");
CREATE UNIQUE INDEX "corporate_campaigns_corporate_id_code_key" ON "corporate_campaigns"("corporate_id", "code");

CREATE INDEX "campaign_employees_campaign_id_idx" ON "campaign_employees"("campaign_id");
CREATE INDEX "campaign_employees_employee_id_idx" ON "campaign_employees"("employee_id");
CREATE UNIQUE INDEX "campaign_employees_campaign_id_employee_id_key" ON "campaign_employees"("campaign_id", "employee_id");

CREATE INDEX "employee_training_assignments_corporate_id_idx" ON "employee_training_assignments"("corporate_id");
CREATE INDEX "employee_training_assignments_employee_id_idx" ON "employee_training_assignments"("employee_id");
CREATE INDEX "employee_training_assignments_campaign_id_idx" ON "employee_training_assignments"("campaign_id");
CREATE INDEX "employee_training_assignments_examination_id_idx" ON "employee_training_assignments"("examination_id");

-- Brief §12.5 "Prevent duplicate assignments where prohibited" — one
-- non-cancelled assignment per (employee, examination), the same
-- partial-unique-index pattern `enrollments_one_active_per_candidate_exam`
-- (Milestone 09) already established for the analogous candidate-side rule.
CREATE UNIQUE INDEX "employee_training_assignments_one_active_per_employee_exam"
ON "employee_training_assignments"("employee_id", "examination_id")
WHERE "examination_id" IS NOT NULL AND "status" <> 'cancelled';

CREATE INDEX "corporate_entitlement_allocations_corporate_id_idx" ON "corporate_entitlement_allocations"("corporate_id");
CREATE INDEX "corporate_entitlement_allocations_examination_id_idx" ON "corporate_entitlement_allocations"("examination_id");
CREATE INDEX "corporate_entitlement_consumptions_allocation_id_idx" ON "corporate_entitlement_consumptions"("allocation_id");

CREATE INDEX "notification_events_recipient_user_id_idx" ON "notification_events"("recipient_user_id");
CREATE INDEX "notification_events_corporate_id_idx" ON "notification_events"("corporate_id");

CREATE UNIQUE INDEX "corporate_accounts_code_key" ON "corporate_accounts"("code");

CREATE INDEX "corporate_departments_parent_department_id_idx" ON "corporate_departments"("parent_department_id");
CREATE UNIQUE INDEX "corporate_departments_corporate_id_code_key" ON "corporate_departments"("corporate_id", "code");

CREATE INDEX "corporate_employees_reports_to_employee_id_idx" ON "corporate_employees"("reports_to_employee_id");
CREATE UNIQUE INDEX "corporate_employees_corporate_id_employee_code_key" ON "corporate_employees"("corporate_id", "employee_code");

-- ---------------------------------------------------------------------------
-- Foreign keys.
-- ---------------------------------------------------------------------------

ALTER TABLE "corporate_accounts" ADD CONSTRAINT "corporate_accounts_industry_id_fkey" FOREIGN KEY ("industry_id") REFERENCES "industries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "corporate_accounts" ADD CONSTRAINT "corporate_accounts_primary_admin_user_id_fkey" FOREIGN KEY ("primary_admin_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "corporate_settings" ADD CONSTRAINT "corporate_settings_corporate_id_fkey" FOREIGN KEY ("corporate_id") REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "corporate_departments" ADD CONSTRAINT "corporate_departments_parent_department_id_fkey" FOREIGN KEY ("parent_department_id") REFERENCES "corporate_departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "corporate_employees" ADD CONSTRAINT "corporate_employees_invited_by_user_id_fkey" FOREIGN KEY ("invited_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "corporate_employees" ADD CONSTRAINT "corporate_employees_reports_to_employee_id_fkey" FOREIGN KEY ("reports_to_employee_id") REFERENCES "corporate_employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "employee_import_jobs" ADD CONSTRAINT "employee_import_jobs_corporate_id_fkey" FOREIGN KEY ("corporate_id") REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_import_jobs" ADD CONSTRAINT "employee_import_jobs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_import_rows" ADD CONSTRAINT "employee_import_rows_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "employee_import_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "corporate_campaigns" ADD CONSTRAINT "corporate_campaigns_corporate_id_fkey" FOREIGN KEY ("corporate_id") REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "corporate_campaigns" ADD CONSTRAINT "corporate_campaigns_target_certification_id_fkey" FOREIGN KEY ("target_certification_id") REFERENCES "certifications"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "corporate_campaigns" ADD CONSTRAINT "corporate_campaigns_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "campaign_departments" ADD CONSTRAINT "campaign_departments_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "corporate_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "campaign_departments" ADD CONSTRAINT "campaign_departments_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "corporate_departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "campaign_employees" ADD CONSTRAINT "campaign_employees_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "corporate_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "campaign_employees" ADD CONSTRAINT "campaign_employees_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "corporate_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_training_assignments" ADD CONSTRAINT "employee_training_assignments_corporate_id_fkey" FOREIGN KEY ("corporate_id") REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_training_assignments" ADD CONSTRAINT "employee_training_assignments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "corporate_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_training_assignments" ADD CONSTRAINT "employee_training_assignments_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "corporate_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "employee_training_assignments" ADD CONSTRAINT "employee_training_assignments_examination_id_fkey" FOREIGN KEY ("examination_id") REFERENCES "examinations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "employee_training_assignments" ADD CONSTRAINT "employee_training_assignments_certification_id_fkey" FOREIGN KEY ("certification_id") REFERENCES "certifications"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "employee_training_assignments" ADD CONSTRAINT "employee_training_assignments_entitlement_allocation_id_fkey" FOREIGN KEY ("entitlement_allocation_id") REFERENCES "corporate_entitlement_allocations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "employee_training_assignments" ADD CONSTRAINT "employee_training_assignments_assigned_by_user_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_training_assignments" ADD CONSTRAINT "employee_training_assignments_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "corporate_entitlement_allocations" ADD CONSTRAINT "corporate_entitlement_allocations_corporate_id_fkey" FOREIGN KEY ("corporate_id") REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "corporate_entitlement_allocations" ADD CONSTRAINT "corporate_entitlement_allocations_examination_id_fkey" FOREIGN KEY ("examination_id") REFERENCES "examinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "corporate_entitlement_allocations" ADD CONSTRAINT "corporate_entitlement_allocations_source_order_line_id_fkey" FOREIGN KEY ("source_order_line_id") REFERENCES "order_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "corporate_entitlement_consumptions" ADD CONSTRAINT "corporate_entitlement_consumptions_allocation_id_fkey" FOREIGN KEY ("allocation_id") REFERENCES "corporate_entitlement_allocations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "corporate_entitlement_consumptions" ADD CONSTRAINT "corporate_entitlement_consumptions_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "corporate_employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "corporate_entitlement_consumptions" ADD CONSTRAINT "corporate_entitlement_consumptions_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notification_events" ADD CONSTRAINT "notification_events_recipient_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Cross-tenant / hierarchy integrity triggers (brief §5/§17 — Postgres has
-- no native way to express "the parent must belong to the same tenant" or
-- "no cycle", so these are PL/pgSQL triggers, the same documented pattern
-- every polymorphic/hierarchical reference in this schema already uses).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION check_corporate_department_hierarchy()
RETURNS TRIGGER AS $$
DECLARE
  cursor_id TEXT;
  parent_corporate_id TEXT;
  depth INT := 0;
BEGIN
  IF NEW.parent_department_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_department_id = NEW.id THEN
    RAISE EXCEPTION 'A department cannot be its own parent (id=%).', NEW.id;
  END IF;

  SELECT corporate_id INTO parent_corporate_id
  FROM corporate_departments WHERE id = NEW.parent_department_id;

  IF parent_corporate_id IS NULL THEN
    RAISE EXCEPTION 'parent_department_id % does not reference an existing department.', NEW.parent_department_id;
  END IF;

  IF parent_corporate_id <> NEW.corporate_id THEN
    RAISE EXCEPTION 'A department''s parent must belong to the same corporate account (department %, parent %).', NEW.id, NEW.parent_department_id;
  END IF;

  -- Walk up the parent chain; if NEW.id is ever reached, this would be a cycle.
  cursor_id := NEW.parent_department_id;
  WHILE cursor_id IS NOT NULL LOOP
    IF cursor_id = NEW.id THEN
      RAISE EXCEPTION 'Setting parent_department_id would create a circular department hierarchy (department %).', NEW.id;
    END IF;
    depth := depth + 1;
    IF depth > 100 THEN
      RAISE EXCEPTION 'Department hierarchy exceeds a sane depth (100) — refusing to continue walking it.';
    END IF;
    SELECT parent_department_id INTO cursor_id FROM corporate_departments WHERE id = cursor_id;
  END LOOP;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_corporate_departments_hierarchy
BEFORE INSERT OR UPDATE OF parent_department_id, corporate_id ON corporate_departments
FOR EACH ROW EXECUTE FUNCTION check_corporate_department_hierarchy();

-- `campaign_departments`/`campaign_employees` — both ends of the join must
-- belong to the same corporate account (brief §17.5/§17.6).
CREATE OR REPLACE FUNCTION check_campaign_department_corporate()
RETURNS TRIGGER AS $$
DECLARE
  campaign_corp TEXT;
  department_corp TEXT;
BEGIN
  SELECT corporate_id INTO campaign_corp FROM corporate_campaigns WHERE id = NEW.campaign_id;
  SELECT corporate_id INTO department_corp FROM corporate_departments WHERE id = NEW.department_id;
  IF campaign_corp IS NULL OR department_corp IS NULL OR campaign_corp <> department_corp THEN
    RAISE EXCEPTION 'A campaign''s target department must belong to the same corporate account (campaign %, department %).', NEW.campaign_id, NEW.department_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_campaign_departments_corporate
BEFORE INSERT OR UPDATE ON campaign_departments
FOR EACH ROW EXECUTE FUNCTION check_campaign_department_corporate();

CREATE OR REPLACE FUNCTION check_campaign_employee_corporate()
RETURNS TRIGGER AS $$
DECLARE
  campaign_corp TEXT;
  employee_corp TEXT;
BEGIN
  SELECT corporate_id INTO campaign_corp FROM corporate_campaigns WHERE id = NEW.campaign_id;
  SELECT corporate_id INTO employee_corp FROM corporate_employees WHERE id = NEW.employee_id;
  IF campaign_corp IS NULL OR employee_corp IS NULL OR campaign_corp <> employee_corp THEN
    RAISE EXCEPTION 'A campaign''s assigned employee must belong to the same corporate account (campaign %, employee %).', NEW.campaign_id, NEW.employee_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_campaign_employees_corporate
BEFORE INSERT OR UPDATE ON campaign_employees
FOR EACH ROW EXECUTE FUNCTION check_campaign_employee_corporate();

-- `employee_training_assignments` — employee/campaign/entitlement
-- allocation must all belong to the same corporate account as the
-- assignment row itself, and an attached enrollment must genuinely belong
-- to this same employee's own global identity (brief §17.9 "Examination
-- assignments must reference valid examination... references" and §17.2
-- "A global user must not be duplicated").
CREATE OR REPLACE FUNCTION check_training_assignment_consistency()
RETURNS TRIGGER AS $$
DECLARE
  employee_corp TEXT;
  employee_user_id TEXT;
  campaign_corp TEXT;
  allocation_corp TEXT;
  allocation_exam TEXT;
  enrollment_candidate TEXT;
BEGIN
  SELECT corporate_id, user_id INTO employee_corp, employee_user_id
  FROM corporate_employees WHERE id = NEW.employee_id;
  IF employee_corp IS NULL THEN
    RAISE EXCEPTION 'employee_id % does not reference an existing corporate employee.', NEW.employee_id;
  END IF;
  IF employee_corp <> NEW.corporate_id THEN
    RAISE EXCEPTION 'A training assignment''s employee must belong to the same corporate account (assignment %, employee %).', NEW.id, NEW.employee_id;
  END IF;

  IF NEW.campaign_id IS NOT NULL THEN
    SELECT corporate_id INTO campaign_corp FROM corporate_campaigns WHERE id = NEW.campaign_id;
    IF campaign_corp IS NULL OR campaign_corp <> NEW.corporate_id THEN
      RAISE EXCEPTION 'A training assignment''s campaign must belong to the same corporate account (assignment %, campaign %).', NEW.id, NEW.campaign_id;
    END IF;
  END IF;

  IF NEW.entitlement_allocation_id IS NOT NULL THEN
    SELECT corporate_id, examination_id INTO allocation_corp, allocation_exam
    FROM corporate_entitlement_allocations WHERE id = NEW.entitlement_allocation_id;
    IF allocation_corp IS NULL OR allocation_corp <> NEW.corporate_id THEN
      RAISE EXCEPTION 'A training assignment''s entitlement allocation must belong to the same corporate account (assignment %, allocation %).', NEW.id, NEW.entitlement_allocation_id;
    END IF;
    IF NEW.examination_id IS NOT NULL AND allocation_exam <> NEW.examination_id THEN
      RAISE EXCEPTION 'A training assignment''s entitlement allocation must be for the same examination (assignment %, allocation %).', NEW.id, NEW.entitlement_allocation_id;
    END IF;
  END IF;

  IF NEW.enrollment_id IS NOT NULL THEN
    SELECT candidate_id INTO enrollment_candidate FROM enrollments WHERE id = NEW.enrollment_id;
    IF enrollment_candidate IS NULL OR enrollment_candidate <> employee_user_id THEN
      RAISE EXCEPTION 'A training assignment''s enrollment must belong to the same employee''s own global identity (assignment %, enrollment %).', NEW.id, NEW.enrollment_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_training_assignments_consistency
BEFORE INSERT OR UPDATE ON employee_training_assignments
FOR EACH ROW EXECUTE FUNCTION check_training_assignment_consistency();

-- `corporate_entitlement_consumptions` — the consumed employee (when set)
-- must belong to the same corporate account as the allocation itself.
CREATE OR REPLACE FUNCTION check_entitlement_consumption_corporate()
RETURNS TRIGGER AS $$
DECLARE
  allocation_corp TEXT;
  employee_corp TEXT;
BEGIN
  IF NEW.employee_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT corporate_id INTO allocation_corp FROM corporate_entitlement_allocations WHERE id = NEW.allocation_id;
  SELECT corporate_id INTO employee_corp FROM corporate_employees WHERE id = NEW.employee_id;
  IF allocation_corp IS NULL OR employee_corp IS NULL OR allocation_corp <> employee_corp THEN
    RAISE EXCEPTION 'A consumption''s employee must belong to the same corporate account as the allocation (allocation %, employee %).', NEW.allocation_id, NEW.employee_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_entitlement_consumptions_corporate
BEFORE INSERT ON corporate_entitlement_consumptions
FOR EACH ROW EXECUTE FUNCTION check_entitlement_consumption_corporate();

-- ---------------------------------------------------------------------------
-- Row-Level Security.
--
-- `corporate_settings`/`employee_import_jobs`/`employee_import_rows`
-- (via its parent job)/`corporate_campaigns`/`campaign_departments` (via
-- its campaign)/`campaign_employees` (visible to the corporate tenant OR
-- the employee themselves, same self-match shape `corporate_employees`
-- already established in Milestone 03)/`employee_training_assignments`
-- (same tenant-or-self shape)/`corporate_entitlement_allocations` all get
-- direct or parent-derived `corporate_id` policies, the same pattern
-- every tenant-owned table in this schema already follows.
--
-- `corporate_entitlement_consumptions` is genuinely append-only history —
-- visible to the owning corporate tenant (joined through its allocation),
-- never written by `app_user` at all.
--
-- `notification_events` carries no `corporate_id`-based policy — it is a
-- cross-cutting, recipient-owned record (brief §15), visible only to its
-- own recipient; it is written exclusively by `app_admin` (the service
-- layer), the same "no app_user write grant" shape `webhook_events`
-- already established in Milestone 12.
-- ---------------------------------------------------------------------------

ALTER TABLE corporate_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE corporate_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY corporate_settings_tenant_isolation ON corporate_settings FOR ALL USING (
  corporate_id = current_setting('app.current_corporate_id', true)
) WITH CHECK (
  corporate_id = current_setting('app.current_corporate_id', true)
);

ALTER TABLE employee_import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_import_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY employee_import_jobs_tenant_isolation ON employee_import_jobs FOR ALL USING (
  corporate_id = current_setting('app.current_corporate_id', true)
) WITH CHECK (
  corporate_id = current_setting('app.current_corporate_id', true)
);

ALTER TABLE employee_import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_import_rows FORCE ROW LEVEL SECURITY;
CREATE POLICY employee_import_rows_tenant_isolation ON employee_import_rows FOR ALL USING (
  EXISTS (
    SELECT 1 FROM employee_import_jobs
    WHERE employee_import_jobs.id = employee_import_rows.job_id
    AND employee_import_jobs.corporate_id = current_setting('app.current_corporate_id', true)
  )
);

ALTER TABLE corporate_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE corporate_campaigns FORCE ROW LEVEL SECURITY;
CREATE POLICY corporate_campaigns_tenant_isolation ON corporate_campaigns FOR ALL USING (
  corporate_id = current_setting('app.current_corporate_id', true)
) WITH CHECK (
  corporate_id = current_setting('app.current_corporate_id', true)
);

ALTER TABLE campaign_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_departments FORCE ROW LEVEL SECURITY;
CREATE POLICY campaign_departments_tenant_isolation ON campaign_departments FOR ALL USING (
  EXISTS (
    SELECT 1 FROM corporate_campaigns
    WHERE corporate_campaigns.id = campaign_departments.campaign_id
    AND corporate_campaigns.corporate_id = current_setting('app.current_corporate_id', true)
  )
);

ALTER TABLE campaign_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_employees FORCE ROW LEVEL SECURITY;
CREATE POLICY campaign_employees_select ON campaign_employees FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM corporate_campaigns
    WHERE corporate_campaigns.id = campaign_employees.campaign_id
    AND corporate_campaigns.corporate_id = current_setting('app.current_corporate_id', true)
  )
  OR EXISTS (
    SELECT 1 FROM corporate_employees
    WHERE corporate_employees.id = campaign_employees.employee_id
    AND corporate_employees.user_id = current_setting('app.current_user_id', true)
  )
);
CREATE POLICY campaign_employees_write ON campaign_employees FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM corporate_campaigns
    WHERE corporate_campaigns.id = campaign_employees.campaign_id
    AND corporate_campaigns.corporate_id = current_setting('app.current_corporate_id', true)
  )
);
CREATE POLICY campaign_employees_update ON campaign_employees FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM corporate_campaigns
    WHERE corporate_campaigns.id = campaign_employees.campaign_id
    AND corporate_campaigns.corporate_id = current_setting('app.current_corporate_id', true)
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM corporate_campaigns
    WHERE corporate_campaigns.id = campaign_employees.campaign_id
    AND corporate_campaigns.corporate_id = current_setting('app.current_corporate_id', true)
  )
);
CREATE POLICY campaign_employees_delete ON campaign_employees FOR DELETE USING (
  EXISTS (
    SELECT 1 FROM corporate_campaigns
    WHERE corporate_campaigns.id = campaign_employees.campaign_id
    AND corporate_campaigns.corporate_id = current_setting('app.current_corporate_id', true)
  )
);

ALTER TABLE employee_training_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_training_assignments FORCE ROW LEVEL SECURITY;
CREATE POLICY employee_training_assignments_select ON employee_training_assignments FOR SELECT USING (
  corporate_id = current_setting('app.current_corporate_id', true)
  OR EXISTS (
    SELECT 1 FROM corporate_employees
    WHERE corporate_employees.id = employee_training_assignments.employee_id
    AND corporate_employees.user_id = current_setting('app.current_user_id', true)
  )
);
CREATE POLICY employee_training_assignments_insert ON employee_training_assignments FOR INSERT WITH CHECK (
  corporate_id = current_setting('app.current_corporate_id', true)
);
CREATE POLICY employee_training_assignments_update ON employee_training_assignments FOR UPDATE USING (
  corporate_id = current_setting('app.current_corporate_id', true)
) WITH CHECK (
  corporate_id = current_setting('app.current_corporate_id', true)
);

ALTER TABLE corporate_entitlement_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE corporate_entitlement_allocations FORCE ROW LEVEL SECURITY;
CREATE POLICY corporate_entitlement_allocations_tenant_isolation ON corporate_entitlement_allocations FOR ALL USING (
  corporate_id = current_setting('app.current_corporate_id', true)
) WITH CHECK (
  corporate_id = current_setting('app.current_corporate_id', true)
);

ALTER TABLE corporate_entitlement_consumptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE corporate_entitlement_consumptions FORCE ROW LEVEL SECURITY;
CREATE POLICY corporate_entitlement_consumptions_select ON corporate_entitlement_consumptions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM corporate_entitlement_allocations
    WHERE corporate_entitlement_allocations.id = corporate_entitlement_consumptions.allocation_id
    AND corporate_entitlement_allocations.corporate_id = current_setting('app.current_corporate_id', true)
  )
);

ALTER TABLE notification_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_events FORCE ROW LEVEL SECURITY;
CREATE POLICY notification_events_select ON notification_events FOR SELECT USING (
  recipient_user_id = current_setting('app.current_user_id', true)
);

-- ---------------------------------------------------------------------------
-- Grants.
--
-- Corporate self-service surfaces (settings, employee import, campaigns,
-- campaign membership, training assignments, entitlement allocations) are
-- read/write for `app_user` under its own RLS-enforced tenant context,
-- the same pattern `academy_settings`/`academy_members` already
-- established — these are real Corporate-HR/Training-Manager actions, not
-- platform-admin-only ones. `corporate_entitlement_consumptions` is
-- genuinely append-only for everyone, including `app_admin` (brief §10
-- "preserve historical records" — the same `ledger_entries` precedent).
-- `notification_events` has no `app_user` grant at all for INSERT/UPDATE —
-- only the service layer (via `AdminPrismaService`) writes it; `app_user`
-- gets SELECT only, gated by the recipient-self RLS policy above.
-- ---------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE ON corporate_settings TO app_user;
GRANT SELECT, INSERT, UPDATE ON corporate_settings TO app_admin;

GRANT SELECT, INSERT, UPDATE ON employee_import_jobs TO app_user;
GRANT SELECT, INSERT, UPDATE ON employee_import_jobs TO app_admin;

GRANT SELECT, INSERT, UPDATE ON employee_import_rows TO app_user;
GRANT SELECT, INSERT, UPDATE ON employee_import_rows TO app_admin;

GRANT SELECT, INSERT, UPDATE ON corporate_campaigns TO app_user;
GRANT SELECT, INSERT, UPDATE ON corporate_campaigns TO app_admin;

GRANT SELECT, INSERT, UPDATE, DELETE ON campaign_departments TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON campaign_departments TO app_admin;

GRANT SELECT, INSERT, UPDATE, DELETE ON campaign_employees TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON campaign_employees TO app_admin;

GRANT SELECT, INSERT, UPDATE ON employee_training_assignments TO app_user;
GRANT SELECT, INSERT, UPDATE ON employee_training_assignments TO app_admin;

GRANT SELECT, INSERT, UPDATE ON corporate_entitlement_allocations TO app_user;
GRANT SELECT, INSERT, UPDATE ON corporate_entitlement_allocations TO app_admin;

GRANT SELECT ON corporate_entitlement_consumptions TO app_user;
GRANT SELECT, INSERT ON corporate_entitlement_consumptions TO app_admin;

GRANT SELECT ON notification_events TO app_user;
GRANT SELECT, INSERT, UPDATE ON notification_events TO app_admin;
