# Keycloak Authorization Architecture Audit

**Date:** 2026-12-26. **Branch:** `backend`. **Scope:** verify runtime integration
(not just the presence of config files), and reconcile the current architecture
against a new brief's requirement that Keycloak be "the single source of truth
for authentication, roles, and permissions."

**Headline finding, stated up front because it governs everything below:**
Keycloak is genuinely, verifiably integrated for **authentication** — this is
real, tested, and already in production-quality shape. But **authorization**
(roles, permissions, tenant scoping) has never been a Keycloak concern in this
codebase. It is, and always has been, a dedicated, carefully designed,
database-backed RBAC engine inside the NestJS backend — built across several
already-approved milestones, covering 372 permission-gated routes and the
platform's entire Academy/Corporate tenant-isolation model. This is a direct,
structural conflict with the new brief's central requirement, not a styling
difference. See §13 "The central conflict" before reading further.

---

## 1. Current authentication architecture

Authorization Code + PKCE against a real, provisioned Keycloak realm
(`vendor-cert`), two OIDC clients (`vendor-cert-api` confidential/backend-only,
`vendor-cert-web` public/PKCE), `oidc-client-ts` on the frontend, JWKS-based
signature/issuer/audience/expiry validation on the backend. This was built,
verified live end-to-end (including real email verification through the
environment's own mail-catcher), and documented in this repo's own
`docs/AUTHENTICATION_AUDIT_REPORT.md` and
`docs/AUTHENTICATION_IMPLEMENTATION_REPORT.md` earlier in this effort. Nothing
in this new audit found reason to revise that: it is real, not just configured.

## 2. Is Keycloak actually integrated? YES, for authentication

Verified by reading the actual runtime code paths, not inferred from `.env`:

- `src/services/auth/oidc.ts` builds a real `UserManager` (`oidc-client-ts`)
  against `VITE_KEYCLOAK_URL`/`VITE_KEYCLOAK_REALM`/`VITE_KEYCLOAK_CLIENT_ID`.
- `backend/src/auth/token-verifier.service.ts` fetches the realm's real JWKS
  and verifies signature/issuer/audience/expiry on every request.
- `backend/src/modules/identity/auth.controller.ts`'s `logout()` calls
  Keycloak's own end-session endpoint with the public client id (fixed this
  session — see `AUTHENTICATION_IMPLEMENTATION_REPORT.md` §6).
- Live, this-session verification: real registration, real Keycloak-enforced
  email verification, real sign-in, real sign-out (confirmed the Keycloak
  session is actually revoked, not just local tokens cleared — a fresh sign-in
  attempt afterward requires real credentials again, not an auto-resumed SSO
  session).

## 3. Which frontend components use Keycloak

- `src/services/auth/oidc.ts` — the OIDC client itself (login, registration,
  callback handling, logout/end-session, password-reset URL, account-console
  URL).
- `src/services/auth/AuthProvider.tsx` — holds session state, exposes
  `login/logout/register/resetPassword/manageAccount/retry`, calls the real
  backend `GET /me` and `GET /me/contexts` with the access token.
- `src/services/auth/AuthGate.tsx`, `src/app/AuthenticatedApp.tsx` — the
  mandatory gate wrapping the entire application (`src/main.tsx`'s root): no
  route or business code renders before a real session is confirmed.
- `src/services/auth/SuperAdminRoles.tsx` — **does not** use Keycloak itself;
  it calls the backend's own app-database role-assignment API. Flagged here
  because §13 is precisely about this file.

## 4. Which backend components validate Keycloak tokens

- `backend/src/auth/token-verifier.service.ts` — the actual verification:
  signature against JWKS (`RemoteJwksResolver` live, `LocalJwksResolver` for
  tests), issuer, audience, expiry (`exp`), not-before is covered by the
  underlying `jose` library's standard claim validation.
- `backend/src/auth/auth.guard.ts` (Layer 1 of the documented four-layer
  enforcement pattern) — runs on every request via `APP_GUARD`, rejects a
  missing/invalid/expired token with `401` before any handler runs.
- `VerifiedIdentity` (what a validated token actually yields) is exactly:
  `{ sub, email, emailVerified, firstName, lastName, raw }` — **no roles, no
  permissions, no group claims are read from the token at all.** Confirmed by
  reading the interface directly
  (`backend/src/auth/token-verifier.service.ts:7-14`) and by grepping the
  entire backend for `realm_access`/`resource_access` (Keycloak's own
  claim names for realm/client roles): zero matches anywhere in `src/`.

## 5. Do roles and permissions come from Keycloak or the application database?

**Entirely the application database.** This is the audit's central finding.

- `UsersService.syncFromVerifiedIdentity` (JIT identity sync) auto-grants
  exactly one role, `Candidate`, to a brand-new identity, by writing a row to
  the app's own `user_roles` table (`grantCandidateRole`). Nothing here reads
  or writes anything in Keycloak beyond the identity (`sub`) itself.
- `backend/src/auth/permission.guard.ts` (Layer 2) calls
  `PermissionsService.hasPermission(request.user.id, requiredPermission, {
  academyId, corporateId, candidate })` — `request.user.id` is the **local**
  app user id, and the permission check queries the app's own
  `roles`/`permissions`/`role_permissions`/`user_roles` tables, scoped by
  `academyId`/`corporateId` for tenant isolation. This is confirmed by
  reading the guard directly: there is no code path from a JWT claim to a
  permission decision anywhere in this backend.
- `backend/src/modules/identity/role-assignment.service.ts` is the entire
  role-assignment engine: `assignPlatformRole`/`revokePlatformRole`
  (platform-scope, Super-Admin-only), `assignTenantRole`/`revokeTenantRole`
  (Academy/Corporate-scope, Owner-only for Academy Owner specifically). All
  of it writes to `user_roles` rows in Postgres. None of it calls the
  Keycloak Admin REST API.
- Scale: `grep -rc RequirePermission` across every controller totals **372**
  permission-gated routes, each resolved against this same database-backed
  engine. This is not a small or incidental piece of the backend — it is the
  authorization backbone of the entire platform, built and approved across
  Milestones 03–05 (`docs/backend/RBAC_DESIGN.md`'s "four-layer enforcement
  pattern": AuthGuard → TenantGuard → PermissionGuard → row-level security).
- PostgreSQL Row-Level Security (RLS) policies themselves are keyed off this
  same app-level tenant/role model (`academyId`/`corporateId` on `user_roles`,
  enforced via the `app_user`/`app_admin` connection split) — tenant isolation
  is implemented *through* this database model, not alongside it.

**Conclusion:** Keycloak in this codebase has never been asked to be an
authorization source — by original design, not by omission. The existing,
tested, approved architecture is "Keycloak for authentication, Postgres-backed
RBAC for authorization," not "Keycloak for both."

## 6. Do the two signup options (Candidate / Company-Academy) already exist?

**No.** `AuthProvider.register()` → `startRegister()` in `src/services/auth/oidc.ts`
sends the browser straight to Keycloak's own generic
`/protocol/openid-connect/registrations` page (email, password, first/last
name only) with no type selector at all, and no way to carry a chosen type
through to the backend. There is exactly one registration path today, and it
always results in the same single `Candidate` role for everyone (§5 above).
This is a real, legitimate, implementable gap — see §14.

## 7. How Candidate registration currently works

Register via Keycloak's hosted form → realm's own `verifyEmail: true` policy
enforced → return to the app → `AuthProvider` exchanges the code, calls
`GET /me`/`GET /me/contexts`, which JIT-provisions a local `users` row and
grants the global `Candidate` role automatically. Verified live this session,
including a real concurrency bug found and fixed in this exact path (two
concurrent first-request calls racing to create the same user row — see
`AUTHENTICATION_IMPLEMENTATION_REPORT.md` §6).

## 8. How Company/Academy registration currently works

**It does not exist as a self-service flow at all.** Investigated directly:

- `RegisterAcademyDto`'s own doc comment: "Brief §8 'Academy registration'
  fields, admin-initiated (Platform Administration owns this workflow in
  Milestone 04 — a self-service applicant portal is a later milestone's
  concern)."
- `AcademiesAdminController`'s `POST /platform-admin/academies` (the only way
  an Academy row is ever created) requires the `academy.manage` permission —
  held only by Super Admin/Platform Admin, never a plain signed-up user.
- The `AcademyApplication` Prisma model (`applicantUserId`, `status:
  pending_review`) is a **child** of an already-existing `academyId` — it is
  the review/approval workflow for an Academy a Platform Admin has already
  registered, not a candidate-initiated "I want to register my organization"
  request. There is no endpoint anywhere that lets an authenticated, non-admin
  user create an Academy or Corporate record naming themselves as applicant.
- Corporate registration is architecturally identical:
  `CorporateAdminController`'s `POST /corporate` also requires
  `corporate.manage` (admin-only).

**Conclusion:** building a genuine "sign up as Company/Academy" flow that ends
in a real pending organization application is not a signup-screen tweak — it
is new backend surface area (a self-service application endpoint, most likely
reusing `AcademyApplication`'s shape but let a non-admin submit one) that does
not exist today in any form. See §14.

## 9. How login and logout currently work

Covered fully, and already verified live end-to-end this session, in
`docs/AUTHENTICATION_IMPLEMENTATION_REPORT.md` §2–3. No changes found needed.

## 10. How the application currently determines user scope

Two different mechanisms, and this matters:

- **Which routes are reachable at all**: real, backend-enforced, and correct
  — `AuthGuard` blocks every request without a valid token; `PermissionGuard`
  blocks every `@RequirePermission` route without the matching app-database
  permission; this cannot be bypassed from the frontend.
- **Which *workspace UI* a signed-in user is shown** (Candidate vs Academy vs
  Corporate vs Admin screens): **still driven by the frontend's own fictional
  "persona" state** (`src/data/domain/personas.ts`, `meta.person`/`meta.role`
  in `src/app/App.tsx`), not by the real, authenticated user's actual
  `contexts.platformRoles`/`academies`/`corporates`/`isCandidate` values from
  `GET /me/contexts`. This was already disclosed honestly in this session's
  earlier audit (`AUTHENTICATION_AUDIT_REPORT.md` §6/§7) as the "business-data
  integration gap," and a prior pass removed the most visible *prototype
  branding* around it (the "VCS Interactive Prototype" badge, "Demo Journeys",
  "Reset demo data", the fictional sidebar sign-out widget) without changing
  this underlying mechanism. It remains the single largest gap against §4 of
  the new brief ("the application must determine the user's application scope
  from validated Keycloak authorization information") — except that, per §5
  above, the *validated* authorization information actually lives in the app
  database, not in Keycloak, so the literal instruction as written cannot be
  satisfied without first resolving §13's conflict.

## 11. Can the Super Admin manage authorization through Keycloak?

**No, and under the current architecture, they structurally cannot.** Keycloak
has no visibility into the app's `roles`/`user_roles` tables, so granting a
role in Keycloak's own admin console would do nothing — the backend never
reads it (§4, §5). The only way to grant an app role today is the backend's
own `role-assignment.service.ts` API, called either by the
`npm run db:bootstrap-super-admin` script (one-time, manual, DB-direct — the
documented way to create the *first* Super Admin) or by an existing Super
Admin through `PlatformRolesController` (`POST/DELETE /platform/users/:id/roles`).

**This is exactly the "separate Role Management module" the new brief
prohibits** — and it is also exactly what was built, at the user's own
explicit request, in the turn immediately before this audit began
(`src/services/auth/SuperAdminRoles.tsx`, reachable at `/admin/real-roles`,
calling the backend's real role-assignment API; verified live: granted and
revoked "Platform Admin" on a real account, confirmed in the backend log).
See §13.

## 12. Demo, mock or bypass authentication mechanisms

None found, in either this pass or the earlier one this session. Specifically
checked again for this audit:

- No hardcoded demo credentials anywhere in backend source or
  `prisma/seed.ts` (the seed script's own doc comment: "Deliberately does NOT
  create a default Super Admin user/assignment — see
  `scripts/bootstrap-super-admin.ts` for that controlled, separate step").
- No authentication-bypass flag, no mock-login code path, no route that skips
  `AuthGuard` except explicit, legitimate `@Public()` routes (health check,
  the payment webhook) and the `/design-system` static reference page (which
  is documentation, not application functionality, and was an intentional,
  disclosed decision in the earlier audit).
- The two real accounts that exist (`candidate.demo@vendorcert.local`,
  `browser.test.account@vendorcert.local`, `mdatta@vendorcert.local`) are all
  real Keycloak-registered, real-password accounts created this session for
  verification/administration — never fabricated, never hardcoded into
  source, their passwords never written to a file or committed. The first is
  Candidate-only by design (auto-granted); the latter two currently hold
  Super Admin, granted via the documented manual bootstrap script.
- `backend/test/support/test-jwt.ts` / `LocalJwksResolver` sign test-only JWTs
  with a locally generated key pair for the e2e suite — this cannot be
  reached outside the test process (it is not wired into any runtime guard;
  `TokenVerifierService` only ever talks to the real `RemoteJwksResolver`
  outside of tests), so it cannot leak into production.

## 13. The central conflict — read before any further implementation

Two things are true at once, and they cannot both be satisfied without a
decision from the user:

1. **The existing, approved, already-tested backend architecture** is a
   database-backed RBAC engine: 372 permission-gated routes, a four-layer
   enforcement pattern, PostgreSQL RLS keyed to it, built across
   already-approved Milestones 03–05, and documented in this repo's own
   `docs/backend/RBAC_DESIGN.md`. Keycloak was deliberately scoped to
   authentication only.
2. **The new brief's entire Section 1, 4, and 11.2** requires the opposite:
   Keycloak as "the single source of truth for authentication, roles, and
   permissions," explicitly forbidding "a separate Role Management or
   Permission Management module," and requiring the Super Admin to manage
   authorization "through Keycloak's administration capabilities" instead.

These are not reconcilable by a small code change. Moving roles/permissions
into Keycloak so that its admin console actually becomes authoritative would
mean, at minimum: modeling Academy/Corporate-scoped roles in Keycloak (its
realm/client roles have no native per-tenant scoping — this typically means
Keycloak **groups**, one per Academy/Corporate, with group-mapped roles, plus
custom group-attribute or mapper work to get `academyId`/`corporateId` into
the token); rewriting `PermissionGuard`/`PermissionsService` to resolve
permissions from JWT claims instead of the database; deciding what happens to
372 existing `@RequirePermission` call sites and the RLS policies built on
the current model; and a full re-verification of tenant isolation under the
new model. This is a multi-milestone-scale re-architecture of already-approved,
working infrastructure — not something to start without explicit confirmation,
per both this brief's own "ambiguous/destructive decision" exception and this
agent's standing instructions about large, hard-to-reverse changes to tested
systems.

Separately, and more immediately concrete: the `SuperAdminRoles.tsx` screen
built in the turn just before this audit is precisely the kind of
application-side role-management module the new brief says must not exist.
It was built because the *existing* architecture (database-backed roles)
structurally requires *some* app-level way to assign them — Keycloak's own
console has no path to the app's `user_roles` table. If the decision is to
keep the current architecture, this screen is the only way a Super Admin can
grant roles at all (short of a DBA running raw SQL), and removing it without
replacing the underlying model would leave the platform with **no way at all**
for anyone to ever become Platform Admin, Academy Owner, etc., other than the
one-time manual bootstrap script. If the decision is to move to true
Keycloak-native authorization, this screen becomes unnecessary by
construction (the Super Admin would use Keycloak's own admin console
directly) and should be retired as part of that larger migration.

**This audit does not pick a side.** It stops here, before Phase 3
implementation, to get that decision — see the question posed immediately
after this document is published.

## 14. Gaps that are real regardless of which way §13 is resolved

These are legitimate, scoped, implementable gaps independent of the
authorization-architecture question, and can proceed without further
confirmation once prioritized:

1. **No Candidate vs Company/Academy choice at signup** (§6). Concretely
   implementable: a VCS-built intermediate screen before handing off to
   Keycloak's registration page, carrying the chosen type through
   `state`/a backend-recorded field (e.g. `registrationType` on `User`, or a
   pending-application record) so it can drive post-registration onboarding
   — without ever letting the choice itself grant a privileged role (the
   brief's own explicit constraint, and already true today: registration
   always yields only `Candidate` regardless of anything the frontend sends).
2. **No self-service Academy/Corporate application endpoint exists** (§8).
   A real implementation of "sign up as Company/Academy" requires building
   this from scratch: a new, non-admin-gated endpoint that lets an
   authenticated user submit an organization application naming themselves as
   applicant, landing in the existing admin review queue
   (`AcademiesAdminController`'s approve/reject/request-information flow,
   which already exists and should be preserved and reused) rather than
   inventing a new approval mechanism.
3. **Frontend workspace routing still reads the fictional persona state, not
   real `/me/contexts` data** (§10). This is the deepest, highest-risk item:
   the fictional persona/workspace system is also how the prototype's
   business-data screens find *which* seed data to show (an Academy's own
   questions, a Candidate's own purchases, etc.) — there is no real per-user
   business data to switch to instead (the long-standing, already-disclosed
   "business-data integration gap"). Wiring real role-based routing without
   that underlying data model is possible for the *access decision* (can this
   real user open the Admin workspace at all) but cannot, by itself, make the
   *content* shown real.

## 15–17. (Covered together as the final report, once §13 is resolved)

The remaining required final-report questions (Is the architecture production
ready; what tests were run against the real instance; what remains
incomplete) depend on which direction §13 resolves to, and will be answered
completely once implementation proceeds. The uncontroversial ones can be
answered now:

- Candidate/Academy/Corporate identification today: by the app database's
  `user_roles` rows (`isCandidate`, `academies[]`, `corporates[]` in
  `GET /me/contexts`), **not** by any Keycloak role/group claim.
- User roles/permissions are maintained: in Postgres
  (`roles`/`permissions`/`role_permissions`/`user_roles`), via
  `backend/src/common/security/roles.catalogue.ts` /
  `permissions.catalogue.ts` for the seeded system-role templates, and
  `role-assignment.service.ts` for per-user grants.
- Tenant isolation: enforced, both at the application layer (`TenantGuard`,
  `PermissionGuard`'s tenant-scoped permission resolution) and at the
  database layer (PostgreSQL RLS policies keyed to the same `academyId`/
  `corporateId` columns).
- Demo/mock authentication: already fully removed from any production-
  reachable path (§12); nothing further to do there.
