-- Milestone 05 follow-up (same gap pattern as Milestone 04's
-- `20261225050000_app_admin_platform_admin_delete_grants`): Milestone 03's
-- one-time `GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_admin`
-- only covered tables that existed at that moment. `academy_settings`
-- (created in this milestone's own migration) never got an explicit
-- app_admin grant, so `AdminPrismaService` — which *is* BYPASSRLS but
-- still needs an ordinary SQL grant, since RLS bypass is not the same
-- thing as the SQL privilege system — could not reach it at all.
GRANT SELECT, INSERT, UPDATE, DELETE ON academy_settings TO app_admin;
