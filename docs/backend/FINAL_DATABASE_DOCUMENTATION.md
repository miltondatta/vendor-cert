# Final Database Documentation (as built, Milestones 01–15)

As-built counterpart to `DATABASE_DESIGN.md` (the pre-implementation design)
and `DATABASE_ERD.md`. Where they differ, this document and the real
`prisma/schema.prisma` are the authority.

## 1. Scale

- 33 migrations, every one additive (new table/column/index/enum value, or a
  narrowing-nothing RLS policy) — no destructive migration was ever applied
  across all 15 milestones, per the brief's own standing Git/Change
  Management rule.
- 103 model-backed tables (`prisma/schema.prisma`), plus the Postgres enum
  types backing their status/kind columns.
- PostgreSQL 16, Prisma 5.22, accessed exclusively through three distinct
  Prisma client wrappers — see `FINAL_BACKEND_ARCHITECTURE.md` §4.

## 2. Row-Level Security coverage

76 of 103 tables have `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` and
`... FORCE ROW LEVEL SECURITY`, each with a real policy (never just
"enabled with no policy", which would silently deny everyone including the
owner). Verified mechanically (Milestone 15 Part D) by grepping every
migration file for both statements and cross-referencing against the full
model list in `schema.prisma`.

**Multiple permissive policies for the same command on one table are
OR-combined by Postgres** — relied on repeatedly across the milestones
(e.g. `examination_results`/`enrollments` each gained a second,
narrowly-scoped `..._corporate_select` policy in Milestone 15 Part B,
additive to the existing candidate/academy policies, never replacing them).

The 27 tables without RLS split into two groups:

**Group 1 — platform-only or pre-tenant data, reached exclusively through
`AdminPrismaService` (BYPASSRLS)**, where RLS would be inert either way:
`academies` (before approval has no owner at all),
`academy_applications`/`academy_application_documents`/
`academy_application_events`, `bulk_import_jobs`/`bulk_import_rows`,
`categories`/`industries` (public reference data), `certification_authorities`/
`certification_levels`, `commission_rules`, `coupons`/`coupon_redemptions`,
`notification_templates`/`notification_template_versions`,
`permissions`/`role_permissions` (the RBAC catalogue), `plan_feature_entitlements`,
`subscription_plans`/`subscription_plan_versions`,
`ai_prompt_templates`/`ai_prompt_template_versions`, `reconciliation_records`,
`webhook_events` (Milestone 12's inbound payment-webhook log),
`user_sessions`.

**Group 2 — global identity/tenant-root tables, access-controlled at the
application layer instead of by RLS:**

- **`users`** — a single global identity can belong to many academies
  (`academy_members`) and many corporates (`corporate_employees`) at once;
  there is no single `academy_id`/`corporate_id` column an RLS policy could
  key off. Every `tenantPrisma.user.*` call site in the codebase (6 found:
  `membership.service.ts`, `candidate-academies.service.ts`,
  `candidate-profile.service.ts`, `eligibility.service.ts`,
  `corporate-employees.service.ts` ×2) filters by an exact `id` or `email` —
  either the caller's own verified identity or a deliberate global lookup
  ("never create a duplicate global identity", Milestone 13's own documented
  rule) — never an unscoped `findMany()`. This is a correct, deliberate
  pattern common to multi-tenant systems with a shared identity table, but
  it means `users` has no RLS backstop the way every tenant-owned table
  does: a future bug that forgets a `where` filter on a `tenantPrisma.user`
  call would not be caught by the database.
- **`academies`/`corporate_accounts`** — the tenant *root* rows themselves.
  Every read goes through `tenantPrisma.academy.findUnique({where:{id}})`/
  `.findFirst()` with an explicit id already resolved by `TenantGuard`,
  never an unscoped list. Same reasoning and same residual risk as `users`.

**Recommendation (flagged for approval, not applied in this milestone):**
add a self-referential RLS policy to `academies`/`corporate_accounts`
(`id = current_setting('app.current_academy_id', true)`, respectively for
corporate) as defense-in-depth. This was deliberately not done here because
it changes the security model of the two tables nearly every other table's
RLS policy and nearly every existing test across all 14 prior milestones
implicitly depends on — a change of that blast radius belongs in its own
reviewed change, not folded into a hardening pass. `users` cannot get an
equivalent policy without first picking a tenant-scoping strategy for a
genuinely cross-tenant table, which is a design decision, not a bug fix.

## 3. Recurring design patterns

- **`SET LOCAL`, never session-level `SET`** — every tenant GUC is set
  inside the same transaction as the query it gates, so a pooled connection
  can never leak one request's tenant context into the next.
- **Append-only tables with no `DELETE` grant for `app_admin`** —
  `notification_events` (Milestone 13) and `webhook_deliveries`/
  `webhook_subscriptions` (Milestone 15) grant only `SELECT, INSERT, UPDATE`
  to `app_user`/`app_admin`; only the schema-owning role can delete rows.
  Test fixture cleanup for these tables must use a schema-owner (`DATABASE_URL`)
  connection, never `AdminPrismaService` — the established, repeated fix
  this session for exactly this gap in three test files.
- **`ALTER TYPE ... ADD VALUE` in its own standalone migration/transaction**
  — Postgres requires this; reused for every enum-extending migration
  (e.g. `notification_event_status`'s new values, Milestone 15 Part A).
- **Ownership-exclusivity via `CHECK`, not a trigger, when every relevant
  column lives on the same row** — e.g. `webhook_subscriptions_owner_shape`
  ties `ownerType` to exactly one of `academyId`/`corporateId`/neither.
  Triggers are reserved for checks that need another table's data.
- **Partial unique indexes for "one active X per Y" rules** — e.g.
  `employee_training_assignments_one_active_per_employee_exam` on
  `(employee_id, examination_id) WHERE examination_id IS NOT NULL AND status
  <> 'cancelled'`, discovered the hard way by Milestone 15's own analytics
  test fixture (fixed by using a `certificationId`-based assignment for the
  test's second row, which falls outside the partial index's condition).

## 4. Migration count by phase (approximate, from `prisma/migrations/`)

33 migrations total, spanning Milestones 02 (initial schema) through 15
(notification status values, notification infrastructure, two corporate
analytics-visibility RLS grants, webhook integrations). No migration has
ever been rolled back or rewritten after being applied — the one standing
rule this project has never broken.
