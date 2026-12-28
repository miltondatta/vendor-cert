-- User Management Milestone 03. Additive only: three nullable columns and
-- one protective trigger. No existing row is read, changed or removed.

-- Access tokens issued at or before this moment are refused.
ALTER TABLE "users" ADD COLUMN "access_revoked_at" TIMESTAMP(3);

-- Null on rows created before this migration; those fall back to created_at + 7 days.
ALTER TABLE "academy_members" ADD COLUMN "invitation_expires_at" TIMESTAMP(3);
ALTER TABLE "corporate_employees" ADD COLUMN "invitation_expires_at" TIMESTAMP(3);

-- Last line of defence behind AssignmentAuthorityService: whatever changes
-- these tables (a service, a script, a future soft-delete feature), a
-- transaction cannot commit if it removes the final active Super Admin.
-- The advisory lock key is shared with the service, so concurrent removals
-- queue up; READ COMMITTED then lets the second one see the first.
-- SECURITY DEFINER because the count must not be narrowed by RLS.
CREATE FUNCTION protect_last_super_admin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  held_before boolean;
BEGIN
  IF TG_TABLE_NAME = 'users' THEN
    held_before := OLD.status = 'active' AND OLD.deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = OLD.id AND ur.status = 'active' AND ur.deleted_at IS NULL
        AND r.scope = 'platform' AND r.name = 'Super Admin' AND r.type = 'system');
  ELSE
    held_before := OLD.status = 'active' AND OLD.deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM roles r JOIN users u ON u.id = OLD.user_id
      WHERE r.id = OLD.role_id AND r.scope = 'platform' AND r.name = 'Super Admin'
        AND r.type = 'system' AND u.status = 'active' AND u.deleted_at IS NULL);
  END IF;
  IF NOT held_before THEN
    RETURN NULL;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('vcs:roles:platform', 0));
  IF NOT EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    JOIN users u ON u.id = ur.user_id
    WHERE ur.status = 'active' AND ur.deleted_at IS NULL
      AND r.scope = 'platform' AND r.name = 'Super Admin' AND r.type = 'system'
      AND u.status = 'active' AND u.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'last_super_admin: at least one active Super Admin must remain'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER users_protect_last_super_admin
  AFTER UPDATE OF status, deleted_at ON users
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION protect_last_super_admin();

CREATE TRIGGER user_roles_protect_last_super_admin
  AFTER DELETE OR UPDATE OF status, deleted_at, role_id, user_id ON user_roles
  FOR EACH ROW EXECUTE FUNCTION protect_last_super_admin();
