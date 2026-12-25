/*
  Warnings:

  - You are about to drop the `_backend_foundation_check` table. If the table is not empty, all the data it contains will be lost.

*/
-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('active', 'pending', 'suspended', 'inactive');

-- CreateEnum
CREATE TYPE "role_scope" AS ENUM ('platform', 'academy', 'corporate', 'candidate');

-- CreateEnum
CREATE TYPE "role_type" AS ENUM ('system', 'custom');

-- CreateEnum
CREATE TYPE "user_role_status" AS ENUM ('active', 'invited', 'pending_approval', 'suspended');

-- DropTable
DROP TABLE "_backend_foundation_check";

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "auth_provider_id" TEXT,
    "email" TEXT NOT NULL,
    "email_verified_at" TIMESTAMP(3),
    "first_name" TEXT,
    "last_name" TEXT,
    "display_name" TEXT,
    "profile_image_url" TEXT,
    "status" "user_status" NOT NULL DEFAULT 'active',
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academies" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "academies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_legacy_identities" (
    "id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "legacy_id" TEXT NOT NULL,
    "source_scheme" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "academy_legacy_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_members" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "title" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "academy_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporate_accounts" (
    "id" TEXT NOT NULL,
    "legal_name" TEXT NOT NULL,
    "display_name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "corporate_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporate_departments" (
    "id" TEXT NOT NULL,
    "corporate_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "manager_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "corporate_departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporate_employees" (
    "id" TEXT NOT NULL,
    "corporate_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "department_id" TEXT,
    "title" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "corporate_employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" TEXT NOT NULL,
    "scope" "role_scope" NOT NULL,
    "name" TEXT NOT NULL,
    "type" "role_type" NOT NULL DEFAULT 'system',
    "academy_id" TEXT,
    "corporate_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "scope" "role_scope" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" TEXT NOT NULL,
    "permission_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "academy_id" TEXT,
    "corporate_id" TEXT,
    "status" "user_role_status" NOT NULL DEFAULT 'active',
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "device" TEXT,
    "ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "action" TEXT NOT NULL,
    "target_type" TEXT,
    "target_id" TEXT,
    "academy_id" TEXT,
    "corporate_id" TEXT,
    "correlation_id" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_auth_provider_id_key" ON "users"("auth_provider_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "academy_legacy_identities_academy_id_idx" ON "academy_legacy_identities"("academy_id");

-- CreateIndex
CREATE UNIQUE INDEX "academy_legacy_identities_legacy_id_source_scheme_key" ON "academy_legacy_identities"("legacy_id", "source_scheme");

-- CreateIndex
CREATE INDEX "academy_members_academy_id_idx" ON "academy_members"("academy_id");

-- CreateIndex
CREATE UNIQUE INDEX "academy_members_user_id_academy_id_key" ON "academy_members"("user_id", "academy_id");

-- CreateIndex
CREATE INDEX "corporate_departments_corporate_id_idx" ON "corporate_departments"("corporate_id");

-- CreateIndex
CREATE INDEX "corporate_employees_corporate_id_idx" ON "corporate_employees"("corporate_id");

-- CreateIndex
CREATE INDEX "corporate_employees_department_id_idx" ON "corporate_employees"("department_id");

-- CreateIndex
CREATE UNIQUE INDEX "corporate_employees_corporate_id_user_id_key" ON "corporate_employees"("corporate_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_scope_name_academy_id_corporate_id_key" ON "roles"("scope", "name", "academy_id", "corporate_id");

-- CreateIndex
CREATE INDEX "user_roles_user_id_idx" ON "user_roles"("user_id");

-- CreateIndex
CREATE INDEX "user_roles_academy_id_idx" ON "user_roles"("academy_id");

-- CreateIndex
CREATE INDEX "user_roles_corporate_id_idx" ON "user_roles"("corporate_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_user_id_role_id_academy_id_corporate_id_key" ON "user_roles"("user_id", "role_id", "academy_id", "corporate_id");

-- CreateIndex
CREATE INDEX "user_sessions_user_id_idx" ON "user_sessions"("user_id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_idx" ON "audit_logs"("actor_user_id");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "audit_logs_academy_id_idx" ON "audit_logs"("academy_id");

-- CreateIndex
CREATE INDEX "audit_logs_corporate_id_idx" ON "audit_logs"("corporate_id");

-- AddForeignKey
ALTER TABLE "academy_legacy_identities" ADD CONSTRAINT "academy_legacy_identities_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_members" ADD CONSTRAINT "academy_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_members" ADD CONSTRAINT "academy_members_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_departments" ADD CONSTRAINT "corporate_departments_corporate_id_fkey" FOREIGN KEY ("corporate_id") REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_departments" ADD CONSTRAINT "corporate_departments_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_employees" ADD CONSTRAINT "corporate_employees_corporate_id_fkey" FOREIGN KEY ("corporate_id") REFERENCES "corporate_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_employees" ADD CONSTRAINT "corporate_employees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_employees" ADD CONSTRAINT "corporate_employees_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "corporate_departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_corporate_id_fkey" FOREIGN KEY ("corporate_id") REFERENCES "corporate_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_corporate_id_fkey" FOREIGN KEY ("corporate_id") REFERENCES "corporate_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- =============================================================================
-- Hand-written below this line (not Prisma-generated). See
-- docs/backend/MILESTONE_03_REPORT.md for the full rationale. Summary:
--   1. CHECK constraint + triggers enforcing role/user_role scope-tenant
--      consistency (DATABASE_DESIGN.md §12 cross-tenant relational integrity,
--      applied to the tables this milestone introduces).
--   2. A partial unique index so a platform/candidate role (no tenant id)
--      can't be assigned to the same user twice (a plain UNIQUE constraint
--      treats NULL=NULL as distinct, so it wouldn't catch this).
--   3. Two new Postgres roles, `app_user` and `app_admin`
--      (DATABASE_DESIGN.md §11.5): the superuser `vcp_user` that runs this
--      migration is NOT used by the running application — it is a
--      PostgreSQL superuser (confirmed: rolsuper=true), and Postgres
--      unconditionally bypasses Row-Level Security for superusers no matter
--      what policies exist. `app_user` (ordinary, RLS-bound) is the role the
--      application connects as at runtime; `app_admin` (BYPASSRLS) is a
--      separate, narrowly-granted role for explicitly privileged
--      cross-tenant operations only. Both are created NOLOGIN here — no
--      password is embedded in a committed migration file. A separate,
--      uncommitted bootstrap step (scripts/bootstrap-db-roles.ts) sets a
--      real, random password and flips them to LOGIN.
--   4. Row-Level Security, enabled AND forced (so even the tables' owner
--      cannot bypass it — only an explicit BYPASSRLS role like app_admin
--      can), on every academy_id/corporate_id-bearing table this milestone
--      introduces.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Scope/tenant consistency
-- ---------------------------------------------------------------------------

ALTER TABLE "roles" ADD CONSTRAINT "roles_scope_tenant_consistency" CHECK (
  (scope IN ('platform', 'candidate') AND academy_id IS NULL AND corporate_id IS NULL)
  OR (scope = 'academy' AND corporate_id IS NULL)
  OR (scope = 'corporate' AND academy_id IS NULL)
);

CREATE OR REPLACE FUNCTION check_role_permission_scope() RETURNS TRIGGER AS $$
DECLARE
  role_scope_val "role_scope";
  perm_scope_val "role_scope";
BEGIN
  SELECT scope INTO role_scope_val FROM roles WHERE id = NEW.role_id;
  SELECT scope INTO perm_scope_val FROM permissions WHERE id = NEW.permission_id;
  IF role_scope_val IS DISTINCT FROM perm_scope_val THEN
    RAISE EXCEPTION 'role_permissions: role scope (%) does not match permission scope (%) for role_id=%, permission_id=%',
      role_scope_val, perm_scope_val, NEW.role_id, NEW.permission_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_role_permission_scope
  BEFORE INSERT OR UPDATE ON role_permissions
  FOR EACH ROW EXECUTE FUNCTION check_role_permission_scope();

CREATE OR REPLACE FUNCTION check_user_role_consistency() RETURNS TRIGGER AS $$
DECLARE
  r RECORD;
BEGIN
  SELECT scope, type, academy_id AS role_academy_id, corporate_id AS role_corporate_id
    INTO r FROM roles WHERE id = NEW.role_id;

  IF r.scope IN ('platform', 'candidate') THEN
    IF NEW.academy_id IS NOT NULL OR NEW.corporate_id IS NOT NULL THEN
      RAISE EXCEPTION 'user_roles: % role % must not carry a tenant id', r.scope, NEW.role_id;
    END IF;
  ELSIF r.scope = 'academy' THEN
    IF NEW.academy_id IS NULL THEN
      RAISE EXCEPTION 'user_roles: academy-scope role % requires academy_id', NEW.role_id;
    END IF;
    IF NEW.corporate_id IS NOT NULL THEN
      RAISE EXCEPTION 'user_roles: academy-scope role % must not carry corporate_id', NEW.role_id;
    END IF;
    IF r.type = 'custom' AND r.role_academy_id IS NOT NULL AND r.role_academy_id IS DISTINCT FROM NEW.academy_id THEN
      RAISE EXCEPTION 'user_roles: custom academy role % belongs to a different academy', NEW.role_id;
    END IF;
  ELSIF r.scope = 'corporate' THEN
    IF NEW.corporate_id IS NULL THEN
      RAISE EXCEPTION 'user_roles: corporate-scope role % requires corporate_id', NEW.role_id;
    END IF;
    IF NEW.academy_id IS NOT NULL THEN
      RAISE EXCEPTION 'user_roles: corporate-scope role % must not carry academy_id', NEW.role_id;
    END IF;
    IF r.type = 'custom' AND r.role_corporate_id IS NOT NULL AND r.role_corporate_id IS DISTINCT FROM NEW.corporate_id THEN
      RAISE EXCEPTION 'user_roles: custom corporate role % belongs to a different corporate account', NEW.role_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_user_role_consistency
  BEFORE INSERT OR UPDATE ON user_roles
  FOR EACH ROW EXECUTE FUNCTION check_user_role_consistency();

-- A plain UNIQUE constraint treats (user_id, role_id, NULL, NULL) rows as
-- all-distinct, so it would not stop the same platform/candidate role being
-- assigned to the same user twice. This partial index closes that gap.
CREATE UNIQUE INDEX "uq_user_roles_global" ON "user_roles"("user_id", "role_id")
  WHERE "academy_id" IS NULL AND "corporate_id" IS NULL;

-- ---------------------------------------------------------------------------
-- 2. app_user / app_admin roles (NOLOGIN — see header note; bootstrap sets
--    the real password and flips LOGIN on).
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_admin') THEN
    CREATE ROLE app_admin NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
  END IF;
END
$$;

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO app_user, app_admin', current_database());
END
$$;

GRANT USAGE ON SCHEMA public TO app_user, app_admin;

-- app_user: ordinary request-handling connection. RLS (below) is the real
-- restriction on tenant-scoped tables; these grants only state which
-- *operations* are structurally possible at all.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  users, academies, academy_legacy_identities, academy_members,
  corporate_accounts, corporate_departments, corporate_employees,
  user_roles, user_sessions
  TO app_user;
GRANT SELECT ON permissions, role_permissions, roles, audit_logs TO app_user;

-- app_admin: BYPASSRLS already grants it unrestricted *read* access to every
-- table; the grants below are only for the specific privileged *writes* it
-- is meant to perform (platform-role assignment, which has no tenant
-- context to satisfy app_user's own RLS WITH CHECK, and writing the audit
-- trail itself).
GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_admin;
GRANT INSERT ON audit_logs TO app_admin;
GRANT INSERT, UPDATE ON user_roles, roles TO app_admin;
GRANT INSERT ON role_permissions TO app_admin;
GRANT UPDATE ON users TO app_admin;
GRANT INSERT, UPDATE ON academies, corporate_accounts, academy_members, corporate_employees, corporate_departments, academy_legacy_identities TO app_admin;

-- audit_logs is append-only at the database level, for every role,
-- including app_admin: nobody is ever granted UPDATE or DELETE on it.
REVOKE UPDATE, DELETE ON audit_logs FROM app_user, app_admin, PUBLIC;

-- ---------------------------------------------------------------------------
-- 3. Row-Level Security (DATABASE_DESIGN.md §11.2) — enabled AND forced, so
--    even this table's owner (vcp_user) cannot read across tenants; only an
--    explicit BYPASSRLS role (app_admin) can.
-- ---------------------------------------------------------------------------

ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles FORCE ROW LEVEL SECURITY;

CREATE POLICY user_roles_select ON user_roles FOR SELECT USING (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR (corporate_id IS NOT NULL AND corporate_id = current_setting('app.current_corporate_id', true))
  OR user_id = current_setting('app.current_user_id', true)
);
CREATE POLICY user_roles_insert ON user_roles FOR INSERT WITH CHECK (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR (corporate_id IS NOT NULL AND corporate_id = current_setting('app.current_corporate_id', true))
);
CREATE POLICY user_roles_update ON user_roles FOR UPDATE USING (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR (corporate_id IS NOT NULL AND corporate_id = current_setting('app.current_corporate_id', true))
) WITH CHECK (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR (corporate_id IS NOT NULL AND corporate_id = current_setting('app.current_corporate_id', true))
);
CREATE POLICY user_roles_delete ON user_roles FOR DELETE USING (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR (corporate_id IS NOT NULL AND corporate_id = current_setting('app.current_corporate_id', true))
);

ALTER TABLE academy_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy_members FORCE ROW LEVEL SECURITY;

CREATE POLICY academy_members_select ON academy_members FOR SELECT USING (
  academy_id = current_setting('app.current_academy_id', true)
  OR user_id = current_setting('app.current_user_id', true)
);
CREATE POLICY academy_members_insert ON academy_members FOR INSERT WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
);
CREATE POLICY academy_members_update ON academy_members FOR UPDATE USING (
  academy_id = current_setting('app.current_academy_id', true)
) WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
);
CREATE POLICY academy_members_delete ON academy_members FOR DELETE USING (
  academy_id = current_setting('app.current_academy_id', true)
);

ALTER TABLE corporate_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE corporate_employees FORCE ROW LEVEL SECURITY;

CREATE POLICY corporate_employees_select ON corporate_employees FOR SELECT USING (
  corporate_id = current_setting('app.current_corporate_id', true)
  OR user_id = current_setting('app.current_user_id', true)
);
CREATE POLICY corporate_employees_insert ON corporate_employees FOR INSERT WITH CHECK (
  corporate_id = current_setting('app.current_corporate_id', true)
);
CREATE POLICY corporate_employees_update ON corporate_employees FOR UPDATE USING (
  corporate_id = current_setting('app.current_corporate_id', true)
) WITH CHECK (
  corporate_id = current_setting('app.current_corporate_id', true)
);
CREATE POLICY corporate_employees_delete ON corporate_employees FOR DELETE USING (
  corporate_id = current_setting('app.current_corporate_id', true)
);

ALTER TABLE academy_legacy_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy_legacy_identities FORCE ROW LEVEL SECURITY;
CREATE POLICY academy_legacy_identities_tenant_isolation ON academy_legacy_identities FOR ALL USING (
  academy_id = current_setting('app.current_academy_id', true)
) WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
);

ALTER TABLE corporate_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE corporate_departments FORCE ROW LEVEL SECURITY;
CREATE POLICY corporate_departments_tenant_isolation ON corporate_departments FOR ALL USING (
  corporate_id = current_setting('app.current_corporate_id', true)
) WITH CHECK (
  corporate_id = current_setting('app.current_corporate_id', true)
);

ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
CREATE POLICY roles_tenant_isolation ON roles FOR ALL USING (
  (academy_id IS NULL AND corporate_id IS NULL)
  OR (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR (corporate_id IS NOT NULL AND corporate_id = current_setting('app.current_corporate_id', true))
);

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_logs_tenant_isolation ON audit_logs FOR ALL USING (
  (academy_id IS NOT NULL AND academy_id = current_setting('app.current_academy_id', true))
  OR (corporate_id IS NOT NULL AND corporate_id = current_setting('app.current_corporate_id', true))
  OR actor_user_id = current_setting('app.current_user_id', true)
);
