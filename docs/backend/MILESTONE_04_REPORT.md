# Milestone 04 Report — Platform Administration and User Management

Status: **complete and approved** by the user (2026-12-25), uncommitted. Built the Platform
Admin dashboard, global user management, bulk user import (upload → validate → confirm → background
process → retry), the Academy registration/approval/activation/suspension/termination lifecycle,
read-only platform role/permission catalogue endpoints, and read-only administrative audit-log
query — all layered on Milestone 03's identity/RBAC/tenant-isolation foundation, reusing it rather
than reimplementing or bypassing any part of it. No Academy portal frontend, no Corporate features,
no Candidate dashboard, no question banks/exams/certification templates/marketplace/payments/
subscriptions/AI integration, no frontend change.

## 0. A note on milestone numbering

`BACKEND_MILESTONE_PLAN.md` defines Milestone 04 as **"Platform Governance (Taxonomy, Authorities,
Certification Templates)"** and Milestone 05 as **"Academy Management and Onboarding."** The brief
actually supplied for this milestone retasks Milestone 04 entirely as **"Platform Administration and
User Management,"** absorbing most of the original Milestone 05 academy-approval scope under this
new name. The user's actual brief is authoritative and is what was implemented. The pre-existing
`PlatformGovernanceModule` placeholder (`src/modules/platform-governance/`) was left untouched,
reserved for whenever that original scope (taxonomy, certifying authorities, certification
templates) is actually tackled under whatever milestone number it ends up with; a **new**,
separate `PlatformAdministrationModule` was created for this milestone's actual scope. This
renumbering/retasking is called out here honestly rather than silently absorbed.

## 1. Implementation summary

### 1.1 Database design: Academy vs. AcademyApplication

`DATABASE_DESIGN.md` §3 defines `academies.status` as a narrow enum and a **separate**
`academy_applications` table (its own status enum), plus `academy_application_documents`
(document references only — no upload infrastructure) and `academy_application_events` (the
document's own Audit column literally says "Is the audit record" — the application's own review
timeline, not a second general-purpose audit system). This milestone follows that design closely
rather than inventing a different one:

- `AcademyStatus`: `pending | active | suspended | rejected | terminated` — `terminated` is a
  **necessary, documented extension**: the design doc predates this brief's explicit termination
  requirement (§9).
- `AcademyApplicationStatus`: `pending_review | under_review | more_info_required | approved |
  rejected`.
- `AcademyDocumentStatus`: `verified | pending_check | missing | needs_replacement`.

**Registration creates both rows in one transaction**: `Academy(status: pending)` +
`AcademyApplication(status: pending_review)`, plus optional `AcademyApplicationDocument` rows and
an initial `AcademyApplicationEvent('submitted')`. **Approval and activation are two distinct,
later steps, by design** — matching the brief's own separation of §8 ("Academy registration and
approval") from §9 ("Academy activation, suspension and termination"): approving an application
moves it to `approved` but leaves the Academy at `pending`; a separate `activate` action (requiring
either an `approved` application or a prior `suspended` state) is what actually makes it `active`.
This means an approved academy is not automatically live — a deliberate administrative checkpoint,
not an oversight.

### 1.2 Self-review conflict-of-interest check

`AcademiesAdminService.decide` rejects (`ForbiddenException`) any reviewer who is either the
application's own `applicantUserId` or an existing active member (any role) of the academy being
reviewed, before any status transition runs — brief §8's "reviewer must be different from
applicant" requirement, enforced in code, not just by convention.

### 1.3 Academy status affects tenant-member authorization, not just platform-admin routes

Brief §9: "the academy's status must be considered during authorization decisions." `TenantGuard`
(`src/auth/tenant.guard.ts`) now additionally reads the target academy's `status` once membership
is confirmed, and throws `403 Forbidden` (recording `access.denied.academy_status`) if it is
`suspended` or `terminated` — this applies to ordinary tenant-member routes (e.g.
`/academies/:academyId/members/:userId/roles`). Platform-admin routes never hit this check: every
route on `AcademiesAdminController` is `@AllowCrossTenant()` at the class level, since Platform
Admin must retain authorized visibility into a suspended academy for administration and audit
purposes (confirmed by the e2e test in §4).

### 1.4 A guard-interaction bug found and fixed: `@AllowCrossTenant()` and `PermissionGuard`'s scope resolution

`PermissionGuard` originally derived the tenant scope to check a caller's permissions against
purely from whether `:academyId`/`:corporateId` was present in the request path — correct for
Milestone 03's tenant-member routes, where an academy-scoped permission really is checked against
that exact academy. This milestone's platform-admin routes (e.g.
`POST /platform-admin/academies/:academyId/approve`) also carry `:academyId` in the path, but the
permission being checked (`academy.approve`) is a **platform-scope** permission — the id in the
path names which academy the action targets, not which tenant's own membership authorizes it. Left
unfixed, this made every `:academyId`-shaped platform-admin route silently unreachable by anyone,
including Super Admin, because `PermissionsService.getEffectivePermissions` only looks at
academy-scope roles once an academyId is present. **Fixed** by having `PermissionGuard` resolve at
platform scope (ignoring the path's academyId/corporateId for authorization purposes, while still
using them for the audit-log record on denial) whenever the route carries `@AllowCrossTenant()` —
consistent with that decorator's own, pre-existing doc comment in `TenantGuard`: "PermissionGuard's
platform-scope permission check is what actually gates such a route." Caught by this milestone's
own e2e test before it was ever shipped; `test/e2e/auth-rbac.e2e-spec.ts` (Milestone 03's own
suite) was re-run afterward and is unaffected, since it never combines `@AllowCrossTenant()` with a
path-scoped permission.

### 1.5 A pre-existing data-integrity gap found and fixed: `user_roles`' unique constraint never fires

Milestone 03's `@@unique([userId, roleId, academyId, corporateId])` on `UserRole` relies on
standard SQL unique-constraint semantics, which treat `NULL` as distinct from `NULL` — and every
`user_roles` row has at least one of `academyId`/`corporateId` null by design (a role assignment is
scoped to at most one tenant). This means the compound constraint **never actually fires for any
row this schema inserts**. Milestone 03 had already worked around this for the platform/candidate
(both-null) case with a partial index (`uq_user_roles_global`); this milestone's bulk-import
idempotency test (`test/integration/bulk-import.spec.ts`, "a second confirm+process run does not
duplicate...") surfaced that the same gap existed, uncaught, for academy-scope and corporate-scope
assignments too — a user could be assigned the exact same role in the exact same academy twice,
which would also have undermined `revokeTenantRole`'s correctness (revoking one of the two
duplicate rows would silently leave the permission granted via the other). **Fixed** by migration
`20261225051500_user_roles_unique_indexes_fix`, adding two more partial unique indexes
(`uq_user_roles_academy`, `uq_user_roles_corporate`), mirroring the existing global one exactly.
Verified no duplicate rows existed in the live database before applying it. Documented in
`prisma/schema.prisma`'s `UserRole` doc comment.

### 1.6 Dashboard

`DashboardService`/`DashboardController` (`/platform-admin/dashboard/{overview,users,academies,
recent-activities}`): user/academy counts by status, pending-application count, and recent
registrations/academy-status-changes/audit activity — read-only, `AdminPrismaService`-backed
(these counts span every tenant by design; RLS would just get in the way of a query that is
supposed to be cross-tenant).

### 1.7 Global user management

`UsersAdminService`/`UsersAdminController` (`/platform-admin/users`): search/filter (by
email/name/status/academy/corporate/platform-role/registration-date-range), paginated list,
detail, profile update (name/display name/avatar — never email or the Keycloak-linked
`authProviderId`), memberships, role summary, activity history (every `AuditLog` row where the
user is actor or target), and status transitions. The status machine itself
(`UsersService.setStatus`, extended from the Milestone 03 file) validates: `activate`
(`inactive`→`active`), `deactivate` (`active`→`inactive`), `suspend`
(`active`/`inactive`/`pending`→`suspended`), `reactivate` (`suspended`→`active`); every transition
is audited (`user.<action>`) with before/after status and an optional reason.

`revokeSessions` marks every local `UserSession` row revoked, with an explicit, honest limitation
documented in code: this does **not** call Keycloak's Admin REST API to invalidate the user's
actual SSO session — no admin credentials or a provisioned `vendor-cert` realm exist in this
environment (the same gap Milestone 03 already documented). The real, fully enforced cutoff for a
problem user is `setStatus('suspend')`: `AuthGuard`'s JIT-sync path (extended this milestone) now
rejects `suspended`/`inactive` users on their very next request, independent of any still-valid
Keycloak token — proven by the e2e test "a globally suspended user is rejected at the auth layer on
their very next request" (§4).

### 1.8 Bulk user import

`BulkImportService`/`BulkImportController` (`/platform-admin/users/bulk-imports`) +
`BulkImportProcessor` (a BullMQ `WorkerHost`, run only in the separate worker process, per
`BACKEND_ARCHITECTURE.md §12`'s established API/worker split):

1. **Upload** (`POST /`, multipart, `.csv` only, 5 MB / 5,000-row cap): parses via `csv-parse/sync`
   (`csv-parse@7` — `@5`/`@6` were rejected after `npm audit` flagged a moderate vulnerability
   specific to the untrusted-input `columns` option this exact use case needs, GHSA-8cw4-87c7-c6xx),
   validates every row synchronously, persists a `BulkImportJob` + one `BulkImportRow` per input
   row, and returns the job at `awaiting_confirmation` with valid/invalid counts.
2. **Validation** (`validateRows`, private) checks: email format; in-file duplicate detection;
   and, for any row naming an `academyId`/`corporateId`/`roleId`, that the **actor** (not the
   target row) is actually authorized to assign that exact role in that exact tenant — re-deriving
   the identical check the HTTP guard chain would perform
   (`PermissionsService.hasPermission(actor, 'team.manage'|'corp.emp.manage', {academyId|
   corporateId})`, or `RoleAssignmentService.isSuperAdmin` for a platform-scope role) rather than
   either silently granting a Platform Admin blanket tenant authority (explicitly forbidden by the
   brief) or silently skipping role assignment. A row naming the `Candidate` role is rejected —
   it is granted automatically and must not be specified.
3. **Errors** (`GET /:importId/errors`) lists every `invalid`/`failed` row with its message.
4. **Confirm** (`POST /:importId/confirm`) requires `awaiting_confirmation` and at least one valid
   row; enqueues the job onto a new `bulk-user-import` BullMQ queue.
5. **Processing** (worker-only): for each `valid` row, `UsersService.createPendingUser` (idempotent
   by email — an existing user is linked, not duplicated) then, if a role was specified,
   `RoleAssignmentService.assignPlatformRole`/`assignTenantRole` (reused, not reimplemented);
   `Prisma`'s `P2002` unique-violation (now actually enforceable — see §1.5) on a retry is caught
   and treated as an idempotent no-op. Job ends `completed` or `completed_with_errors`.
6. **Retry** (`POST /:importId/retry`) re-queues only rows still `failed`.

### 1.9 Platform role/permission catalogue (read-only)

`RolesCatalogueController` (`/platform-admin/{roles,roles/:roleId,permissions}`) — reuses the
existing `role.manage` permission for read access rather than inventing a separate read-only
permission; assignment/revocation themselves are unchanged from Milestone 03.

### 1.10 Administrative audit log query (read-only)

`AuditQueryService`/`AuditQueryController` (`/platform-admin/audit-logs`) — filterable, paginated
read over the existing, already-append-only `audit_logs` table from Milestone 03. Deliberately
**not** a second audit system: every write this milestone performs (`academy.register`,
`academy.application.<action>`, `academy.<activate|suspend|terminate>`, `user.<action>`,
`user.bulk_import.<upload|confirm|retry|process>`) goes through the same `AuditService` Milestone
03 already built.

### 1.11 New permissions (documented deviation from `RBAC_DESIGN.md` §2, which predates this milestone)

Four new permission strings, all platform scope: `academy.activate`, `academy.terminate`,
`user.bulk_import`, `audit.view`. Granted to Super Admin and Platform Admin (both get all four);
Platform Support additionally gets `audit.view` only (a read-only extension of its existing
read-only remit). `academy.manage`'s catalogue label was clarified from "Manage own academy" to
"Register and manage academy applications" (same permission string, repurposed for the new
registration endpoint — non-breaking).

### 1.12 Worker-process dependency-injection fix: `IdentityCoreModule`

The BullMQ worker process (`src/worker.ts`) has no HTTP layer and never imports `AuthModule`.
Importing the full `IdentityModule` (which declares controllers like `MeController` that depend on
`AuthModule`'s `PermissionsService`) into the worker's `QueueWorkerModule` broke Nest's DI
resolution (confirmed by a manual worker-boot smoke test before this was fixed). **Fixed** by
extracting a new, controller-free `IdentityCoreModule` (`UsersService`+`RoleAssignmentService`
only); `IdentityModule` now imports and re-exports it (the real API app is unaffected), and
`QueueWorkerModule` imports `IdentityCoreModule` directly.

## 2. Migrations and seed data

Four new migrations, in order (building on Milestone 03's three):

| Migration | Adds |
|---|---|
| `20261225034116_platform_administration` | `AcademyStatus`/`AcademyApplicationStatus`/`AcademyDocumentStatus`/`BulkImportJobStatus`/`BulkImportRowStatus` enums; converts `academies.status` from a free-text column to `AcademyStatus` (non-destructive `ALTER COLUMN ... USING (...)` cast, default kept `active` to avoid breaking Milestone 02/03 test fixtures that create an Academy with no explicit status); new tables `academy_applications`, `academy_application_documents`, `academy_application_events`, `bulk_import_jobs`, `bulk_import_rows`; grants `SELECT`/`INSERT`/`UPDATE` on all five to `app_admin` only (no RLS — Platform-Admin-only administrative tables, same pattern as `users`/`audit_logs`). |
| `20261225050000_app_admin_platform_admin_delete_grants` | `app_admin` was missing `DELETE` on those same five tables (found writing this milestone's own test cleanup) — added. |
| `20261225051500_user_roles_unique_indexes_fix` | The `user_roles` duplicate-assignment fix — §1.5. |

No seed changes beyond re-running the existing idempotent `prisma/seed.ts` after the permission/role
catalogue additions (60 permissions seeded, up from 56; 5 Platform/8 Academy/9 Corporate/1
Candidate roles unchanged in count, Super Admin/Platform Admin/Platform Support's permission lists
grown). Second run confirmed idempotent (no diff).

## 3. New dependencies

- `csv-parse@7` (CSV parsing) — `@5`/`@6` rejected after `npm audit` flagged a moderate
  vulnerability in the exact `columns`-option code path this feature needs; `@7` does not have it.
- `@types/multer@1` (devDependency) — fixes a `Express.Multer.File` type error for `FileInterceptor`.

`npm audit` after both: unchanged from the Milestone 02/03 baseline, **43 vulnerabilities** (3 low,
24 moderate, 13 high, 3 critical, all pre-existing dev-dependency findings) — neither addition
introduced a new one.

## 4. Test results

All commands run from `backend/` against the real, live shared infrastructure:

| Command | Result |
|---|---|
| `npm run typecheck` | Clean, 0 errors |
| `npm run lint` | Clean, 0 errors/warnings |
| `npm run format:check` | Clean |
| `npm run build` | Succeeds |
| `npm run test` (unit + integration) | **48 passed, 1 skipped** (Testcontainers — no Docker daemon in this sandbox, same as M02/M03) |
| `npm run test:e2e` | **18 passed** |

New Milestone 04 test files and what each proves (all against the real database — no mocks on
anything DB/RLS-related, consistent with Milestone 03's testing philosophy):

- `test/integration/platform-admin-academies.spec.ts` (6 tests) — registration creates
  `Academy(pending)` + `Application(pending_review)`; activation is rejected before approval;
  self-review is rejected; the full happy path (approve → activate → suspend → reactivate →
  terminate → activate-after-terminate rejected); reject requires a reason and also rejects the
  Academy; `history` merges application events and audit entries.
- `test/integration/platform-admin-users.spec.ts` (4 tests) — `createPendingUser` is idempotent by
  email and auto-grants Candidate; a pending identity becomes `active` on its first real
  `syncFromVerifiedIdentity` link-up; `setStatus` enforces valid transitions only; a suspended user
  is rejected at sync time even with a token that would otherwise verify.
- `test/integration/bulk-import.spec.ts` (4 tests) — rejects a non-CSV file; validates duplicate
  email / invalid email / an academy-scope role row missing its `academyId`; confirm→process (the
  processor invoked directly, not via a live worker — the raw BullMQ wiring is separately proven by
  the pre-existing `test/integration/queue.spec.ts`) creates the user and assigns the role; a second
  confirm+process run against the same email does not duplicate the user or the role — this test is
  what surfaced the §1.5 unique-index gap.
- `test/e2e/platform-admin.e2e-spec.ts` (6 tests) — a Candidate-only user gets 403 on every
  platform-admin endpoint; Super Admin sees real dashboard counts; the full academy lifecycle over
  HTTP (register → approve → activate → suspend → terminate → history), cross-tenant throughout,
  as Super Admin with no prior academy membership — this test is what surfaced the §1.4
  `PermissionGuard`/`@AllowCrossTenant()` bug; a suspended academy blocks its own member's ordinary
  route (403) while the platform-admin route for that same academy stays reachable (200); a
  globally suspended user is rejected on `/me` on its very next request; bulk-import upload produces
  a correct validation summary and confirm enqueues processing.

Milestone 02/03's full pre-existing suite was re-run, unmodified, after every Milestone 04 change
and remains green — no regression.

Manual verification beyond the automated suite: both the full API app and the separate worker
process were booted directly (`NestFactory.create` against `dist/src/app.module`, and `worker.ts`
via `ts-node/register`) and connected cleanly to the live `app_user`/`app_admin` Postgres roles;
this is what caught the worker-process DI break (§1.12) before any test was written against it. No
stray process was left running afterward.

## 5. Known issues / deferred (stated plainly)

1. **`revokeSessions` does not invalidate the user's actual Keycloak SSO session** — no admin
   credentials or a provisioned `vendor-cert` realm exist in this environment, the same gap
   Milestone 03 documented. `setStatus('suspend')` is the real, fully enforced cutoff (§1.7).
2. Four new permission strings (`academy.activate`, `academy.terminate`, `user.bulk_import`,
   `audit.view`) are not in `RBAC_DESIGN.md` §2's literal catalogue — documented, necessary
   additions this brief's scope requires, called out in `permissions.catalogue.ts` at the point of
   addition.
3. Two pre-existing issues, found and fixed during this milestone rather than deferred: the
   `PermissionGuard`/`@AllowCrossTenant()` scope-resolution bug (§1.4) and the `user_roles`
   duplicate-assignment gap (§1.5) — both are genuinely new fixes, not something this milestone's
   own code newly introduced, but they are called out here rather than silently folded in, since
   they touch Milestone 03-approved files.
4. Bulk-import document storage, Academy-application document upload, and any virus/malware
   scanning of an uploaded file are out of scope here — `AcademyApplicationDocument`/the bulk-import
   CSV path store only metadata/the parsed rows, never arbitrary binary content, per
   `DATABASE_DESIGN.md`'s own documented scope for those tables.
5. `npm audit`: unchanged from the Milestone 02/03 baseline (43 vulnerabilities, all pre-existing
   dev-dependency findings) — still deferred to Milestone 15 per the standing decision.
6. Docker daemon unreachable in this sandboxed session (same as M02/M03) — not re-verified; no
   Docker-relevant change was made this milestone.

## 6. Scope compliance confirmation

- No generic "Admin" role was created; Platform Admin was not granted automatic Super-Admin-level
  escalation (its permission list is explicit and enumerable, same pattern as Milestone 03).
- RLS/tenant isolation was not bypassed: the five new administrative tables carry no tenant-scoping
  column of their own and are deliberately not RLS-protected (same documented pattern as
  `users`/`audit_logs`); every tenant-scoped read/write this milestone performs for role assignment
  reuses Milestone 03's existing RLS-bound services unchanged.
- No out-of-scope business feature (Academy portal frontend, Corporate features, Candidate
  dashboard, question banks, exams, certification templates, marketplace, payments, subscriptions,
  AI integration) was implemented; no frontend file was changed.
- The `PlatformGovernanceModule` placeholder was left untouched — see §0.
- Nothing was committed, merged or pushed. The root `.env` was not touched at all this milestone
  (no new connection variables were needed); `.env.example` is unchanged.
- Milestone 05 was not started.

## 7. Final acceptance checklist (brief §20/§21, abbreviated — full detail in §1–6 above)

| Requirement | Status |
|---|---|
| Platform Admin dashboard APIs | Done — §1.6 |
| Global user management (list/search/view/update/activate/deactivate/suspend/reactivate/revoke-sessions) | Done — §1.7 |
| Bulk user creation (CSV upload → validate → confirm → background process → retry → error report) | Done — §1.8 |
| Academy registration and approval workflow (Draft/Submitted/Under Review/Approved/Rejected + Suspended/Terminated) | Done — §1.1/§1.2 |
| Academy activation, suspension, termination with historical-data preservation | Done — §1.1/§1.3 (history merges application events + audit entries; no row is ever deleted on a status change) |
| Platform role/permission management (list/view) | Done — §1.9 |
| Administrative audit logs (query, reusing the existing `audit_logs`) | Done — §1.10 |
| No bypass of RLS/tenant isolation/RBAC mechanisms | Confirmed — §6, and §1.8's bulk-import authorization re-derivation |
| No automatic Super Admin escalation for Platform Admin | Confirmed — §6 |
| Automated test coverage per brief §16 | Done — §4 (20 new tests, all passing, against the real database) |
| Documentation | Done — this report, progress file, `backend/README.md`, index update |
| Strict scope restrictions honored | Confirmed — §6 |
| Branch remains `backend` | Confirmed |

## Recommendation

**Milestone 04 is complete and approved.** It was built on Milestone 03's foundation without
weakening it, and in the process strengthened it twice over (§1.4, §1.5) — both fixes verified by
this milestone's own new tests and confirmed not to regress Milestone 03's existing suite. Per
standing instruction, Milestone 05 is not started until the user explicitly sends that brief.
