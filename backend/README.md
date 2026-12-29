# Vendor Certification Platform API — Backend

NestJS backend for the Vendor Certification Platform: the Milestone 02 foundation (project
structure, bootstrap, infrastructure connectivity, logging, testing, CI), Milestone 03
(authentication, RBAC, and real PostgreSQL tenant isolation), Milestone 04 (Platform
Administration and User Management — dashboard, global user management, bulk CSV user import, the
Academy registration/approval/activation/suspension/termination lifecycle, and read-only platform
role/permission and audit-log query), Milestone 05 (Academy Management and Academy Workspace
Backend — profile, workspace, membership, a read-only academy-scope role catalogue, settings,
onboarding/self-activation, and an academy-scoped audit-log endpoint), Milestone 06
(Certification Authority and Certification Catalog Management — a global Certification Authority
registry, the unified platform/Academy-owned certification catalog, a status lifecycle, a new
Academy Certification Association entity, taxonomy, search, and full audit coverage), and
Milestone 07 (Question Bank and Question Management — platform/Academy-owned question banks,
nine question types behind one extensible validator, immutable append-only question versioning, a
full author/reviewer review-and-publish workflow, deterministic duplicate detection, and
BullMQ-backed CSV bulk import), and Milestone 08 (Examination Management and Examination Blueprint
— always-Academy-owned examinations, a blueprint with sections and manual/rule-based question
allocation, pool resolution deferred to publish time, a pure structural-validation function, a
full author/reviewer review-and-publish workflow independent of the examination's own operational
lifecycle, and database-trigger-enforced immutable, cross-tenant-consistent question-version
pinning), and Milestone 09 (Candidate Management and Examination Delivery — candidate profile
management reusing the existing global `User` identity, academy-candidate relationships reusing
`academy_members`, examination eligibility/enrollment, timed delivery with randomization computed
once per session and persisted, exhaustive per-question-type answer-key redaction, dual
server-authoritative timer enforcement, idempotent session creation/answer save/submission, and
full interruption/recovery without ever creating a second attempt), and Milestone 10 (Examination
Evaluation, Scoring and Results — asynchronous BullMQ-backed auto-evaluation of submitted/timed-out
attempts, objective auto-scoring for all six objective question types, a non-AI subjective-evaluation
rubric/manual-marking foundation, a centralized pure scoring engine, versioned/immutable
database-trigger-enforced result snapshots, a pending_review/approved/released/withheld release
workflow, candidate- and Academy-facing result APIs, and a DB-aggregated reporting foundation), and
Milestone 11 (Subscription and Entitlement Management — a polymorphic subscription/plan/entitlement
engine serving both Academy and Corporate tenants, versioned plan terms with per-feature numeric/
boolean/unlimited entitlements, a centralized `EntitlementsService` with override→plan→default-denial
resolution and atomic, concurrency-proof quota consumption, a payment-gateway-free lifecycle state
machine with BullMQ-backed background transitions, a public plan catalog, full Platform
Administration CRUD, and the first real Academy *and* Corporate self-service read APIs in this
codebase), and Milestone 12 (Commerce, Payments and Financial Management — a unified product
catalog, polymorphic-buyer orders/order-lines with server-authoritative pricing, a
provider-agnostic payment-provider interface with two deliberately non-live implementations
(`manual`/sandbox `mock` — no real gateway exists yet), signature-verified and
unique-constraint-enforced webhook idempotency, fulfillment that calls directly into Milestone 11's
subscription engine and Milestone 09's `Enrollment` model rather than a competing ledger, a minimal
coupon framework, scope-prioritized commission calculation, an append-only ledger as the one
authoritative balance source, academy payout request/approval/payment recording, a non-automatic
refund-and-entitlement-review workflow, JSON-snapshot invoices, and role-scoped financial
reporting), and Milestone 13 (Corporate Management and Employee Training — Corporate workspace
registration/lifecycle, a database-trigger-enforced department hierarchy, employee management that
always reuses the single global `User` identity, BullMQ-backed bulk CSV employee import, a corporate
entitlement-allocation credit pool funded by Milestone 12's own commerce fulfillment with the same
atomic concurrency-proof consumption pattern, minimal training campaigns, employee training assignment
that calls directly into Milestone 09's `EnrollmentsService.enroll`, a read-only training-progress view,
DB-aggregated corporate reporting, and an honest notification-event record), and Milestone 14 (AI
Blueprint Discovery and AI Integration — a brand-new `ai` module built around a provider-agnostic
`AiProvider` abstraction with exactly one, deterministic, offline `SimulatedAiProvider`
implementation and no live LLM call anywhere in this deployment; AI Blueprint Discovery/Analysis
whose only path to "current"/accepted is human review/approval; AI Question Generation that calls
directly into Milestone 07's own `QuestionsService.create`, never a parallel schema; AI-Assisted
Quality Review, findings only; AI-Assisted Subjective Evaluation whose only write path is Milestone
10's own, unmodified `ManualEvaluationService.submitMarks`; the first real `ObjectStorageService`
against S3 configuration that had sat unused since Milestone 02; and AI usage/cost governance
integrated with Milestone 11's entitlement engine), and Milestone 15 (Notifications, Analytics,
External Integrations and Final System Hardening — a centralized `NotificationsModule` every other
module now routes through instead of its own ad-hoc notification code, a new `AnalyticsModule`
(platform/academy/corporate/candidate overview endpoints, which found and fixed a real RLS gap in
corporate visibility into its own employees' exam/enrollment data), a new `IntegrationsModule` for
outbound, HMAC-signed, SSRF-hardened webhook delivery wired into the same real business events
Notifications uses — no new external provider invented — and a hardening pass that fixed a real
production `dist/` build-path bug and the worker-boot DI gap it exposed, added a real Prometheus
`/metrics` endpoint, root-caused and fixed a genuine test-suite reliability issue, and produced the
six `FINAL_*` capstone documents). See `../docs/backend/BACKEND_MILESTONE_PLAN.md` for the
original plan this project has since gone well past, and `../docs/backend/MILESTONE_15_REPORT.md`
(or `../docs/backend/FINAL_BACKEND_COMPLETION_REPORT.md` for the whole project) for what the
latest milestone verified and how.

## Architecture

Modular monolith (`../docs/backend/BACKEND_ARCHITECTURE.md`): one NestJS service, one deployable
API process plus a separate worker process for BullMQ job consumption, organized into module
folders that mirror the audited frontend's feature areas. `src/modules/identity/`,
`src/modules/audit/` (Milestone 03), `src/modules/platform-administration/` (Milestone 04),
`src/modules/academies/` (Milestone 05), `src/modules/platform-governance/` (Milestone 06 — the
*original* plan's M04 scope, taxonomy/certifying authorities/the unified certification catalog,
left untouched by Milestone 04's retasking and filled in here instead; see
`../docs/backend/MILESTONE_06_REPORT.md` §0 — `certification_templates`/AI Discovery, the remaining
third of that original scope, stays deferred), `src/modules/questions/` (Milestone 07 — the
*original* plan's M06 scope, renumbered the same way; see
`../docs/backend/MILESTONE_07_REPORT.md` §0), `src/modules/examinations/` (Milestone 08 — the
*original* plan's M07 scope, renumbered the same way again; see
`../docs/backend/MILESTONE_08_REPORT.md` §0), `src/modules/candidates/` (Milestone 09 —
candidate profile/enrollment/eligibility/delivery; see `../docs/backend/MILESTONE_09_REPORT.md`
§1), `src/modules/evaluation/` (Milestone 10 — no M02 placeholder existed for this scope; see
`../docs/backend/MILESTONE_10_REPORT.md` §0/§3), `src/modules/subscriptions/` (Milestone 11 — an
M02 placeholder already existed and was already wired into `app.module.ts`; see
`../docs/backend/MILESTONE_11_REPORT.md` §0/§3), and `src/modules/commerce/`/`src/modules/finance/`
(Milestone 12 — both M02 placeholders, already wired into `app.module.ts`; see
`../docs/backend/MILESTONE_12_REPORT.md` §0/§3), `src/modules/corporate/` (Milestone 13 — an M02
placeholder already existed and was already wired into `app.module.ts`; see
`../docs/backend/MILESTONE_13_REPORT.md` §0/§3), `src/modules/ai/` (Milestone 14 — a brand-new
module with no M02 placeholder of any kind; see `../docs/backend/MILESTONE_14_REPORT.md` §0),
`src/modules/notifications/` (Milestone 15 Part A — the real notification framework, replacing
Milestone 13's honest placeholder), `src/modules/analytics/` (Milestone 15 Part B — a brand-new
module), and `src/modules/integrations/` (Milestone 15 Part C — a brand-new module; see
`../docs/backend/MILESTONE_15_REPORT.md` §§1–3) are real; the other domain modules under
`src/modules/*` remain structural placeholders.

Every request is authenticated and authorized by a four-layer chain, applied globally
(`src/auth/auth.module.ts`), not per-controller: **AuthGuard** (verifies the Keycloak-issued JWT) →
**TenantGuard** (a path `:academyId`/`:corporateId` must match a real membership, or **404**) →
**PermissionGuard** (`@RequirePermission('x.y')`, resolved for that exact tenant context) →
**PostgreSQL Row-Level Security** (the real, enforced fourth layer — see "Tenant isolation and RLS"
below). `@Public()` is the only way to skip authentication (used by `/health`, `/ready`, Swagger).

## Prerequisites

- Node.js 22+
- A reachable PostgreSQL 16 instance (see "Infrastructure" below)
- A reachable Redis instance
- The repository-root `.env` file, already configured for this project's shared dev
  infrastructure (never commit it — see `.env.example` for the variable list)

## Environment configuration

The app loads environment variables from `backend/.env` first (if present), then falls back to
the repository-root `../.env`. In practice you usually don't need a `backend/.env` at all — the
root `.env` already has everything — unless you want to override something locally (e.g. a
different `PORT`) or you're setting `DOCKER_DATABASE_URL` for Docker execution (see below).

Validation (`src/common/config/env.validation.ts`) fails startup immediately, with a clear error,
if a required variable (`DATABASE_URL`, `REDIS_HOST`, `REDIS_PORT`) is missing or malformed —
on purpose, so a misconfiguration is caught at boot instead of at first use deep in a request.

Milestone 03 adds two more connection strings, both produced by
`npm run db:bootstrap-roles -- --write-env` (see "Tenant isolation and RLS" below) rather than
written by hand:

| Variable | Postgres role | Used by |
|---|---|---|
| `APP_DATABASE_URL` | `app_user` (ordinary, RLS-bound) | `TenantPrismaService` — every tenant-scoped read/write |
| `APP_ADMIN_DATABASE_URL` | `app_admin` (`BYPASSRLS`, narrowly gated) | `AdminPrismaService` — platform-role assignment, audit-log writes, JIT user creation |

`DATABASE_URL` (the pre-existing `vcp_user` superuser connection) continues to be used only for
Prisma migrations — never for application traffic, since a Postgres superuser unconditionally
bypasses Row-Level Security regardless of policy.

## Infrastructure connection details (host/port only — see `.env` for credentials)

| Component | Host | Port |
|---|---|---|
| PostgreSQL | `localhost` | `5432` |
| Redis | `192.168.1.143` | `6379` |
| S3-compatible storage | `192.168.1.143` | `8333` |
| Keycloak | `192.168.1.143` | `8080` |
| SMTP (dev mail catcher) | `192.168.1.143` | `1025` |

PostgreSQL (Prisma) and Redis (`ioredis`/BullMQ, and now also rate limiting — see "Testing" below)
are in active use. Keycloak is now in active use too (Milestone 03 — see "Authentication and
RBAC"). S3 and SMTP are documented here because they're already configured in `.env`, but no code
uses them yet (file storage and notifications are later milestones).

## Direct local execution

```bash
cd backend
npm install
npm run prisma:generate
npm run prisma:migrate:deploy          # applies all migrations (see "Database" below)
npm run db:bootstrap-roles -- --write-env   # one-time: creates app_user/app_admin passwords, writes ../.env
npm run db:seed                        # idempotent: permission catalogue + starter roles
npm run start:dev                      # API, watch mode — http://localhost:3001
```

In a second terminal, run the worker:

```bash
npm run worker:dev
```

## Docker execution

Two containers are built from the same image (`Dockerfile` has `api` and `worker` targets) —
**no PostgreSQL or Redis container is started**; both already run outside Docker (see the table
above), and `docker-compose.yml` connects out to them.

**Networking note:** `localhost` means something different inside a container than on the host.
`REDIS_HOST`/`S3_ENDPOINT`/`SMTP_HOST` already point at the LAN address `192.168.1.143`, so they
work unchanged from inside a container. `DATABASE_URL`, however, points at `localhost:5432` (the
host's own PostgreSQL) — from inside a container that would mean the container itself, not the
host. Before running Docker, add one line to `backend/.env` (untracked):

```
DOCKER_DATABASE_URL=postgresql://<user>:<password>@host.docker.internal:5432/<db>?schema=public
```

(same value as the root `.env`'s `DATABASE_URL`, with `localhost` replaced by
`host.docker.internal`). Then:

```bash
docker compose build
docker compose up
```

`extra_hosts: host.docker.internal:host-gateway` in `docker-compose.yml` makes
`host.docker.internal` resolve on native Linux Docker Engine, where — unlike Docker Desktop on
Windows/macOS — it isn't provided automatically.

## Database (Prisma)

`prisma/schema.prisma` holds the identity/RBAC/tenant-isolation schema: `User`, `Role`,
`Permission`, `RolePermission`, `UserRole`, `UserSession`, `AuditLog`, `AcademyMember`,
`AcademyLegacyIdentity`, `CorporateEmployee`, `CorporateDepartment`, minimal `Academy`/
`CorporateAccount` stand-ins (full business columns arrive via additive migrations in Milestones
05/14), plus Milestone 04's `AcademyApplication`, `AcademyApplicationDocument`,
`AcademyApplicationEvent`, `BulkImportJob`, `BulkImportRow` (administrative tables — `app_admin`
only, no RLS, same pattern as `users`/`audit_logs`). The Milestone 02 throwaway table is dropped.

Several things in the committed migration SQL aren't expressible in Prisma's schema language and
are hand-written directly into the migration files: a scope/tenant `CHECK` constraint and two
triggers enforcing role/tenant consistency (Milestone 03), three partial unique indexes closing
`user_roles`' duplicate-assignment gap for the platform/candidate, academy-scope and
corporate-scope cases respectively (the last two added in Milestone 04 after its own tests
surfaced that the original compound `@@unique` never actually fires for any row this schema
inserts — see `../docs/backend/MILESTONE_04_REPORT.md` §1.5), the `app_user`/`app_admin` role
creation (`NOLOGIN` — no password is ever committed), and every `ENABLE ROW LEVEL SECURITY` /
`CREATE POLICY` statement (see "Tenant isolation and RLS").

```bash
npm run prisma:generate         # regenerate the Prisma Client after a schema change
npm run prisma:migrate:dev      # create + apply a migration in development
npm run prisma:migrate:deploy   # apply pending migrations (CI/production — never `db push`)
npm run prisma:migrate:diff     # render a migration's SQL without touching any database
npm run prisma:studio           # browse the database
npm run db:bootstrap-roles -- --write-env   # rotate app_user/app_admin passwords, write ../.env
npm run db:seed                             # idempotent: permission catalogue + starter roles
npm run db:bootstrap-super-admin -- <email> # grant Super Admin to an already-provisioned identity
```

## Authentication and RBAC

The API is a pure OAuth2/OIDC **resource server** — Keycloak (`KEYCLOAK_URL`/`KEYCLOAK_REALM` in
`.env`) is the sole identity provider; this service never issues a token or stores a password. A
valid Bearer JWT is verified against the realm's JWKS (`src/auth/token-verifier.service.ts`, via
`jose`), then `UsersService.syncFromVerifiedIdentity` just-in-time-provisions (or updates) the
matching local `User` row keyed by the token's `sub` claim — a brand-new identity is auto-granted
the global `Candidate` role immediately.

Five Platform roles (Super Admin, Platform Admin, Template Reviewer, Platform Support, Finance
Administrator), eight Academy roles, nine Corporate roles and one Candidate role are seeded by
`npm run db:seed`, each with a fixed permission set from `src/common/security/roles.catalogue.ts`
(full catalogue: `src/common/security/permissions.catalogue.ts`, `module.action` naming,
deny-by-default). A single global `User` can hold roles in several tenants at once —
`GET /api/v1/me/contexts` lists every one the caller may switch into; selecting one never grants a
permission by itself, since every tenant-scoped endpoint re-validates the path's tenant id against
a real membership row on every request (the Tenant guard — see "Architecture" above).

There is **no default Super Admin / hardcoded password**. The first Super Admin is granted via
`npm run db:bootstrap-super-admin -- <email>`, which requires that person to already have a local
`User` row (i.e. they've signed in through Keycloak / made at least one authenticated API call
once) — a controlled, explicit administrative operation with direct database access, not seed data.

Minimal role-assignment endpoints (assign/revoke/list only — no broader membership workflow):

- `GET/POST /api/v1/platform/users/:userId/roles`, `DELETE .../roles/:userRoleId` — platform scope;
  `RoleAssignmentService` additionally requires the actor to hold Super Admin specifically for any
  write, since Platform Admin may never assign a platform role at all.
- `GET/POST /api/v1/academies/:academyId/members/:userId/roles`, `DELETE .../roles/:userRoleId` —
  academy scope, requires `team.manage` in that exact academy.
- `GET/POST /api/v1/corporate/:corporateId/employees/:userId/roles`, `DELETE .../roles/:userRoleId`
  — corporate scope, requires `corp.emp.manage` in that exact corporate account.
- `POST /api/v1/auth/logout` — a thin, authenticated proxy to Keycloak's end-session endpoint.

**Known gap:** the `vendor-cert` Keycloak realm does not exist yet on the configured server, and no
admin credentials were available to provision it (see `../docs/backend/MILESTONE_03_REPORT.md`
§1.2/§5). Real end-to-end login cannot be exercised until that realm exists; until then, use a
locally generated JWKS for testing — see "Testing" below.

## Platform Administration (Milestone 04)

Every route below is under `/api/v1/platform-admin/*` and requires a platform-scope permission —
Super Admin and Platform Admin hold all of them; Platform Support holds `audit.view` only, plus its
existing `user.view`/`academy.view`. Four new permission strings this milestone adds to
`src/common/security/permissions.catalogue.ts`: `academy.activate`, `academy.terminate`,
`user.bulk_import`, `audit.view`.

- `GET /dashboard/{overview,users,academies,recent-activities}` — cross-tenant counts/recent
  activity (`academy.view` or `audit.view`).
- `GET /users`, `GET /users/:userId`, `PATCH /users/:userId`, `GET /users/:userId/{memberships,
  roles,activity}` — global user search/detail/update/history (`user.view`/`user.update`).
- `POST /users/:userId/{activate,deactivate,suspend,reactivate,revoke-sessions}` — status
  transitions, validated as a state machine and audited (`user.update` + rate-limited via
  `@SensitiveWrite()`). `revoke-sessions` only revokes locally tracked sessions — see the known-gap
  note in `../docs/backend/MILESTONE_04_REPORT.md` §1.7; suspending a user is what's actually
  enforced on their very next request.
- `POST /users/bulk-imports` (multipart `file`, `.csv` only, 5 MB / 5,000-row cap) — upload +
  synchronous validation; `GET /users/bulk-imports`, `GET /users/bulk-imports/:importId`,
  `GET /users/bulk-imports/:importId/errors`; `POST /users/bulk-imports/:importId/confirm` enqueues
  background processing on the new `bulk-user-import` BullMQ queue (consumed only by the worker
  process — see `BulkImportProcessor`); `POST /users/bulk-imports/:importId/retry` re-queues only
  rows still `failed` (`user.bulk_import`). CSV columns (header names case/whitespace-insensitive):
  `email` (required), `firstName`, `lastName`, `academyId`, `corporateId`, `roleId` — a row naming
  `academyId`/`corporateId`+`roleId` is validated against the **actor's own** authorization to
  assign that role in that tenant (never a Platform Admin blanket grant); a row naming the
  Candidate role is rejected (granted automatically).
- **Replaced in User Management Milestone 07:** registering, deciding and `activate` after approval now
  work through `organization-applications`, for both kinds; see
  `docs/ORGANIZATION_APPLICATION_API.md`. The next entry describes the original version.
- `POST /academies` (register — creates `Academy(pending)` + `AcademyApplication(pending_review)`
  in one transaction), `GET /academies`, `GET /academies/pending`, `GET /academies/:academyId`,
  `GET /academies/:academyId/history` (`academy.manage`/`academy.view`/`academy.approve`);
  `POST /academies/:academyId/{mark-under-review,approve,reject,request-information}`
  (`academy.approve` — reviewer self-review is rejected); `POST /academies/:academyId/activate`
  (requires an approved application or a prior `suspended` state — approval alone does not
  activate), `/suspend`, `/terminate` (`academy.activate`/`academy.suspend`/`academy.terminate`).
  The whole controller is `@AllowCrossTenant()`, since Platform Admin must reach any academy
  regardless of its own membership there.
- `GET /roles`, `GET /roles/:roleId`, `GET /permissions` — read-only catalogue view
  (`role.manage`).
- `GET /audit-logs`, `GET /audit-logs/:auditId` — filterable, paginated read over the existing,
  already-append-only `audit_logs` table (`audit.view`); deliberately not a second audit system.

## Academy Management and Academy Workspace (Milestone 05)

Every route below is under `/api/v1/academies/:academyId/*` — an ordinary tenant-member route, not
`@AllowCrossTenant()`, so `TenantGuard` requires an active membership in that exact academy before
any handler runs. New academy-scope permission: `org.view` (general read access to profile/
workspace/settings/staff/roles/audit — the read half of the existing `org.settings` write
permission, mirroring the `team.view`/`team.manage` split).

- `GET /profile`, `GET /profile/completion` (`org.view`); `PATCH /profile` (`org.settings`) —
  business-information fields only; completion is computed on read, never stored.
- `GET /workspace/{summary,status,membership-summary,activities,stats}` (`org.view`) — `stats`
  reports only what is actually implemented; unimplemented features (examinations, candidates,
  certifications) come back as an explicit `{ available: false, reason }`, never a fabricated
  number.
- `GET /members`, `GET /members/:userId`, `GET /members/:userId/history` (`team.view`/`org.view`);
  `POST /members` (add an existing user by `userId`/`email`), `POST /members/invitations` (invite a
  new email — creates a local `pending` identity, reusing `UsersService.createPendingUser`; no real
  Keycloak Admin API call, same documented gap as M03/M04), `PATCH /members/:userId`, `POST
  /members/:userId/{deactivate,reactivate,remove}` (`team.manage`) — membership status is
  independent of the global user's own status; `remove` never deletes the global user and also
  revokes the member's active academy-scope roles; re-adding a previously removed member revives
  the same row, never a duplicate.
- `GET /staff`, `GET /staff/:userId` (`team.view`) — read-only, reuses membership data (no second
  identity model).
- `GET /roles`, `GET /roles/:roleId/permissions` (`org.view`) — the academy-scope role *catalogue*
  only; assigning/revoking/listing a member's actual role assignments is still
  `/members/:userId/roles` from Milestone 03 (`AcademyRolesController`), not duplicated here.
- `GET /settings` (`org.view`), `PATCH /settings` (`org.settings`) — lazily created with column
  defaults on first access; RLS-protected (see below).
- **Removed in User Management Milestone 07** (see `docs/ORGANIZATION_APPLICATION_API.md`):
  `GET /onboarding/{status,missing-fields}` (`org.view`); `PATCH /onboarding`, `POST
  /onboarding/submit`, `POST /onboarding/activate` (`org.settings`) — reuses Milestone 04's
  application/approval workflow and `AcademiesAdminService.setAcademyStatus` for the actual
  activation transition; self-service activation is narrower than that shared method (it refuses a
  `suspended` academy, which `TenantGuard` already blocks anyway — lifting a suspension stays a
  Platform Administration decision).
- `GET /audit-logs` (`org.view`) — date/actor/action/target filters, paginated; reads through
  `TenantContextService.withTenantContext`, so `audit_logs`' own RLS policy is the real enforcement
  that one academy cannot read another's trail, not an application-level filter.

Two pre-existing gaps in already-approved infrastructure were found and fixed while building this
milestone's RBAC requirements — see `../docs/backend/MILESTONE_05_REPORT.md` §3 for both: no
self-escalation guard / Academy-Owner-transfer control in `RoleAssignmentService`, and no bootstrap
path to an approved academy's first Owner (which would otherwise have left it permanently
unreachable by anyone).

## Certification Authority and Certification Catalog Management (Milestone 06)

The unified, `ownerType`-discriminated certification catalog (`DATABASE_DESIGN.md` §2.A): one
`certifications` table for both platform-owned rows (PMP, CCNA, ...) and an Academy's own custom
certification/training offering, never two parallel tables. `certification.manage` (platform scope)
was broadened to also gate platform-owned catalog writes (previously labeled only for the separate,
still-deferred `certification_templates` family); `certification.view`/`.create` (academy scope,
already seeded in Milestone 03) gate the Academy-owned half of this domain.

- `GET /certification-authorities[/:id][/:id/certifications]`, `GET /certifications[/:id]`, `GET
  /certification-categories`, `GET /certification-levels` — **authenticated, no specific
  permission** (the same "no `@RequirePermission` → no-op pass-through" shape as `/me`); any
  signed-in user may browse the public catalog. The public `/certifications` list/detail always
  restricts to `status: active` rows.
- `POST /certification-authorities`, `PATCH /:id`, `POST /:id/{activate,deactivate}`
  (`authority.manage`) — global, platform-only reference data (no RLS, no tenant column).
- `GET/POST /platform-admin/certifications`, `GET/PATCH /:id`, `GET /:id/history`, `POST
  /:id/{activate,deactivate,archive}` (`certification.manage`) — Platform Admin's own management
  surface, draft rows included; writes go through `AdminPrismaService`, never the RLS-bound
  connection. Status lifecycle: `draft → active ⇄ inactive → archived`, `archived` terminal —
  nothing is ever physically deleted.
- `GET /academies/:academyId/certifications[/:certificationId][/history]` (`certification.view`);
  `POST /certifications`, `PATCH /:certificationId`, `POST
  /:certificationId/{activate,deactivate,archive}` (`certification.create`) — an Academy's own
  custom certification, never an official credential; always RLS-scoped to that Academy, via
  `TenantContextService.withTenantContext`.
- `GET /academies/:academyId/certification-associations[/:certificationId][/history]`
  (`certification.view`); `POST .../:certificationId` (associate with an existing platform-owned
  certification), `PATCH .../:certificationId` (update offering metadata), `POST
  .../:certificationId/{deactivate,reactivate}`, `DELETE .../:certificationId` (remove — a real
  delete, distinct from deactivate) (`certification.create`) — a new entity (no "Academy
  certification association" exists in the approved design docs to literally reuse; see
  `../docs/backend/MILESTONE_06_REPORT.md` §1). Associating never grants write access to the
  underlying `Certification`/`CertificationAuthority` row (enforced by a database trigger rejecting
  any association whose target is not platform-owned); audit history for an association is keyed by
  the certification id, not the association row's own id, so it still resolves after a removal.

No pre-existing gap in already-approved infrastructure was found while building this milestone —
see `../docs/backend/MILESTONE_06_REPORT.md` §3.

## Question Bank and Question Management (Milestone 07)

Fills in the `questions` module (`BACKEND_MILESTONE_PLAN.md`'s original "M06" scope, renumbered
the same way Milestone 04/06 were — see `../docs/backend/MILESTONE_07_REPORT.md` §0). Extends the
design docs' Academy-only question model with the same `ownerType`-discriminated pattern Milestone
06 used for `certifications`: one `question_banks`/`questions` pair for both platform-owned and
Academy-owned content.

- `GET/POST /academies/:academyId/question-banks`, `GET/PATCH /:bankId`, `POST
  /:bankId/{activate,deactivate,archive}`, `GET /:bankId/questions` (`qb.view`/`qb.manage`) — an
  Academy's own question banks, RLS-scoped. Identical shape at flat
  `/platform-admin/question-banks` (`question_bank.manage`) for platform-owned banks.
- `GET/POST /academies/:academyId/questions`, `POST /.../check-duplicates`, `GET/PATCH
  /.../:questionId`, `GET /.../:questionId/versions[/:versionId]`, `GET /.../:questionId/reviews`,
  `POST /.../:questionId/{submit-review,approve,reject,request-revision,publish,unpublish,archive}`
  (`question.view`/`.create`/`.update`/`.review`) — nine question types behind one shared content
  validator (`question-content.validator.ts`), each with its own type-specific shape and rules.
  Identical shape at flat `/platform-admin/questions` (`question.manage`) for platform-owned
  questions.
- `POST /academies/:academyId/question-imports` (multipart CSV, `bankId` query param), `GET
  /.../question-imports[/:importId[/errors]]`, `POST /.../:importId/{confirm,retry}`
  (`qb.manage`) — bulk CSV import via BullMQ, mirroring Milestone 04's `BulkImportProcessor`
  shape exactly; Academy-scoped only.

Immutable versioning is enforced at both layers: editing a question whose current version is still
`draft` updates that row in place; editing any other status (including a published question)
always creates a new `QuestionVersion` row, leaving the old one untouched. Two database triggers
back this up independently of the application code — `question_versions_immutability_chk` rejects
any content change to a version once it is `published`/`superseded`/`archived`, and
`question_options_immutability_chk` does the same for that version's options. Neither table has a
`DELETE` grant for any application role at all (append-only by design, the same precedent
`audit_logs` already set). An author can never approve/reject/publish their own submission —
enforced as a data-level check (`actorId !== authorId`), not a separate permission.

No pre-existing gap in already-approved infrastructure was found while building this milestone —
see `../docs/backend/MILESTONE_07_REPORT.md` §3.

## Examination Management and Examination Blueprint (Milestone 08)

Fills in the `examinations` module (`BACKEND_MILESTONE_PLAN.md`'s original "M07" scope, renumbered
the same way Milestone 04/06/07 were — see `../docs/backend/MILESTONE_08_REPORT.md` §0). Unlike
Question/Certification, examinations are always Academy-owned this milestone — no platform path
(`DATABASE_DESIGN.md`'s own "structural guarantee" language for `examinations.academy_id`).
"Blueprint" is the user-facing name for an `ExaminationVersion`; sections, question allocations,
pools, and the evaluation rule are its children.

- `GET/POST /academies/:academyId/examinations`, `GET /.../pending-reviews`, `GET/PATCH
  /.../:examinationId`, `GET /.../:examinationId/{preview,history}`, `POST
  /.../:examinationId/{activate,deactivate,archive,submit-review,approve,reject,request-revision,
  publish,unpublish}` (`examination.view`/`.create`, `exam.manage`, `exam.grade`) — the examination
  itself: metadata, the operational (`draft`/`active`⇄`inactive`/`archived`) lifecycle, and the
  content/review workflow acting on its current blueprint.
- `GET/POST /.../examinations/:examinationId/blueprints`, `GET/PATCH /.../:blueprintId`, `POST
  /.../:blueprintId/{clone,validate}` — blueprint CRUD. `PATCH` only succeeds while the blueprint
  is still editable (not yet `published`/`superseded`/`archived`); `clone` is the explicit way to
  branch a new revision from any existing version, including an already-published one.
- `GET/POST /.../blueprints/:blueprintId/sections`, `PATCH/DELETE /.../:sectionId` — sections
  cannot be removed while they still have question allocations or pools.
- `GET/POST /.../blueprints/:blueprintId/questions`, `POST /.../questions/validate`,
  `PATCH/DELETE /.../questions/:allocationId` — one discriminated endpoint for both manual question
  pins and rule-based draw rules (`selectionMethod: 'manual' | 'rule_based'`); no separate pools
  resource exists. A rule-based pool stores only its rule until the blueprint publishes — at that
  point it is resolved against real eligible questions and recorded append-only, making a published
  blueprint's question set exactly as reproducible as a manually-built one.

Immutable, cross-tenant-consistent question-version pinning is enforced at the database level: one
combined trigger on `examination_questions` rejects any pin whose question-version does not belong
to the pinned question, is not currently `published`, belongs to a different Academy, or targets a
section outside the same blueprint version. A separate immutability-trigger chain (the version plus
four child tables) rejects any content change once a blueprint version reaches
`published`/`superseded`/`archived`. An author can never approve/reject/publish their own
submission — the same data-level check (`actorId !== authorId`) Milestone 07 established.

One pre-existing gap in already-approved infrastructure was found and fixed while building this
milestone: the seeded "Reviewer" academy role could review/grade a submission but had no `.view`
permission at all to read it first — see `../docs/backend/MILESTONE_08_REPORT.md` §3.

## Candidate Management and Examination Delivery (Milestone 09)

Fills in the `candidates` module (see `../docs/backend/MILESTONE_09_REPORT.md` §1). A Candidate is
never a separate account — every existing global `User` already holds the Candidate role since
Milestone 03; this milestone is the first to grant it any real permissions
(`candidate.profile.manage`, `exam.attempt`). "Session" (this module's and the brief's own
vocabulary) and "Attempt" (`ExaminationAttempt`, the Prisma model/table name, matching
`DATABASE_DESIGN.md`) are the same row — a session recovery never creates a second one. Scoring,
evaluation, and results are explicitly Milestone 10's; `entitlements` stays unimplemented behind a
documented `EntitlementService` interface boundary.

- `GET/PATCH /candidates/me`, `GET /candidates/me/{academies,enrollments,attempts}`
  (`candidate.profile.manage`) — profile init/update/view, never touching global identity fields.
- `GET/POST /academies/:academyId/candidates`, `.../:candidateId{,/history}`,
  `POST .../invitations`, `POST .../:candidateId/{approve,deactivate}` (`candidate.manage`, staff-
  facing) plus `POST .../candidates/{join,leave}` (`candidate.profile.manage`, candidate-facing) —
  reuses `academy_members` directly via one new `memberKind` discriminator column, never a parallel
  membership table.
- `GET /examinations/:examinationId/{eligibility,availability}` (`exam.attempt`) — eligibility
  returns structured reasons on denial, never a bare rejection; the entitlement check always passes
  in its documented unrestricted development mode.
- `POST /examinations/:examinationId/enroll`, `GET/POST /enrollments/:enrollmentId{,/cancel}`,
  `GET /candidates/me/enrollments` (`exam.attempt`) — pins the exact published version at enroll
  time; a database-level partial unique index rejects a second active enrollment.
- `POST /examinations/:examinationId/sessions`, `GET /sessions/:sessionId{,/delivery,
  /time-remaining}`, `POST /sessions/:sessionId/{resume,submit,navigation}` (`exam.attempt`) —
  question/option order is randomized once at creation and persisted, never regenerated; a
  database-level partial unique index rejects a second concurrent active session; submission and
  session creation (with an optional idempotency key) are both idempotent — a repeated call returns
  the existing outcome, never a duplicate.
- `GET /sessions/:sessionId/answers`, `PUT/DELETE /.../:questionVersionId` (`exam.attempt`) —
  idempotent upsert-based autosave; every save/clear re-validates the session's authoritative
  deadline first, independent of the background timeout job.

The timer is server-authoritative and enforced twice: every session/answer-mutating method
independently checks the persisted `deadlineAt` before doing anything else, and a BullMQ delayed
job (`examination-timeout` queue) provides a secondary, idempotent path for sessions nobody
interacts with again. Answer-key redaction is per-question-type and exhaustive (strips
`isCorrect`/`matchKey`/`correctAnswer`/`acceptedAnswers`/`rubric`, and replaces `ordering`'s raw DB
order with the session's shuffled presentation order) — a separate, additional guarantee on top of
RLS, never relying on RLS alone to keep answer keys out of a response body. A candidate's own
`examination_attempts`/`candidate_responses` rows are immutable once terminal at the database
level (trigger-enforced), not only by application convention.

Two pre-existing/newly-introduced gaps were found and fixed while building this milestone:
`PermissionsService.scopeOf()` had no code path to ever resolve `RoleScope.candidate` (fixed with a
new `@CandidateScope()` decorator); and the new candidate-content RLS policy on `questions`
initially caused `42P17: infinite recursion detected in policy` against `question_versions`'s own
pre-existing staff policy (fixed by rejoining through `examination_questions` instead) — see
`../docs/backend/MILESTONE_09_REPORT.md` §1.6/§3.

## Examination Evaluation, Scoring and Results (Milestone 10)

Fills in a new `evaluation` module (no M02 placeholder existed for this scope — see
`../docs/backend/MILESTONE_10_REPORT.md` §0/§3). Evaluation runs asynchronously via BullMQ,
API-process/worker-process split exactly like every prior background job in this codebase:
`EvaluationTriggerService` (API process) enqueues; `EvaluationEngineService`/`EvaluationProcessor`
(worker process only) do the actual scoring, idempotently.

- `GET /candidates/me/results`, `GET /sessions/:sessionId/result{,/summary,/sections,/questions,
  /history}` (`exam.attempt`) — candidate-facing, own-attempt-only, never exposes a result before
  its `releaseStatus` reaches `released`.
- `GET /academies/:academyId/results{,/:resultId}`, `GET .../attempts/:attemptId/result-history`,
  `GET .../evaluations/pending` (`result.view`/`result.evaluate`) — Academy-scoped search/filter,
  full detail including criterion marks, and the manual-evaluation queue.
- `POST /academies/:academyId/results/:resultId/{approve,release,withhold}` (`result.release` —
  Owner/Administrator only, never the Reviewer role), `POST .../attempts/:attemptId/re-evaluate`
  (`result.evaluate`) — the release state machine and re-evaluation initiation; a re-evaluation
  always supersedes the current result forward, never mutates history.
- `GET/POST /academies/:academyId/question-versions/:questionVersionId/criteria`,
  `PATCH/DELETE .../criteria/:criterionId`, `POST .../result-questions/:resultQuestionId/marks`
  (`result.evaluate`) — the non-AI subjective-evaluation rubric and marks-entry/finalize workflow;
  submitting the last pending criterion mark for a question automatically recomputes and finalizes
  the parent result.
- `GET /academies/:academyId/examinations/:examinationId/reports/{performance,attempts,sections,
  questions}`, `GET .../evaluations/status` (`reports.view`) — a DB-aggregated reporting foundation
  (`groupBy`/`aggregate`, never loading full row sets into memory), not a dashboard.

Objective scoring (all six auto-scored types) and the section/domain/overall aggregation are pure,
DB-free functions (`src/modules/evaluation/scoring/`), pinned to the exact published version's own
`allowPartialCredit`/`negativeMarkingEnabled`/`negativeMarkingFraction` configuration — never the
current, possibly-mutated settings. Subjective types (`short_answer`/`scenario`/`case_study`) are
never auto-scored; AI-assisted evaluation is explicitly out of scope for this milestone. Every
`ExaminationResult`/`ResultQuestion`/`ResultSection`/`CriterionMark` is database-trigger-enforced
immutable once finalized, the same defense-in-depth pattern every prior milestone's own
content-locking triggers already use — never relying on application code alone.

One pre-existing Milestone 09 gap and one same-milestone bug were found and fixed while building
this: M09's `check_candidate_response_writable` trigger blocked the `markedScore` column M09 itself
reserved for this milestone; and this milestone's own second migration granted `app_user` an
`UPDATE` privilege on `result_sections` without the matching RLS policy to let it find any rows —
caught by this milestone's own integration test suite before anything else depended on it, fixed by
a third migration. See `../docs/backend/MILESTONE_10_REPORT.md` §1.8/§2.

## Subscription and Entitlement Management (Milestone 11)

Fills in the `subscriptions` module — an M02 placeholder already existed for this scope and was
already wired into `app.module.ts` (see `../docs/backend/MILESTONE_11_REPORT.md` §0/§3). A
polymorphic (`subscriberType`/`subscriberId`) engine serving both Academy and Corporate tenants,
richer than `DATABASE_DESIGN.md` §8's own four-table sketch (nine tables, see the report §1.2),
centered on one service every feature/quota check goes through:

- `EntitlementsService` (`src/modules/subscriptions/entitlements.service.ts`) — resolution
  precedence is active subscriber-specific override → the active subscription's plan entitlement
  (`trialing`/`active`/`past_due` all still grant access — `past_due` is the grace period) → default
  denial. `consumeQuota` is a single atomic `INSERT ... ON CONFLICT ... DO UPDATE ... WHERE ...
  RETURNING` statement — proven genuinely race-proof against 10 simultaneous callers racing for one
  remaining unit (exactly one succeeds), not merely "looks safe." An optional `idempotencyKey` makes
  a retried call a safe no-op instead of double-consuming. A denial throws
  `EntitlementDeniedException` with a structured body (`featureKey`/`reason`/`limit`/`usage`/
  `upgradeOrAdminActionRequired`), never a bare message.
- `GET /subscription-plans{,/:planId}` — public (authenticated, no specific permission — the same
  catalog-browse convention `certifications.controller.ts`/`taxonomy.controller.ts` already use),
  active plans only.
- `GET/POST /platform-admin/subscription-plans{,/:planId,/:planId/activate,/:planId/deactivate,
  /:planId/versions}`, `PATCH .../versions/:versionId/retire` (`plan.manage`) — full plan/version
  administration, including draft/retired versions never shown on the public catalog.
- `GET/POST /platform-admin/subscriptions{,/:subscriptionId,/:subscriptionId/entitlements}`,
  `POST .../{activate,convert-trial,renew,extend,change-plan,suspend,resume,cancel}` (`plan.manage`)
  — the full lifecycle state machine (`SubscriptionsAdminService`), administrative/payment-gateway-
  free by design (brief §17: no payment integration exists yet, so `renew()`/trial-conversion are
  always an explicit admin action, never an automatic effect of reaching a due date).
- `GET/POST /platform-admin/entitlement-overrides{,/:overrideId/revoke}` (`plan.manage`) — per-
  subscriber temporary grants, taking precedence over the plan's own entitlement while active.
- `GET /academies/:academyId/subscription{,/entitlements,/history,/periods}` (`subscription.view`)
  and `GET /corporate/:corporateId/subscription{,/entitlements,/history,/periods}`
  (`corp.subscription.view`) — read-only Academy/Corporate self-service, through real RLS
  (`TenantContextService`), not application-layer filtering; the Corporate surface is the first real
  corporate-facing API in this codebase. Both permissions are new (`RoleScope.academy`/
  `RoleScope.corporate`, Owner/Administrator-only) — a deliberate, documented deviation from
  `API_SPECIFICATION.md` §17's own older, not-actually-implementable sketch (a platform-scope
  permission that no academy-scope role could ever hold); see the report §1.7.

A new `subscription-lifecycle` BullMQ queue drives three idempotent background transitions (trial
expiry, renewal-due→past_due, grace-period-end→suspended) — API-process/worker-process split exactly
like every prior background job in this codebase: `SubscriptionLifecycleTriggerService` (API process)
schedules; `SubscriptionLifecycleProcessor` (worker process only) applies the transition, re-checking
current state first so a late or duplicate job is always a safe no-op.

Two concrete feature keys have a real second application-code caller wired in this milestone:
`exam_attempts` (`src/modules/candidates/entitlement.service.ts` → `ExaminationSessionsService`,
proven end to end — a candidate's exam enrollment is genuinely refused once an Academy's quota is
exhausted) and `academy_staff_accounts` (`src/modules/academies/membership.service.ts`'s
`add`/`invite`/`remove`). Both deliberately **fail open** for a subscriber with no subscription
record at all — there is still no self-service checkout (deferred to the user's own future
"Milestone 12"), so an unprovisioned Academy is treated as `unrestricted_dev_access`, never denied,
until it actually has a subscription row.

Two real bugs were found and fixed while building this milestone's own test suites, before the final
verification run: `SubscriptionsAdminService.suspend()` had no terminal-state guard (it could
incorrectly revive an already-cancelled/expired subscription); and every BullMQ `jobId` in
`subscription-lifecycle-trigger.service.ts` originally used a colon separator, which BullMQ rejects
outright (`Custom Id cannot contain :`). See `../docs/backend/MILESTONE_11_REPORT.md` §1.5/§1.6.

## Commerce, Payments and Financial Management (Milestone 12)

Fills in the `commerce` and `finance` modules — both M02 placeholders, already wired into
`app.module.ts` (see `../docs/backend/MILESTONE_12_REPORT.md` §0/§3). No real payment gateway is
configured anywhere in this project; a provider-agnostic `PaymentProvider` interface
(`src/modules/commerce/payment-provider.interface.ts`) ships with two deliberately non-live
implementations instead — `manual` (admin-recorded/off-platform, or free-subscription
auto-success) and `mock` (an HMAC-signed, in-process sandbox) — never claimed as a live
integration.

- `GET /commerce/products{,/:productId}` — public catalog (authenticated, no specific permission).
  `GET/POST /platform-admin/products{,/:productId}`, `POST .../{activate,deactivate,archive}`
  (`financial.manage`) and the identical shape at `academies/:academyId/products`
  (`mkt.view`/`mkt.manage`) — product administration, either seller type.
- `POST /candidates/me/orders` (checkout), `GET /candidates/me/orders`, `GET/POST
  /orders/:orderId{,/cancel,/pay}` (`@CandidateScope()`, `candidate.purchase.manage`); the identical
  shape at `corporate/:corporateId/orders` (`corp.buy`/`corp.fin.view`); `GET
  /platform-admin/orders{,/:orderId}` (`financial.view`) — `OrdersService.createOrder` resolves
  every line's price itself (a `subscription_plan` line reads live from Milestone 11's own current
  `SubscriptionPlanVersion`, never a client-supplied amount), computes totals server-side, and
  atomically redeems a coupon (the same `UPDATE ... WHERE usage_count < usage_limit RETURNING`
  pattern Milestone 11's quota consumption already proved race-proof).
- `POST /platform-admin/payments/:id/{confirm-manual,mark-failed}` (`financial.manage`); `POST
  /commerce/webhooks/:provider` (`@Public()` — the one unauthenticated route in this milestone,
  trust established entirely by `WebhooksService.process` verifying the provider's signature before
  anything else is parsed out of the payload). A verified event's insert into `webhook_events`
  relies on a real database unique index on `(provider, provider_event_id)` as the actual idempotency
  boundary — a duplicate delivery is caught by a `P2002` and ignored, never reprocessed;
  `PaymentsService.confirmPayment` is independently idempotent as a second layer, so an
  out-of-order "failed" event can never flip an already-successful payment back.
- `OrderFulfillmentService.fulfillOrder` (run via the new `commerce` BullMQ queue, never inline in
  the webhook/payment request itself) calls directly into Milestone 11's own
  `SubscriptionsAdminService`/`EntitlementsService` for a `subscription_plan` line, and Milestone
  09's `EnrollmentsService.enroll()` (extended with a new `source: 'purchase'` value) for an
  `examination_package`/`exam_attempt_credit` line — never a duplicated lifecycle or a competing
  entitlement ledger. A purchased enrollment still passes through the Academy's own subscription
  quota check; a purchase grants the candidate's own access right, never a quota bypass.
- `GET/POST /platform-admin/commission-rules` (`financial.manage`) — scope-prioritized
  (academy > industry > global) commission rate rules; `CommissionService.calculateForLine` runs
  once, right after a line's own fulfillment succeeds, freezing the resolved rate into a
  `basisSnapshot` so a later policy change never retroactively alters a historical commission. A
  `tiered` basis with no approved schema is recorded unresolved, never guessed.
- `LedgerService` (`post`/`reverse`/`getAcademyBalance`) is the single authoritative, append-only
  balance source — a refund posts a `commission_reversal`-type entry rather than editing the
  original row. `GET /academies/:academyId/payouts{,/balance}`, `POST /payouts` (`fin.view`/
  `fin.manage`); `GET/POST /platform-admin/payouts`, `POST .../{approve,reject,mark-paid,
  mark-failed}` (`financial.view`/`financial.manage`) — `PayoutsService.getAvailableBalance`
  subtracts every not-yet-paid payout's own requested amount from the raw ledger balance, so two
  concurrent payout requests for the same academy can never both draw on the same funds. No real
  money transfer is ever made — payout "payment" is an administrator's record of an already-
  authorized, already-executed external action.
- `GET/POST /platform-admin/refunds`, `POST .../{approve,entitlement-action}`
  (`financial.view`/`financial.manage`) — `RefundsService.request` validates against the original
  `PaymentTransaction`'s real refundable balance before creating a row; `.complete()` posts the
  ledger reversal and recomputes the parent order's financial status. What (if anything) happens to
  a related subscription/enrollment on refund is **never automatic** — always a separate, explicit,
  authorized `recordEntitlementAction` call.
- `GET /candidates/me/invoices{,/:invoiceId}`, the identical shape at `corporate/:corporateId/invoices`
  (`corp.fin.view`) and `platform-admin/invoices` (`financial.view`) — `InvoicesService` produces an
  immutable JSON-snapshot record (no PDF generation library exists in this codebase yet, so none was
  added — a documented, conditional-per-brief deferral, not an oversight).
- `GET /platform-admin/financial-reports/*` (`financial.view`), `GET
  /academies/:academyId/financial-reports/*` (`fin.view`), `GET
  /corporate/:corporateId/financial-reports/*` (`corp.fin.view`) — DB-aggregated summary/history
  reports, role-scoped the same way Milestone 10's reporting foundation already is.

Almost the entire permission surface this milestone needed (`mkt.*`/`fin.*`/`financial.*`/
`corp.fin.*`/`corp.buy`) was already seeded in Milestone 03, anticipating exactly this milestone —
exactly one genuinely new permission was added, `candidate.purchase.manage` (`RoleScope.candidate`).

One real module-import cycle was found and fixed while wiring this milestone, caught only by
actually booting the compiled app against live infrastructure (not by `tsc`/lint/build):
`FinanceModule`'s `RefundsService` needs `CommerceModule`'s `PaymentProviderRegistry`, while
`CommerceModule` needs `FinanceModule`'s `CommissionService`/`InvoicesService`. Fixed by extracting
`PaymentProviderRegistry` and both payment providers into a new, dependency-free leaf module,
`PaymentProvidersModule`, imported by both. See `../docs/backend/MILESTONE_12_REPORT.md` §1.4/§3.

## Corporate Management and Employee Training (Milestone 13)

Fills in the `corporate` module — an M02 placeholder already existed and was already wired into
`app.module.ts` (see `../docs/backend/MILESTONE_13_REPORT.md` §0/§3). `CorporateEmployee` is always a
join row onto the single global `User` identity — `CorporateEmployeesService`/`EmployeeImportProcessor`
resolve an existing user by email before ever creating a new one, never a duplicate account.

- `GET/POST /platform-admin/corporate{,/:corporateId}`, `POST .../{approve,activate,suspend,
  reactivate,terminate}` (`corporate.*`, six new platform-scope permissions — no equivalent existed
  before this milestone) — Corporate workspace registration/lifecycle, mirroring Academy's own
  platform-admin lifecycle pattern exactly.
- `GET/PATCH /corporate/:corporateId/{profile,settings}` — tenant self-service.
  `GET/POST/PATCH/DELETE /corporate/:corporateId/departments{,/:departmentId}` — department CRUD; a
  PL/pgSQL trigger (`check_corporate_department_hierarchy`) rejects both a circular hierarchy and a
  cross-corporate parent, database-enforced, not merely checked in application code.
- `GET/POST/PATCH /corporate/:corporateId/employees{,/:employeeId}`, `POST .../invite`, `PATCH
  .../:employeeId/department`, `POST .../:employeeId/{activate,suspend,terminate}` —
  `CorporateEmployeesService` mirrors `MembershipService` (Milestone 05) 1:1, including a
  quota-wrapped add/invite (reusing Milestone 11's `EntitlementsService`) and re-adding a previously
  terminated employee without creating a duplicate row.
- `POST /corporate/:corporateId/employee-imports` (CSV upload, `FileInterceptor`, mirrors Milestone
  07's `QuestionImportController`), `.../confirm`, `.../retry`, `GET .../{,:importId,/errors}` —
  upload validates synchronously (email format, department-code resolution, in-file duplicate-email
  detection); nothing is queued until an explicit confirm; a new `corporate-bulk-import` BullMQ queue
  (registered in both `queue.module.ts` and `queue-worker.module.ts`) carries the actual per-row
  processing, which only ever calls `CorporateEmployeesService.add`/`.invite` — never a re-implemented
  identity-resolution path.
- `GET /corporate/:corporateId/entitlement-allocations{,/:allocationId,/:allocationId/history}`,
  `POST .../:allocationId/revoke` — `CorporateEntitlementAllocationService` is funded by
  `OrderFulfillmentService` (Milestone 12): a `corporate`-type buyer purchasing an
  `examination_package`/`exam_attempt_credit` product credits an allocation pool instead of enrolling
  anyone directly. Consuming a credit reuses the exact atomic `UPDATE ... WHERE ... RETURNING`
  concurrency pattern Milestone 12's coupon redemption already proved race-proof — proven again
  directly here under a real 10-simultaneous-caller race against a 5-credit pool.
- `GET/POST/PATCH /corporate/:corporateId/campaigns{,/:campaignId}`, `.../departments`,
  `.../employees`, `.../employees/:employeeId` (DELETE), `POST .../:campaignId/cancel` — intentionally
  minimal training-campaign targeting/tracking, explicitly not a full LMS.
- `POST /corporate/:corporateId/assignments`, `GET .../{,:assignmentId}`, `POST
  .../:assignmentId/cancel`, `GET .../employees/:employeeId/progress` —
  `EmployeeAssignmentsService.assign` validates employee/allocation/campaign all belong to the same
  corporate, then calls Milestone 09's own `EnrollmentsService.enroll(userId, examinationId,
  'purchase')` directly (the same `'purchase'` source value Milestone 12 introduced) — the Academy's
  own subscription-quota eligibility check still applies regardless of the corporate path.
  `CorporateTrainingProgressService` is a read-only view over that same real enrollment/attempt/result
  data, via a documented two-step read that narrowly crosses the Academy/Corporate RLS boundary —
  never a duplicated copy of M09/M10's data.
- `GET /corporate/:corporateId/reports/{overview,departments,campaigns}` — DB-aggregated via Prisma
  `groupBy`/`count`, the same pattern Milestone 12's `FinancialReportsService` established.
- `GET /me/notifications` — `NotificationEventsService.record` writes an honest
  `status: 'unavailable'` row always; `NotificationsModule` remains the unimplemented Milestone 02
  placeholder it has always been, truthfully reflected rather than faked.

One real authorization gap was found and fixed while extending `TenantGuard` for this milestone:
it already resolved and checked `Academy.status` for suspension/termination, but had no equivalent
check for `CorporateAccount.status` — a suspended/terminated corporate tenant could still make
authenticated requests. Fixed proactively; see `../docs/backend/MILESTONE_13_REPORT.md` §1.10.

## AI Blueprint Discovery and AI Integration (Milestone 14)

Fills in a brand-new `ai` module — no M02 placeholder of any kind existed for this scope (see
`../docs/backend/MILESTONE_14_REPORT.md` §0). No live AI provider is configured anywhere in this
deployment, and none is claimed; every "AI" output here comes from exactly one concrete,
deterministic, offline `AiProvider` implementation, `SimulatedAiProvider`, per the project's own
Milestone 01 Decision 5. Business modules never import an SDK directly — every call goes through
`AiProviderRegistry.resolve(taskType)`.

- `GET/POST /platform-admin/ai/prompt-templates{,/:templateId}`, `.../versions`,
  `.../versions/:versionId/activate` (`ai.prompt_template.manage`) — centralized, versioned prompt
  management; a partial unique index enforces at most one `isCurrent` version per template.
- `GET/POST /academies/:academyId/ai/blueprint-discovery{,/:requestId}` + the platform-admin
  counterpart for platform-owned certifications (`ai.use`/`ai.review`), `.../sources` (upload to the
  real S3 endpoint via a new `ObjectStorageService`), `.../start`, `.../regenerate`,
  `.../submit-for-review`, `.../review`, `.../archive` — a `BlueprintDraftVersion` only ever becomes
  "current" through an explicit human `review` approval; a DB trigger makes an approved version
  immutable except the one allowed `approved → archived` transition.
- `GET/POST /academies/:academyId/ai/blueprint-analysis{,/:runId}`, `.../findings/decide`
  (`ai.use`/`ai.review`) — domain/objective/completeness/contradiction findings only; never mutates
  the blueprint itself.
- `GET/POST /academies/:academyId/ai/question-generation{,/:requestId}`, `.../generated-content`
  (`ai.use`) — `QuestionGenerationProcessor` calls the **existing, unmodified**
  `QuestionsService.create()` (Milestone 07) for every generated question; generated questions land
  in the ordinary `draft` state and go through the same human review/publish workflow as any
  human-authored question. Every option's AI-provided `rationale` is preserved only in the new
  `AiGeneratedContent.rawOutput` provenance column — stripped before it ever reaches
  `QuestionVersion.content`/`QuestionOption` rows.
- `GET/POST /academies/:academyId/ai/quality-review{,/:reviewId}`, `.../findings/decide`
  (`ai.use`/`ai.review`) — findings only; never auto-approves/publishes a question.
- `GET/POST /academies/:academyId/ai/evaluation-suggestions{,/:suggestionId}`, `.../decide`
  (`ai.use`) — the one place an AI suggestion can become a real mark, and it does so by calling the
  **existing, unmodified** `ManualEvaluationService.submitMarks()` (Milestone 10): `accept` commits
  the AI's own suggested marks, `modify` commits the caller's own edited marks, `reject` commits
  nothing. No code path here ever writes to `CriterionMark`/`ExaminationResult` directly.
- `GET /platform-admin/ai/usage/{provider-status,summary,by-provider-model,failed-jobs,records}`
  (`ai.usage.view`) — provider-status never exposes a credential (there is none); usage/cost figures
  integrate with Milestone 11's `EntitlementsService` (4 new academy-scope feature keys:
  `ai_blueprint_discovery`/`ai_question_generation`/`ai_quality_review`/`ai_evaluation_assist`) and
  are never fabricated — the simulated provider's token counts are always `null`, duration only.

Two real bugs were caught and fixed before touching live data: the first draft of
`SimulatedAiProvider`'s question generator merged the `scenario` and `case_study` code paths, which
would have produced a `case_study` payload the real `question-content.validator.ts` rejects (fixed
by giving `case_study` its own `subQuestions`-only branch); and `GeneratedQuestionOption.rationale`
would have leaked into `QuestionVersion.content` JSONB had the processor passed the raw provider
output straight to `QuestionsService.create()` (fixed by stripping it in a dedicated
`toCreateQuestionDto()` step). `test/unit/simulated-ai-provider.spec.ts` runs every one of the 9
`QuestionType` values' generated output through the real `validateQuestionContent()` as a permanent
regression guard. See `../docs/backend/MILESTONE_14_REPORT.md` §1 for the full design-decision
record.

## Tenant isolation and RLS

The pre-existing `DATABASE_URL` connects as `vcp_user`, a PostgreSQL **superuser** — and a
superuser unconditionally bypasses Row-Level Security no matter what policies exist. RLS is
therefore enforced through two new, additive Postgres roles instead (created by the identity
migration, `NOLOGIN` until bootstrapped — see "Environment configuration" above):

- **`app_user`** (`src/prisma/tenant-prisma.service.ts`) — ordinary, RLS-bound. Every tenant-scoped
  read/write in application code goes through this connection.
- **`app_admin`** (`src/prisma/admin-prisma.service.ts`) — `BYPASSRLS`, but only granted the
  specific privileged writes it actually performs (platform-scope role assignment, audit-log
  inserts, JIT user creation) — never injected into ordinary tenant-scoped service code.

Tenant context is set via `TenantContextService.withTenantContext`
(`src/prisma/tenant-context.service.ts`): `SELECT set_config('app.current_user_id'/
'app.current_academy_id'/'app.current_corporate_id', $1, true)` as the first statements inside a
real `prisma.$transaction` — the `true` is `SET LOCAL` semantics, which Postgres guarantees reverts
at `COMMIT`/`ROLLBACK`, so it cannot leak across a pooled connection being reused by a different
request. **Never call a session-level `SET app.current_*`** (without `LOCAL`) anywhere.

RLS is enabled *and forced* (so not even the table owner can bypass it) on `user_roles`,
`academy_members`, `academy_settings` (Milestone 05), `academy_legacy_identities`,
`corporate_employees`, `corporate_departments`, `roles`, `audit_logs`, `certifications` (Milestone
06 — both ownership halves in one table; the policy's `owner_type = 'platform'` branch is
unconditional, so platform rows are visible regardless of tenant context, while an `owner_type =
'academy'` row is scoped like any other tenant table), `academy_certification_associations`
(Milestone 06), `question_banks`/`questions` (Milestone 07 — the same direct-column,
`owner_type`-aware shape as `certifications`), and `question_versions`/`question_options`/
`question_reviews`/`question_import_rows` (Milestone 07 — parent-derived, subquery-based policies,
since none of these four tables carries its own tenant column; see
`../docs/backend/MILESTONE_07_REPORT.md` §1.5), `examinations` (Milestone 08 — direct-column,
always-Academy-owned, no `owner_type = 'platform'` branch at all this milestone), and
`examination_versions`/`examination_sections`/`examination_questions`/`examination_question_pools`/
`examination_question_pool_pins`/`examination_evaluation_rules`/`examination_reviews` (Milestone
08 — parent-derived, subquery-based policies, 1-to-3 hops deep depending on the table; see
`../docs/backend/MILESTONE_08_REPORT.md` §2), and `candidate_profiles`/`enrollments`/
`examination_attempts`/`candidate_responses` (Milestone 09 — self-match policies: a candidate sees
only their own row, staff see their academy's via the existing `current_academy_id` match; plus
six *additive* candidate-visibility `SELECT` policies stacked on top of the Milestone 06/07/08
staff policies for `examinations`/`examination_versions`/`examination_sections`/
`examination_questions`/`questions`/`question_versions`/`question_options` — a catalogue tier
(any active/published exam's own metadata) and a content tier (visible only once reachable from
the candidate's own attempt); see `../docs/backend/MILESTONE_09_REPORT.md` §1.6/§2), and
`subscriptions`/`subscriber_entitlement_overrides`/`usage_counters`/`usage_events` (Milestone 11 —
direct `subscriber_type`/`subscriber_id` match, covering both Academy and Corporate subscriber types)
and `subscription_history`/`subscription_periods` (Milestone 11 — joined-through-subscription
policies; see `../docs/backend/MILESTONE_11_REPORT.md` §2), and (Milestone 12 — see
`../docs/backend/MILESTONE_12_REPORT.md` §1.11/§2) `products` (owner-scoped for `app_user`; the
"browse every active product" public-catalog effect is implemented at the service layer through the
admin/bypass connection, never through a globally-permissive RLS policy — not an RLS gap),
`orders` (buyer-only visible), `order_lines` (visible to the buyer **or** to that one line's own
seller academy — never the whole order to a seller who sold only one line within a multi-seller
order, the genuinely new RLS shape this milestone introduces), and `commissions`/`ledger_entries`/
`payouts`/`refunds`/`invoices`/`payment_transactions`/`payment_allocations` (direct
`academy_id`/buyer match, mirroring the existing patterns). `coupons`/`commission_rules`/
`webhook_events`/`reconciliation_records` (Milestone 12) carry **no RLS and no `app_user` grant at
all** — admin-only, reachable only through the already permission-gated service layer, the same
pattern `academy_applications` established in Milestone 04. `audit_logs`,
`question_versions` and `question_reviews` additionally have no `DELETE` grant for any role,
including `app_admin` — true database-level append-only (`question_reviews` also has no `UPDATE`
grant). `examination_versions` has no `DELETE` grant either (append-only, matching
`question_versions`); `examination_question_pool_pins` and `examination_reviews` have neither
`UPDATE` nor `DELETE` (matching `question_reviews` exactly); `enrollments`/`examination_attempts`
have no `DELETE` grant either (status-flip, append-only style), and `candidate_profiles` has no
`DELETE` grant for `app_user` (deactivation is a status flip, never a row delete).
`subscription_history`/`subscription_periods`/`usage_events` (Milestone 11) give `app_admin`
**INSERT-only** grants — genuinely append-only at the database-role level, not just by convention;
any fixture cleanup against these tables must use the schema-owning superuser connection, never
`AdminPrismaService`, exactly like Milestone 10's own append-only tables already require.
`academy_applications`
(Milestone 04) has **no** RLS and **no** `app_user` grant at all — it is reachable only through the
already permission-gated `AdminPrismaService`, which explicitly filters by the request's own
`academyId` itself instead. `certification_authorities`, `industries`, `categories` and
`certification_levels` (Milestone 06) are global reference data with no tenant-scoping column at
all, the same shape as `academies` itself — no RLS, a plain read grant for `app_user`.
`subscription_plans`/`subscription_plan_versions`/`plan_feature_entitlements` (Milestone 11) are
likewise global reference data with no RLS at all — a subscriber's own entitlement resolution reads
through `AdminPrismaService`, while the public catalog is a plain read grant for `app_user`.

Milestone 13 (see `../docs/backend/MILESTONE_13_REPORT.md` §1.4/§1.11/§6) extends `corporate_employees`/
`corporate_departments`' existing RLS and adds: `corporate_settings`/`corporate_campaigns`/
`corporate_entitlement_allocations` (direct `corporate_id` match, the same shape as every other
single-owner tenant table); `campaign_employees`/`employee_training_assignments` — a **second**
genuinely novel RLS shape this project has built, visible to **either** the owning corporate tenant's
context **or** the specific employee the row is about, since an employee legitimately needs to see
their own assigned training without holding any corporate-tenant context at all; `notification_events`
— visible **only** to its addressed recipient, not even to the corporate tenant context that triggered
it. `corporate_entitlement_consumptions` carries RLS but **no `app_user` INSERT/UPDATE grant at all** —
an append-only audit trail reachable only through `CorporateEntitlementAllocationService`'s own
admin-connection writes, the same "admin-only table, reachable only through the permission-gated
service" pattern `academy_applications`/`coupons` already established. A PL/pgSQL trigger
(`check_corporate_department_hierarchy`) walks the parent chain (depth-capped at 100) to reject a
circular department hierarchy or a cross-corporate parent; `check_training_assignment_consistency`
rejects a training assignment whose allocation/campaign/employee belongs to a different corporate
account; a `CHECK` constraint makes `consumed_quantity + revoked_quantity > total_quantity` physically
unwritable regardless of code path — all proven directly against the real database in
`test/integration/corporate-management-tenant-isolation.spec.ts`, not merely asserted in application
code.

Milestone 14 (see `../docs/backend/MILESTONE_14_REPORT.md` §2/§5) adds real, forced RLS on all 10
new tenant-relevant tables: `ai_generation_jobs`/`ai_usage_records` (direct-column, shared ledger
every AI feature writes through), `blueprint_discovery_requests`/`blueprint_source_documents`/
`blueprint_draft_versions`/`blueprint_analysis_runs`/`question_generation_requests`/
`ai_generated_content`/`ai_quality_reviews`/`ai_evaluation_suggestions` (direct-column where a table
carries its own `academy_id`, parent-derived `EXISTS`-join policies for the child tables). Six
hand-written trigger functions enforce draft-version immutability (an `approved` row is immutable
except `approved → archived`) and cross-reference consistency (a request/run/content row's
`academy_id` must agree with its parent certification/question/result-question's own ownership;
an evaluation suggestion's `question_version_id` must match the exact pinned version of its
`result_question`, never a mutable "current" version) — all proven live against the real database,
not merely applied without error. `ai_usage_records`, `ai_generated_content` and
`blueprint_source_documents` carry no `DELETE` grant for either role (true append-only); fixture
cleanup for these in the integration tests uses the schema-owner connection, the same pattern
`question_versions` already established in Milestone 07.

## Redis / BullMQ

`QueueModule` (API process) registers the shared Redis connection and every queue: the
demonstration queue (`demo`), Milestone 04's `bulk-user-import` queue, Milestone 07's
`question-import` queue, Milestone 09's `examination-timeout` queue, Milestone 10's
`examination-evaluation` queue, Milestone 11's `subscription-lifecycle` queue, Milestone 12's
`commerce` queue (order expiration + fulfillment jobs), Milestone 13's `corporate-bulk-import`
queue (employee CSV import processing), and Milestone 14's five new queues —
`ai-blueprint-discovery`, `ai-blueprint-analysis`, `ai-question-generation`, `ai-quality-review`,
`ai-evaluation-suggestion` (each `attempts: 3`, exponential backoff).
`QueueWorkerModule` (worker process only — see `src/worker.ts`) is the one place a BullMQ `Worker`
(job consumer) is registered for each of them — `DemoProcessor`, `BulkImportProcessor`,
`QuestionImportProcessor`, `ExaminationTimeoutProcessor`, `EvaluationProcessor`,
`SubscriptionLifecycleProcessor`, `CommerceQueueProcessor`, `EmployeeImportProcessor`, and
Milestone 14's `BlueprintDiscoveryProcessor`/`BlueprintAnalysisProcessor`/
`QuestionGenerationProcessor`/`AiQualityReviewProcessor`/`AiEvaluationSuggestionsProcessor`; the API
process never also consumes jobs, so a processing spike can't starve request handling. `worker.ts`'s own startup log lists every queue by its own constant
(fixed in Milestone 11 — it had been hardcoded and stale since Milestone 02/04). The worker imports a
controller-free `IdentityCoreModule` (not the full `IdentityModule`, which declares HTTP controllers
that depend on `AuthModule` — unavailable in a process with no HTTP layer) to reach
`UsersService`/`RoleAssignmentService` for bulk-import processing, plus
`QuestionsService`/`QuestionBanksService`/`DuplicateDetectionService` for question-import processing
(reused as-is by `QuestionGenerationProcessor`, Milestone 14 — no new registration needed), plus
`CorporateEmployeesService`/`CorporateEntitlementAllocationService`/`NotificationEventsService`
for employee-import processing (Milestone 13), plus `AiUsageService`/`ObjectStorageService`/
`DocumentExtractionService`/`AiProviderRegistry`/`SimulatedAiProvider` for AI job processing
(Milestone 14).

Diagnostics-only routes (not a business API — see `src/queue/queue.controller.ts`):

- `POST /api/v1/_internal/demo-queue/jobs` — enqueue a demonstration job
- `GET /api/v1/_internal/demo-queue/health` — queue depth / pause state

## Health and readiness

- `GET /api/v1/health` — liveness only (process is up; never checks dependencies, so a dependency
  outage doesn't make an orchestrator kill a healthy process)
- `GET /api/v1/ready` — readiness (verifies PostgreSQL and Redis connectivity via `@nestjs/terminus`)
- `GET /api/v1/metrics` — Milestone 15: Prometheus exposition-format process/event-loop metrics
  (`prom-client` default metrics only). Bypasses the global response envelope (`@Res()`
  non-passthrough) since a scraper expects raw text, not JSON.

## API documentation

Swagger UI: `http://localhost:3001/api/v1/docs` (OpenAPI 3, generated from decorators —
`../docs/backend/API_SPECIFICATION.md` is the human-curated version of the full planned surface;
only the foundation endpoints above are actually implemented yet).

## Testing

```bash
npm run test       # unit + integration (Vitest) — requires live PostgreSQL + Redis
npm run test:e2e   # full-stack Supertest e2e — requires live PostgreSQL + Redis
npm run lint
npm run typecheck
npm run format:check
npm run build
```

`test/integration/*.spec.ts` and `test/e2e/*.e2e-spec.ts` connect to the **real** infrastructure
described above (via `test/setup.ts`, which loads the same `.env` precedence as the app) — nothing
is mocked, including RLS: `test/integration/tenant-isolation.spec.ts`, `test/integration/rbac.spec.ts`,
`test/integration/platform-admin-academies.spec.ts`, `test/integration/platform-admin-users.spec.ts`
and `test/integration/bulk-import.spec.ts` run against the real `app_user`/`app_admin` connections
and the real database (skip themselves if `APP_DATABASE_URL`/`APP_ADMIN_DATABASE_URL` aren't set).
`test/e2e/platform-admin.e2e-spec.ts` covers the Milestone 04 HTTP surface the same way
`test/e2e/auth-rbac.e2e-spec.ts` covers Milestone 03's — `bulk-import.spec.ts` invokes
`BulkImportProcessor.process()` directly rather than running a live worker, since the raw BullMQ
wiring is already proven separately by `test/integration/queue.spec.ts`. `test/integration/academy-
membership.spec.ts` and `test/e2e/academies.e2e-spec.ts` cover Milestone 05 the same way — the
latter includes the approve→bootstrap-Owner→self-activate path, the self-escalation/Academy-Owner-
transfer-control RBAC checks, and cross-academy isolation (404 on every new endpoint for a
non-member). `test/integration/certification-tenant-isolation.spec.ts` and `test/e2e/certification-
management.e2e-spec.ts` cover Milestone 06 the same way — the former proves the `certifications`/
`academy_certification_associations` RLS policies, the ownership `CHECK` constraint and the
association-target trigger directly against a real second Postgres connection; the latter covers
the public catalog browse (authenticated, no specific permission), the full platform certification
lifecycle (including draft-invisible-until-activated and archived-is-terminal), Academy-owned
certification CRUD with cross-Academy 404s, and the full association cycle with history surviving
a removal. `test/integration/question-tenant-isolation.spec.ts` and `test/integration/question-
import.spec.ts` cover Milestone 07's real-RLS side the same way — the former proves both the
direct-column (`question_banks`/`questions`) and parent-derived (`question_versions`/
`question_options`) RLS policies, the ownership `CHECK`, the academy-consistency trigger, and
both immutability triggers directly against a real second Postgres connection (plus a third,
schema-owner connection, needed because `question_versions`/`question_options`/`question_reviews`
carry no `DELETE` grant for any application role — test fixture cleanup for those tables must use
`SET session_replication_role = replica` around the owner connection's deletes, since the
immutability triggers themselves fire for every role, not just grant-checked ones); the latter
invokes `QuestionImportProcessor.process()` directly, the same pattern `bulk-import.spec.ts` uses.
`test/e2e/question-management.e2e-spec.ts` covers Milestone 07's HTTP surface the same way —
platform and Academy-owned bank/question lifecycles, the self-review 403, the published-version-
never-changes proof, the full submit→request-revision→re-edit→re-submit→approve→publish cycle,
duplicate-check, cross-Academy 404s, and the bulk-import upload/confirm HTTP flow.
`test/unit/examination-blueprint-validation.spec.ts` covers Milestone 08's one pure, DB-free piece
of logic directly (no database needed). `test/integration/examination-tenant-isolation.spec.ts`
covers the rest of Milestone 08's real-RLS side the same way — the direct-column `examinations`
policy, the parent-derived child-table policies, the combined cross-tenant/eligibility/structural
consistency trigger on `examination_questions`, and the version/section immutability-trigger chain
(the same `session_replication_role = replica` owner-connection cleanup pattern Milestone 07
needed, since `examination_versions`/`examination_evaluation_rules`/`examination_reviews`/
`examination_question_pool_pins` carry no `DELETE` grant either). `test/e2e/examination-
management.e2e-spec.ts` covers Milestone 08's HTTP surface the same way — full blueprint build-out
(section + manual allocation + rule-based pool), a real RBAC 403, a cross-Academy 404 on manual
allocation, structural validation, the full submit→self-approve-rejected→different-reviewer-
approves→publish cycle with pool resolution proven, the preview endpoint never containing
`correctAnswer`, post-publish immutability, clone, cross-Academy examination 404, and reject/
request-revision requiring a note.
`test/unit/examination-delivery.spec.ts` covers Milestone 09's pure, DB-free redaction/shuffle
functions directly — `shuffle`'s non-mutation/element-preservation, and an exhaustive per-question-
type sweep asserting `isCorrect`/`matchKey`/`correctAnswer`/`acceptedAnswers`/`rubric` never appear
in any serialized output. `test/integration/candidate-tenant-isolation.spec.ts` covers Milestone
09's real-RLS side — self-match on all four new tables, the catalogue tier's visibility with no
academy context at all, the content tier's visibility proven both present (a candidate with a live
attempt on the version) and absent (a third candidate with none), `app_admin` bypass, the attempt
immutability trigger, and the response/question-order consistency trigger. `test/e2e/candidate-
management.e2e-spec.ts` covers Milestone 09's HTTP surface the same way — the full candidate
journey through the real four-layer guard chain: profile init/update, self-join, eligibility
before/after enrollment, duplicate-enrollment and duplicate-session conflicts, delivery proven
answer-key-free, idempotent answer autosave, cross-candidate 404, a forced-expiry timeout proving
the lazy `finalizeIfExpired` path, and a full interruption/recovery cycle proving the timer,
randomization, and attempt count are never reset by recovery.
`test/unit/objective-scoring.spec.ts` and `test/unit/scoring-engine.spec.ts` cover Milestone 10's
pure, DB-free scoring logic directly — all six objective scorers across all-or-nothing/
negative-marking/partial-credit/unanswered/clamping cases, and the section/domain/overall
aggregator's pass/fail/grade resolution. `test/integration/evaluation-tenant-isolation.spec.ts`
covers Milestone 10's real-RLS and trigger side — self-match/academy-match/cross-academy-denial/
`app_admin`-bypass on all eight new tables, the `examination_results`/`result_questions`/
`result_sections`/`criterion_marks` immutability triggers (including the fix this suite itself
caught — see "Examination Evaluation, Scoring and Results" above), and the Milestone 09
`candidate_responses` score-only-update fix. `test/e2e/evaluation-and-results.e2e-spec.ts` covers
Milestone 10's HTTP surface the same way — a mixed seven-question attempt submitted and evaluated
(the engine invoked directly, the processor-invocation convention `bulk-import.spec.ts` already
uses — the real asynchronous BullMQ path was separately verified by a one-off manual smoke test
against the live worker, documented in `../docs/backend/MILESTONE_10_REPORT.md` §6), result hidden
pre-release, rubric authoring, RBAC-denied manual-eval/release, marks submission finalizing the
result, approve→release, candidate seeing the full result with no answer-key/rubric leak, Academy
list/filter/detail, and a full re-evaluation producing a new, traceable result version.
`test/integration/entitlements-engine.spec.ts` covers Milestone 11's core engine directly against the
real database — boolean/numeric/unlimited resolution, override-over-plan precedence, quota
consumption to its limit then a structured denial, idempotency-key-safe retries, `releaseQuota`
flooring at zero, and the required concurrency proof (10 simultaneous callers racing for 1 remaining
unit — exactly 1 succeeds). `test/integration/subscription-lifecycle.spec.ts` covers every admin
action and background-job transition in `SubscriptionsAdminService` — including the self-caught
`suspend()` terminal-state gap (see "Subscription and Entitlement Management" above), the
one-live-subscription-per-subscriber partial unique index, `extend`, and `changePlan`.
`test/integration/subscription-tenant-isolation.spec.ts` covers the real-RLS side for both Academy
and Corporate subscriber types across all new subscriber-scoped tables, plus the no-context/no-
visibility case and the global catalog's lack of RLS. `test/e2e/subscription-management.e2e-spec.ts`
covers Milestone 11's HTTP surface the same way — a non-admin blocked from plan management, a Super
Admin creating and publishing a plan then provisioning and activating an administrative subscription,
public catalog browsing by any authenticated user, Academy and Corporate self-service views (plus the
403/404 isolation cases), an entitlement override taking precedence over the plan value and reverting
cleanly on revoke, and the concrete proof the engine is wired into a real feature — a candidate's exam
enrollment genuinely blocked once an Academy's `exam_attempts` quota is exhausted.
`test/integration/commerce-commission-ledger-payout.spec.ts` covers Milestone 12's commission/ledger/
payout chain directly against the real database — a global-scope commission calculation and its
ledger posting, idempotent re-calculation (no duplicate on a repeated call), payout
eligibility/request/concurrent-request-rejection/approve/mark-paid with the real available-balance
subtraction, and commission reversal on the refund path posting a negative ledger entry.
`test/integration/commerce-webhook-idempotency.spec.ts` covers the real signature-verification/
idempotency round trip — an invalid signature rejected and recorded unverified, a correctly signed
webhook delivered twice marking the payment successful exactly once (via the real unique-constraint
collision), exactly one invoice generated despite the duplicate delivery, and an out-of-order
"failed" event unable to flip an already-successful payment back.
`test/integration/commerce-tenant-isolation.spec.ts` covers the genuinely new multi-seller-order RLS
shape — `products` owner-scoped (not globally browsable through RLS itself — only through the
admin-bypass service layer), `orders` buyer-only, `order_lines` per-line seller-vs-sibling isolation
within one shared multi-seller order, `commissions`/`ledger_entries` direct academy-id isolation, and
`coupons`/`commission_rules` carrying no `app_user` grant at all (a permission error, not an empty
result). `test/integration/commerce-checkout-and-fulfillment.spec.ts` covers the full
checkout→payment(manual provider)→confirm→fulfillment chain end to end for an Academy buying a
`subscription_plan` product — the price snapshotted from the plan's real current version, a real
`Subscription` row created and activated via the real `SubscriptionsAdminService`, and a retried
`fulfillOrder` call proven not to duplicate it.
`test/integration/corporate-management-tenant-isolation.spec.ts` covers Milestone 13's real-RLS and
trigger side — direct-match RLS for `corporate_settings`/`corporate_campaigns`/
`corporate_entitlement_allocations`; the second novel employee-or-tenant RLS shape for
`campaign_employees`/`employee_training_assignments`; the recipient-only RLS for `notification_events`;
the no-`app_user`-grant proof for `corporate_entitlement_consumptions`; the department
cross-corporate-parent and circular-hierarchy trigger rejections; the training-assignment
cross-corporate-allocation trigger rejection; and the allocation bounds `CHECK` constraint.
`test/integration/corporate-employees-and-entitlements.spec.ts` covers the identity-never-duplicated
guarantee directly (`add()` links an existing global user, rejects a duplicate re-add), a department
with an active employee refusing deactivation, and the entitlement-allocation concurrency proof (10
simultaneous `consume()` callers racing a 5-credit pool — exactly 5 succeed, mirroring
`entitlements-engine.spec.ts`'s own concurrency-proof pattern). `test/integration/employee-import.spec.ts`
covers the bulk CSV import path — upload validation including in-file duplicate-email detection, and
the full confirm→process path (via `EmployeeImportProcessor.process()` invoked directly, the same
convention `bulk-import.spec.ts`/`question-import.spec.ts` use) proving the processor links an existing
user and invites a new one with zero duplicate identity.
`test/unit/simulated-ai-provider.spec.ts` covers Milestone 14's one pure, DB-free piece of logic
directly — determinism (identical input → identical output) for discovery/quality-review, every
discovered domain/objective marked `inferred: true`, and (the concrete regression guard for the
scenario/case_study bug described above) every one of the 9 `QuestionType` values' generated output
passing the real `validateQuestionContent()` once rationale is stripped exactly as the processor
strips it. `test/integration/ai-blueprint-discovery.spec.ts` covers the full discovery lifecycle
against real Postgres/Redis/S3 — cross-Academy RLS denial, a real `.txt` source uploaded to the live
S3 endpoint containing an embedded prompt-injection string (inert against a provider that makes no
LLM call), start→worker-processing→draft-version creation, invalid-transition rejections, and
submit-for-review→approve→immutable→archive. `test/integration/ai-question-generation.spec.ts`
proves generated questions land as real `draft`-status `Question` rows created through the
unmodified `QuestionsService.create`, and that `rationale` survives only in
`AiGeneratedContent.rawOutput`, never in `QuestionVersion.content`/`QuestionOption`.
`test/integration/ai-quality-review.spec.ts` proves a deterministic duplicate-option finding and a
finding-decision recorded without ever mutating the question. `test/integration/ai-evaluation-
suggestion.spec.ts` is the most security-sensitive of the four — accept/modify/reject against a real
`ExaminationResult`/`ResultQuestion`/`EvaluationCriterion` fixture, proving real `CriterionMark` rows
and a real `manual_evaluation_status` transition appear only on accept/modify (never reject), routed
entirely through the existing `ManualEvaluationService.submitMarks`, and that a second decision on an
already-decided suggestion is rejected.
`test/integration/testcontainers-postgres.spec.ts`
additionally demonstrates spinning up a disposable PostgreSQL container via Testcontainers; it
skips itself (not a failure) when no Docker daemon is reachable, which is expected in some
local/sandboxed environments but not in CI (`.github/workflows/backend-ci.yml`), where Docker is
always available.

Auth tests never call the real Keycloak (which, per the known gap above, has no realm provisioned
here anyway): `test/support/test-jwt.ts` generates a local RSA key pair and signs test tokens with
it; `test/unit/token-verifier.spec.ts` and `test/e2e/auth-rbac.e2e-spec.ts` override the
`JWKS_RESOLVER` provider with a `LocalJwksResolver` built from that key pair, so the exact same
`jose` verification code and guard chain run against a local key instead of the network.

## Project structure

```
src/
  main.ts                   API entrypoint
  worker.ts                 Worker entrypoint (BullMQ consumer)
  app.module.ts
  common/
    config/                 Configuration + env validation
    filters/                 Global exception filter (standard error envelope)
    interceptors/            Global response envelope
    health/                  Liveness/readiness + Terminus indicators
    logger/                  Pino structured logging
    pagination/              Shared PaginationQueryDto/paginate() (API_SPECIFICATION.md envelope)
    rate-limit/              Redis-backed ThrottlerStorage, @SensitiveWrite()
    security/                Permission catalogue, role catalogue
  auth/                     AuthGuard/TenantGuard/PermissionGuard, TokenVerifierService,
                            JwksResolver, PermissionsService, decorators
  prisma/                   PrismaService (vcp_user, migrations only), TenantPrismaService
                            (app_user), AdminPrismaService (app_admin), TenantContextService
  queue/                    BullMQ producer (API) / consumer (worker) modules
  modules/
    identity/                Real (Milestone 03): UsersService, RoleAssignmentService,
                             IdentityCoreModule (worker-safe), MeController, AuthController,
                             {Platform,Academy,Corporate}RolesController
    audit/                   Real (Milestone 03): AuditService
    platform-administration/ Real (Milestone 04): Dashboard, UsersAdmin, BulkImport
                             (+ BulkImportProcessor), AcademiesAdmin, RolesCatalogue,
                             AuditQuery — controllers/services/DTOs
    academies/                Real (Milestone 05): Profile, Workspace, Membership, Staff,
                             AcademyRolesCatalogue, Settings, Onboarding, AcademyAudit —
                             controllers/services/DTOs
    platform-governance/     Real (Milestone 06): CertificationAuthorities, Taxonomy,
                             Certifications (public + platform-admin), AcademyCertifications,
                             AcademyCertificationAssociations — controllers/services/DTOs.
                             The plan's *original* M04 scope minus certification_templates/
                             AI Discovery, which stay deferred
    questions/               Real (Milestone 07): QuestionBanks, Questions (academy +
                             platform-admin), QuestionContentValidator,
                             DuplicateDetectionService, QuestionImport
                             (+ QuestionImportProcessor) — controllers/services/DTOs.
                             The plan's *original* M06 scope
    examinations/            Real (Milestone 08): Examinations, ExaminationBlueprints
                             (= ExaminationVersion), ExaminationSections,
                             ExaminationAllocations (manual + rule-based pools),
                             ExaminationAccess helpers, BlueprintValidation —
                             controllers/services/DTOs. The plan's *original* M07 scope
    candidates/              Real (Milestone 09): CandidateProfile, CandidateAcademies
                             (self-join/leave + staff roster), Eligibility,
                             Enrollments, ExaminationSessions (= ExaminationAttempt
                             delivery/resume/submit), CandidateAnswers,
                             ExaminationTimeout (processor), Entitlement (now a real
                             EntitlementsService-backed check/consume, Milestone 11),
                             ExaminationDelivery (pure redaction) —
                             controllers/services/DTOs.
    evaluation/               Real (Milestone 10): EvaluationEngine (+Processor,
                             +TriggerService, worker-process only), objective-scoring/
                             scoring-engine (pure), Results (+Controller, candidate-
                             facing), AcademyResults (+Controller), ManualEvaluation
                             (+Controller, rubric/marks), Reporting (+Controller) —
                             controllers/services/DTOs. No M02 placeholder existed for
                             this scope.
    subscriptions/           Real (Milestone 11): EntitlementsService (resolution +
                             atomic quota consumption), PlansAdmin/PlansCatalog
                             (+Controllers), SubscriptionsAdmin (+Controller, lifecycle
                             state machine), OverridesAdmin (+Controller),
                             SubscriptionLifecycle (Trigger+Processor, worker-process
                             only), SubscriptionSelfService, Academy/Corporate
                             Subscription (+Controllers) — controllers/services/DTOs.
                             An M02 placeholder existed and was already wired into
                             app.module.ts.
    commerce/                 Real (Milestone 12): Products (catalog + admin), Orders
                             (checkout/pricing/coupons), Payments (+PaymentProvider
                             interface/registry, manual+mock providers, their own leaf
                             module), Webhooks (signature-verified, idempotent),
                             Coupons, OrderExpirationTrigger/OrderFulfillment
                             (+commerce queue processor) — controllers/services/DTOs.
                             An M02 placeholder existed and was already wired into
                             app.module.ts.
    finance/                  Real (Milestone 12): CommissionRules/Commission, Ledger,
                             Refunds, Payouts, Invoices, Reconciliation,
                             FinancialReports — controllers/services/DTOs. An M02
                             placeholder existed and was already wired into
                             app.module.ts.
    corporate/                 Real (Milestone 13): CorporateWorkspace (lifecycle +
                             self-service), CorporateDepartments (hierarchy),
                             CorporateEmployees (+CorporateAdmin controller),
                             EmployeeImport (+processor, corporate-bulk-import queue),
                             CorporateEntitlementAllocation (+Controller, atomic
                             consume/release/revoke), CorporateCampaigns,
                             EmployeeAssignments (calls EnrollmentsService.enroll
                             directly), CorporateTrainingProgress (read-only),
                             CorporateReports, NotificationEvents — controllers/
                             services/DTOs. An M02 placeholder existed and was already
                             wired into app.module.ts.
    ai/                       Real (Milestone 14): AiProvider interface + AiProviderRegistry +
                             SimulatedAiProvider, ObjectStorageService, DocumentExtractionService,
                             AiUsageService, AiPromptTemplates (+Controller), BlueprintDiscovery
                             (+Processor, +Controller, +platform-admin Controller),
                             BlueprintAnalysis (+Processor, +Controller), QuestionGeneration
                             (+Processor, +Controller — calls QuestionsService.create directly),
                             AiQualityReview (+Processor, +Controller), AiEvaluationSuggestions
                             (+Processor, +Controller — calls ManualEvaluationService.submitMarks
                             directly), AiUsageAdmin (+Controller) — controllers/services/DTOs.
                             No M02 placeholder existed for this scope.
    notifications/            Structural placeholder — NotificationEventsService (Milestone 13)
                             records an honest `status: 'unavailable'` row; the delivery framework
                             itself remains unimplemented. See BACKEND_MILESTONE_PLAN.md
test/
  unit/                     Pure logic, no external dependencies
  integration/              Real PostgreSQL/Redis/BullMQ/Testcontainers/RLS
  e2e/                      Full Nest app + Supertest
  support/                  test-jwt.ts — local JWKS/JWT generation for auth tests
scripts/
  bootstrap-db-roles.ts     Rotates app_user/app_admin passwords, writes ../.env
  bootstrap-super-admin.ts  Grants Super Admin to one already-provisioned identity
prisma/
  schema.prisma             Identity/RBAC/tenant-isolation schema (see "Database" above)
  seed.ts                   Idempotent: permission catalogue + starter roles
  migrations/
```
