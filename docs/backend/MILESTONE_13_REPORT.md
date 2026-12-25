# Milestone 13 — Corporate Management and Employee Training

Status: **complete, pending user review and explicit approval**. Branch `backend`; nothing committed
this session (the user commits between sessions, per established pattern).

Before any code was written: `backend` was confirmed as the active branch; the user's prior message,
`"Approve M12"`, was treated as explicit approval of Milestone 12 (consistent with every prior
milestone's own pattern), and the M12 docs/memory were updated to reflect that before this milestone's
brief was read. A `plan-for-review.md` was written per the session's plan-review tooling and the user
replied `"Start the plan"`; this report documents the executed plan.

## 1. Design decisions and deviations from the design docs

### 1.1 Mandatory preliminary checks (brief §2)

`.env` was reused exactly as-is: PostgreSQL at `localhost:5432`, Redis at `192.168.1.143:6379`,
Keycloak and S3 configuration unchanged — no new infra invented, none replaced. The existing
`CorporateModule`/`CorporateAccount`/`CorporateDepartment`/`CorporateEmployee` scaffolding from
Milestone 02 (an empty placeholder module plus a minimal schema sketch) was read in full before any
new code was written, and extended rather than replaced.

### 1.2 Never a duplicate identity — the brief's own most-repeated instruction

`CorporateEmployeesService.add`/`.invite` and `EmployeeImportProcessor` all resolve against the single
global `users` table first (`resolveExistingUserId`, by email) before ever creating a new user row. A
dedicated integration test (`corporate-employees-and-entitlements.spec.ts`) proves this directly: adding
an existing global user as an employee links the existing row (no new `users` insert), and a bulk CSV
import with one already-known email and one new email produces exactly one new `users` row, not two.
`CorporateEmployee` itself is purely a join row (`corporateId`, `userId`, department, status) — it has
no name/email/password fields of its own to drift out of sync with the real identity.

### 1.3 RBAC — six new platform-scope permissions; employee-level RBAC reuses the existing role system

Direct grep against `permissions.catalogue.ts`/`roles.catalogue.ts` found **no** platform-scope
`corporate.*` permission set existed before this milestone (unlike M12's finding that most of its
permission surface was already seeded) — `corp.fin.view`/`corp.fin.manage`/`corp.buy` existed from M03
for the corporate-tenant side, but platform administration of the Corporate workspace lifecycle itself
(register/approve/suspend/terminate) had no permission to gate it. Six were added —
`corporate.view`/`corporate.manage`/`corporate.approve`/`corporate.suspend`/`corporate.activate`/
`corporate.terminate` — mirroring the existing `academy.*` set exactly, assigned to `Super Admin` and
`Platform Admin` in full, and `corporate.view` to `Platform Support` (read-only), mirroring its existing
`academy.view`. Employee-level team/role management inside a corporate tenant reuses
`RoleAssignmentService.assignTenantRole`/`revokeTenantRole`, which already fully supported `corporateId`
from an earlier milestone (confirmed by direct inspection) — no new role-assignment mechanism was built.

### 1.4 Schema — nine new/extended models, database-enforced hierarchy and cross-tenant integrity

| Model | Purpose |
|---|---|
| `CorporateAccount` (extended) | Added `code` (required, unique — the brief's own "a short, stable identifier" convention every other tenant type already has), lifecycle `status` |
| `CorporateSettings` | One-to-one workspace preferences row, mirrors `AcademySettings` |
| `CorporateDepartment` (extended) | Added self-referencing `parentDepartmentId` for a real hierarchy |
| `CorporateEmployee` (extended) | Added `status` (active/suspended/terminated), department link |
| `EmployeeImportJob` / `EmployeeImportRow` | Bulk CSV import tracking, reusing the existing `BulkImportJobStatus`/`BulkImportRowStatus` enums (brief §7 — never a duplicated status model) |
| `CorporateCampaign` / `CampaignDepartment` / `CampaignEmployee` | Minimal training-campaign targeting — explicitly not a full LMS (brief §11) |
| `EmployeeTrainingAssignment` | One row per employee-to-examination assignment, carrying the real `enrollmentId` it produced |
| `CorporateEntitlementAllocation` / `CorporateEntitlementConsumption` | The corporate-side credit pool a commerce purchase funds, and its append-only consumption/release/revoke audit trail |
| `NotificationEvent` | Minimal, honest notification record (§1.9) |

Database-enforced integrity, not merely application-level checks: a PL/pgSQL trigger
(`check_corporate_department_hierarchy`) walks the parent chain (depth-capped at 100) to reject both a
circular hierarchy and a cross-corporate parent; `check_training_assignment_consistency` rejects an
`EmployeeTrainingAssignment` whose entitlement allocation, campaign, or employee belongs to a different
corporate account than the assignment itself; a `CHECK` constraint
(`corporate_entitlement_allocations_bounds_chk`) makes `consumed_quantity + revoked_quantity >
total_quantity` physically impossible to write, regardless of which code path attempts it. All four of
these are proven directly against the real database in
`corporate-management-tenant-isolation.spec.ts` (§1.11), not merely asserted in application code.

### 1.5 Bulk employee import — reuses the existing BullMQ infra and the Milestone 04 bulk-import status model exactly

`EmployeeImportService.upload` parses and validates a CSV (email format, department-code resolution
against this corporate's own departments, in-file duplicate-email detection) synchronously, producing
an `awaiting_confirmation` job with per-row validity already known — nothing is queued until an explicit
`confirm()` call, mirroring `QuestionImportService`'s own upload/confirm split. `EmployeeImportProcessor`
runs only in the worker process (registered on a new `corporate-bulk-import` BullMQ queue, not a new
queue technology) and, for each `pending` row, resolves the department by code and either links an
existing global user (`CorporateEmployeesService.add`) or invites a brand-new one
(`CorporateEmployeesService.invite`) — it never re-implements that identity-resolution logic itself,
consistent with §1.2.

### 1.6 Corporate entitlement allocation — commerce funds it, never a second payment/subscription engine

Per brief §9's explicit "no duplicated logic, atomic quota consumption" instruction,
`OrderFulfillmentService` (M12) gained exactly one new branch: when a `corporate`-type buyer purchases
an `examination_package`/`exam_attempt_credit` product, fulfillment credits a new
`CorporateEntitlementAllocation` pool (sized `line.quantity * product.attemptCredits`) instead of
enrolling anyone directly — the previous `throw` for any non-candidate buyer on that product type was
narrowed to still reject every buyer type except `candidate` and `corporate`. Consuming a credit
(`CorporateEntitlementAllocationService.consume`) reuses the exact atomic conditional-`UPDATE ...
RETURNING` pattern `OrdersService.redeemCoupon` (M12) established for concurrency-safe counters — never
a read-then-write check. A dedicated concurrency test
(`corporate-employees-and-entitlements.spec.ts`) fires 10 simultaneous `consume()` calls against a pool
of 5 credits and proves exactly 5 succeed, the pool's own `consumedQuantity` ends at exactly 5, and
the allocation transitions to `exhausted` — the real guarantee, not a mocked one.

### 1.7 Employee training assignment — reuses M09/M10's one real enrollment entry point, never a second exam engine

`EmployeeAssignmentsService.assign` validates the employee/allocation/campaign all belong to the same
corporate inside one read-only tenant-context transaction, then calls M09's own
`EnrollmentsService.enroll(employee.userId, examinationId, 'purchase')` directly (the same `'purchase'`
source value M12 introduced) — which still runs its own full `EligibilityService.assertEligible` check
regardless of the corporate path, so a corporate assignment can never bypass the Academy's own
subscription-quota eligibility rule. Only once that call succeeds does a second corporate-scoped
transaction create the `EmployeeTrainingAssignment` row (carrying the real `enrollmentId`) and consume
the entitlement credit — ordered so a failure in the enrollment call leaves nothing Corporate-side to
roll back, since no saga/compensation mechanism exists anywhere else in this codebase to invent one for.
`CorporateTrainingProgressService` is a read-only view over this same real enrollment/attempt/result
data (via a documented two-step read crossing the Academy/Corporate RLS boundary deliberately and
narrowly — only the specific `enrollmentId`s this corporate's own assignments reference, never an open
query over all candidates) — it stores nothing of its own and never duplicates M09/M10's data.

### 1.8 Corporate reporting — DB-aggregated, mirrors `FinancialReportsService`'s own shape

`CorporateReportsService.orgOverview`/`departmentReport`/`campaignReport` all use Prisma
`groupBy`/`count`, never an application-level loop over raw rows — the same pattern `FinancialReportsService`
(M12) established for its own cross-cutting reports.

### 1.9 Notifications — an honest minimal piece, not a fabricated integration

`NotificationsModule` remains the unimplemented Milestone 02 placeholder it has always been (confirmed
by direct inspection — no email/SMS/push provider is configured anywhere in `.env` or any project
document). Per the brief's own "integrate with the existing notification framework" instruction read
against that real state, `NotificationEventsService.record` writes an honest `NotificationEvent` row
with `status: 'unavailable'` always — it does not claim to have sent anything it did not actually send.
`listMine` lets the addressed recipient read their own events (routed through
`TenantContextService.withTenantContext({userId})` for RLS defense-in-depth, the same userId-only
context `EnrollmentsService` already uses). This is wired into employee invitation and training
assignment as the two natural trigger points brief §15 names.

### 1.10 Route design and a proactively-closed gap: suspended/terminated corporate tenants are now blocked by `TenantGuard`

Corporate routes put the tenant id in the path (`/corporate/:corporateId/...`), matching the existing
`TenantGuard`/`PermissionGuard` convention every other milestone's controllers already use — no new
guard mechanism invented. While extending `TenantGuard`, a real asymmetry was found: it already resolved
and checked `Academy.status` for suspension/termination, but had no equivalent check for
`CorporateAccount.status` at all — a corporate tenant suspended by a platform admin could still make
authenticated requests. This was fixed proactively (not explicitly requested, but squarely within the
brief's own "status is considered during authorization" principle already implemented for Academy):
`TenantGuard` now resolves `CorporateAccount.status` the same way it resolves `Academy.status`, and
denies (`access.denied.corporate_status`) on `suspended`/`terminated`.

### 1.11 A second genuinely novel RLS shape this project has built: employee-or-tenant visibility

Most of this project's tenant tables are visible only to their owning tenant's own context. Several new
M13 tables are intentionally visible to **either** the owning corporate tenant **or** the specific
employee the row is about — `campaign_employees` and `employee_training_assignments` — since an
employee legitimately needs to see their own assigned training without holding any corporate-tenant
context at all. `notification_events` goes further still: visible **only** to the addressed recipient,
not even to the corporate tenant context that triggered it (an HR admin cannot read another employee's
notification inbox through tenant context). All three shapes, plus the direct-match-only tables
(`corporate_settings`, `corporate_campaigns`, `corporate_entitlement_allocations`) and the fully
admin-only, no-`app_user`-grant `corporate_entitlement_consumptions` table, are proven directly against
real PostgreSQL RLS in `corporate-management-tenant-isolation.spec.ts` (11 tests, §6).

## 2. Database changes

One additive migration, `20261225180000_corporate_management_employee_training`, applied
(`npx prisma migrate deploy` → "All migrations have been successfully applied."; `npx prisma migrate
status` confirms 26 migrations total, up to date). No destructive change to any existing table; no data
loss — a direct query confirmed `corporate_accounts`/`corporate_departments`/`corporate_employees` had
zero rows before the new `NOT NULL` columns were added, so no backfill was needed.

Contents: 9 new `CREATE TYPE` enums (`CorporateAccountStatus`, `EmployeeStatus`, `CampaignStatus`,
`CampaignEmployeeStatus`, `TrainingAssignmentType`, `TrainingAssignmentStatus`,
`CorporateAllocationStatus`, `CorporateEntitlementAction`, `NotificationEventStatus`); `ALTER TABLE`
extensions to the three existing Corporate tables; 9 new `CREATE TABLE` statements with every index
(including a partial unique index, `employee_training_assignments_one_active_per_employee_exam`,
mirroring M09's own `Enrollment` one-active-attempt pattern, and the allocation bounds `CHECK`
constraint, §1.4); every foreign key; the five trigger functions named in §1.4/§1.11; full
`ENABLE ROW LEVEL SECURITY`/`CREATE POLICY`/`GRANT` statements for every new table.

A known, accepted design choice, flagged here rather than silently left unexplained:
`CorporateEntitlementConsumption.assignmentId` is a plain nullable `String` column with no Prisma
`@relation` to `EmployeeTrainingAssignment`. `CorporateEntitlementAllocationService.consume`/`.release`
write it directly as a plain audit-trail reference and never need a typed relation accessor back from
it; adding the relation later is a safe, additive change if a future milestone ever needs to query
consumptions through their assignment.

## 3. Module architecture

`CorporateModule` (`src/modules/corporate/`) replaces its Milestone 02 empty placeholder (already wired
into `app.module.ts` since M02 — no app-module edit needed). It imports `IdentityModule`,
`SubscriptionsModule`, `CandidatesModule` (for `EnrollmentsService`), and `QueueModule`; it registers 10
controllers and exports `CorporateEntitlementAllocationService` (needed by `CommerceModule`).
`CommerceModule` now imports `CorporateModule` — one-directional; `CorporateModule`'s own imports never
import `CommerceModule` back, avoiding the kind of import cycle M12 hit between Commerce and Finance.
This was confirmed safe both by static reasoning about each module's own import list and by actually
booting the compiled API process against live Postgres with no DI-resolution error (the same
"boot, don't just compile" lesson M12's own report carried forward). A new `corporate-bulk-import`
BullMQ queue was registered in both `queue.module.ts` and `queue-worker.module.ts`; the worker process's
flat provider list (mirroring `IdentityCoreModule`'s own "flatten rather than import a full feature
module" convention) gained `CorporateEmployeesService`, `CorporateEntitlementAllocationService`,
`EmployeeImportProcessor`, and `NotificationEventsService`. `worker.ts`'s own startup log line was
updated to list the new queue.

## 4. API endpoints

All under the existing `/api/v1` prefix, existing auth/error/Swagger/pagination conventions unchanged.

**Platform administration**: `CorporateAdminController` (`platform-admin/corporate`,
`@AllowCrossTenant()`, `corporate.*`) — list/get/history/register/approve/activate/suspend/
reactivate/terminate.

**Corporate workspace** (`corporate/:corporateId`, `corp.fin.view`/`corp.fin.manage` and the existing
corporate-scope permissions): `CorporateWorkspaceController` — profile/settings GET/PATCH.
`CorporateDepartmentsController` — department CRUD + deactivate. `CorporateEmployeesController` —
employee list/get/history/add/invite/update/transfer-department/activate/suspend/terminate.
`EmployeeImportController` — CSV upload (`FileInterceptor`, mirrors `QuestionImportController`),
confirm/retry/list/errors. `CorporateEntitlementAllocationsController` — list/get/history/revoke.
`CorporateCampaignsController` — campaign CRUD + department/employee targeting + cancel.
`EmployeeAssignmentsController` — assign/list/get/cancel, plus
`GET .../assignments/employees/:employeeId/progress` (delegates to
`CorporateTrainingProgressService`). `CorporateReportsController` — org overview, department report,
campaign report.

**Self-service**: `NotificationEventsController` (`me/notifications`, identity-only, no
`@RequirePermission` — mirrors `MeController`'s own shape).

Six new platform-scope RBAC permissions (`corporate.view`/`.manage`/`.approve`/`.suspend`/`.activate`/
`.terminate`) added to `Super Admin`/`Platform Admin` (full) and `Platform Support` (`corporate.view`
only) — §1.3. No new starter seed data was added this milestone; `prisma/seed.ts` was not modified.

## 5. Security / tenant isolation

Every write surface is permission-gated exactly like every other milestone's admin/tenant-self-service
split. `TenantGuard` now also denies access to a suspended/terminated corporate tenant (§1.10) — a
proactive, small, clearly-scoped fix consistent with the brief's own authorization principles. Database
integrity for the two genuinely new structural guarantees this milestone needed — department hierarchy/
cross-tenant-parent prevention and training-assignment cross-reference consistency — is enforced by
PostgreSQL triggers and a `CHECK` constraint, not application code alone (§1.4), and proven directly
against the real database rather than only asserted. RLS for every new/extended table, including the
two genuinely novel employee-or-tenant and recipient-only visibility shapes (§1.11), is proven directly
in `corporate-management-tenant-isolation.spec.ts`. Every Corporate write (department create/update/
deactivate, employee add/invite/update/transfer/status-change, campaign create/update/cancel,
entitlement allocation revoke, training assignment/cancel, workspace lifecycle actions) is written to
the existing generic audit log via `AuditService` — no new audit mechanism invented. No new candidate
auth/exam engine was built anywhere in this milestone — every exam-related read/write in Corporate code
calls directly into M09/M10's own services.

## 6. Test results

- `npx tsc --noEmit` / `npx eslint` (`--max-warnings=0`) / `npm run build` / `npx prettier --check` (with
  `--write` applied where needed, purely cosmetic) — all clean.
- Both the API process and the worker process were booted directly against the real PostgreSQL/Redis
  infrastructure (not merely compiled): every new Corporate route registered correctly, the
  `corporate-bulk-import` queue listed in the worker's own startup log alongside every pre-existing
  queue, no DI-resolution error, "Nest application successfully started."
- `npm run test` — **234 passed, 1 skipped** (the same pre-existing Testcontainers skip), up from 217/1
  at the end of M12. New: `test/integration/corporate-management-tenant-isolation.spec.ts` (11 tests —
  `corporate_settings`/`corporate_campaigns` direct-match RLS; `campaign_employees`/
  `employee_training_assignments` employee-or-tenant RLS; `corporate_entitlement_allocations` direct-match
  RLS; `corporate_entitlement_consumptions` no-`app_user`-grant read-only proof; `notification_events`
  recipient-only RLS; the department cross-corporate-parent and circular-hierarchy triggers; the
  training-assignment cross-corporate-allocation trigger; the allocation bounds `CHECK` constraint — all
  against real PostgreSQL, §1.4/§1.11); `test/integration/corporate-employees-and-entitlements.spec.ts`
  (4 tests — `add()` links an existing global user with zero duplicate identity and rejects a duplicate
  re-add; a department with an active employee cannot be deactivated; the entitlement-allocation
  concurrency guarantee, §1.6); `test/integration/employee-import.spec.ts` (2 tests — CSV upload
  validation including in-file duplicate-email detection, and the full confirm→process path proving the
  processor links an existing user and invites a new one with zero duplicate identity, §1.5/§1.2).
- `npm run test:e2e` — **119 passed**, unchanged from the M12 baseline — confirms this milestone's
  module/schema/DI changes introduced no regression anywhere else in the application. No dedicated
  Corporate HTTP/RBAC e2e spec was added this session (see §7) — the service-level logic for every new
  surface is covered directly by the integration specs above.
- Two separate full-suite runs each showed a handful of transient, infra-flakiness failures
  (`PrismaClientInitializationError: Can't reach database server`, and several "interactive transaction
  timeout... 5000ms, however 7000+ms passed" errors) across pre-existing, unrelated specs
  (`question-import.spec.ts`, `rbac.spec.ts`, `candidate-tenant-isolation.spec.ts`,
  `evaluation-tenant-isolation.spec.ts`, and transiently one of this milestone's own new specs on a first
  attempt). None referenced any Corporate/M13 code; an immediate clean re-run of each affected file
  passed with no changes, and the final recorded full-suite numbers above (234/1, zero failures; 119/0
  failures) are from that clean run — consistent with the brief's own Network Resource Interruption
  Protocol reasoning (investigate and confirm, never silently retry past a real failure or claim a pass
  against infra that was actually unavailable).
- Two real test-authoring bugs were found and fixed while writing the new specs (not production-code
  bugs): the RLS spec's cleanup function initially deleted a fixture `Academy` row before its own
  dependent `Certification`/`Examination` rows, which only surfaced as a confusing `CHECK`-constraint
  error on an unrelated test re-run — fixed by correcting the cleanup's delete order. The entitlement
  concurrency test initially passed a `User.id` where a `CorporateEmployee.id` was required, which the
  real `check_entitlement_consumption_corporate` trigger correctly rejected (proving the trigger works,
  not a production bug) — fixed by resolving the actual employee row first.

## 7. Known limitations / deferred (by design, not oversight)

- No dedicated end-to-end HTTP/RBAC spec was written for the full Corporate surface (register → approve
  → add employees → bulk import → allocate entitlement → assign training → progress → report) — every
  new service's own logic is proven at the integration level against the real database instead,
  consistent with this session's effort budget; a full e2e spec reusing `candidate-management.e2e-spec.ts`'s
  own fixture-chain pattern is a reasonable next-session addition.
- `Product.attemptCredits` sizing for a corporate allocation assumes a simple
  `line.quantity * attemptCredits` multiplication; no tiered or product-mix-specific allocation sizing
  policy exists beyond that, since none is defined anywhere in the design docs.
- Training campaigns are intentionally minimal per brief §11 ("not a full LMS") — no scheduling,
  reminders, or automated re-assignment on a cadence; `CorporateCampaign` is a targeting/tracking
  container only.
- Notifications are recorded, never actually delivered (§1.9) — `NotificationEventsService.record`
  always writes `status: 'unavailable'`, honestly reflecting that `NotificationsModule` remains the
  unimplemented M02 placeholder. Wiring a real delivery channel is out of this milestone's scope and
  was never claimed otherwise.
- `CorporateEntitlementConsumption.assignmentId` has no typed Prisma relation back to
  `EmployeeTrainingAssignment` (§2) — an accepted, additive-safe simplification, not a bug.
- Corporate reporting (`CorporateReportsService`) covers org/department/campaign aggregates per brief
  §14; no export/download format (CSV/PDF) was built, since none was requested and no document-generation
  infrastructure exists yet (the same finding M12's own invoice design documented).

## Recommendation

Milestone 13 is complete and verified against real infrastructure (PostgreSQL, Redis, both the API and
worker processes actually booted, real RLS and real database triggers proven directly, a real
concurrency race proven directly, zero regression in the full pre-existing test suite). Branch remains
`backend`; nothing committed (the user commits between sessions, per established pattern); no frontend
files touched. **Awaiting the user's review and explicit approval before starting Milestone 14**, per
the brief's own Final Stop Condition.
