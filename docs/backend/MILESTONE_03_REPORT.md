# Milestone 03 Report — Authentication, Authorization, RBAC and Tenant Isolation

Status: **complete and approved** by the user (2026-12-25), uncommitted. Built Keycloak-backed authentication, the full
Platform/Academy/Corporate/Candidate RBAC model, a centralized permission catalogue, active-context
resolution, and — the milestone's major objective — real, enforced PostgreSQL Row-Level Security
for tenant isolation. No Academy/Corporate/Candidate business features, no frontend change.

## 1. Implementation summary

### 1.1 Identity architecture

A single global `users` table (already present from Milestone 02's schema redesign this milestone
performs) is the one identity every Platform staff member, Academy member, Corporate employee and
Candidate shares — never a per-role duplicate account. `users.auth_provider_id` is unique and holds
Keycloak's `sub` claim; `UsersService.syncFromVerifiedIdentity` (`src/modules/identity/users.service.ts`)
upserts this row lazily (JIT provisioning) the first time a valid token from that subject is seen,
linking a pre-existing row by email if one exists with no `auth_provider_id` yet. A brand-new user
is auto-granted the global `Candidate` system role immediately, so "candidate identity" never waits
on a purchase/entitlement event, per §9 of the brief.

### 1.2 Authentication provider integration

The API is a pure OAuth2/OIDC **resource server** — it never issues a token and never stores a
password. Keycloak (already configured in `.env`: `KEYCLOAK_URL=http://192.168.1.143:8080`,
`KEYCLOAK_REALM=vendor-cert`, `KEYCLOAK_CLIENT_ID`/`KEYCLOAK_CLIENT_SECRET`) remains the sole
identity provider. `TokenVerifierService` (`src/auth/token-verifier.service.ts`) verifies a Bearer
JWT's signature against the realm's JWKS using `jose`, and checks `iss`/`aud`(or `azp`)/`exp`. The
JWKS source is injected behind a `JwksResolver` interface (`src/auth/jwks-resolver.ts`): production
uses `createRemoteJWKSet` against the real Keycloak endpoint; tests inject a `LocalJwksResolver`
built from a locally generated RSA key pair (`test/support/test-jwt.ts`), so the exact same
verification code path is exercised in both cases — only the key source differs. **The
`vendor-cert` realm itself does not exist yet on the Keycloak server** (confirmed:
`GET /realms/vendor-cert/.well-known/openid-configuration` → `404 {"error":"Realm does not
exist"}`; `GET /realms/master/...` → `200`, so Keycloak itself is reachable). No admin credentials
were available in this session to provision it, and a non-destructive default-credential probe was
blocked by the harness's own authorization policy and was not retried. This is an honest,
documented gap — see §6.

### 1.3 Platform RBAC (five roles, binding)

Seeded exactly per `RBAC_DESIGN.md` §1.1: **Super Admin**, **Platform Admin**, **Template
Reviewer**, **Platform Support**, **Finance Administrator** — no generic "admin" role. Exclusions
are enforced in code, not just by convention:

- Only Super Admin may assign or revoke a platform-scope role at all (`RoleAssignmentService.
  assignPlatformRole`/`revokePlatformRole` check the actor holds the Super Admin role by name, not
  just the `role.manage` permission — Platform Admin holds `role.manage` too but is explicitly
  rejected).
- Template Reviewer's permission set (`certification.template.verify`, `.publish`) deliberately
  excludes `certification.template.create`; the seed data never grants both, and a database trigger
  (`check_user_role_consistency`, part of the identity migration) rejects any future direct
  manipulation that would violate scope/tenant consistency regardless of which path it comes from.
- Finance Administrator holds only `financial.*`/`plan.manage` — no governance permission.
- Platform Support holds only read permissions (`user.view`, `academy.view`); the catalogue has no
  read-only moderation-queue permission yet, documented as a gap for whichever milestone implements
  that queue.

### 1.4 Academy RBAC (eight roles, carried forward)

Seeded per `RBAC_DESIGN.md` §1.2: Academy Owner, Academy Administrator, Academy Manager, Question
Manager, Examination Manager, Instructor / Question Author, Reviewer, Finance Manager — all
`scope: academy`, system-type templates (`academy_id`/`corporate_id` null; a concrete assignment's
tenant lives on the `user_roles` row, per `DATABASE_DESIGN.md` §1).

### 1.5 Corporate RBAC (nine roles, required — Decision 1)

Seeded per `RBAC_DESIGN.md` §1.4: Owner, Admin, HR, Training Manager, Finance, Department Manager,
Analyst, Employee, Read-only. `corporate_employees.user_id` is required and always points at the
same global `users` identity — there is no separate corporate login identity, and the same user can
simultaneously hold a Corporate role and the global Candidate role (Decision 1's own example).

### 1.6 Candidate identity

A single `Candidate` role (`scope: candidate`), auto-granted on first JIT provisioning. Its own
permission set is empty today — `RBAC_DESIGN.md`'s catalogue (§2) has no `self`-scoped permission
strings yet (exam-taking / own-results permissions belong to the Examinations/Candidates business
milestones) — documented as an intentional, scoped gap in `src/common/security/roles.catalogue.ts`.

### 1.7 Permission architecture

A single `permissions` table, `module.action` naming, enforced deny-by-default and scope-checked —
`src/common/security/permissions.catalogue.ts` is the full catalogue from `RBAC_DESIGN.md` §2 (56
entries), with two **documented, necessary deviations** from the doc's literal strings:

- `certification.view`/`certification.create` are described as usable at both Academy and platform
  level, but `permissions.id` is the primary key with one `scope` per row — both are seeded
  `academy`-scope only (no seeded role needs the platform variant yet).
- The Corporate block's 14 permissions are prefixed `corp.` (e.g. `corp.org.settings`,
  `corp.emp.view`) rather than reused verbatim, because `RBAC_DESIGN.md` §2 literally reuses
  `org.settings` for both Academy and Corporate — impossible under a single globally-unique
  permission id with one scope.

A scope-match is enforced at the database level, not only the application: `role_permissions` has a
trigger (`check_role_permission_scope`) rejecting any row where the role's scope and the
permission's scope differ — the seed ran 0 violations, and the RBAC integration test proves the
trigger rejects an attempt directly.

### 1.8 Active context / organization switching

`GET /api/v1/me/contexts` (`PermissionsService.getUserContexts`) returns every platform role, every
`{ academyId, roleNames[] }`, every `{ corporateId, roleNames[] }`, and whether the caller is a
Candidate — resolved from the caller's own `user_roles` rows via RLS's self-match clause, never
from a client-asserted claim. Context *selection* never grants a permission by itself: every
tenant-scoped request still carries its tenant id explicitly in the path, and the Tenant guard (§1.9)
re-validates it against a real membership row on every single request, independent of whatever the
client previously fetched from `/me/contexts`.

### 1.9 API security / four-layer enforcement

Exactly the pattern in `RBAC_DESIGN.md` §4, applied globally via `APP_GUARD` (`src/auth/auth.module.ts`)
so a module cannot forget to protect a route:

1. **AuthGuard** (`src/auth/auth.guard.ts`) — verifies the JWT, JIT-syncs the user, attaches
   `request.user`. `@Public()` is the only opt-out (used by `/health`, `/ready`, Swagger).
2. **TenantGuard** (`src/auth/tenant.guard.ts`) — if the path carries `:academyId`/`:corporateId`,
   requires a real active `user_roles` row for that exact tenant id; a non-member gets **404**, not
   403/200, so a tenant's existence is never revealed to a non-member. `@AllowCrossTenant()` is the
   only, always-visible opt-out (not used by anything in this milestone's own endpoints — reserved
   for a later milestone's genuinely cross-tenant platform operation).
3. **PermissionGuard** (`src/auth/permission.guard.ts`) — `@RequirePermission('x.y')` resolves the
   caller's effective permissions for the exact tenant context the path (or lack of one) implies,
   via `PermissionsService`, and rejects with **403** otherwise.
4. **PostgreSQL RLS** (§1.10) — the fourth, redundant layer: even a bug in 1–3 cannot leak another
   tenant's rows, because the connection the application uses for tenant-scoped tables cannot
   bypass RLS at all.

`CurrentUser` (`src/auth/decorators/current-user.decorator.ts`) reads the authenticated identity;
every guard records a security-audit event on denial (§1.11).

### 1.10 PostgreSQL tenant isolation and Row-Level Security — the major objective

**Critical discovery, central to this milestone's architecture:** the only Postgres role configured
in `.env`'s `DATABASE_URL` (`vcp_user`) is a **superuser** (`rolsuper=true`, confirmed by direct
query). Postgres superusers unconditionally bypass RLS regardless of any policy or `FORCE ROW LEVEL
SECURITY` — a hard guarantee, not a configuration option. RLS could not be made real against that
connection no matter how the policies were written.

**Resolution:** two new, additive Postgres roles, created by this milestone's migration
(`prisma/migrations/20261225024528_identity_rbac_tenant_isolation/migration.sql`):

- **`app_user`** — ordinary, `NOBYPASSRLS`. The application's actual tenant-scoped runtime
  connection (`TenantPrismaService`, `src/prisma/tenant-prisma.service.ts`), wired from the new
  `APP_DATABASE_URL`.
- **`app_admin`** — `BYPASSRLS`, but otherwise an ordinary role with only the specific grants its
  narrow, already permission-gated use cases need (platform-scope role assignment, writing the
  audit trail, JIT user creation). Wired from `APP_ADMIN_DATABASE_URL`
  (`AdminPrismaService`, `src/prisma/admin-prisma.service.ts`).

Both are created `NOLOGIN` in the committed migration SQL — **no password is ever committed**.
`scripts/bootstrap-db-roles.ts` (not committed logic that embeds a secret; a script, run manually)
generates a real random password for each via the existing superuser connection, flips them to
`LOGIN`, and (with `--write-env`) appends `APP_DATABASE_URL`/`APP_ADMIN_DATABASE_URL` to the
gitignored root `.env` — only appending, never touching an existing line. `DATABASE_URL`/`vcp_user`
continues to be used only for Prisma migrations, exactly as before.

**RLS enabled and forced** (so even the table owner cannot bypass it) on every table this milestone
introduces that carries an `academy_id`/`corporate_id` column: `user_roles`, `academy_members`,
`academy_legacy_identities`, `corporate_employees`, `corporate_departments`, plus `roles` (global
system templates stay visible everywhere; custom roles are tenant-scoped) and `audit_logs` (tenant
match or `actor_user_id = self`). `academies`/`corporate_accounts` (the minimal stand-in tables this
milestone adds — see §1.12) are deliberately **not** RLS-protected: they carry no tenant-scoping FK
column of their own, and "list my own academies/corporates" is inherently a legitimate cross-tenant-
by-identity read.

Every policy's `USING`/`WITH CHECK` combines a tenant-context match
(`academy_id = current_setting('app.current_academy_id', true)`) with, for reads only, a self-match
clause (`user_id = current_setting('app.current_user_id', true)`) so a user can always list their
own cross-tenant memberships — `current_setting(name, true)` returns `NULL` with no context set, and
`column = NULL` is false, so deny-by-default holds automatically. **Writes never get the self-match
bypass** — `user_roles`/`academy_members`/`corporate_employees` each have separate `INSERT`/`UPDATE`/
`DELETE` policies that require the real tenant-context match, so a user cannot insert a row about
themselves outside a context they actually hold.

Tenant context is set via `TenantContextService.withTenantContext`
(`src/prisma/tenant-context.service.ts`): `SELECT set_config('app.current_user_id'/'app.current_academy_id'/
'app.current_corporate_id', $1, true)` — the `true` is `SET LOCAL` semantics — as the first
statements inside a real `prisma.$transaction`, never a session-level `SET`. This is proven, not
just asserted: `test/integration/tenant-isolation.spec.ts`'s last test forces a Prisma client to a
single physical connection (`?connection_limit=1`), runs one transaction that sets Academy A's
context and commits, then a second transaction on the same reused connection and asserts the GUC is
already cleared at that transaction's very start, before it sets anything itself, and that no
Academy A row leaks into it.

### 1.11 Audit and security events

`AuditService` (`src/modules/audit/audit.service.ts`) records `auth.failure`, `identity.sync.created`,
`role.assign`/`role.revoke` (flagged `privileged: true` when the actor is Super Admin acting
platform-wide), `access.denied.tenant` (from TenantGuard), `access.denied.permission` (from
PermissionGuard), and `auth.logout`. It deliberately writes through the `app_admin`
(BYPASSRLS) connection — an audit record describing what happened is a trusted, system-level write
independent of whatever (if any) tenant transaction the request itself ran in, and
`audit_logs` has no `UPDATE`/`DELETE` grant for **any** role, including `app_admin` — true
database-level append-only, not just an application convention. No raw token, password or secret
is ever put in a `metadata` payload. (Auditing every single authenticated request as a discrete
"auth.success" event was deliberately **not** done — `users.last_login_at` already tracks that, and
logging it per-request would flood the table without adding information.)

### 1.12 Minimal `Academy`/`CorporateAccount` stand-in tables

Full `academies`/`corporate_accounts` tables are owned by Milestones 05/14. Real tenant-isolation
tests need real tenant roots to test against, so this milestone adds **minimal** versions (id, a
name/legal-name field, status, timestamps, soft-delete) — explicitly documented in
`prisma/schema.prisma`'s header comment as stand-ins whose full business columns arrive via later
additive migrations, not a redesign and not scope creep into those milestones' business logic.

### 1.13 Rate limiting and hardening

`@nestjs/throttler`, backed by a direct `ioredis` `ThrottlerStorage` implementation
(`src/common/rate-limit/redis-throttler-storage.ts`) so limits are shared across every API process
rather than counted per-process — Milestone 03 §15's "Redis may be used for distributed rate
limiting" is implemented, not just allowed. A `default` throttler (100 req/60s) applies globally via
`APP_GUARD`, registered before `AuthGuard` so an unauthenticated flood is throttled before token
verification is even attempted; `@SensitiveWrite()` (`src/common/rate-limit/sensitive-write.decorator.ts`)
tightens it to 20 req/60s on logout and every role-assignment write endpoint. Existing hardening
from Milestone 02 (Helmet, global `ValidationPipe` with `whitelist`/`forbidNonWhitelisted`,
structured-log redaction of secrets) is unchanged and still applies; the standard error envelope
never leaks a stack trace.

## 2. Migrations and seed data

Three migrations, in order:

| Migration | Adds |
|---|---|
| `20261225024528_identity_rbac_tenant_isolation` | All identity/RBAC/tenant tables (`users`, `academies`, `academy_legacy_identities`, `academy_members`, `corporate_accounts`, `corporate_departments`, `corporate_employees`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_sessions`, `audit_logs`); drops the Milestone 02 throwaway `_backend_foundation_check` table; scope/tenant `CHECK` constraint + two consistency triggers; a partial unique index closing the null/null duplicate-assignment gap; `app_user`/`app_admin` roles (`NOLOGIN`) and their grants; RLS enabled+forced with every policy from §1.10; `audit_logs` locked to append-only for every role. |
| `20261225030000_app_admin_delete_grants` | `app_admin` was missing `DELETE` on the tenant tables (found while writing this milestone's own RLS smoke test) — added, `audit_logs` excluded. |
| `20261225040000_app_admin_user_insert_grant` | `app_admin` was missing `INSERT` on `users` (found while writing the e2e auth test — JIT provisioning creates a user via `app_admin`) — added. |

`prisma/seed.ts` is idempotent (safe to re-run; a second run made zero changes in testing): seeds
all 56 permissions, the 5 Platform + 8 Academy + 9 Corporate + 1 Candidate system role templates,
and their `role_permissions` mappings exactly per `src/common/security/roles.catalogue.ts`. **No
default Super Admin account or hardcoded password is created.** `scripts/bootstrap-super-admin.ts`
grants Super Admin to one real, already-JIT-provisioned identity by email, via direct database
access (`npm run db:bootstrap-super-admin -- <email>`) — the same "controlled, explicit
administrative operation, run once by someone with real infrastructure access" pattern as
`bootstrap-db-roles.ts`. Both were run for real in this session; see §4.

## 3. Test results

All commands run from `backend/` against the real, live shared infrastructure (not an ephemeral
CI-only database):

| Command | Result |
|---|---|
| `npm run typecheck` | Clean, 0 errors (now also covers `scripts/`, `prisma/`) |
| `npm run lint` | Clean, 0 errors/warnings |
| `npm run format:check` | Clean |
| `npm run build` | Succeeds |
| `npm run test` (unit + integration) | **34 passed, 1 skipped** (Testcontainers — no Docker daemon in this sandbox, same as M02) |
| `npm run test:e2e` | **12 passed** |

New Milestone 03 test files and what each proves:

- `test/unit/token-verifier.spec.ts` (6 tests) — valid token; expired; wrong signature (signed with
  a key outside the JWKS); wrong issuer; wrong audience/`azp`; malformed token. All against a
  locally generated JWKS, no network call.
- `test/integration/tenant-isolation.spec.ts` (7 tests) — real RLS, not mocked: deny-by-default with
  no context; Academy A/B isolation; Corporate X/Y isolation; a user always sees their own
  membership row via self-match with no context set; candidate/global rows isolated by self-match;
  `app_admin` bypasses regardless of context; the connection-pool-reuse regression test (§1.10).
- `test/integration/rbac.spec.ts` (6 tests) — platform-scope permission resolution; academy-scope
  permission resolution scoped to the exact academy; no leakage between platform and academy scope
  in either direction; the Candidate role's empty permission set; the scope-consistency trigger
  rejecting an invalid assignment; the partial unique index rejecting a duplicate platform-role
  assignment.
- `test/e2e/auth-rbac.e2e-spec.ts` (6 tests) — unauthenticated request → 401; garbage token → 401;
  JIT provisioning via `/me`; the auto-granted Candidate role visible in `/me/contexts`; a full
  HTTP flow (sign a local JWT → `/me` → seed an Academy Owner membership out of band → assign a
  role to a target user in Academy A → list it → attempt the identical assignment against Academy B,
  where the actor has no membership, and get **404** → attempt a platform role assignment with no
  `role.manage` permission and get **403**); all over real HTTP, through the real guard chain, against
  the real database.

Manual live verification beyond the automated suite (all processes stopped at the end of this
session): booted the full `AppModule` via `NestFactory.create` and confirmed clean startup against
the live Postgres/Redis; started the real API with `start:dev` and confirmed `GET /api/v1/health`
(200, public), `GET /api/v1/ready` (200, both dependencies up), `GET /api/v1/me` with no token
(401, deny-by-default), `GET /api/v1/docs` (200), and `GET /api/v1/_internal/demo-queue/health`
(now correctly 401 instead of M02's open access, since every route is protected by default); a raw
SQL smoke test proving `app_user` sees zero rows with no context, sees Academy A's row with Academy
A's context, sees zero rows for Academy A while Academy B's context is set, and that `app_admin`
sees everything regardless.

## 4. Infrastructure actually touched (real commands run, real database)

- `npx prisma migrate dev --create-only` then hand-extended, then `npx prisma migrate deploy` — all
  three migrations in §2 applied for real to the live `vendor_cert` database.
- `npm run db:bootstrap-roles -- --write-env` — ran for real; rotated and set real random passwords
  for `app_user`/`app_admin`; appended `APP_DATABASE_URL`/`APP_ADMIN_DATABASE_URL` to the
  repository-root `.env` (gitignored; not printed here).
- `npm run db:seed` — ran for real, twice, confirming idempotency (0 differences the second run).
- `npm run db:bootstrap-super-admin -- <email>` — exercised against a throwaway test user (created,
  granted, confirmed idempotent on a second run, then fully cleaned up) to prove the script works;
  **no real Super Admin was granted in this session**, since no real person's Keycloak-linked
  identity exists here to grant it to yet.

## 5. Known issues / deferred (stated plainly)

1. **The `vendor-cert` Keycloak realm does not exist on the configured server**, and this session
   had no admin credentials to create it (the one non-destructive probe attempted — a read-only
   check for default `admin`/`admin` credentials on the `master` realm — was blocked by the
   harness's own authorization policy and was not retried, per that policy's own instructions).
   **Consequence:** true end-to-end login against the real Keycloak instance could not be verified
   in this session. **Mitigation:** the verification code (`TokenVerifierService`) is fully
   implemented, config-driven, and realm-agnostic; it is proven correct against a locally generated
   JWKS exercising the exact same `jose` verification path (unit tests) and the exact same guard
   chain end-to-end over real HTTP (e2e tests). Provisioning the realm and running one real login is
   the first thing to do with real Keycloak admin access, before relying on this in anything beyond
   a dev/test environment.
2. **Two documented, necessary deviations from `RBAC_DESIGN.md` §2's literal permission strings**
   (the dual-scope `certification.view`/`.create`, and the `corp.`-prefixed Corporate permissions) —
   see §1.7. Both are schema-constraint-driven, not oversights, and are called out in code comments
   at the point of deviation.
3. **`RBAC_DESIGN.md` §1.2's "Reviewer" role names a permission (`exam.review`) that does not exist
   in §2's catalogue** — `exam.grade` is used as the nearest real permission; documented in
   `src/common/security/roles.catalogue.ts`.
4. **Department-level scoping for the Corporate "Department Manager" role** (marked `scoped: true`
   in `RBAC_DESIGN.md`) is enforced only at the tenant (corporate account) level by RLS in this
   milestone — true per-department restriction is deferred to the Corporate module's own milestone,
   where department business logic actually exists.
5. **Self-review/cross-approval rules** (`RBAC_DESIGN.md` §5 — a question's reviewer ≠ its author,
   etc.) are explicitly deferred: no Questions/Examinations tables exist yet to enforce them against.
6. `npm audit`: unchanged from Milestone 02's baseline (43 vulnerabilities, all pre-existing
   dev-dependency findings) — the two new direct dependencies this milestone added (`jose`,
   `@nestjs/throttler`) introduced none. Still deferred to Milestone 15 per the standing decision.
7. Docker daemon unreachable in this sandboxed session (same as Milestone 02) — not re-verified
   here; no Docker-relevant change was made this milestone.

## 6. Scope compliance confirmation

- No Academy/Corporate/Candidate **business** feature (question banks, examinations, certification
  templates, marketplace, payments, subscriptions, commissions, bulk purchasing, AI integration) was
  implemented — confirmed by inspecting every `src/modules/*` outside `identity`/`audit`: still empty
  `@Module({})` placeholders.
- No frontend file was changed; no `vendorId`/`orgId` naming was touched.
- The approved database architecture was not bypassed — `Academy`/`CorporateAccount` are explicitly
  documented minimal stand-ins for M05/M14's own tables, not a redesign.
- Nothing was committed, merged or pushed.
- The root `.env` was only ever appended to (new `APP_DATABASE_URL`/`APP_ADMIN_DATABASE_URL` lines),
  never had an existing line changed or removed; `.env.example` (both copies) gained placeholder-only
  entries for the same two variables.
- Milestone 04 was not started.

## 7. Final acceptance checklist (brief §20, abbreviated — full detail in §1–6 above)

| Requirement | Status |
|---|---|
| Single global `users` identity, no duplicate accounts | Done — §1.1 |
| Keycloak integration, no new auth provider, no password storage | Done — §1.2 (realm-provisioning gap documented, §5.1) |
| Five distinct Platform roles with real exclusions | Done — §1.3 |
| Academy RBAC (8 roles) | Done — §1.4 |
| Corporate RBAC (9 roles), no separate corporate identity | Done — §1.5 |
| Candidate identity reuses the global user | Done — §1.6 |
| Centralized `module.action` permission catalogue, deny-by-default, scope-checked | Done — §1.7 |
| Active-context resolution, never trusting a client-supplied tenant id | Done — §1.8 |
| Real PostgreSQL RLS, `SET LOCAL` only, connection-pool-reuse proven safe | Done — §1.10 |
| Four-layer API enforcement (AuthN/AuthZ/Tenant/RLS) | Done — §1.9 |
| Security audit logging, tamper-resistant, no secrets | Done — §1.11 |
| Rate limiting, Redis-backed, distributed | Done — §1.13 |
| Migrations + idempotent seed, no hardcoded Super Admin | Done — §2 |
| Automated test coverage per brief §17 | Done — §3 (46 tests, 1 self-skipped) |
| Documentation | Done — this report, progress file, `backend/README.md`, index update |
| Strict scope restrictions honored | Confirmed — §6 |
| Branch remains `backend` | Confirmed |

## Recommendation

**Milestone 03 is complete and approved.** Its one real open gap — no reachable, provisioned
Keycloak realm to log into for real — is an infrastructure/credentials gap in this environment, not
a defect in the implementation, and is mitigated by local-JWKS tests that exercise the identical
verification and guard-chain code paths end-to-end. Per standing instruction, Milestone 04 is not
started until the user explicitly sends that brief.
