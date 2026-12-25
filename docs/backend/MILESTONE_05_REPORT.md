# Milestone 05 Report — Academy Management and Academy Workspace Backend

Status: **complete, pending the user's review and approval**. Not committed (per the brief's
execution rules — no automatic commit/merge/push; commit on explicit request only). Branch
remains `backend`. Milestone 06 has not been started, per the brief's own closing instruction.

Built: Academy profile management; a read-only Academy workspace surface (summary, status,
membership-summary, recent activities, basic stats with explicit "not implemented yet" states);
Academy membership management (add existing user / invite new user / update / deactivate /
reactivate / remove / history), independent of global user status, never duplicating a global
identity; a read-only Academy-scope role catalogue; Academy settings (lazily-defaulted,
RLS-protected); Academy onboarding/activation, reusing Milestone 04's application/approval
workflow; an Academy-scoped audit-log endpoint, reusing Milestone 03's audit infrastructure and its
RLS, not a second audit system. Two pre-existing security gaps in already-approved infrastructure
were found while implementing this milestone's own explicit requirements and fixed additively (see
§3). No Corporate workspace, no question banks/exams/certifications, no marketplace/payments/
billing, no AI Blueprint Discovery, no full notification platform, no frontend change, no
`vendorId`/`orgId` renaming, no second identity system, no weakening of RBAC/RLS, no auto-commit.

## 0. A note on milestone numbering

`BACKEND_MILESTONE_PLAN.md` defines Milestone 05 as "Academy Management and Onboarding." The
brief actually supplied for this milestone, "Academy Management and Academy Workspace Backend,"
matches that name closely — unlike Milestone 04, which fully retasked its slot, this one needed no
renumbering note of substance. The brief's own field lists and role names differ in some details
from `DATABASE_DESIGN.md`/`RBAC_DESIGN.md`; those differences are called out individually in §1
rather than silently resolved one way or the other.

## 1. Design decisions and deviations from the design docs

- **Academy profile fields**: `DATABASE_DESIGN.md` §3 describes a `legal_name`/`display_name`
  split and a `slug` column; the brief's own field list (§6) asks for neither. Decision: kept the
  existing single `Academy.name` field unchanged, and added only the brief's actual fields
  (`academyType`, `description`, `logoUrl`, `website`, `contactEmail`, `contactPhone`,
  `addressLine`, `city`, `region`, `country`, `postalCode`, `businessRegistrationRef`, `taxIdRef`,
  `primaryContactName`) as new nullable columns. "Profile completion status" is **computed on
  read** (`ProfileService.completion`), not stored, to avoid staleness.
- **Which permission gates profile/settings writes**: `API_SPECIFICATION.md` §4 names
  `academy.manage` for this, but Milestone 04 already repurposed that exact permission id as a
  **platform**-scope permission ("register and manage academy applications"), and this schema
  allows only one scope per permission id (DB trigger). Used the already-existing **academy**-scope
  `org.settings` permission instead (confirmed in `RBAC_DESIGN.md` §2).
- **New `org.view` permission**: no existing academy-scope permission covered general *read*
  access to profile/workspace/settings/staff/audit. Added `org.view`, mirroring the existing
  `team.view`/`team.manage` read/write split, rather than overloading `org.settings` (write) for
  reads too. Granted to Academy Owner and Academy Administrator (via `ACADEMY_ALL`) and to Academy
  Manager explicitly — the same roles that already hold `team.view` — not blanket-granted to the
  four single-purpose specialist roles, which stay scoped to their own domain only.
- **Academy role names**: the brief's §9 role list (Academy Owner, Academy Administrator, Academy
  Manager, Instructor, Content Manager, Finance Manager, Candidate Manager, Academy Support Staff)
  only partially matches Milestone 03's already-seeded, already-tested, already-approved 8 academy
  roles (which include Question Manager, Examination Manager, Instructor/Question Author, Reviewer
  instead). Since the brief itself says to "use the established RBAC system from Milestone 03," the
  existing role catalogue was **not renamed or restructured** — the brief's list is treated as
  illustrative, not a mandate to rewrite approved infrastructure.
- **Not duplicating existing role-assignment routes**: `GET/POST /academies/:academyId/members/
  :userId/roles` and `DELETE .../roles/:userRoleId` already exist from Milestone 03
  (`AcademyRolesController`). This milestone's "Roles" endpoint group only adds the genuinely new
  piece: a read-only role **catalogue** (`GET /:academyId/roles`, `GET /:academyId/roles/:roleId/
  permissions`) — not a second assign/revoke/list surface. "View role assignment history" is
  served by the general Academy audit-log endpoint (filter `action` by `role.*`), not a separate
  endpoint.
- **Membership data model**: `AcademyMember` was extended in place (not duplicated) with
  `MembershipStatus` (`active | inactive | removed`, terminal) and `InvitationStatus`
  (`not_applicable | invited | accepted | expired | revoked`), `invitedByUserId`, `joinedAt`. Adding
  back a `removed` member revives the same row (the existing `@@unique([userId, academyId])`
  already forbids a second one). Inviting a new identity reuses `UsersService.createPendingUser`
  (idempotent by email); `UsersService.syncFromVerifiedIdentity` was extended to flip a user's
  `invited` memberships to `accepted` (and set `joinedAt`) on their first real sign-in, mirroring
  the existing `pending`→`active` global-status transition in the same method.
- **Onboarding/`academy_applications` access**: that table has **no RLS and no `app_user` grant at
  all** (Milestone 04's own migration comment — it is reachable only through the already
  permission-gated `AdminPrismaService`). `OnboardingService` therefore uses `AdminPrismaService`
  directly, explicitly filtering every query by the URL's `academyId` itself (no RLS to rely on) —
  documented there as a deliberate, narrow exception to the "never inject AdminPrismaService into
  ordinary tenant code" rule, because this is the only grant model this table has.
- **Self-service activation, not self-service un-suspension**: `OnboardingService.activate`
  delegates to the existing `AcademiesAdminService.setAcademyStatus(..., 'activate')` rather than
  duplicating its transition logic, but adds a narrower precondition on top: it refuses when the
  academy is currently `suspended`, even though `setAcademyStatus` would otherwise allow a
  suspended→active transition. Lifting a suspension is a punitive/administrative decision that
  should stay with Platform Administration. In practice `TenantGuard` already blocks every ordinary
  member route (including this one) once an academy is suspended, so this check is defense-in-depth
  for the same rule, not the only thing enforcing it.
- **`academy.manage`/audit permission for the new Academy audit endpoint**: uses `org.view`, not
  the platform-scope `audit.view` (Platform Administration's own cross-tenant audit permission) —
  a different permission for a genuinely different, narrower read.

## 2. Database changes

New enums `MembershipStatus`, `InvitationStatus`. `Academy` extended with 13 new nullable profile
columns (listed in §1). `AcademyMember` extended with `status`, `invitationStatus`,
`invitedByUserId`, `joinedAt`. New model `AcademySettings` (1:1 with `Academy`, defaulted
`language`/`timezone`/`dateFormat`/`notifyAdmins`, nullable `landingPage`, flexible `preferences
Json?` for the brief's operational/security/branding wish-list items with no dedicated column). All
changes are additive; no column was renamed, retyped destructively, or dropped.

Migrations applied (in order): `20261225042115_academy_management` (the schema changes above, plus
hand-added RLS enable/force + a `FOR ALL` tenant-isolation policy and the `app_user` grant for the
new `academy_settings` table, mirroring the existing `academy_legacy_identities`/
`corporate_departments` pattern) and `20261225043909_app_admin_academy_settings_grant` (a same-day
follow-up: Milestone 03's one-time `GRANT SELECT ON ALL TABLES ... TO app_admin` predates this
table, so `AdminPrismaService` had no grant on it at all until this fix — found while running the
new e2e suite, same gap shape as Milestone 04's own `app_admin_platform_admin_delete_grants`
follow-up).

`org.view` was added to `permissions.catalogue.ts` and distributed in `roles.catalogue.ts`; the
seed was re-run and confirmed idempotent (61 permissions; 5 platform / 8 academy / 9 corporate / 1
candidate role).

## 3. Two pre-existing security gaps found and fixed

Both were found while implementing this milestone's own explicit requirements (brief §9), in
already-approved Milestone 03/04 infrastructure, and fixed additively — the same pattern Milestone
04 itself used for the `PermissionGuard`/`@AllowCrossTenant()` and `user_roles` duplicate-grant
gaps it found.

1. **No self-escalation guard, no Academy-Owner-transfer control** (`RoleAssignmentService`,
   Milestone 03). Before this fix, anyone holding `team.manage` could assign themselves — or anyone
   — the "Academy Owner" role with no further check. Fixed: `assignTenantRole` now rejects
   `actorUserId === targetUserId` outright (generalized to both academy and corporate scope); when
   the role being assigned or revoked is academy-scope and named "Academy Owner", the actor must
   already hold "Academy Owner" in that exact academy, else `ForbiddenException`. `revokeTenantRole`
   was refactored into one combined transaction (ownership check + delete) to avoid a redundant
   lookup and a check/mutation race window. Verified against the full pre-existing M03/M04 suite
   (unaffected) and covered by new tests (§5).
2. **No bootstrap path to the first Academy Owner** (`AcademiesAdminService.decide`, Milestone 04).
   Before this fix, approving an academy's application never gave *anyone* an `AcademyMember` row
   or a `UserRole` for it — combined with fix #1 above (which requires already holding `team.manage`
   to assign anything), an approved academy would have been **permanently unreachable by anyone**,
   including its own onboarding/activation endpoints. Fixed: `decide('approve', ...)` now also
   grants the application's `applicantUserId` (when present) an active `AcademyMember` row and the
   academy-scope "Academy Owner" role, inside the same transaction as the status update. Silently
   does nothing if the role catalogue hasn't been seeded, or if the application has no
   `applicantUserId` (an admin-initiated registration with no linked applicant still needs a manual
   platform-admin-assisted bootstrap — a known, pre-existing limitation of that optional field, not
   newly introduced here).

## 4. Module architecture

`src/modules/academies/` (replacing the Milestone 02 placeholder): `ProfileService`/`Controller`;
`WorkspaceService`/`Controller`; `MembershipService`/`Controller`; `StaffController` (thin,
read-only, reuses `MembershipService` — "no second identity model", brief §10);
`AcademyRolesCatalogueService`/`Controller`; `SettingsService`/`Controller`;
`OnboardingService`/`Controller`; `AcademyAuditService`/`Controller`. Imports `IdentityModule`
(`UsersService`/`RoleAssignmentService`, reused) and `PlatformAdministrationModule`
(`AcademiesAdminService`, newly exported for this — reused, not duplicated).
`PrismaModule`/`AuthModule`/`AuditModule` are `@Global()`. Registered in `app.module.ts` (import
already present from the Milestone 02 placeholder; only its content changed).

`StatusReasonDto` (previously private to `platform-administration/dto/`) was promoted to
`src/common/dto/status-reason.dto.ts` once this milestone's membership
deactivate/reactivate/remove actions needed the identical `{ reason? }` shape — both modules now
import the one shared copy.

## 5. API endpoints (all under `/api/v1/academies/:academyId/...`, all ordinary tenant-member
routes — no `@AllowCrossTenant()`, so `TenantGuard` enforces membership-in-this-exact-academy
before any handler runs)

| Group | Endpoint | Permission |
|---|---|---|
| Profile | `GET /profile`, `GET /profile/completion` | `org.view` |
| Profile | `PATCH /profile` | `org.settings` |
| Workspace | `GET /workspace/summary`, `/status`, `/membership-summary`, `/activities`, `/stats` | `org.view` |
| Membership | `GET /members`, `GET /members/:userId`, `GET /members/:userId/history` | `team.view` / `org.view` |
| Membership | `POST /members`, `POST /members/invitations`, `PATCH /members/:userId`, `POST /members/:userId/{deactivate,reactivate,remove}` | `team.manage` |
| Staff | `GET /staff`, `GET /staff/:userId` (read-only, reuses membership data) | `team.view` |
| Roles | `GET /roles`, `GET /roles/:roleId/permissions` (catalogue only) | `org.view` |
| Settings | `GET /settings` | `org.view` |
| Settings | `PATCH /settings` | `org.settings` |
| Onboarding | `GET /onboarding/status`, `/missing-fields` | `org.view` |
| Onboarding | `PATCH /onboarding`, `POST /onboarding/submit`, `POST /onboarding/activate` | `org.settings` |
| Audit | `GET /audit-logs` (date/actor/action/target filters, paginated) | `org.view` |

Already-existing, not duplicated: `GET/POST /members/:userId/roles`, `DELETE
/members/:userId/roles/:userRoleId` (Milestone 03's `AcademyRolesController`).

## 6. Security / tenant isolation

`academies` itself carries no RLS (no tenant-scoping column of its own, Milestone 03 design) —
`ProfileService`/`WorkspaceService`'s academy read goes through the ordinary `TenantPrismaService`
connection directly; `TenantGuard` has already verified membership and academy status before the
handler runs, so this is safe without `withTenantContext`. Every read/write against the genuinely
tenant-owned tables — `academy_members`, `academy_settings`, `roles`/`role_permissions`,
`audit_logs` — goes through `TenantContextService.withTenantContext`, so Postgres RLS (not an
application-level filter) is the real enforcement; this is what the new tenant-isolation tests
prove directly (§7). `academy_applications` has no RLS at all (see §1) and is reached only through
the already permission-gated `AdminPrismaService`, with the academyId always taken from the
already-TenantGuard-verified URL param.

## 7. Test results

All suites green, run against the live shared PostgreSQL/Redis/Keycloak (the same dev infra used
throughout M02–M04 — no mocks, no separate instance provisioned):

- `npx tsc --noEmit` — clean.
- `npm run lint` — clean.
- `npm run build` — clean.
- `npm run format:check` — clean (after one `npm run format` pass over the new files).
- `npm run test` — **54 passed, 1 skipped** (the pre-existing Testcontainers spec, skipped because
  Docker is not running here — unrelated to this milestone). New: `test/integration/academy-
  membership.spec.ts` (6 tests — add-existing/no-duplicate/invite-new-with-real-first-sign-in-
  acceptance/deactivate-reactivate/remove-preserves-global-user-and-revokes-roles-and-revives-on-
  readd/cross-academy-independence).
- `npm run test:e2e` — **30 passed**. New: `test/e2e/academies.e2e-spec.ts` (12 tests) — the
  approval→bootstrap-Owner→self-activate path (proving the §3.2 fix), profile read/write permission
  boundary, settings lazy-default + update, workspace summary/stats (including the explicit
  "examinations/candidates/certifications: not implemented yet" shape), the role catalogue, a full
  membership add/invite/list/remove cycle, the academy audit-log endpoint, the §3.1 self-escalation
  and Academy-Owner-transfer-control checks (reject self-assign, reject a non-Owner assigning Owner
  to someone else, allow an existing Owner to transfer it, reject a platform-scope role through the
  academy-scope endpoint), and cross-academy isolation (a member of Academy A gets 404 on every one
  of Academy B's profile/settings/members/audit-log endpoints, while their own academy's routes keep
  working).
- Manual live boot smoke test: `npm run start:dev` against the real Postgres/Redis — every new
  route mapped, `AdminPrismaService`/`TenantPrismaService` connected, `/api/v1/health` returned 200,
  an unauthenticated request to a new Academy route returned 401 as expected. Server stopped after
  the check.
- PostgreSQL/Redis/Keycloak connectivity re-confirmed live before this work began (brief §4); no
  infrastructure interruption occurred during this milestone.

## 8. Known limitations / deferred (by design, not oversight)

- `InviteMemberDto`'s "invite through the configured identity provider" creates a local `pending`
  identity only — no real Keycloak Admin API call is made (no admin credentials/provisioned realm
  in this environment, same documented gap as Milestones 03/04).
- `AcademySettings.preferences` is a free-form `Json?` column, not a fixed, individually validated
  schema — deliberate, to avoid inventing a rigid shape for the brief's open-ended "operational/
  security/branding preferences" wish-list; it is still gated by the same `org.settings` permission
  and change-audited as a whole.
- An admin-initiated academy registration with no `applicantUserId` set still has no automatic
  Owner bootstrap (§3.2) — a known, pre-existing gap in that optional field's design, not
  introduced by this milestone.
- `WorkspaceService.stats()` reports only members; examinations/candidates/certifications are
  explicit `{ available: false, reason }` entries, per the brief's own "do not fabricate statistics
  for unimplemented features" instruction.

## Recommendation

Milestone 05 is complete, verified against real infrastructure, and ready for review. Per the
brief's own closing instruction, Milestone 06 is not started until the user explicitly approves this
one and sends that brief.
