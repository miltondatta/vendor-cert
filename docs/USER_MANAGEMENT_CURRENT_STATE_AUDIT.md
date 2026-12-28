# User Management: Current-State Audit

**Milestone:** 01, Architecture and Codebase Audit. **Date:** 2026-12-28. **Branch / commit:** `dev` / `159ddb7`.
**Changes made:** none to code, schema, data, Keycloak or infrastructure. Only the six `USER_MANAGEMENT_*.md` documents were added.

Companion documents: [Target architecture](./USER_MANAGEMENT_TARGET_ARCHITECTURE.md) · [Database plan](./USER_MANAGEMENT_DATABASE_MIGRATION_PLAN.md) · [API matrix](./USER_MANAGEMENT_API_MIGRATION_MATRIX.md) · [Security gaps](./USER_MANAGEMENT_SECURITY_GAP_ANALYSIS.md) · [Roadmap](./USER_MANAGEMENT_IMPLEMENTATION_ROADMAP.md)

## 0. How to read this document

| Label | Meaning |
|---|---|
| **[V-src]** | Verified by reading the current source |
| **[V-live]** | Verified against the running PostgreSQL or Keycloak, read-only |
| **[V-exec]** | Verified by executing the real service/guard source against in-memory stubs (no database, no network) |
| **[A]** | Assumption, not verified |
| **[R]** | Recommendation |

Paths are relative to the repository root. `BE/` abbreviates `backend/src/`.

## 1. Executive summary

1. **Keycloak is authentication-only today.** The backend verifies the token, then ignores any roles in it (`BE/auth/token-verifier.service.ts`, `VerifiedIdentity` comment). Every authorization decision reads PostgreSQL `user_roles` and `role_permissions`. [V-src]
2. **The approved target is therefore a real migration.** The realm's API client has no service account, so the backend cannot currently call the Keycloak Admin API at all. [V-live]
3. **All five previously reported security issues are real and reproduce.** Nine further scenarios also reproduced. See the security document. [V-exec]
4. **The migration surface is concentrated.** 461 routes are protected by three global guards, and tenant/platform role writes go through one service plus three bootstrap/auto-grant sites. [V-src]
5. **User-facing management is uneven.** The central directory and organization screens use the real API. The Academy team, Corporate team, invitation, application-queue, audit-log and security-settings screens still run on local sample data. [V-src]
6. **Live data volume is tiny** (2 users, 1 corporate, 0 academies, 4 role assignments), so backfill risk is low now and will grow with adoption. [V-live]

## 2. Environment verification

All services in `.env` were reachable on 2026-12-28. No secret value is reproduced here.

| Service | Address | Result |
|---|---|---|
| PostgreSQL 17.12 | `localhost:5432` | Queried inside a `READ ONLY` transaction |
| Keycloak | `192.168.1.143:8080`, realm `vendor-cert` | OIDC discovery HTTP 200 |
| Redis | `192.168.1.143:6379` | TCP open |
| SeaweedFS | `192.168.1.143:8333` | TCP open |
| Mailpit | `192.168.1.143:1025` and `:8025` | TCP open |

### 2.1 What could not be verified

`.env` holds no Keycloak administrator credential and the API client cannot obtain a service token. The following are therefore **unverified** and are the first task of Milestone 02:

- Realm roles and groups that actually exist.
- Client scopes and protocol mappers, including whether a group mapper exists.
- Realm settings in force (email verification, token lifetime, password policy). Section 3 lists what the provisioning script *sets*, not what the server currently *has*.
- The claims in a real user's access token. No user token was requested or used.
- The exact Keycloak version.

## 3. Keycloak: current state

| Item | Finding | Basis |
|---|---|---|
| Issuer | `http://192.168.1.143:8080/realms/vendor-cert`, matches the backend's derived issuer | [V-live] |
| Signing | One RS256 signing key (plus one RSA-OAEP encryption key) | [V-live] |
| PKCE | Mandatory on `vendor-cert-web`; a request without it is rejected | [V-live] |
| Redirect allow-list | A foreign redirect URI returns 400 | [V-live] |
| Self-registration and "forgot password" | Both links are present on the login page | [V-live] |
| Service account on `vendor-cert-api` | **Disabled**: `unauthorized_client: Client not enabled to retrieve service account` | [V-live] |
| Group claim | Not in advertised claims or scopes. The provisioning script creates only an audience mapper | [V-live] + [V-src] `backend/scripts/provision-keycloak-realm.ts` (`ensureAudienceMapper`) |
| Realm roles and groups for VCS | The provisioning script creates none | [V-src] |
| Realm settings the script applies | `registrationAllowed` :134, `verifyEmail` :138, `editUsernameAllowed: false` :140, brute-force protection :141, password policy :145, access token 900 s :147, SSO idle 1800 s :148, SSO max 36000 s :149 | [V-src] |
| Transport | Plain HTTP | [V-live] Acceptable for development only |

**Regression trap.** `ensureApiClient` sends a full `PUT` containing `serviceAccountsEnabled: false` (:211) on every run. If the service account is enabled and this script is later re-run unmodified, it will silently disable it. The script must be updated in the same change. [V-src]

### 3.1 Token verification

`BE/auth/token-verifier.service.ts`: signature and issuer (:42-43), expiry (enforced by `jwtVerify`), subject present, and audience with a fallback that accepts `azp` equal to the API client (:58-60). No role or group claim is read.

## 4. Backend authorization

### 4.1 Request pipeline

`BE/auth/auth.module.ts:31-33` registers three global guards, after a Redis-backed throttler:

| Order | Guard | Decides from | Blind spot |
|---|---|---|---|
| 1 | `AuthGuard` | Token, then `UsersService.syncFromVerifiedIdentity` (`auth.guard.ts:54`) | Checks `status` only, never `deletedAt` |
| 2 | `TenantGuard` | `user_roles.count(status = active)` for the exact organization (`tenant.guard.ts:58`), then organization status (:103, :115) | Never reads `academy_members` or `corporate_employees`, so membership status is ignored |
| 3 | `PermissionGuard` | `user_roles` joined to `role_permissions` (`permissions.service.ts:42`) | Same |
| 4 | PostgreSQL RLS | Transaction-local academy/corporate/user id | Sound as a tenant backstop, but not a role or membership check |

RLS policies compare rows with session settings. They do not read `user_roles`, so retiring that table does not require rewriting tenant policies on business tables. [V-live for the user-management tables]

### 4.2 Verified counts

| Figure | Previously documented | Current source | Note |
|---|---|---|---|
| Roles | 24 | **23** (5 platform, 8 academy, 9 corporate, 1 candidate) | The earlier audit already corrected 24 to 23. The live database also holds 23 |
| Permissions | 86 | **86** (36 platform, 31 academy, 16 corporate, 3 candidate) | Live database matches |
| Business routes | 460 | **461** | One route added since: `POST /platform-admin/ai/blueprint-discovery/:requestId/versions/:versionId/archive` |
| Routes requiring a permission | 414 | **439** | The earlier prose is wrong. Its own per-route table lists only 22 routes without a permission |
| Authentication only | 45 | **21** | As above |
| Public | 1 | **1** | Payment webhook |

Five more routes sit outside `modules/` (`/health`, `/ready`, `/metrics` and two demo-queue routes). Counts come from parsing every `*.controller.ts` with the TypeScript compiler, including class-level decorators.

Ten catalogue permissions are not required by any route: `user.create`, `user.delete`, `taxonomy.manage`, `certification.template.create`, `certification.template.verify`, `certification.template.publish`, `examination.publish`, `moderation.manage`, `corp.admins`, `corp.audit`.

Three of these matter here: there is no user-creation route, no user-deletion route, and `corp.admins` ("Manage corporate admins") is never enforced. The last one is part of why HR can grant Owner.

### 4.3 Role catalogue against the database

Permission counts per role in the live database match `BE/common/security/roles.catalogue.ts` for all 23 roles, for example Super Admin 36, Platform Admin 30, Academy Owner 31, Academy Administrator 30, Academy Manager 19, Corporate Owner 16, HR 3. [V-live]

The catalogue is code, but guards read the *database copy*. A direct edit to `role_permissions` would change real access without a code change. [V-src]

### 4.4 Where roles are written

| Site | Reference | Behaviour |
|---|---|---|
| Candidate auto-grant | `BE/modules/identity/users.service.ts:259` | On first sign-in and on pending-user creation |
| Platform assign / revoke | `BE/modules/identity/role-assignment.service.ts:42` / `:79` | Super Admin only |
| Tenant assign / revoke | same file `:128` / `:193` | Owner protection exists for Academy only |
| Academy Owner bootstrap | `BE/modules/platform-administration/academies-admin.service.ts:347` | On application approval |
| Corporate Owner bootstrap | `BE/modules/corporate/corporate-workspace.service.ts:246` | On approval |
| First Super Admin | `backend/scripts/bootstrap-super-admin.ts:63` | Manual script |

Indirect callers of tenant assignment: Academy add and invite (`membership.service.ts:108`, `:151`), Corporate add and invite (`corporate-employees.service.ts:115`, `:160`), platform bulk import (`bulk-import.processor.ts:113-139`) and Corporate employee import (`employee-import.processor.ts:63`, `:72`).

### 4.5 Component inventory

| Area | Controllers | Services |
|---|---|---|
| Identity | `identity/{auth,me,platform-roles,academy-roles,corporate-roles}.controller.ts` | `users.service.ts`, `role-assignment.service.ts` |
| Directory and lifecycle | `platform-administration/users-admin.controller.ts` | `users-admin.service.ts` |
| Role catalogue | `platform-administration/roles-catalogue.controller.ts`, `academies/academy-roles-catalogue.controller.ts` | `academy-roles-catalogue.service.ts` |
| Academy team | `academies/membership.controller.ts`, `academies/staff.controller.ts` | `membership.service.ts` |
| Academy candidates | `candidates/candidate-academies.controller.ts` | `candidate-academies.service.ts` |
| Corporate team | `corporate/corporate-employees.controller.ts`, `corporate/employee-import.controller.ts` | `corporate-employees.service.ts`, `employee-import.service.ts` |
| Applications | `platform-administration/{academies-admin,academy-application}.controller.ts`, `corporate/{corporate-admin,corporate-application}.controller.ts` | `academies-admin.service.ts`, `corporate-workspace.service.ts` |
| Bulk users | `platform-administration/bulk-import.controller.ts` | `bulk-import.service.ts`, `bulk-import.processor.ts` |
| Audit | `platform-administration/audit-query.controller.ts`, `academies/academy-audit.controller.ts` | `audit/audit.service.ts`, `audit-query.service.ts` |

- **Decorators:** `Public`, `RequirePermission`, `AllowCrossTenant`, `CandidateScope`, `CurrentUser` (`BE/auth/decorators/`), and `SensitiveWrite` (rate limiting).
- **Interceptor:** `ResponseInterceptor` wraps results as `{ success, data }`.
- **DTO validation:** global `ValidationPipe` with `whitelist` and `forbidNonWhitelisted` (`BE/main.ts:35-37`).
- **Repositories/entities:** there is no repository layer. Services use Prisma through `AdminPrismaService` (bypasses RLS) or `TenantContextService` (RLS-bound). Entities are models in `backend/prisma/schema.prisma`.

## 5. Functional gaps against the requirements

| Requirement | Today | Gap |
|---|---|---|
| Directory: search, status, role and organization filters | API supports all of them (`users-admin.service.ts:26-94`) | The screen exposes only search, status and registration date. Role and organization filters read `user_roles` |
| Create or invite platform user | No endpoint. `createPendingUser` creates only a local row | Missing |
| Platform Admin assigns allowed platform roles | Only Super Admin can assign anything (`role-assignment.service.ts:53-58`) | **Conflicts with approved decision 3** |
| Suspend, reactivate | Works locally | Not mirrored to Keycloak; no protection of senior accounts |
| Soft deletion | `users.deleted_at` exists | No route writes it and no guard reads it |
| Academy add, invite, deactivate, remove, history | Endpoints exist | Deactivation does not remove access |
| Corporate add, invite, suspend, terminate, history | Endpoints exist | Suspension does not remove access |
| Ownership transfer | No endpoint | Missing |
| Invitation expiry, revocation, resend, rejection | Enum values exist; `expired` and `revoked` are never written | Missing |
| Admin-initiated password reset | None | Missing |
| Session revocation | Updates local `user_sessions`, which nothing populates | Ineffective, and blocked by a missing grant (section 6.3) |
| Role assignment history | Generic audit rows only | No previous/new values and no dedicated view |

### 5.1 Invitation behaviour today

1. An invite creates a local `users` row with status `pending` (`users.service.ts:185`) and assigns the role **immediately**.
2. No Keycloak account is created and no invitation token exists. Academy invitations send no message. Corporate invitations raise a notification event (`corporate-employees.service.ts:177`), with no acceptance link.
3. The person must register with the same address. The first sign-in links the row by email (`users.service.ts:41-57`).
4. Only Academy invitations are then marked accepted (:64-67). **Corporate invitations stay `invited` permanently.**
5. If the invited person already has an account, the linking branch never runs, so the invitation stays `invited` although access is already live. [V-exec]

### 5.2 Profile drift

On later sign-ins only `lastLoginAt` is updated (`users.service.ts:108-112`). Changes to email, name or email verification in Keycloak never reach VCS. Admin profile edits in VCS never reach Keycloak.

### 5.3 One person, one organization, two relationships

`academy_members` is unique on `(user_id, academy_id)`, and `member_kind` is either `staff` or `candidate`. A candidate of an Academy therefore cannot be added to its staff: `upsertMembership` returns "already a member" (`membership.service.ts:369`). This blocks "add existing registered users" for a common case.

## 6. Live database findings

### 6.1 Data

| Item | Value |
|---|---|
| Users | 2, both active, linked to Keycloak and email-verified; 0 soft-deleted |
| Role assignments | Candidate 2, Super Admin 1, Corporate Owner 1 |
| Active Super Admins | **1**, so the last-Super-Admin risk is immediate |
| Organizations | 1 active corporate, 0 academies |
| Academy applications | 0 |
| Duplicate emails ignoring case | 0 |
| Active organization roles without an active membership | 0 |
| Active members without a role | 0 |
| Tracked sessions | 0 |
| Migrations | 33 applied, 0 failed or rolled back, matching the repository |

### 6.2 Audit log

16,366 rows, of which **16,318 (99.7%) have no actor**. The rows are consistent with automated tests having run against this shared database and their users being deleted later: there are 2,053 `identity.sync.created` events against 2 current users. Two consequences:

- Hard deletion destroys audit attribution. This supports soft deletion and storing an actor snapshot.
- Test suites must not run against this database during the migration. [R]

### 6.3 Privileges

- `audit_logs`: `app_admin` can insert and select only. Append-only is genuinely enforced for the application connections. The table owner can still modify it.
- `user_sessions`: `app_admin` has `SELECT` and `DELETE` but **not `UPDATE`**. `UsersAdminService.revokeSessions` runs `updateMany` on that connection (`users-admin.service.ts:195`), so PostgreSQL should reject it with a permission error. No `user.sessions.revoke` audit event exists, which is consistent. The endpoint was not called. [V-live for the grants]
- `users`, `academies` and `corporate_accounts` have no RLS, and `app_user` has full write access to them. Isolation of those tables depends on application code.

### 6.4 Requested tables that do not exist under those names

| Brief name | Actual |
|---|---|
| `organizations` | `academies` and `corporate_accounts` |
| `organization_memberships` | `academy_members` and `corporate_employees` |
| `invitations` | None. Columns `invitation_status` and `invited_by_user_id` on the membership tables |
| organization applications | `academy_applications`, plus `_documents` and `_events`. **Corporate has none**; the application is the `corporate_accounts` row in `pending_approval` |

## 7. Application approval: Academy and Corporate compared

| Aspect | Academy | Corporate |
|---|---|---|
| Separate application record | Yes | No |
| Review states | pending, under review, more information, approved, rejected | `pending_approval` only |
| Reject | Yes, reason required | **No action exists.** A pending corporate cannot be rejected or terminated |
| Request information | Yes | No |
| Reviewer and decision reason stored | Yes | Only in audit metadata |
| Conflict-of-interest check | Yes (`academies-admin.service.ts:391`) | **None** |
| Approve also activates | No, activation is separate | Yes, immediately |
| Applicant notified | Yes | No |
| Pending filter | `/platform-admin/academies/pending` | The service accepts `status`, but the controller binds only the pagination DTO (`corporate-admin.controller.ts:28`), so it is unreachable |
| Who may approve | `academy.approve`: Super Admin **and Platform Admin** | `corporate.approve`: Super Admin **and Platform Admin** |

Both violate approved decision 5 (Super Admin only). Neither grants Owner before approval, which is correct. The applicant has no endpoint or screen for viewing application status.

## 8. Frontend audit

### 8.1 Screens

| Requirement area | Screen | Route | Data source |
|---|---|---|---|
| User Directory | `src/features/admin/core/users.tsx` | `/admin/users` | **Real API** |
| User detail | same file | `/admin/users/:id` | **Real API**: overview, access, activity, security tabs |
| Platform role assignment | `src/services/auth/SuperAdminRoles.tsx` | `/admin/real-roles` | **Real API**, outside the admin workspace |
| Organizations and per-organization approval | `src/features/admin/core/orgs.tsx` | `/admin/organizations` | **Real API** |
| Admin dashboard | `src/features/admin/core/dashboard.tsx` | `/admin/dashboard` | **Real API** |
| Organization self-application | `src/services/auth/OrganizationApplication.tsx` | `/apply/organization` | **Real API** |
| Password and security link | `src/app/unified/AccountSecurity.tsx` | Account screens | **Real**, opens the Keycloak account console |
| Academy application queue | `src/features/admin/operations/verify.tsx` | `/admin/academies` | Sample data (`APPS0`) |
| Platform audit log | `AuditLogs` in `src/features/admin/finance/settings.tsx:377` | `/admin/settings/audit-log` | Sample data (`AUDIT0`) |
| Platform security settings | `SecuritySettings`, same file `:327` | `/admin/settings/security` | Sample data; labelled "Not enforced in this prototype" |
| Academy team, invitations | `src/features/vendor/organization/team.tsx` | `/academy/team` | Sample data |
| Academy roles, matrix, history | `src/features/vendor/organization/roles.tsx` | `/academy/roles` | Sample data, **including a custom role editor that is out of scope** (`RoleEditor` :171) |
| Corporate employees, import, departments, roles | `src/features/corporate/portal/people.tsx` | `/corporate/...` | Sample data |
| Permission matrix (platform) | None | None | Missing |

Only seven files under `src/features` call the API client: three in `admin/core` and four in `admin/blueprints`.

### 8.2 Findings that affect the redesign

1. **Duplicate approval surfaces.** The sidebar's "Academy Verification" shows sample data while real approvals happen in Organization Management.
2. **Capabilities are reusable.** The sample Academy screens already contain last-owner and ownership-transfer dialogs (`team.tsx:30`, `:46`) and a matrix (`roles.tsx:271`). Their layout can be kept and rewired.
3. **Multi-organization roles are flattened.** `src/services/auth/access.ts:52-56` merges roles from all organizations and opens the workspace with the most senior. An Owner in A who is a Reviewer in B sees Owner-level navigation. The backend still authorizes each request, so this is a display defect.
4. **Contexts carry ids only.** `GET /me/contexts` returns no organization name, status or membership status, so a real organization switcher cannot be built from it.
5. **Refusals look like outages.** `AuthProvider.tsx:122-130` maps every failure, including 401 and 403, to "temporarily unavailable". A suspended user is told to retry.
6. **Contexts are not refreshed on token renewal** (`AuthProvider.tsx:143-152` updates only the user). This becomes important once roles live in the token.
7. **Registration relies on a private library member** (`oidc.ts:67`). Keycloak advertises `prompt=create` [V-live], a standard replacement.
8. **Sample team data lives in browser storage** (`src/services/auth/identity.ts:63-70`), so team changes made on those screens are never real and can carry over between accounts used in the same browser.

## 9. Existing Keycloak documents: inconsistencies

| Existing statement | Current finding |
|---|---|
| 24 roles (milestone brief; audit §13 "24 realm/client roles") | 23. The older audit fixed its table but left one "24" in §13 |
| 414 / 45 / 1 routes | 439 / 21 / 1 |
| Group names are slugs of role names, such as `Academy-Owner` | This brief specifies `Owner`, `Instructor`. The brief wins; see the target architecture for the explicit mapping |
| Candidate role granted by an Admin API call at first sign-in | Not recommended: the first token would lack the role. Use a Keycloak default role instead |
| `user_roles` rows act as a pending-grant queue | Replace with explicit invitation and provisioning tables |
| "Any Platform Admin approves" applications | Superseded: Super Admin only |
| `TenantGuard` checks group plus organization status | Incomplete: must also check VCS membership status, or issues 3 and 4 survive the migration |
| Backend role-granting call sites already covered | Employee CSV import is also a path to Corporate Owner |

The core of the earlier design still holds: static policy in code, assignments in Keycloak, groups for tenant scope, and a revocation timestamp. This design builds on it. Those documents were not modified.

## 10. Dependencies and regression risks

| Dependency | Risk if mishandled |
|---|---|
| Three global guards protect 439 routes | A defect affects the whole API; needs a shadow stage before enforcement |
| Candidate role auto-grant | Candidate registration and examination access break if the role is missing from tokens |
| `user_roles` used for non-authorization reads: owner notifications (`academies-admin.service.ts:323`), conflict check (:398), directory filters and role lists (`users-admin.service.ts:49-64`, `:153`), member detail | Silent empty results after the table stops being written |
| Unique `(user_id, academy_id)` on `academy_members` | Changing it affects every `userId_academyId` lookup |
| Token renewal in open tabs | Role changes appear stale or cause request failures |
| Provisioning script `PUT` | Can revert new Keycloak settings |
| Shared development database used by tests | Pollutes audit data and can corrupt migration checks |
