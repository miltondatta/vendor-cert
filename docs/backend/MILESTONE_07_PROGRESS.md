# Milestone 07 Progress — Question Bank and Question Management

Status: **complete, pending the user's review and approval** (2026-12-25). Not committed (per the
brief's execution rules — no automatic commit/merge/push; commit on explicit request only).

## Completed

- [x] Verified active branch is `backend`; working tree confirmed clean because the user had
      committed Milestone 06's work between sessions ("Third backend commit and covers
      milestone-06") — treated as explicit approval of Milestone 06.
- [x] Pre-implementation verification (brief §4): PostgreSQL reachable via `@prisma/client`
      (`APP_ADMIN_DATABASE_URL`), Redis reachable via `ioredis` ping, Keycloak's master realm
      reachable via the OIDC discovery endpoint. Re-ran the full `npm run test`/`test:e2e` suite
      before writing any new code to confirm Milestones 02–06 remain fully operational (65/1
      skipped, 43 e2e, all green) — no blocking defect found in any prior milestone.
- [x] Reviewed `DATABASE_DESIGN.md` §5/§6, `permissions.catalogue.ts`, `roles.catalogue.ts`,
      `RBAC_DESIGN.md` §2, `permission.guard.ts`, `BACKEND_MILESTONE_PLAN.md`'s own "M06" scope
      (now this milestone, after the M04/M06 renumbering precedent), and the Milestone 02
      `src/modules/questions/` placeholder before writing any code.
- [x] Resolved every open design question documented in `MILESTONE_07_REPORT.md` §1: platform
      ownership via a reused `ownerType` discriminator; two new platform-scope permissions
      (`question_bank.manage`, `question.manage`); direct vs. parent-derived RLS columns matching
      the design doc's own FK list; route paths nested under `/academies/:academyId/...` (academy)
      vs. flat `/platform-admin/...` (platform); review actions as question sub-routes, not a
      separate `:reviewId` resource; database-level immutability triggers; the in-place-while-draft
      editing rule; author/reviewer separation as a data-level check.
- [x] `prisma/schema.prisma`: 7 new enums, 7 new models (`QuestionBank`, `Question`,
      `QuestionVersion`, `QuestionOption`, `QuestionReview`, `QuestionImportJob`,
      `QuestionImportRow`), back-relations on `User`/`Academy`/`Category`/`Certification`.
      `npx prisma format`/`generate` clean.
- [x] Migration `20261225053329_question_bank_management` generated, hand-edited to add the
      ownership CHECK, the academy-consistency trigger, both immutability triggers (versions and
      options), RLS enable/force + policies on all 7 new tables, and `app_user`/`app_admin` grants
      (deliberately omitting `DELETE` on `question_versions` and `UPDATE`/`DELETE` on
      `question_reviews` — append-only by design). Applied via `prisma migrate deploy` (11
      migrations total).
- [x] `permissions.catalogue.ts`: added `question_bank.manage`/`question.manage` (platform scope).
      `roles.catalogue.ts`: granted both to Super Admin/Platform Admin; updated the stale
      Milestone 03 "Reviewer" note. Seed re-run and confirmed idempotent: 63 permissions (up from
      61), role counts unchanged.
- [x] Filled in `src/modules/questions/` (the Milestone 02 placeholder, matching the
      `BACKEND_MILESTONE_PLAN.md` "M06" scope this project renumbered to M07): `question-banks.*`,
      `questions.*`, `question-content.validator.ts`, `duplicate-detection.service.ts`,
      `question-import.*` (service/processor/controller/constants), both platform-admin
      controllers, `questions.module.ts`. `queue.module.ts`/`queue-worker.module.ts` updated to
      register the new `question-import` BullMQ queue (producer in the API module, consumer +
      its service dependencies in the worker module).
- [x] Full verification: `tsc --noEmit`, `lint`, `build` all clean on the first attempt;
      `format:check` clean after one `npm run format` pass (4 new test files only).
- [x] `npm run test`: **79 passed, 1 skipped** (pre-existing Testcontainers spec, unrelated). New:
      `test/integration/question-tenant-isolation.spec.ts` (10 tests) and
      `test/integration/question-import.spec.ts` (4 tests).
- [x] `npm run test:e2e`: **53 passed**. New: `test/e2e/question-management.e2e-spec.ts` (10 tests).
- [x] Manual live boot smoke test (`npm run start:dev` against real Postgres/Redis): all new routes
      mapped correctly (confirmed literal-before-dynamic ordering for `check-duplicates`), app
      started cleanly, `/api/v1/health` → 200, an unauthenticated
      `/api/v1/platform-admin/question-banks` → 401. Process identified via PowerShell
      (`Get-NetTCPConnection -LocalPort 3001`) and stopped afterward; confirmed stopped via a
      failed `curl` to the same port.
- [x] `docs/backend/MILESTONE_07_REPORT.md` written.
- [x] This progress file written.
- [x] `docs/backend/README.md` and `backend/README.md` updated with the Milestone 07 summary and
      index entries.

## Pending

- [ ] Present the final summary to the user and **stop for explicit review/approval** — per the
      brief's own closing instruction, Milestone 08 must not be auto-started.

## Known limitations (by design — see MILESTONE_07_REPORT.md §8 for full detail)

- No sharing/grant mechanism from a platform-owned bank to an Academy.
- `question_usage` (real examination-usage tracking) fully deferred — no `examination_versions`
  table exists yet.
- No normalized tag/category lookup tables; free-text `tags[]` + the reused global `Category`.
- Duplicate detection is deterministic (exact hash + bounded word-overlap), no AI/vector search.
- Bulk import is Academy-scoped only.
- No subjective-answer auto-scoring (`short_answer.rubric` preserved, never evaluated).
- `QuestionBank.minReviewers` is stored but not yet enforced by a count check.

## Git / infra status at time of writing

- Branch: `backend`. Nothing committed in this milestone (per standing instruction). Milestone 06's
  work was committed by the user between sessions (commit `af29759`, "Third backend commit and
  covers milestone-06") — Milestone 07's own changes remain uncommitted, same as every other
  milestone's hand-off point.
- PostgreSQL/Redis/Keycloak: all reachable, same shared dev infra used throughout M02–M06. No
  outage occurred during this milestone.
- Migrations applied through `20261225053329_question_bank_management` (11 total).

## EXACT RESUME INSTRUCTIONS

If a new session must resume this work with no other context:

1. Confirm branch: `git -C D:\vendor-cert branch --show-current` → must be `backend`.
2. Confirm infra: source `D:\vendor-cert\.env`, then check PostgreSQL (`npx prisma validate` in
   `backend/`, or `prisma migrate status`), Redis (`ioredis` ping), Keycloak (`curl
   $KEYCLOAK_URL/realms/master/.well-known/openid-configuration`).
3. All Milestone 07 implementation work described above is **finished and verified** — there is no
   half-done code to pick back up. The only remaining step is the "Pending" item above: give the
   user the final summary and stop.
4. Do **not** start Milestone 08 until the user explicitly approves Milestone 07 (an explicit
   approval message, or — per the established M05→M06 precedent — the user committing this work or
   pasting the Milestone 08 brief directly, either of which should be treated as implicit approval
   and flagged as such, not silently assumed).
5. Do not commit anything unless the user explicitly asks.
