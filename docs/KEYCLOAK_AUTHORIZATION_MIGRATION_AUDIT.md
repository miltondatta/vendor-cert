# Keycloak Authorization Migration — Dependency Audit

**Revision note (2026-12-26, design review pass):** corrected after
`KEYCLOAK_AUTHORIZATION_FINAL_DESIGN_REVIEW.md` found this document's role
count (stated as 24) was actually 23, and its route counts in §9 (derived
from a route-matrix extraction script that at the time missed class-level
`@RequirePermission` decorators) undercounted permission-protected routes.
Both are corrected in place below; see the final design review document
for how each was found.

**Date:** 2026-12-26. **Branch:** `backend`. **Supersedes:** the authorization
section of `KEYCLOAK_AUTHORIZATION_ARCHITECTURE_AUDIT.md` (2026-12-26,
earlier the same day) — that audit's finding stands (Keycloak was
authentication-only, authorization was fully database-backed), but its
recommended resolution ("keep the database engine") has been explicitly
superseded by the user's follow-up instruction: **Keycloak is now the
confirmed single source of truth for both authentication and authorization.**
This document is the required dependency map and migration plan before any
code is touched, per that instruction's own explicit caution: "do not start
deleting existing authorization code before understanding all dependencies."

**This document inspects and maps. It changes nothing.** Design is in
[`KEYCLOAK_AUTHORIZATION_DESIGN.md`](./KEYCLOAK_AUTHORIZATION_DESIGN.md);
the full per-route matrix is in
[`KEYCLOAK_AUTHORIZATION_MIGRATION_MATRIX.md`](./KEYCLOAK_AUTHORIZATION_MIGRATION_MATRIX.md).

---

## 1. Roles currently defined in PostgreSQL

Not ad hoc — a fully catalogued, documented system, seeded by
`prisma/seed.ts` from two static TypeScript files
(`backend/src/common/security/roles.catalogue.ts`,
`permissions.catalogue.ts`). **23 system roles, 86 permissions**
(corrected from an earlier "24" after direct re-extraction confirmed
5+8+9+1 = 23 — see the final design review):

| Scope | Roles | Count |
|---|---|---|
| Platform | Super Admin, Platform Admin, Template Reviewer, Platform Support, Finance Administrator | 5 |
| Academy | Academy Owner, Academy Administrator, Academy Manager, Question Manager, Examination Manager, Instructor / Question Author, Reviewer, Finance Manager | 8 |
| Corporate | Owner, Admin, HR, Training Manager, Finance, Department Manager, Analyst, Employee, Read-only | 9 |
| Candidate | Candidate | 1 |
| Scope totals (permissions) | platform 36, academy 31, corporate 16, candidate 3 | 86 |

Every role's permission set is explicit and hand-reasoned (see each role's
own `note` in `roles.catalogue.ts`, e.g. why Reviewer holds `exam.grade` but
not `result.release`, why Employee holds zero org-wide permissions). **This
is the exact model to preserve in Keycloak** — the audit found no
undocumented or orphaned role.

## 2. Permissions currently defined in PostgreSQL

`permissions.catalogue.ts` (648 lines, mostly design-rationale comments
tracing which milestone added which permission and why) — 86 entries, each
`{ id, category, label, scope }`. This is pure reference data: a permission
string's meaning never changes per-user or per-tenant. **This file can be
kept, verbatim, as a static in-code policy table under the new
architecture** — it is not "role/permission administration," it is the
fixed definition of what each role name means, no different in kind from an
enum. Removing it and inventing the mapping from scratch in Keycloak policy
language would be pure risk for no safety benefit; the design doc keeps it
as-is and makes Keycloak responsible only for *which roles a user holds*,
not for re-deriving what already exists.

## 3. How users receive roles today

- **Candidate** (every account, automatically): `UsersService.syncFromVerifiedIdentity`
  → `grantCandidateRole` — on first verified token, inserts one `user_roles`
  row, scope `candidate`, no tenant id. This is the one piece of
  authorization logic the application itself decides unconditionally, with
  no human approval step.
- **Platform roles** (Super Admin, Platform Admin, etc.): `RoleAssignmentService.assignPlatformRole`,
  called only from `PlatformRolesController` (itself gated
  `@RequirePermission('role.manage')` **and** a hard-coded
  Super-Admin-only check inside the service, so `role.manage` alone is not
  sufint — see the service's own comment) or from
  `backend/scripts/bootstrap-super-admin.ts` (the one-time, manual, DB-direct
  bootstrap for the very first Super Admin, never automatic).
- **Academy/Corporate-scoped roles**: `RoleAssignmentService.assignTenantRole`,
  called from `AcademyRolesController`/`CorporateRolesController` (an
  existing Owner-equivalent granting a role to someone else in their own
  tenant — self-assignment forbidden), **or** automatically by
  `AcademiesAdminService`'s `bootstrapOwner` / the Corporate equivalent in
  `CorporateWorkspaceService.setStatus('approve', ...)`, the instant a real
  Platform Admin approves a registered Academy/Corporate application. This
  bootstrap exists specifically to solve a chicken-and-egg lockout (a
  newly-approved tenant would otherwise have no member who could ever
  assign anyone a role in it) — documented at the top of
  `academies-admin.service.ts`.
- **Self-service applications** (built earlier this same day): `POST /academies/apply` /
  `POST /corporate/apply` (`AcademyApplicationController`/
  `CorporateApplicationController`) create only a pending, unapproved
  application/account row, naming the caller as applicant — no role is
  granted at this step; the bootstrap above fires only on the later,
  separate approval action.

## 4. How roles are associated with permissions today

`role_permissions` join table, populated at seed time from
`roles.catalogue.ts`'s static arrays — never modified at runtime by any
request. A user's *effective* permissions are computed by
`PermissionsService.hasPermission(userId, permission, { academyId,
corporateId, candidate })`: find the user's `user_roles` rows matching the
given tenant scope (or none, for platform scope), join to
`role_permissions`, check if `permission` is among them.

## 5. Platform-level authorization today

No `academyId`/`corporateId` in the request path (or `@AllowCrossTenant()`
present, which forces platform-scope resolution even when a tenant id *is*
in the path — used for platform-admin actions like
"`academy.approve`" that target a tenant without the actor being a member of
it). `PermissionGuard` resolves the permission at platform scope by looking
for a `user_roles` row with `academyId: null, corporateId: null`.

## 6. Academy and Corporate authorization today

`TenantGuard` (Layer 3) requires a real `user_roles` row for the *exact*
`:academyId`/`:corporateId` in the path — a non-member gets `404`, not
`403`, so a tenant's existence is never revealed to a non-member.
`PermissionGuard` (Layer 2) then separately checks the specific permission
within that same tenant scope. Both layers query the database on every
request; neither trusts the path parameter alone.

## 7. How tenant context is resolved today

Entirely from the URL path (`:academyId`/`:corporateId`), never from a
request body or header, validated against the database on every single
request (no caching of "which tenant is this user currently in" anywhere) —
`tenant-param.ts`'s `tenantParam()` helper plus `TenantContextService`
(sets the Postgres session variable RLS policies read, via the
`TenantPrismaService`/`AdminPrismaService` split).

## 8. How the current guards evaluate permissions

Four-layer pattern (`docs/backend/RBAC_DESIGN.md` §4, enforced via global
`APP_GUARD`s in `app.module.ts`, in this order):

1. `AuthGuard` — validates the Keycloak JWT (signature/issuer/audience/expiry via JWKS), JIT-syncs the local `User` row, attaches `request.user` (local app id, not Keycloak claims).
2. `TenantGuard` — if the path has `:academyId`/`:corporateId` and no `@AllowCrossTenant()`, requires a real membership row for that exact tenant.
3. `PermissionGuard` — if the route has `@RequirePermission(...)`, requires the resolved permission in the resolved scope.
4. PostgreSQL Row-Level Security — a second, independent enforcement of the same tenant boundary at the database connection level (`app_user` vs `app_admin` roles), so even a code bug in layers 2/3 cannot leak cross-tenant rows.

## 9. Which APIs depend on database-backed role assignments

**All of them**, transitively, through `PermissionsService`/`TenantGuard`
querying `user_roles`/`role_permissions`. Measured directly from source
(not estimated) via a small parser script written for this audit
(`route_matrix_raw.csv`, full detail in the migration matrix doc):

- **460** business routes across every controller under `src/modules`.
- **414** carry an effective `@RequirePermission(...)` requirement — either on the route method itself, or inherited from a class-level decorator on its controller (`PermissionGuard`'s own `getAllAndOverride` precedence — see the final design review, §6, which found and fixed an earlier undercount here of 166 routes). Each one, today, is a `user_roles`/`role_permissions` database query.
- **45** require only authentication (no specific permission) — still depend on `AuthGuard`'s JIT sync, but not on `user_roles` directly, unless they separately call `PermissionsService.getUserContexts` (e.g. `GET /me/contexts`, the Super Admin role screen) or sit behind `TenantGuard` (any route with `:academyId`/`:corporateId`, regardless of permission).
- **1** explicitly `@Public()`.

(460 is the real, current count — the earlier session's "372" figure, cited
in this brief, was an approximation from before several routes were added
this same day; the matrix doc is the authoritative, source-derived count,
regenerated after the final design review's class-level-decorator fix.)

## 10. Which frontend components depend on local roles or permissions

- `src/services/auth/AuthProvider.tsx` — `MeContexts` type (`platformRoles`,
  `academies[].roleNames`, `corporates[].roleNames`, `isCandidate`), fetched
  from `GET /me/contexts`, itself backed by `PermissionsService.getUserContexts`
  (database).
- `src/services/auth/SuperAdminRoles.tsx` — the real role-administration
  screen (`/admin/real-roles`), calling `PlatformRolesController`/
  `RolesCatalogueController`/`UsersAdminController` — entirely an
  application-side role-management module, built in direct response to the
  *previous* instruction's request. **This is the single clearest target
  for removal/replacement** under the new instruction (§6 below).
- `src/app/toolbar.tsx` — shows a "Role admin" link only when
  `contexts.platformRoles.includes('Super Admin')`.
- `src/app/App.tsx` — computes `isSuperAdmin` from the same `contexts` value.
- `src/app/AuthenticatedApp.tsx` — gates `/admin/real-roles` and
  `/apply/organization` on `contexts`/`me.registrationType`.
- The prototype's own persona/workspace picker (`src/data/domain/personas.ts`,
  `src/app/App.tsx`'s `meta.person`/`meta.role` state, rendered from
  `src/app/Landing...` — not from `contexts` at all) is a **separate,
  pre-existing, already-disclosed** gap (seed-data-driven, not backed by
  any real authorization source, DB or Keycloak) — flagged again in §12 for
  completeness, addressed in the design doc §7.

## 11. How self-service Academy/Corporate applications are approved today

Unchanged by this instruction's scope and **worth preserving exactly as
designed** (brief §7 explicitly asks for this): `POST /academies/apply` /
`POST /corporate/apply` create a pending record naming the real caller as
applicant. A Platform Admin reviews it through the pre-existing
`platform-admin/academies`/`platform-admin/corporate` endpoints
(`mark-under-review` → `approve`/`reject`/`request-information` →
`activate`). The **only** part of this flow that is itself an
authorization-granting action is the bootstrap step inside `approve()`
(academies) / inside `setStatus('approve', ...)` (corporate) — today a
direct `user_roles` insert; under the new architecture this one call site
becomes a Keycloak Admin API group-membership write instead (design doc
§5). Nothing about the review workflow, the queue, or the decision UI
needs to change.

## 12. How the existing 460 routes are protected (and the real risk of migrating them)

Every one of them is protected by the *same three reusable guards*, not by
460 independent checks — this is the single fact that makes migration
tractable rather than a 460-site rewrite. `AuthGuard`/`TenantGuard`/
`PermissionGuard` are global (`APP_GUARD` in `app.module.ts`); a route
"opts in" only by way of a decorator (`@RequirePermission`,
`@AllowCrossTenant`, `@CandidateScope`) that the guards read via
`Reflector`. **This means migrating authorization is primarily a matter of
changing what those three guards (and the services they call) read their
data from — `user_roles` vs. a validated JWT's claims — not of touching
every controller file.** The full enumeration (every route, its current
permission, cross-tenant/candidate-scope modifiers) is the companion matrix
document; no route in it requires an individually bespoke migration path.

## 13. Dependency summary — what changes, what doesn't

**Must change (becomes Keycloak-sourced):**
- `UsersService.grantCandidateRole` → Keycloak Admin API realm-role grant.
- `RoleAssignmentService.assignPlatformRole/revokePlatformRole/assignTenantRole/revokeTenantRole` → Keycloak Admin API (realm role / group membership) calls.
- `AcademiesAdminService.bootstrapOwner` and the Corporate equivalent → Keycloak Admin API group-membership write.
- `PermissionsService.hasPermission/getUserContexts` → resolve from the validated JWT's `realm_access.roles`/`groups` claims (static `roles.catalogue.ts` lookup), not from `user_roles`/`role_permissions` queries.
- `TenantGuard` → validate tenant membership from the JWT's `groups` claim (does this user's token actually carry a group under `/academies/<id>/...` or `/corporates/<id>/...`), not from a `user_roles` row.
- `TokenVerifierService`/`VerifiedIdentity` → extract `realm_access.roles` and `groups` claims (currently extracts neither — confirmed, see `KEYCLOAK_AUTHORIZATION_ARCHITECTURE_AUDIT.md` §4).
- `/admin/real-roles` (`SuperAdminRoles.tsx`) → repurposed to call Keycloak Admin API (through a new, narrow backend proxy — the frontend must never hold Keycloak admin credentials) instead of the existing app-database endpoints.
- Keycloak realm/client config → service account on `vendor-cert-api` (currently `serviceAccountsEnabled: false`, confirmed by reading `provision-keycloak-realm.ts`), `realm-management` roles for that service account, a group-membership protocol mapper, 24 realm/client roles, the group tree for existing Academies/Corporates.

**Must NOT change (business data, preserved as-is):**
- `roles.catalogue.ts`/`permissions.catalogue.ts` — kept as static, in-code policy reference (§2).
- `AcademyApplication`/`CorporateAccount`/`AcademyMember`/`CorporateEmployee`/etc. — business relationship records, not authorization.
- The entire approval-workflow state machine (`pending_review` → `under_review` → `approved`/`rejected` → `active`) — only its one bootstrap side-effect changes where it writes.
- `AuthGuard`'s JWT signature/issuer/audience/expiry validation — already real, already correct, unrelated to this migration.
- Candidate/Company-Academy signup UI and the self-service application screens built earlier today.

**Existing database tables requiring a decision (see design doc §8 and migration matrix doc for the staged plan — not touched in this audit):**
`roles`, `user_roles`, `role_permissions`. All contain exactly the kind of
data this instruction calls "an independent application-side role and
permission management system" — the audit's conclusion is that they stop
being read for authorization decisions, but are not safe to drop until
every one of the 460 routes has been verified against the new Keycloak-driven
guards (brief §10/§13.14) and a reconciliation pass has confirmed no
existing user's access silently regresses.
