-- Follow-up to 20261225024528_identity_rbac_tenant_isolation: that
-- migration granted app_admin UPDATE on users (for admin operations like
-- suspending an account) but not INSERT — found while e2e-testing JIT
-- identity provisioning (UsersService.syncFromVerifiedIdentity), which
-- creates a brand-new `users` row via the app_admin connection (identity
-- provisioning runs before any tenant context exists, same reasoning as
-- the rest of that migration's app_admin grants).

GRANT INSERT ON users TO app_admin;
