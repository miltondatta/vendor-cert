# Keycloak Authentication and Authorization — Reference

The authoritative, consolidated reference requested by the Keycloak-centric
authorization alignment brief (2026-12-26). It does not re-derive what three
earlier documents already establish in full — it states the final position
plainly and links to the evidence:

- [`KEYCLOAK_AUTHORIZATION_ARCHITECTURE_AUDIT.md`](./KEYCLOAK_AUTHORIZATION_ARCHITECTURE_AUDIT.md) — the audit that found the gap this document resolves, and the user's own decision on it (§13).
- [`AUTHENTICATION_AUDIT_REPORT.md`](./AUTHENTICATION_AUDIT_REPORT.md) / [`AUTHENTICATION_IMPLEMENTATION_REPORT.md`](./AUTHENTICATION_IMPLEMENTATION_REPORT.md) — the original Keycloak-integration audit and bug fixes.
- [`KEYCLOAK_SETUP_AND_CONFIGURATION.md`](./KEYCLOAK_SETUP_AND_CONFIGURATION.md) — realm/client configuration, environment variables, Super Admin bootstrap.

## 1. The one sentence that matters most

**Keycloak is the sole source of truth for authentication (who you are).
The application's own database is the sole source of truth for
authorization (what you're allowed to do).** This is a deliberate,
user-confirmed decision (audit §13), not an oversight — Keycloak was never
asked to hold roles/permissions in this codebase, and the existing
database-backed RBAC engine (372 permission-gated routes, full tenant
isolation) predates this task and is already tested and approved. Anyone
reading only this paragraph has the one fact that governs everything below.

## 2. Signup

Two choices, both ending in one real Keycloak account (`src/services/auth/AuthGate.tsx`'s `SignInScreen`):

- **Candidate** — registers through Keycloak's hosted form, verifies email
  per realm policy, returns to the app, is JIT-provisioned
  (`UsersService.syncFromVerifiedIdentity`) with the global `Candidate`
  role auto-granted. Unchanged from before this task.
- **Company / Academy** — identical Keycloak registration, plus one extra
  step: the choice is recorded against the account
  (`POST /me/registration-intent`, `registrationType` column on `User`) and
  the user is offered (skippably) a real self-service organization
  application (`POST /academies/apply` or `POST /corporate/apply`,
  `src/services/auth/OrganizationApplication.tsx`). **The choice itself
  grants nothing** — the new account still only ever holds `Candidate`
  until a real Platform Admin reviews and approves the application through
  the existing, unchanged `platform-admin/academies` /
  `platform-admin/corporate` endpoints, at which point the existing
  `bootstrapOwner` logic (already built, Milestone 05) makes the applicant
  Academy Owner / Corporate Owner. Verified live end to end this session,
  including the real approval step — see
  `AUTHENTICATION_IMPLEMENTATION_PROGRESS.md`'s 2026-12-26 entries.

## 3. Login / logout

Authorization Code + PKCE, `oidc-client-ts`, tokens in `sessionStorage`
only. Unchanged since the original audit —
`AUTHENTICATION_IMPLEMENTATION_REPORT.md` §3 has the full live-verified
account. Logout calls Keycloak's end-session endpoint as the public
`vendor-cert-web` client (the client-mismatch bug fixed in that same
report), genuinely ending the Keycloak session, not just the local tokens.

## 4. Role and permission administration

**Lives in the application's own database, administered through two real,
backend-enforced mechanisms — not Keycloak's admin console:**

- **Platform-wide roles** (Super Admin, Platform Admin, Template Reviewer,
  Platform Support, Finance Administrator): granted/revoked by an existing
  Super Admin at `/admin/real-roles`
  (`src/services/auth/SuperAdminRoles.tsx`, calling
  `PlatformRolesController`/`RoleAssignmentService.assignPlatformRole`,
  itself hard-enforced server-side to Super-Admin-only regardless of what
  `PermissionGuard` alone would allow). The very first Super Admin is
  bootstrapped out-of-band by someone with real database access, via
  `npm run db:bootstrap-super-admin -- <email>` — see
  `KEYCLOAK_SETUP_AND_CONFIGURATION.md`.
- **Academy/Corporate-scoped roles** (Owner, staff roles): granted through
  the existing tenant role-assignment endpoints
  (`AcademyRolesController`/`CorporateRolesController`,
  `RoleAssignmentService.assignTenantRole`) by an existing Owner/admin of
  that tenant, or bootstrapped automatically the moment a real Platform
  Admin approves an Academy/Corporate application (§2 above).

This is the one place this implementation knowingly diverges from the
brief's literal instruction ("Keycloak will store and maintain the roles,
permissions... the Super Admin will manage user roles and permissions
through Keycloak's administration capabilities... do not create a new
Super Admin role-management dashboard"). The user was shown this exact
conflict (audit §13) and explicitly chose to keep the database-backed
engine and the role screen, rather than migrate 372 routes' worth of
tested, tenant-aware authorization logic into Keycloak realm/group/client
roles. **Role and permission administration does not happen in Keycloak's
own admin console in this application** — it happens in the two mechanisms
above, both backend-enforced and both outside the reach of any
Keycloak-side or frontend-side tampering.

## 5. How the application determines scope

- **Can this request happen at all** (authentication + authorization):
  fully real and backend-enforced — `AuthGuard` (valid Keycloak token) →
  `TenantGuard` (real tenant membership for any `:academyId`/`:corporateId`
  in the path) → `PermissionGuard` (real `@RequirePermission` check against
  the database). None of this can be bypassed by a frontend route change,
  local storage edit, or request payload — see audit §10/§15–17 and the
  123/123 e2e suite, which specifically covers cross-tenant rejection,
  revoked-role behavior, and unauthenticated/unauthorized responses.
- **Which prototype workspace UI is shown** for a signed-in user: still the
  pre-existing, already-disclosed "business-data integration gap" (audit
  §10) — the prototype's own persona/workspace picker, not real
  `/me/contexts` role data. Out of scope for this task (no business data
  exists yet to switch to); flagged, not hidden.

## 6. Identity synchronization

One global `User` row per Keycloak `sub`, JIT-provisioned on first verified
token. No password, ever, in the application database. `registrationType`
(§2) is purely a business/onboarding field — `UsersService.setRegistrationType`
cannot write to `user_roles` and so cannot grant a role by itself, by
construction (see the method's own code and doc comment).

## 7. Tenant isolation

Unchanged, still fully enforced: `TenantGuard` + `PermissionGuard`'s
tenant-scoped permission resolution at the application layer, PostgreSQL
Row-Level Security at the database layer, both keyed to the same
`academyId`/`corporateId` columns. The two new self-service application
endpoints (§2) create no tenant membership themselves — only a pending,
unapproved application row — so they cannot be used to reach another
tenant's data.
