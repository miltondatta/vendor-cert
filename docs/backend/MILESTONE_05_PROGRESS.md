# Milestone 05 Progress — Academy Management and Academy Workspace Backend

Status: **complete, pending the user's review and approval** (2026-12-25). Not committed (per the
brief's execution rules — no automatic commit/merge/push; commit on explicit request only).

## Completed

- [x] Verified active branch is `backend`; confirmed Milestones 02–04 were approved before
      starting (see `vcs-backend-status.md` memory and the M02–M04 report/progress status lines).
- [x] Pre-implementation verification (brief §4): PostgreSQL reachable via `@prisma/client`
      (`APP_ADMIN_DATABASE_URL`), Redis reachable via `ioredis` ping, Keycloak's master realm
      reachable via the OIDC discovery endpoint. No infrastructure interruption occurred at any
      point in this milestone.
- [x] Reviewed `DATABASE_DESIGN.md` §3, `API_SPECIFICATION.md` §4, `RBAC_DESIGN.md` §§1–2, and the
      already-implemented `role-assignment.service.ts`, `academy-roles.controller.ts`,
      `academies-admin.service.ts`, `academies.module.ts` placeholder, and module wiring before
      writing any code, to avoid duplicating existing functionality.
- [x] `prisma/schema.prisma`: `MembershipStatus`/`InvitationStatus` enums; 13 new nullable
      `Academy` profile columns; new `AcademySettings` model; `AcademyMember` extended with
      `status`/`invitationStatus`/`invitedByUserId`/`joinedAt`. `npx prisma validate` clean.
- [x] Migration `20261225042115_academy_management` generated, hand-edited to add RLS
      enable/force + a `FOR ALL` tenant-isolation policy + the `app_user` grant for
      `academy_settings`, and applied via `prisma migrate deploy`.
- [x] Follow-up migration `20261225043909_app_admin_academy_settings_grant` — found via the new
      e2e suite that `AdminPrismaService` had no grant at all on `academy_settings` (Milestone 03's
      one-time blanket `app_admin` grant predates this table); applied.
- [x] `permissions.catalogue.ts`: new academy-scope `org.view` permission. `roles.catalogue.ts`:
      distributed to `ACADEMY_ALL` (Owner/Administrator) and explicitly to Academy Manager. Seed
      re-run, confirmed idempotent (61 permissions; 5/8/9/1 roles by scope).
- [x] `role-assignment.service.ts` (Milestone 03 file, additively modified): self-escalation ban in
      `assignTenantRole` (actor === target rejected, both scopes); Academy-Owner-transfer control on
      both `assignTenantRole` and `revokeTenantRole` (actor must already hold "Academy Owner" in
      that exact academy to assign/revoke it for someone else); `revokeTenantRole` refactored into
      one combined transaction. Verified by inspection against every existing M03/M04 call site,
      then by actually re-running the full pre-existing suite (unaffected) and by new dedicated
      tests.
- [x] `academies-admin.service.ts` (Milestone 04 file, additively modified): `decide('approve', ...)`
      now bootstraps the application's `applicantUserId` (when present) as the academy's first
      Academy Owner (`AcademyMember` + `UserRole`, same transaction) — closes a lockout gap where an
      approved academy was otherwise unreachable by anyone. Verified against the full pre-existing
      M04 suite (unaffected) and a new dedicated e2e test.
- [x] `users.service.ts` (Milestone 03 file, additively modified): `syncFromVerifiedIdentity` now
      also flips a user's `invited` `AcademyMember` rows to `accepted` (+ `joinedAt`) on their first
      real sign-in, mirroring the existing `pending`→`active` global-status transition in the same
      method.
- [x] `platform-administration.module.ts`: exports `AcademiesAdminService` (new, for
      `AcademiesModule` to reuse).
- [x] `src/common/dto/status-reason.dto.ts`: `StatusReasonDto` promoted from
      `platform-administration/dto/` to this shared location; both modules updated to import it
      from there.
- [x] New `src/modules/academies/` implementation, replacing the Milestone 02 placeholder:
      `ProfileService`/`Controller`, `WorkspaceService`/`Controller`,
      `MembershipService`/`Controller`, `StaffController` (read-only, reuses membership data),
      `AcademyRolesCatalogueService`/`Controller` (catalogue only — does not duplicate Milestone
      03's existing assign/revoke/list routes), `SettingsService`/`Controller`,
      `OnboardingService`/`Controller`, `AcademyAuditService`/`Controller`. Wired into
      `AcademiesModule` (imports `IdentityModule`, `PlatformAdministrationModule`); the
      `app.module.ts` import line already existed from Milestone 02 and needed no change.
- [x] Full verification: `tsc --noEmit`, `lint`, `build`, `format`/`format:check` all clean.
- [x] `npm run test`: **54 passed, 1 skipped** (pre-existing Testcontainers spec, Docker not
      running — unrelated). New: `test/integration/academy-membership.spec.ts` (6 tests).
- [x] `npm run test:e2e`: **30 passed**. New: `test/e2e/academies.e2e-spec.ts` (12 tests) — covers
      the approve→bootstrap-Owner→self-activate path, profile/settings/workspace/roles/membership/
      audit happy paths, the self-escalation and Owner-transfer-control RBAC checks, and
      cross-academy isolation (404 on every new endpoint for a non-member).
- [x] Manual live boot smoke test (`npm run start:dev` against real Postgres/Redis): all new routes
      mapped, app started cleanly, `/api/v1/health` returned 200, an unauthenticated request to a
      new route returned 401. Server stopped afterward.
- [x] `docs/backend/MILESTONE_05_REPORT.md` written (full detail on every design decision,
      deviation, the two security-gap fixes, the endpoint inventory, and test results).
- [x] This progress file written.

## Pending

- [ ] Update `docs/backend/README.md`'s milestone index and `backend/README.md` to reference
      Milestone 05 — next action, see below.
- [ ] Present the final summary to the user and **stop for explicit review/approval** — per the
      brief's own closing instruction, Milestone 06 must not be auto-started.

## Known limitations (by design — see MILESTONE_05_REPORT.md §8 for full detail)

- Member invitation creates a local `pending` identity only; no real Keycloak Admin API call (no
  admin credentials/provisioned realm in this environment — same documented gap as M03/M04).
- `AcademySettings.preferences` is a free-form `Json?` column, not individually schema-validated.
- An admin-initiated academy registration with no `applicantUserId` still has no automatic Owner
  bootstrap (a pre-existing gap in that optional field, not introduced here).

## Git / infra status at time of writing

- Branch: `backend`. Nothing committed in this milestone (per standing instruction).
- PostgreSQL/Redis/Keycloak: all reachable, same shared dev infra used throughout M02–M05. No
  outage occurred during this milestone.
- Migrations applied through `20261225043909_app_admin_academy_settings_grant` (9 total).

## EXACT RESUME INSTRUCTIONS

If a new session must resume this work with no other context:

1. Confirm branch: `git -C D:\vendor-cert branch --show-current` → must be `backend`.
2. Confirm infra: source `D:\vendor-cert\.env`, then check PostgreSQL (`npx prisma validate` in
   `backend/`, or any `prisma migrate status`), Redis (`ioredis` ping), Keycloak (`curl
   $KEYCLOAK_URL/realms/master/.well-known/openid-configuration`).
3. All Milestone 05 implementation work described above is **finished and verified** — there is no
   half-done code to pick back up. The only remaining steps are the two "Pending" items above:
   update the two README milestone indexes, then give the user the final summary and stop.
4. Do **not** start Milestone 06 until the user explicitly approves Milestone 05 (a bare "Approve
   M05" is the established pattern from M02–M04) and sends the Milestone 06 brief.
5. Do not commit anything unless the user explicitly asks.
