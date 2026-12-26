# Keycloak Authorization Migration — Final Design Review

**Date:** 2026-12-26. **Scope:** independent verification of
`KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md`,
`KEYCLOAK_AUTHORIZATION_DESIGN.md`, and
`KEYCLOAK_AUTHORIZATION_MIGRATION_MATRIX.md` against the actual source
code — not a re-read of those documents' own prose. **No application
code, database schema, Keycloak realm configuration, user, role, group,
or permission was modified during this review.** Every claim below was
re-derived from `backend/src/...` directly (grep/read, shown in this
session's tool output), not assumed from the documents under review.

This review found **two counting errors** (one cosmetic, one that
materially changed the migration matrix's accuracy), **one representation
gap** that would break the proposed Keycloak group-naming convention for a
specific real role, **one functionally significant design omission**
(pending/invited users who have no Keycloak account yet), and **one
security-relevant omission** (authorization-revocation latency under a
claims-based model). All five are corrected in the planning documents as
part of this review, per the brief's instruction to document findings
before correcting them. None of the five changes the core architecture
decision (Keycloak as the authorization source of truth) — they are all
refinements the design needs before Phase 3 implementation, not reasons to
abandon the approach.

---

## 1. Keycloak role and group model

**Role/permission count — error found and corrected.** The audit document
stated "24 system roles." Direct extraction from `roles.catalogue.ts`
(`grep`-based name count, not a re-read of prose) gives **23**: 5 platform
+ 8 academy + 9 corporate + 1 candidate = 23, not 24. Cosmetic (no role is
actually missing or double-counted in the design itself), but the audit
document is corrected below so the number quoted everywhere is consistent.
**86 permissions is correct** — verified by direct extraction, all 86 ids
unique, and a cross-check found **zero** permissions referenced by a role
but absent from the catalogue, and **zero** catalogued permissions never
referenced by any role. The permission catalogue and role catalogue are
fully mutually consistent; there is no orphaned or dangling data for the
new Keycloak model to reconcile.

**Platform vs. organization-scoped roles — confirmed correct.** Re-derived
directly from `permissions.service.ts`'s `scopeOf()` function: a
permission check resolves to platform scope only when neither
`academyId` nor `corporateId` nor `candidate` is set on the query — exactly
matching the design's "realm roles for platform-wide, no tenant
parameter" model.

**Academy and Corporate group structures — confirmed covered, one
naming-convention defect found.** The design's `/academies/<id>/<RoleName>`
and `/corporates/<id>/<RoleName>` convention is structurally sound for 22
of the 23 roles. It breaks for one: **`Instructor / Question Author`**
(the academy role at `roles.catalogue.ts:221`) contains a literal `/`
character. Used verbatim as a group-path segment, Keycloak would either
reject the group name or create unintended nested groups
(`/academies/<id>/Instructor /Question Author` parses as three segments,
not one), and any code that parses a `groups` claim by splitting on `/`
would misattribute the role. **Correction applied to the design
document:** group paths use a sanitized slug derived from the role name
(non-alphanumeric characters replaced with `-`, e.g.
`Instructor-Question-Author`), not the display name directly; the display
name stays in `roles.catalogue.ts` for UI/reporting, the slug is a new,
small, pure derivation function, not a second source of truth.

**Multiple organization memberships with different roles per
organization — confirmed supported, by both the old and new model.**
Verified directly: `UserRole`'s Prisma unique constraint is
`@@unique([userId, roleId, academyId, corporateId])` — a user can hold
any number of rows with different `academyId`/`roleId` combinations
today. The proposed Keycloak group model supports the identical shape for
free: Keycloak groups are independent memberships with no built-in limit,
so a user can be a member of `/academies/A/Academy Owner`,
`/academies/B/Academy Staff`, and `/corporates/C/Employee` simultaneously,
with no second identity and no composite-role trickery required. Also
confirmed: a user can hold **multiple roles within the same organization**
today (e.g., both "Academy Manager" and "Finance Manager" in the same
academy — `getEffectivePermissions` unions all matching rows' permissions)
— the group model supports this identically, since nothing stops a user
from belonging to two role-subgroups under the same academy path at once.
This was not explicitly stated in the design document; it is now.

## 2. Permission resolution

**How the backend will translate claims into the 86 permissions —
confirmed workable, as designed.** Re-derived `getEffectivePermissions`'s
exact current logic (`permissions.service.ts:37-62`): for a given scope,
find matching `user_roles` rows, join to `role_permissions`, union the
permission ids. The design's replacement — resolve the same union from the
JWT's `realm_access.roles` (platform/candidate) or the matching `groups`
path segment (academy/corporate), looked up against the static, unchanged
`roles.catalogue.ts` table instead of a database join — produces the
identical output shape with the identical semantics (same union-of-roles
behavior, same per-scope isolation). No logic gap found here.

**Static permission catalogue as policy reference only — confirmed
sound.** Already addressed in audit §2/design §1: `permissions.catalogue.ts`
and `roles.catalogue.ts` contain no per-user, per-tenant, or
runtime-written data — confirmed by inspection, nothing in either file
reads from or writes to the database. They are unchanging, hand-authored
enums, not "an independent application-side role and permission management
system" in the sense the instruction prohibits.

**Confirmed: `roles`/`user_roles`/`role_permissions` stop being
authorization sources after migration — with one necessary, scoped
exception.** See finding §4 below (pending/invited users) — `user_roles`
cannot fully stop being *written* at Stage 1, only stop being the *read
path for already-registered users' authorization decisions*. This is a
correction to the design document's Stage 1 description, not a reversal
of the architecture decision.

**Permissions that cannot be represented correctly by the proposed
model:** none found beyond the role-naming defect in §1 (now corrected).
Every one of the 86 permissions is scoped to exactly one of
platform/academy/corporate/candidate (confirmed: `RoleScope` is a 4-value
enum, and every permission/role pairing in the catalogue respects it) —
the design's per-scope resolution path (realm roles for
platform/candidate, group paths for academy/corporate) covers all four
scopes with no leftover case.

## 3. JWT and security

**Expected access-token claims (confirmed, with gaps named):** today's
token is verified for `sub`, `aud`/`azp`, issuer, and (via the `jose`
library's default behavior) `exp`/`nbf` — confirmed by reading
`token-verifier.service.ts` directly; no code path reads `realm_access` or
`groups` today (previously confirmed in the audit, reconfirmed here). The
design's two new claims — `realm_access.roles` (built into Keycloak's
default "roles" client scope — no custom mapper needed) and `groups` (via
a Group Membership protocol mapper, `full.path: true` — needs to be
added) — are both standard Keycloak mechanisms, not custom claim
engineering.

**Group-membership mapper configuration — confirmed as designed, nothing
further needed.** Keycloak's built-in Group Membership mapper, applied to
both clients' default client scope, is sufficient; no custom scripting is
required.

**Audience, issuer, signature, expiry, JWKS rotation — confirmed already
correct, zero change needed.** Re-read `jwks-resolver.ts` directly:
`RemoteJwksResolver` uses `jose`'s `createRemoteJWKSet`, which caches keys
and automatically refetches on an unrecognized `kid` — standard, correct
rotation handling already in place. Issuer is checked by `jwtVerify`'s own
`issuer` option; audience is checked manually against both `aud` and `azp`
(Keycloak's own quirk of putting the client id in `azp` rather than always
populating a standard `aud` array — already handled). **This migration
changes none of this** — it is additive (two new claims read), not a
rewrite of signature/issuer/audience/expiry validation.

**Group-path validation — a sub-point the design document did not spell
out, added here.** A `groups` claim entry like `/academies/<id>/<slug>` is
issued by Keycloak itself (inside a signed, verified token) — it is not
client-supplied, so there is no injection surface in the sense of a
forged path. The one thing the backend's parser must still do correctly:
reject (ignore) any group path that doesn't match the exact
`/academies/<cuid>/<knownSlug>` or `/corporates/<cuid>/<knownSlug>`
shape, rather than assume every `groups` entry is well-formed — defensive
parsing, not trust-boundary enforcement (the trust boundary is the
signature check, already correct).

**How the backend derives and verifies the selected organization context
— confirmed unchanged in spirit.** The `:academyId`/`:corporateId` path
parameter is, as today, never trusted on its own — it is only ever a
lookup key used to search the token's own `groups` claim for a matching
prefix. **Frontend-supplied tenant identifiers cannot override
authorization** — confirmed structurally: the guard's decision depends
entirely on what is inside the signed token, never on anything the request
body or path contributes beyond "which key to look up."

## 4. Existing account migration

**Reconciliation mechanism — confirmed workable for already-registered
users; a real gap found for not-yet-registered (pending/invited) users.**
Every currently-registered user has a Keycloak `sub`, stored as
`User.authProviderId` — a reconciliation script can walk every active
`user_roles` row, resolve `authProviderId`, and call the Keycloak Admin
API to add the equivalent realm role or group membership. Confirmed
idempotent by construction (Keycloak's own "add role/group membership"
calls are no-ops if the mapping already exists).

**`mdatta@vendorcert.local` specifically — verified via
`bootstrap-super-admin.ts`:** this account was granted Super Admin by an
operator running that script after the real person signed in through
Keycloak at least once (so `authProviderId` was already populated by JIT
sync) — the grant is a single, deliberate `user_roles` insert found by
exact email lookup, **never** an automatic rule based on email pattern or
registration type. The reconciliation script mirrors this one row into one
Keycloak Admin API call (`PUT` a realm-role mapping for the resolved
`authProviderId`) — same account, same privilege, no broadening.

**No existing user receives additional privilege merely from an email
match or registration type — confirmed, structurally.** `registrationType`
(audit, prior task) is read by no guard, no permission check, no role
grant anywhere — grep-confirmed in the earlier task's own work and
reconfirmed here; it remains pure onboarding metadata. Email matching is
used only by `syncFromVerifiedIdentity`'s link-up logic (connecting a
pre-created pending `User` row to its real Keycloak identity on first
sign-in) and only ever **links an identity to its own pre-existing,
already-decided grant** — it does not grant anything new based on the
match itself.

**Gap found: pending/invited users have no Keycloak account to reconcile
against.** `UsersService.createPendingUser` creates a local `User` row
with **no `authProviderId`** — used by four real flows
(`AcademyMembershipService.invite`, `CandidateAcademiesService`'s invite,
`CorporateEmployeesService`'s invite, and bulk import), each of which
immediately calls `RoleAssignmentService.assignTenantRole` (or
`grantCandidateRole`) for a person who has never authenticated with
Keycloak and may not have a Keycloak account at all yet. A Keycloak Admin
API call to add a non-existent user to a group/role is not possible —
there is no Keycloak user id to target. **The design document did not
address this case; it is a real omission, not a cosmetic one**, since
these four flows represent a meaningful fraction of how tenant roles are
actually granted in production use (an Academy inviting a new staff
member, a Corporate inviting a new employee).

**Correction applied to the design document:** `user_roles` is not fully
retired at Stage 1. For a **pending** user (`authProviderId IS NULL`), the
tenant-role-assignment call sites keep writing a `user_roles` row exactly
as today — this row now serves as a **pending-grant queue entry**, not a
live authorization source. `UsersService.syncFromVerifiedIdentity`'s
existing link-up branch (`byEmail && !byEmail.authProviderId`, which
already flips any waiting `AcademyMember.invitationStatus` from `invited`
to `accepted` the moment the person first really signs in) is extended to
also walk that now-real user's pending `user_roles` rows and, for each,
make the one Keycloak Admin API call to materialize it as a real group/role
membership — then the `user_roles` row can be marked as fulfilled (not
deleted — an audit trail of "what was promised and when it was honored" is
itself useful, and deleting it is not required for correctness). For an
**already-registered** user (`authProviderId` present), role grants go
straight to the Keycloak Admin API, with no `user_roles` write at all —
this is the actual Stage-1 behavior change the design intended, now scoped
correctly to the case it actually applies to.

**Rollback and recovery if provisioning fails:** the approval/invite
transaction (design doc §5) must not commit as a success if the Keycloak
Admin API call fails — already specified for the approval-bootstrap case;
this review extends the same rule to the four invite/bulk-import call
sites and to the reconciliation script. The reconciliation script itself
is additive-only (it only ever adds Keycloak-side state; it never deletes
or modifies a `user_roles` row), so a failed or partial run is always
safe to re-run from the top — any already-applied mapping is a no-op on
retry, and a report of which users failed is written for an operator to
retry individually, rather than the whole batch being treated as
atomic.

## 5. Authorization revocation

**Security risk found: claims-based authorization introduces a revocation
delay the current database-backed model does not have, and the design
document did not acknowledge this.** Today, `PermissionGuard`/`TenantGuard`
query the database on every single request — revoking a role takes effect
on the very next request. Under the proposed model, a user's roles live
inside a signed access token; revoking a Keycloak role or group membership
does not retroactively change a token that was already issued. Verified
directly: `accessTokenLifespan: 900` (15 minutes, from
`provision-keycloak-realm.ts`), and the existing `/auth/logout` endpoint
only calls Keycloak's `end-session` endpoint, which revokes the **refresh
token and SSO session** — it does not and cannot invalidate an
already-issued **access token**, which remains cryptographically valid
(stateless JWT, no introspection call in the current design) until its own
`exp`. **Net effect: a routine role revocation under the new model can
remain live for up to 15 minutes, where today it is immediate.** This is a
genuine regression in one specific property, not a flaw in the overall
approach — it is the normal, well-known tradeoff of stateless JWT
authorization, but it was not stated or budgeted for anywhere in the
design document, and the review brief specifically asks for it.

**Correction applied to the design document (new §10):**
- **Maximum acceptable revocation delay, defined:** bounded by the access
  token's own lifespan. Recommend shortening it from 15 to **5 minutes**
  specifically because of this migration (today's 15-minute value was
  chosen when no authorization data lived in the token at all — only
  authentication did, so staleness had no authorization consequence; it
  now does, and a reviewed, intentional choice should replace the
  pre-existing one rather than carrying it forward unexamined). A shorter
  lifespan means more frequent silent refreshes (the frontend's existing
  OIDC client already does this), not more user-visible re-logins.
- **A server-side backstop for cases that cannot wait 5 minutes**
  (compromised credentials, an immediately-terminated employee, a Super
  Admin demotion during an incident): add one new, narrow Postgres column,
  `User.accessRevokedAt`, set by an explicit "revoke access now" action
  (available from the same screen that repurposes `/admin/real-roles` —
  design doc §9). `AuthGuard` adds one cheap check: if the token's `iat`
  predates `accessRevokedAt`, reject with 401, forcing a fresh token.
  **This is not a reintroduction of database-backed authorization** — the
  column holds no role or permission data, only a single kill-switch
  timestamp, checked against a value already present in every verified
  token; the actual question "what can this user do" is still answered
  entirely from Keycloak claims.
- Ordinary token refresh (the frontend's standing OIDC behavior, already
  built) is what actually propagates a revoked role in the common case —
  no new frontend work is needed, only the backstop above for the
  genuinely urgent case.

## 6. 460-route migration

**Reconciliation — material error found and corrected.** The original
matrix's extraction script read only **method-level**
`@RequirePermission(...)` decorators. Re-deriving `PermissionGuard`'s own
reflector call (`this.reflector.getAllAndOverride(..., [context.getHandler(),
context.getClass()])`) shows it also honors a **class-level**
`@RequirePermission(...)` (and `@CandidateScope()`/`@AllowCrossTenant()`)
placed once above `export class ...`, applied to every method in that
controller that has no method-level override — a real, common pattern in
this codebase (e.g. `CandidateProfileController` decorates the whole class
with `@CandidateScope()` + `@RequirePermission('candidate.profile.manage')`
rather than repeating it on both of its methods). The original matrix
therefore mislabeled **166 routes** as "authenticated only" when they
actually inherit a specific permission requirement from their controller
class — "authenticated only" routes were overcounted as 211 when the real
figure is **45**. This has been corrected: the extraction script now
resolves class-level decorators with method-level override exactly
matching `PermissionGuard`'s real precedence, and
`KEYCLOAK_AUTHORIZATION_MIGRATION_MATRIX.md` has been regenerated from the
corrected data (414 routes require a specific permission; 45 require only
authentication; 1 is public — all 460 reconciled against source, not
estimated).

**Every route remains protected by the correct policy — confirmed, with
the correction above applied.** No route in the corrected matrix has an
ambiguous or conflicting permission requirement; every route's effective
decorator set was resolved with the same precedence the real guard uses.

**Routes requiring individual code changes: none.** Re-confirmed: every
one of the 460 routes is gated exclusively through the three shared,
global guards and a declarative decorator — no controller contains
bespoke authorization logic of its own. The code that must change is a
small, fixed set of **services**, not routes: `TokenVerifierService`,
`PermissionsService`, `TenantGuard`, `PermissionGuard`,
`RoleAssignmentService`, `UsersService.grantCandidateRole`/
`createPendingUser`-adjacent invite call sites (§4 above),
`AcademiesAdminService`/`CorporateWorkspaceService`'s approval bootstraps,
and `/admin/real-roles`'s backend. Changing these correctly migrates all
460 routes at once; no route-by-route code edit is needed or safe to skip.

**Why the remaining routes can safely continue using the shared guards:**
because none of them read `user_roles`/`role_permissions` directly — they
only ever declare a decorator and rely on the shared guards to interpret
it. A decorator's *meaning* ("you need permission X") does not change in
this migration; only *where the guard looks to decide if the caller has
X* changes. This is the structural property that makes a 460-route
migration tractable as a handful of shared-component changes rather than
460 individual ones — confirmed, not merely asserted, by this review's
direct inspection of every controller file.

## 7. Migration safety

**Staged migration does not require premature table deletion — confirmed,
and now more precisely scoped.** §4's finding refines (does not weaken)
this: `user_roles` keeps being written, narrowly, for pending/invited
users until they first authenticate — this is itself evidence the staged
approach is working as intended (the table degrades gracefully into a
narrower, well-defined role rather than being abruptly cut off in a way
that would have silently broken four real invite flows).

**The point at which PostgreSQL RBAC can safely become unused — defined
concretely (was previously only described qualitatively):** the moment
(a) `PermissionsService`/`TenantGuard`/`PermissionGuard` contain zero
remaining Prisma queries against `user_roles`/`role_permissions` for an
*authorization decision* (verifiable directly by grep, not by
self-report), (b) the one-time reconciliation script has run successfully
against the real environment with a report showing zero failed users, and
(c) the full e2e suite (including its own fixture setup, which several
specs use to pre-create `user_roles` rows for test accounts — a dependency
on the old model that the suite's own test fixtures carry and that must be
updated alongside the production code) passes clean against the new code
path. All three, not any one alone.

**Rollback procedure — defined concretely:** because Stage 1 never deletes
or mutates existing `user_roles`/`role_permissions` data (only changes
which code path reads/writes it, and — per §4's correction — keeps writing
it for pending users), rolling back is a plain `git revert` of the
guard/service commit(s). The data these guards would read on a reverted
build is exactly as it was before the migration began, since nothing
destructive ever ran against it. **This correction makes rollback safer,
not harder** — an earlier, stronger reading of "stop using
`user_roles` entirely" would have made a clean rollback riskier (new users
invited during the migration window would have no `user_roles` row to roll
back to); the corrected design avoids that.

**Tenant isolation and PostgreSQL RLS — confirmed unaffected throughout.**
RLS policies key off session variables (`TenantContextService`) set from
whatever the guards resolve as the caller's valid `academyId`/`corporateId`
— they have no dependency on *how* that id was validated (a `user_roles`
row today, a JWT `groups` entry tomorrow). Re-confirmed:
`academies`/`corporate_accounts` carry no RLS of their own (by design,
noted directly in `TenantGuard`'s own comment) and nothing in this
migration touches that. **One functional behavior the design document
omitted and this review restores:** `TenantGuard` does not only check
membership — it also rejects access to a `suspended`/`terminated`
academy or corporate workspace, re-querying `Academy`/`CorporateAccount`
status (pure business data, correctly staying in Postgres) *after*
confirming membership. The new `TenantGuard` must keep this status check
exactly as today; the design document's description of `TenantGuard`'s
job as "validate membership from the `groups` claim" was incomplete, not
wrong, and is corrected below to also state the status check explicitly.

---

## Confirmed design decisions

- Keycloak realm roles for the 6 global roles (5 platform + Candidate);
  Keycloak groups (`/academies/<id>/<slug>`, `/corporates/<id>/<slug>`) for
  the 17 organization-scoped roles.
- `roles.catalogue.ts`/`permissions.catalogue.ts` retained verbatim as
  static policy reference, read by the guards, never written by any
  request.
- Approval-time bootstrap (Academy/Corporate) becomes one Keycloak Admin
  API call inside the existing transaction, for an **already-registered**
  applicant (the normal self-service-application case).
- `/admin/real-roles` repurposed to call the Keycloak Admin API through
  the backend; frontend never holds Keycloak admin credentials.
- `user_roles`/`role_permissions`/`roles` are not dropped in this
  migration; dropping is a later, separately-approved pass.
- JWKS handling, issuer/audience/expiry validation, and PostgreSQL RLS
  require no changes — already correct and orthogonal to this migration.

## Identified design gaps (corrected in the planning documents by this review)

1. Role count stated as 24; actually 23 (cosmetic — audit doc corrected).
2. The academy role name `Instructor / Question Author` contains a `/`
   and breaks the group-path convention as originally stated — corrected
   to use a sanitized slug, not the display name, for the path segment.
3. Pending/invited users (no Keycloak account yet) cannot be provisioned
   via the Keycloak Admin API at invite time — corrected: `user_roles`
   keeps being written for this one case, as a pending-grant queue
   flushed into Keycloak at the user's first real sign-in.
4. `TenantGuard`'s academy/corporate suspended/terminated status check was
   omitted from the design's description of the new `TenantGuard` —
   corrected to state explicitly that this check is preserved, unchanged,
   as a pure-Postgres business-data check layered after the (now
   claims-based) membership check.
5. The original route matrix undercounted permission-protected routes by
   166 (missed class-level `@RequirePermission` decorators) — corrected;
   the regenerated matrix is sourced from an extraction script that
   replicates `PermissionGuard`'s real decorator precedence.

## Security risks

- **Authorization-revocation latency** (up to the access-token lifespan,
  today 15 minutes) is inherent to moving role data into a stateless JWT.
  Mitigated by recommending a shorter token lifespan (5 minutes) plus a
  narrow, non-authorization "revoke access now" timestamp backstop for
  urgent cases (§5 above) — not eliminated, but bounded and deliberately
  chosen rather than silently inherited.
- **Keycloak Admin API service account** must be least-privilege
  (`manage-users`, `query-groups`, `query-users`, `view-realm` only, never
  `manage-realm`/`manage-clients`) and its credential must never reach the
  frontend — both already specified in the design, reconfirmed here as the
  correct minimum, not expanded.
- **Reconciliation script failure modes** must be additive-only and
  individually retryable (§4) — specified now, was previously unstated.

## Required corrections (applied to the planning documents as part of this review)

- `KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md`: role count 24 → 23; route
  counts in §9 corrected to the regenerated matrix's figures (414 with a
  specific permission, 45 authenticated-only, 1 public, out of 460).
- `KEYCLOAK_AUTHORIZATION_DESIGN.md`: §3 group-path convention uses a
  sanitized slug, not the raw role name; §4 restores the
  suspended/terminated tenant-status check as part of the new
  `TenantGuard`'s job; §5/§8 scoped to distinguish already-registered vs.
  pending users for role provisioning, with `user_roles` retained
  narrowly for the latter; new §10 on authorization-revocation latency and
  its mitigation.
- `KEYCLOAK_AUTHORIZATION_MIGRATION_MATRIX.md`: fully regenerated from a
  corrected extraction script; module summary and per-route table both
  replaced; staging order note added for the invite-flow dependency found
  in §4.

## Final recommendation: **Go, with the above corrections incorporated before Phase 3 begins**

The core architecture decision — Keycloak as the single source of truth
for both authentication and authorization, with
`roles.catalogue.ts`/`permissions.catalogue.ts` retained as static policy
reference and Postgres narrowed to business/tenant data — remains sound
and is now verified against source rather than assumed. The five gaps
found are all refinements a careful implementation needs, not reasons to
reconsider the approach: none of them were "the design is wrong," all of
them were "the design was incomplete in a specific, now-named way." The
corrected planning documents (this review plus the three documents it
updates) are a safe basis to begin Phase 3. Recommend starting Phase 3
exactly where `KEYCLOAK_AUTHORIZATION_MIGRATION_PROGRESS.md`'s resume
instructions already say to: the `identity` module first, specifically
including the reconciliation script and the pending-user provisioning
path (§4) as part of that first increment, not deferred to later — since
skipping it would silently break four real invite flows the moment the
guards switch over.
