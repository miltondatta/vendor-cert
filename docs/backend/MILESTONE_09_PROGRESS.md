# Milestone 09 Progress — Candidate Management and Examination Delivery

Status: **complete, pending the user's review and approval** (2026-12-25). Not committed (per the
brief's execution rules — no automatic commit/merge/push; commit on explicit request only).

## Completed

- [x] Verified active branch is `backend`; the user had committed Milestone 08's work between
      sessions ("Fifth backend commit that covers Milestone-08", `3de9bb0`) — treated as explicit
      approval of Milestone 08.
- [x] Pre-implementation verification (brief §4): PostgreSQL reachable (`localhost:5432`, direct
      `@prisma/client` query), Redis reachable (`192.168.1.143`, `ioredis` `PING` → `PONG`),
      Keycloak's `master` realm OIDC discovery reachable (200; `vendor-cert` realm itself still
      404, same pre-existing documented limitation as every prior milestone — tests use
      `LocalJwksResolver`). Full `npm run test`/`npm run test:e2e` re-run before any new code was
      written: 100 passed/1 skipped, 70 passed — matched the M08 session-end baseline exactly, no
      blocking defect found in any prior milestone.
- [x] Reviewed `DATABASE_DESIGN.md`'s existing `entitlements`/`examination_attempts`/
      `candidate_responses`/`examination_results` model, `RBAC_DESIGN.md`'s Candidate-role note,
      `permission.guard.ts`/`permissions.service.ts`/`TenantGuard`'s actual source (not assumed),
      and the M02 `src/modules/candidates/` placeholder before writing any code.
- [x] Resolved every open design question documented in `MILESTONE_09_REPORT.md` §1 — session/
      attempt naming reconciliation; `academy_members.member_kind` instead of a duplicate
      membership table; a new `Enrollment` model, kept distinct from deferred `entitlements`;
      randomization computed once at session creation, persisted, never regenerated; both
      `entitlements` and `examination_results` deliberately not created (interface-boundary
      placeholder + a reserved nullable column instead); a two-tier catalogue/content RLS
      visibility split for candidates, additive on top of M06/07/08's staff policies; exhaustive
      per-question-type answer-key redaction; dual server-authoritative timer enforcement
      (per-operation lazy check + BullMQ secondary path); "has an active session" kept
      informational on the eligibility surface, not a hard gate (the dedicated session-create 409
      is the actual enforcement).
- [x] Fixed a genuine pre-existing RBAC gap: `PermissionsService.scopeOf()` had no path to resolve
      `RoleScope.candidate` at all. Added a `candidate?: boolean` field to `PermissionScope`, the
      missing branch in `scopeOf()`, and a new `@CandidateScope()` decorator (mirrors
      `@AllowCrossTenant()`), read by `PermissionGuard`. Added two new permissions
      (`candidate.profile.manage`, `exam.attempt`, both `RoleScope.candidate`) and granted them to
      `CANDIDATE_ROLE`.
- [x] `prisma/schema.prisma`: 5 new enums, 4 new models (`CandidateProfile`, `Enrollment`,
      `ExaminationAttempt`, `CandidateResponse`), `AcademyMember.memberKind`,
      `ExaminationVersion.availabilityStart/End`/`enrollmentDeadline`, back-relations on
      `User`/`Academy`/`Examination`/`ExaminationVersion`/`Question`/`QuestionVersion`.
- [x] 5 migrations generated/hand-written and applied via `prisma migrate deploy` (21 total):
      `20261225071326_candidate_management_and_delivery` (core schema, partial unique indexes,
      grants, RLS, immutability/consistency triggers), `20261225072500_candidate_content_delivery_rls`
      (the additive candidate catalogue/content SELECT policies), `20261225072908_examination_attempt_navigation_state`
      (the `navigation_state` column), `20261225080000_candidate_content_delivery_rls_questions`
      (the `questions` table's own missing content-tier policy, found only once the e2e suite ran
      against real Postgres), `20261225080500_fix_candidate_content_questions_recursion` (rewrote
      that policy to join through `examination_questions` instead of `question_versions`, after
      the first version caused `42P17: infinite recursion detected in policy`).
- [x] Fixed a real cross-module regression risk proactively (not via a failing test): every
      pre-existing M05 query against `academy_members` (`MembershipService`'s 4 methods,
      `WorkspaceService.membershipCounts`'s 3 counts) now explicitly filters `memberKind: 'staff'`,
      so candidate rows never pollute the staff roster/dashboard. Deliberately left unfiltered:
      `UsersService`'s invitation-acceptance cascade, `UsersAdminController`'s platform-admin
      global membership view.
- [x] Filled in `src/modules/candidates/` (the M02 placeholder): `candidate-access.ts`,
      `examination-delivery.ts`, `entitlement.service.ts`, `candidate-profile.service.ts`/
      `.controller.ts`, `candidate-academies.service.ts`/`.controller.ts`, `eligibility.service.ts`/
      `.controller.ts`, `enrollments.service.ts`/`.controller.ts`,
      `examination-sessions.service.ts`/`.controller.ts`, `candidate-answers.service.ts`/
      `.controller.ts`, `examination-timeout.constants.ts`/`.processor.ts`, `candidates.module.ts`
      (imports `QueueModule` + `IdentityModule`), plus DTO files under `dto/`. Queue wiring added to
      `queue.module.ts` (producer) and `queue-worker.module.ts` (consumer).
- [x] Full verification, iterated to green: `tsc --noEmit` clean (after fixing a `noUncheckedIndexedAccess`
      swap-assignment error in `shuffle()`, two missing-`@Controller()`-decorator bugs, and one
      unused-import); `lint` clean; `build` clean; `format:check` clean (SQL/Prisma files correctly
      skipped by Prettier, same non-issue as every prior milestone); a real DI failure
      (`CandidateAcademiesService` → `UsersService`, caught only at e2e bootstrap) fixed by
      importing `IdentityModule`.
- [x] New tests written and all passing: `test/unit/examination-delivery.spec.ts` (13 tests — pure
      shuffle/redaction functions, exhaustive per-type answer-key-absence sweep);
      `test/integration/candidate-tenant-isolation.spec.ts` (9 tests — real PostgreSQL RLS:
      self-match on all 4 new tables, catalogue-tier visibility with no academy context, content-tier
      visibility proven both present and absent, `app_admin` bypass, immutability + consistency
      triggers); `test/e2e/candidate-management.e2e-spec.ts` (25 tests — the full candidate journey
      through the real four-layer guard chain, including duplicate-enrollment/duplicate-session
      conflicts, answer-key-free delivery, idempotent answer save and submission, cross-candidate
      404, forced-expiry timeout + lazy finalization, and a full interruption/recovery cycle proving
      the timer/randomization/attempt-count are never reset by recovery).
- [x] Full regression re-confirmed after all new code: `npm run test` → **122 passed, 1 skipped**
      (up from 100/1); `npm run test:e2e` → **95 passed** (up from 70), after one clean re-run (an
      earlier run showed transient `Transaction API error: Transaction not found` failures in
      unrelated M06/M07 suites under heavier parallel-connection load — did not reproduce,
      confirmed as connection-pool contention, not a regression, by a subsequent clean 95/95 run).
- [x] Manual boot smoke test: 229 routes mapped, correct literal-before-dynamic ordering, app
      started cleanly, `GET /candidates/me` / `GET /examinations/:id/eligibility` /
      `POST /examinations/:id/sessions` all correctly 401 unauthenticated. Server process confirmed
      fully stopped afterward.
- [x] `git status`/`git diff` reviewed: no secrets, no frontend files touched, no `vendorId`/`orgId`
      renames, all new files under `backend/`. No commit made (per standing instruction).
- [x] `docs/backend/MILESTONE_09_REPORT.md` written (this milestone's full 8-section report,
      matching the M08 report's structure).

## Pending

- [ ] Update `docs/backend/README.md`'s milestone index with a Milestone 09 entry (mirrors the
      M07/M08 entries).
- [ ] Update `backend/README.md` with a brief Milestone 09 mention (mirrors the M07/M08 pattern).
- [ ] Update memory files (`vcs-backend-status.md` + `MEMORY.md` index line) once this reaches its
      stopping point.
- [ ] Give the user the final summary and **stop** — do not start Milestone 10 until explicitly
      approved, per the brief's own closing instruction.

## Known limitations / deferred (by design, not oversight)

- No scoring, automated evaluation, or result generation/publication — reserved for Milestone 10.
- No mandatory academy-approval gate on candidate join requests — self-join is immediate;
  `approve()` exists as a reactivation path for a previously deactivated membership instead.
- `matching` question delivery cannot convey left/right grouping (a frontend concern this schema
  alone cannot resolve) once `matchKey` is correctly stripped.
- No proctoring/cheating-detection of any kind.
- No real entitlement/subscription enforcement — `EntitlementService` runs in its documented
  unrestricted development mode.
- No booking/calendar system — availability is three nullable timestamp columns, not a scheduling
  engine.

## Git / infra status at time of writing

- Branch: `backend`. Nothing committed in this milestone (per standing instruction). Milestone 08's
  work was committed by the user between sessions (commit `3de9bb0`, "Fifth backend commit that
  covers Milestone-08") — Milestone 09's own changes remain uncommitted, same as every other
  milestone's hand-off point.
- PostgreSQL/Redis/Keycloak: all reachable, same shared dev infra used throughout M02–M08. No
  outage occurred during this milestone.
- Migrations applied through `20261225080500_fix_candidate_content_questions_recursion` (21 total).

## EXACT RESUME INSTRUCTIONS

If a new session must resume this work with no other context:

1. Confirm branch: `git -C D:\vendor-cert branch --show-current` → must be `backend`.
2. Confirm infra: source `D:\vendor-cert\.env`, then check PostgreSQL (`npx prisma migrate status`
   in `backend/`), Redis (`ioredis` ping), Keycloak (`curl
   $KEYCLOAK_URL/realms/master/.well-known/openid-configuration`).
3. All Milestone 09 implementation and test work described above is **finished and verified** —
   there is no half-done code to pick back up. The only remaining steps are the "Pending" items
   above: the two README updates, the memory-file update, then the final summary and stop.
4. Do **not** start Milestone 10 until the user explicitly approves Milestone 09 (an explicit
   approval message, or — per the established M05→M06→M07→M08 precedent — the user committing
   this work or pasting the Milestone 10 brief directly, either of which should be treated as
   implicit approval and flagged as such, not silently assumed).
5. Do not commit anything unless the user explicitly asks.
