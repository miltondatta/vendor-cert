-- Milestone 04: app_admin needs DELETE on its five new administrative
-- tables too (discovered the same way Milestone 03's analogous grant was
-- discovered — writing this milestone's own test cleanup against the real
-- database). Mirrors prisma/migrations/*_app_admin_delete_grants from M03.
GRANT DELETE ON
  academy_applications, academy_application_documents, academy_application_events,
  bulk_import_jobs, bulk_import_rows
  TO app_admin;
