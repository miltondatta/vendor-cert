-- Follow-up to 20261225024528_identity_rbac_tenant_isolation: the previous
-- migration granted app_admin INSERT/UPDATE on tenant tables but omitted
-- DELETE (found while writing this milestone's own RLS smoke test — a
-- privileged administrative operation can legitimately need to remove a
-- row, e.g. retiring a stale membership row). audit_logs is deliberately
-- excluded — it stays append-only for every role, including app_admin.

GRANT DELETE ON
  users, academies, academy_legacy_identities, academy_members,
  corporate_accounts, corporate_departments, corporate_employees,
  user_roles, user_sessions, roles, role_permissions
  TO app_admin;
