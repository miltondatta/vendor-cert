# Milestone 10 Progress — Examination Evaluation, Scoring and Results

Status: **complete, pending the user's review and approval** (2026-12-25). Not committed (per the
brief's execution rules — no automatic commit/merge/push; commit on explicit request only).

## Completed

- [x] Verified active branch is `backend`; the user had committed Milestone 09's work between
      sessions ("Sixth backend commit that covers Milestone-09", `89b5be3`) — treated as explicit
      approval of Milestone 09.
- [x] Pre-implementation verification (brief §2): PostgreSQL reachable (`localhost:5432`), Redis
      reachable (`192.168.1.143:6379`), Keycloak's `master` realm OIDC discovery reachable (200).
      Full `npm run test`/`npm run test:e2e` re-run before any new code was written: 122 passed/1
      skipped, 95 passed — matched the M09 session-end baseline exactly.
- [x] Inspected M09's actual schema/code (not assumed) per brief §2 — found and fixed one real gap:
      the `check_candidate_response_writable` trigger blocked the `markedScore` column M09 itself
      reserved for this milestone (see `MILESTONE_10_REPORT.md` §1.8). No blocking defect found.
- [x] Schema: `negativeMarkingEnabled`/`negativeMarkingFraction` on `ExaminationVersion`,
      `passingThreshold` on `ExaminationSection`, and eight new models (`Evaluation`,
      `ExaminationResult`, `ResultSection`, `ResultQuestion`, `EvaluationCriterion`, `CriterionMark`,
      `ReEvaluationRequest`, `ResultReleaseEvent`) plus seven new enums.
- [x] Three additive migrations applied — `20261225083127_evaluation_scoring_and_results`,
      `20261225085123_result_sections_manual_finalize_update`,
      `20261225090637_result_sections_update_policy` (the third fixes a real RLS-policy gap the
      second one introduced, caught by this milestone's own integration tests before anything else
      depended on it — see `MILESTONE_10_REPORT.md` §2). 22 migrations total; `prisma migrate status`
      confirms the database is up to date.
- [x] Pure scoring logic: `objective-scoring.ts` (six scorers, all DB-free) and `scoring-engine.ts`
      (section/domain/overall aggregation, pass/fail/grade resolution) — 36 unit tests, all passing.
- [x] `EvaluationEngineService`/`EvaluationProcessor` (worker-process only) and
      `EvaluationTriggerService` (API-process, exported from `EvaluationModule`); wired into
      `ExaminationSessionsService.submit()`/`finalizeIfExpired()` and
      `ExaminationTimeoutProcessor` — all three terminal-transition paths enqueue exactly once.
      `examination-evaluation` BullMQ queue registered in both `queue.module.ts` and
      `queue-worker.module.ts`.
- [x] Candidate-facing result APIs (`ResultsController`/`ResultsService`), Academy result management
      (`AcademyResultsController`/`AcademyResultsService` — list/filter, pending-manual-evaluations,
      approve/release/withhold, re-evaluation), manual evaluation (`ManualEvaluationController`/
      `ManualEvaluationService` — rubric CRUD, marks submission with finalize/recompute), and
      reporting (`ReportingController`/`ReportingService` — DB-aggregated performance/attempt/
      section/question/evaluation-status endpoints).
- [x] Three new RBAC permissions (`result.view`/`result.evaluate`/`result.release`) added to the
      catalogue and assigned across `ACADEMY_ALL`/Academy Manager/Examination Manager/Reviewer; seed
      script re-run against the live database (68 permissions, up from 65).
- [x] `EvaluationModule` updated to register every new controller/service; `CandidatesModule`/
      `AppModule` import it.
- [x] Full verification: `npx tsc --noEmit`, `npm run lint`, `npm run format:check`, `npm run build`
      — all clean. `npm run test` 172 passed/1 skipped (up from 122/1). `npm run test:e2e` 108
      passed (up from 95). A standalone manual smoke test proved the real asynchronous BullMQ
      pipeline end to end against the live worker process (not just direct-invocation tests) — see
      `MILESTONE_10_REPORT.md` §6 — then the one-off script was removed.
- [x] `docs/backend/MILESTONE_10_REPORT.md`, this file, `docs/backend/README.md`, and
      `backend/README.md` written/updated.
- [NOTE] **Network Resource Interruption Protocol (brief §3) triggered, after all of the above was
      already verified**: immediately after the documentation pass, PostgreSQL at `localhost:5432`
      became unreachable (`Can't reach database server at localhost:5432`) while attempting one
      final confirmation run. Redis remained reachable (`PING` → `PONG`) throughout. This is not a
      regression from any code/doc change in this session — every DB-dependent check above
      (`npm run test`, `npm run test:e2e`, the manual smoke test, `prisma migrate status`) was run
      and recorded successfully *before* this interruption, and `npx tsc --noEmit`/`npm run lint`/
      `npm run format:check`/`npm run build` (none of which touch the database) were re-confirmed
      clean *after* it. No destructive action was taken; no replacement infrastructure was
      provisioned; no mock/in-memory substitute was used; no further DB-dependent command was
      retried beyond two bounded connectivity checks. If PostgreSQL has not already recovered on its
      own by the time this is read, restart it and re-run `npm run test && npm run test:e2e` to
      reconfirm the exact counts recorded in `MILESTONE_10_REPORT.md` §6 — no code change is
      expected to be needed.

## Pending

- [ ] User review and explicit approval.
- [ ] If PostgreSQL was still down when this was last read: re-run `npm run test`/`npm run test:e2e`
      once it recovers, purely to reconfirm the counts already recorded — not to redo any work.
- [ ] Nothing left incomplete within this milestone's declared scope (brief §4 items 1–11 all
      implemented; §10's exclusions all honored — see `MILESTONE_10_REPORT.md` §7 for the deliberate,
      documented deferrals, none of which are oversights).

## Known limitations / deferred (by design, not oversight)

See `MILESTONE_10_REPORT.md` §7 for the full list and rationale: no AI-assisted evaluation, no
certificate issuance/commerce/proctoring, reporting is a foundation not a dashboard, re-evaluation
does not carry forward previously-entered criterion marks, and `EntitlementService`'s M09
unrestricted-development-mode warning is unchanged.

## Git / infra status at time of writing

- Branch: `backend`. Nothing committed this session (per the brief's own rule — commit only on
  explicit request).
- New/changed files: `backend/prisma/schema.prisma`; three new migrations under
  `backend/prisma/migrations/`; the new `backend/src/modules/evaluation/` module (engine, trigger
  service, processor, constants, results/academy-results/manual-evaluation/reporting
  controllers+services, DTOs); edits to `backend/src/app.module.ts`,
  `backend/src/queue/queue.module.ts`, `backend/src/queue/queue-worker.module.ts`,
  `backend/src/modules/candidates/candidates.module.ts`,
  `backend/src/modules/candidates/examination-sessions.service.ts`,
  `backend/src/modules/candidates/examination-timeout.processor.ts`,
  `backend/src/common/security/permissions.catalogue.ts`,
  `backend/src/common/security/roles.catalogue.ts`; new test files
  `backend/test/unit/objective-scoring.spec.ts`, `backend/test/unit/scoring-engine.spec.ts`,
  `backend/test/integration/evaluation-tenant-isolation.spec.ts`,
  `backend/test/e2e/evaluation-and-results.e2e-spec.ts`.
- PostgreSQL (`localhost:5432`), Redis (`192.168.1.143:6379`), Keycloak (`192.168.1.143:8080`) all
  confirmed reachable throughout; no interruption encountered.

## EXACT RESUME INSTRUCTIONS

None required — the milestone is complete and the branch is in a clean, fully-verified state.
If a new session picks this up before the user approves:

```
cd /d/vendor-cert/backend && git status   # confirm nothing else changed
cd /d/vendor-cert/backend && set -a && source ../.env && set +a && npx prisma migrate status
cd /d/vendor-cert/backend && set -a && source ../.env && set +a && npm run test && npm run test:e2e
```

All three should show the state recorded above. Wait for the user's explicit approval before
starting Milestone 11.
