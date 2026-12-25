-- Milestone 04 discovery (surfaced by this milestone's own bulk-import
-- idempotency test): Milestone 03's `@@unique([userId, roleId, academyId,
-- corporateId])` on `user_roles` never actually fires for ANY row this
-- schema ever inserts. Standard SQL unique constraints treat NULL as
-- distinct from NULL, and every `user_roles` row has at least one of
-- academy_id/corporate_id NULL by design (a role assignment is scoped to
-- at most one tenant) — so the compound constraint only ever compares
-- tuples that both have a NULL in the same position, which Postgres never
-- treats as a duplicate. Milestone 03 already worked around exactly this
-- for the platform/candidate (both NULL) case with a partial index
-- (`uq_user_roles_global`); this closes the same gap for the academy-scope
-- and corporate-scope cases, which that partial index does not cover.
CREATE UNIQUE INDEX "uq_user_roles_academy"
  ON "user_roles" ("user_id", "role_id", "academy_id")
  WHERE "academy_id" IS NOT NULL;

CREATE UNIQUE INDEX "uq_user_roles_corporate"
  ON "user_roles" ("user_id", "role_id", "corporate_id")
  WHERE "corporate_id" IS NOT NULL;
