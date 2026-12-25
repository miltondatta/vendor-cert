# Milestone 08 Progress — Examination Management and Examination Blueprint

Status: **complete, pending the user's review and approval** (2026-12-25). Not committed (per the
brief's execution rules — no automatic commit/merge/push; commit on explicit request only).

## Completed

- [x] Verified active branch is `backend`; working tree confirmed clean because the user had
      committed Milestone 07's work between sessions ("Fourth backend commit that covers
      Milestone-07") — treated as explicit approval of Milestone 07.
- [x] Pre-implementation verification (brief §4): PostgreSQL reachable via `@prisma/client`
      (`APP_ADMIN_DATABASE_URL`), Redis reachable via `ioredis` ping, Keycloak's master realm
      reachable via the OIDC discovery endpoint. Re-ran the full `npm run test`/`test:e2e` suite
      before writing any new code (79/1 skipped unit+integration; e2e had one transient flaky
      failure, 52/1, immediately followed by a clean 53/53 re-run) — no blocking defect found in
      any prior milestone's implementation.
- [x] Reviewed `DATABASE_DESIGN.md` §2.B/§4/§6, `permissions.catalogue.ts`, `roles.catalogue.ts`,
      `BACKEND_MILESTONE_PLAN.md`'s own "M07 — Examination Management" scope (now this milestone,
      after the M04/M06/M07 renumbering precedent), and the Milestone 02
      `src/modules/examinations/` placeholder before writing any code.
- [x] Resolved every open design question documented in `MILESTONE_08_REPORT.md` §1: always
      Academy-owned Examinations (no platform path this milestone); "blueprint" = `ExaminationVersion`,
      no separate entity; a two-tier operational/content status split; one discriminated allocation
      endpoint instead of a separate pools resource; pool resolution deferred to publish time;
      a pure, DB-free blueprint-validation function; a combined cross-tenant/eligibility/structural
      consistency trigger on `examination_questions`; a 5-trigger immutability chain
      (version + 4 child tables); `update()` edits in place, `clone()` branches a new revision;
      dependency-free access-helper functions instead of cross-service injection; permission
      mapping needed no new permissions.
- [x] `prisma/schema.prisma`: 8 new enums, 8 new models (`Examination`, `ExaminationVersion`,
      `ExaminationSection`, `ExaminationQuestion`, `ExaminationQuestionPool`,
      `ExaminationQuestionPoolPin`, `ExaminationEvaluationRule`, `ExaminationReview`),
      back-relations on `Academy`/`Certification`/`User`/`Question`/`QuestionVersion`.
      `npx prisma format`/`generate` clean (run three times, once per migration below).
- [x] Migration `20261225062524_examination_management` generated, hand-edited to add the
      version/section/question/pool/evaluation-rule immutability triggers, the combined
      cross-tenant/eligibility/structural consistency trigger, grants, and RLS enable/force +
      policies on all 8 new tables. Applied via `prisma migrate deploy`.
- [x] Follow-up migration `20261225062959_examination_pool_marks_per_question` — added the
      `marksPerQuestion` field discovered missing mid-DTO-writing. Applied cleanly (table was
      still empty).
- [x] Follow-up migration `20261225063353_examination_pool_section_required` — made
      `ExaminationQuestionPool.sectionId` required (was nullable), matching
      `ExaminationQuestion.sectionId`'s own required shape, before any pool-dependent service code
      was written against the nullable form. Applied cleanly (table was still empty). 14
      migrations total.
- [x] `roles.catalogue.ts`: found and fixed a pre-existing gap — the "Reviewer" role was missing
      `question.view`/`examination.view` entirely (could review/grade but never read first).
      Added both; updated the role's note to document the fix (`MILESTONE_08_REPORT.md` §3). No
      other permission/role changes were needed — all 5 required academy permissions already
      existed, unused until now.
- [x] Filled in `src/modules/examinations/` (the Milestone 02 placeholder, matching the
      `BACKEND_MILESTONE_PLAN.md` "M07 — Examination Management" scope this project renumbered to
      M08): `examination-access.ts`, `examination-blueprint-validation.ts`, `examinations.service.ts`
      / `.controller.ts`, `examination-blueprints.service.ts` / `.controller.ts`,
      `examination-sections.service.ts` / `.controller.ts`, `examination-allocations.service.ts` /
      `.controller.ts`, `examinations.module.ts`, plus 10 new DTO files under `dto/`.
- [x] Full verification: `tsc --noEmit` clean after two small fixes (a Swagger `type: 'object'` →
      `type: Object` literal-type mismatch; a enum-array index typing issue). `lint` clean on the
      first attempt. `build` clean. `format:check` clean after one `npm run format` pass (all new
      files).
- [x] `npm run test`: **100 passed, 1 skipped** (unrelated pre-existing Testcontainers spec), up
      from 79/1. New: `test/unit/examination-blueprint-validation.spec.ts` (10 tests) and
      `test/integration/examination-tenant-isolation.spec.ts` (11 tests, real RLS + triggers).
- [x] `npm run test:e2e`: **70 passed**, up from 53. New:
      `test/e2e/examination-management.e2e-spec.ts` (17 tests). Two bugs were found and fixed while
      writing this suite, before it was reported as passing (see "Bugs found and fixed" below).
- [x] Manual live boot smoke test (`npm run start:dev` against real Postgres/Redis): all new routes
      mapped correctly (confirmed literal-before-dynamic ordering for `pending-reviews`), app
      started cleanly, `/api/v1/health` → 200 (implicitly, via a clean boot), an unauthenticated
      `/api/v1/academies/:academyId/examinations` → 401. Process started with a 25-second timeout
      wrapper so it stopped itself; confirmed stopped via `netstat`/`ps` showing nothing listening
      on port 3001 afterward.
- [x] `docs/backend/MILESTONE_08_REPORT.md` written.
- [x] This progress file written.
- [ ] `docs/backend/README.md` and `backend/README.md` updates — in progress (next step after this
      file).

## Bugs found and fixed while writing the e2e suite (before this milestone was reported done)

- **`ExaminationBlueprintsService.clone()` was resetting the examination's own operational status
  to `'draft'`.** Cloning a blueprint to start a new revision must not un-publish an
  already-active examination still serving its prior published version — `Examination.status`
  (operational) and `ExaminationVersion.status` (content/review) are independent dimensions by
  design (§1.3), and clone() had conflated them. Fixed: clone() now only updates
  `currentVersionId` (tracking the latest authored version, consistent with brief §17's "render...
  before publishing"), never `Examination.status`.
- **`ExaminationsService.archive()` only archived `currentVersionId`'s own version.** After a
  clone, `currentVersionId` can point at a new draft while an *older* version is still
  `'published'` — archiving the examination left that older published version un-archived. Fixed:
  `archive()` now archives every non-terminal version belonging to the examination, not just the
  current one.

Both were caught by the e2e suite itself (the clone/publish/archive sequence it exercises), not a
runtime report — fixed and re-verified (full `test`/`test:e2e` re-run, both green) before this
milestone was considered complete.

## Pending

- [ ] Finish `docs/backend/README.md`/`backend/README.md` updates.
- [ ] Present the final summary to the user and **stop for explicit review/approval** — per the
      brief's own closing instruction, Milestone 09 must not be auto-started.

## Known limitations (by design — see MILESTONE_08_REPORT.md §8 for full detail)

- Pool resolution at publish time checks each pool independently; two pools can rarely compete for
  the same eligible candidates — guarded by rolling back the publish rather than an
  incomplete-exam silent failure, not a global matching solution.
- No platform-owned Examination/template path this milestone.
- No attempt enforcement — `maxAttempts`/`retakeEligible`/randomization are metadata only.
- No candidate-facing delivery, timers, answer submission, scoring execution, or results.

## Git / infra status at time of writing

- Branch: `backend`. Nothing committed in this milestone (per standing instruction). Milestone 07's
  work was committed by the user between sessions (commit `68815c4`, "Fourth backend commit that
  covers Milestone-07") — Milestone 08's own changes remain uncommitted, same as every other
  milestone's hand-off point.
- PostgreSQL/Redis/Keycloak: all reachable, same shared dev infra used throughout M02–M07. No
  outage occurred during this milestone.
- Migrations applied through `20261225063353_examination_pool_section_required` (14 total).

## EXACT RESUME INSTRUCTIONS

If a new session must resume this work with no other context:

1. Confirm branch: `git -C D:\vendor-cert branch --show-current` → must be `backend`.
2. Confirm infra: source `D:\vendor-cert\.env`, then check PostgreSQL (`npx prisma validate` in
   `backend/`, or `prisma migrate status`), Redis (`ioredis` ping), Keycloak (`curl
   $KEYCLOAK_URL/realms/master/.well-known/openid-configuration`).
3. All Milestone 08 implementation and test work described above is **finished and verified** —
   there is no half-done code to pick back up. The only remaining steps are the two "Pending" items
   above: finish the README updates (if not already done), then give the user the final summary
   and stop.
4. Do **not** start Milestone 09 until the user explicitly approves Milestone 08 (an explicit
   approval message, or — per the established M05→M06→M07 precedent — the user committing this
   work or pasting the Milestone 09 brief directly, either of which should be treated as implicit
   approval and flagged as such, not silently assumed).
5. Do not commit anything unless the user explicitly asks.
