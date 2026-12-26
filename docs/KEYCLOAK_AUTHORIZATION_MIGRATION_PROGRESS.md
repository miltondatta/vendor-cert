# Keycloak Authorization Migration — Progress & Resume Instructions

Maintained live during the "Migrate to Fully Keycloak-Centric Authorization"
task (2026-12-26), per its Session/Quota Interruption Protocol. If this
session ends unexpectedly, read this file first, then
[`KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md`](./KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md)
and [`KEYCLOAK_AUTHORIZATION_DESIGN.md`](./KEYCLOAK_AUTHORIZATION_DESIGN.md)
for the full picture.

**Branch:** `backend`. **Nothing has been committed** — all changes below
are in the working tree only, by design (never commit unless explicitly
asked). **No application code has been modified or deleted in this task
yet** — only documentation has been written. This is deliberate: the
instruction's own Phase 1 ("Do not start deleting existing authorization
code before understanding all dependencies") and Phase 2 ("Design... before
modifying anything") precede Phase 3 (implementation), and this is a large,
high-risk change to a tested, working system — the design is being
surfaced for review before any guard, service, or Keycloak realm
configuration is actually touched.

## Status: Phase 1 (Audit) and Phase 2 (Design) complete and reviewed; Phase 3 not started

### 2026-12-26 — Design review pass (no code/config/schema touched)

Per explicit request, performed an independent technical review of the
three Phase 1/2 documents against actual source code (not a re-read of the
documents' own prose). Wrote
`docs/KEYCLOAK_AUTHORIZATION_FINAL_DESIGN_REVIEW.md` — final
recommendation: **go, with corrections incorporated**. Found and corrected
five gaps, two of them substantive:
1. Role count: 24 → 23 (cosmetic, audit doc fixed).
2. A real academy role name, `Instructor / Question Author`, contains a
   `/` that would break the proposed `/academies/<id>/<RoleName>`
   group-path convention — design doc now uses a sanitized slug, not the
   raw name.
3. **Substantive:** invited/bulk-imported users with no Keycloak account
   yet (`UsersService.createPendingUser`, used by four real invite flows)
   cannot be granted a Keycloak role/group membership at invite time —
   design doc now keeps `user_roles` as a narrow pending-grant queue for
   this one case, flushed into Keycloak at the person's first real
   sign-in.
4. `TenantGuard`'s academy/corporate suspended/terminated status check
   (pure Postgres business data) was missing from the design's
   description of the new `TenantGuard` — restored.
5. **Substantive:** the route-matrix extraction script missed
   class-level `@RequirePermission` decorators (NestJS applies them to
   every method in a controller with no method-level override) —
   undercounted "authenticated only" routes as 211 when the real figure is
   45. Matrix doc regenerated from a corrected script; audit doc's §9
   counts corrected to match (414 permission-protected, not 248).

No application code, Keycloak realm configuration, database schema, user,
role, group, or permission was touched during this review — confirmed by
this session's own tool history (only `docs/*.md` files and a scratch
Python script were written/edited). Waiting for explicit approval before
starting Phase 3.

### What was done

1. **`docs/KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md`** — full dependency
   map: 24 system roles / 86 permissions in `roles.catalogue.ts`/
   `permissions.catalogue.ts` (confirmed authoritative, unchanged by
   milestone history); exactly how Candidate/platform/tenant roles are
   granted today (`UsersService.grantCandidateRole`,
   `RoleAssignmentService`, `AcademiesAdminService.bootstrapOwner`); how the
   four-layer guard pattern works (`AuthGuard`→`TenantGuard`→`PermissionGuard`→RLS);
   which frontend components depend on local role data
   (`AuthProvider.tsx`'s `MeContexts`, `SuperAdminRoles.tsx`, the toolbar's
   "Role admin" link, the still-separate seed-data persona picker); and a
   precise, source-derived route count (**460** routes, not the brief's
   approximate "372" — see below).
2. **`docs/KEYCLOAK_AUTHORIZATION_DESIGN.md`** — the actual Keycloak model:
   5 platform roles + Candidate as **realm roles**; Academy/Corporate-scoped
   roles as **Keycloak groups** (`/academies/<id>/<RoleName>`,
   `/corporates/<id>/<RoleName>`, using Keycloak's built-in nested groups +
   Group Membership protocol mapper, so a `groups` claim with full paths
   lands in every access token with no custom claim logic needed);
   `roles.catalogue.ts`/`permissions.catalogue.ts` **kept as-is**, re-framed
   as static policy reference, not "role management"; exact guard-level
   resolution algorithm (§4); approval-time bootstrap becomes one Keycloak
   Admin API call instead of one Prisma write, inside the same transaction,
   with the existing approval queue/state-machine completely unchanged;
   Keycloak-side config changes needed (service account on `vendor-cert-api`,
   least-privilege `realm-management` roles, realm roles, group-membership
   mapper) — all additive, no realm recreation, no user deletion;
   `/admin/real-roles` repurposed (not deleted) to call the Keycloak Admin
   API through the backend, never exposing admin credentials to the
   browser; `roles`/`user_roles`/`role_permissions` **not dropped** —
   staged across three explicit stages, only Stage 1 (stop writing/reading
   for authorization) in scope for this task, Stage 3 (actual drop)
   explicitly deferred to a later, separately-approved task.
3. **`docs/KEYCLOAK_AUTHORIZATION_MIGRATION_MATRIX.md`** — every one of the
   460 routes, extracted directly from source (not hand-transcribed) via a
   small parser script, with its current required permission, cross-tenant/
   candidate-scope modifiers, and a per-module summary + staging order
   (identity module first, since it owns the three shared guards that every
   other module's routes already depend on with no code changes needed in
   those other modules).

### A correction surfaced during the audit, stated plainly

The original brief said "372 routes." The actual, source-derived count is
**460** (248 require a specific permission, 211 require only authentication,
1 is `@Public()`). This isn't a discrepancy to paper over — it's reported
because the brief explicitly asks for route-by-route reconciliation, and an
approximate figure from an earlier audit pass (before several routes were
added the same day) shouldn't be allowed to stand once the real number is
known.

## What has NOT been done yet (Phase 3 onward — not started)

- No Keycloak realm/client configuration has been changed (service account
  still disabled on `vendor-cert-api`, no realm roles created, no
  group-membership mapper added).
- No backend code has been changed: `TokenVerifierService`/`VerifiedIdentity`
  still extract only `sub`/`email`/names, not `realm_access.roles`/`groups`.
  `PermissionsService`, `TenantGuard`, `PermissionGuard`,
  `RoleAssignmentService`, `UsersService.syncFromVerifiedIdentity`,
  `AcademiesAdminService.bootstrapOwner`, the Corporate equivalent, and
  `/admin/real-roles`'s backend are all still exactly as they were this
  morning — database-backed, unchanged.
- No `KeycloakAdminService` exists yet.
- No reconciliation script exists yet (the one-time pass that would mirror
  existing `user_roles` rows — including the real accounts created earlier
  today, `mdatta@vendorcert.local`'s Super Admin,
  `academy.applicant@vendorcert.local`'s Academy Owner,
  `cmy43g1kt...`'s new Corporate Owner — into Keycloak groups/realm roles
  before any guard starts trusting Keycloak claims instead of the database).
- No frontend code has been changed: `AuthProvider.tsx`'s `MeContexts`
  shape, `SuperAdminRoles.tsx`, the persona/workspace picker are all
  unchanged.
- The full e2e suite has not been re-run against any new code (there is
  none yet) — the last confirmed-passing run (123/123) was for the
  previous, still-current database-backed implementation, documented in
  `AUTHENTICATION_IMPLEMENTATION_PROGRESS.md`.

## EXACT RESUME INSTRUCTIONS

1. Read this file, then the audit and design docs in full.
2. Confirm infrastructure before touching anything:
   `cd backend && set -a; source ../.env; set +a; npx prisma db execute --stdin <<< "SELECT 1;"`
   must succeed; `curl http://192.168.1.143:8080/realms/vendor-cert` and
   `curl http://192.168.1.143:8025` must both return 200.
3. Begin Phase 3 at the design doc's staging order §: identity module
   first. Concretely, in order:
   a. Keycloak realm/client config changes (design doc §6) via an extension
      of `backend/scripts/provision-keycloak-realm.ts`, same idempotent
      pattern as the existing script — run it, verify the service account
      and realm roles exist via the Keycloak admin console or Admin API,
      before writing any backend code that depends on them.
   b. Build `KeycloakAdminService` (client-credentials grant against the
      now-enabled service account; idempotent group-create, group-membership
      add/remove, realm-role add/remove methods).
   c. Write and run the one-time reconciliation script (mirror every
      existing `user_roles` row into Keycloak) **before** flipping any
      guard to trust Keycloak claims — this is the step that prevents any
      current user's access from regressing the moment the cutover happens.
   d. Extend `TokenVerifierService`/`VerifiedIdentity` to carry
      `realm_access.roles`/`groups`.
   e. Rewrite `PermissionsService`/`TenantGuard`/`PermissionGuard` to
      resolve from those claims against the static `roles.catalogue.ts`
      table, not from `user_roles`/`role_permissions`.
   f. Rewrite `RoleAssignmentService`'s four methods,
      `UsersService.grantCandidateRole`, and the two approval-bootstrap
      call sites to write through `KeycloakAdminService` instead of Prisma.
   g. Repurpose `/admin/real-roles`'s backend endpoints.
   h. Re-run the full e2e suite — expect some fixture-setup code in the
      suite to need updating too, since several specs directly insert
      `user_roles` rows as test setup (a dependency the audit flagged but
      did not yet enumerate exhaustively — enumerate it as part of this
      step, since the suite's own fixtures are themselves a dependency on
      the old model).
   i. Only once (h) passes clean: update the frontend (`AuthProvider.tsx`,
      `SuperAdminRoles.tsx`, the persona picker per design doc §7).
4. Write `docs/KEYCLOAK_AUTHORIZATION_MIGRATION_TEST_REPORT.md` and update
   `docs/KEYCLOAK_AUTHENTICATION_AND_AUTHORIZATION.md` once Phase 3/4 are
   actually done and verified — not before, and not with placeholder claims.
5. Do not drop `roles`/`user_roles`/`role_permissions` as part of this
   task (design doc §8, Stage 3) — that needs its own, later, explicitly
   approved pass.
