# Milestone 10 — Examination Evaluation, Scoring and Results

Status: **complete, pending the user's review and approval** (2026-12-25).

Before any code was written: `backend` was confirmed as the active branch; the user had committed
Milestone 09's work ("Sixth backend commit that covers Milestone-09", `89b5be3`) between sessions,
treated as explicit approval, consistent with the pattern established across every prior milestone.
The existing M02–M09 regression suite was re-run first and confirmed green (122 passed/1 skipped
unit+integration, 95 passed e2e) before any new code was written. AI evaluation, AI question
generation, automated certificate issuance, proctoring, and all commerce/subscription concepts are
**explicitly out of scope** per the brief's own exclusion list (§10).

## 0. Milestone-numbering note

`docs/backend/BACKEND_MILESTONE_PLAN.md`'s own original Milestone 10 ("Examination Execution and
Evaluation Engine") bundled issuing an attempt/collecting answers *and* scoring/results into one
milestone. This project's actual Milestone 09 brief already built the issuing/collecting-answers
half. This Milestone 10 brief covers exactly the remaining scoring/results half of the plan's
original M10 scope — nothing here duplicates M09's work, and the plan's own M09 ("Candidate
Management and Purchases" — commerce) remains entirely deferred, unrelated to this brief's identical
section numbers.

## 1. Design decisions and deviations from the design docs

### 1.1 Mandatory preliminary review of Milestone 09 (brief §2)

M09's actual schema/code was inspected directly, not assumed. Findings: `ExaminationAttempt.status`
already models `submitted`/`timed_out` as the two terminal, evaluable outcomes; `questionOrder`
(the candidate's actual presentation order, not the canonical blueprint order) and per-question
`questionVersionId` references on `CandidateResponse` are both preserved exactly as published,
satisfying "exact published version/question-version refs must be identifiable." One real gap was
found — see §1.8 — and fixed rather than worked around.

### 1.2 `CandidateResponse.response`'s JSON shape — six contracts, defined for the first time

M09 left `response: Json` fully opaque (no shape existed before this milestone). This milestone
defines the contract, documented in `objective-scoring.ts`'s file header:

| Type | Shape |
|---|---|
| `single_choice` | `{ selected: string }` (an option id) |
| `multiple_select` | `{ selected: string[] }` (option ids) |
| `true_false` | `{ value: boolean }` |
| `fill_blank` | `{ text: string }` |
| `matching` | `{ pairs: Array<{ left: string; right: string }> }` (option id pairs) |
| `ordering` | `{ order: string[] }` (option ids in chosen sequence) |

`scenario`/`short_answer`/`case_study` are deliberately absent from this list — brief §4.3 classifies
all three as subjective/manual, never auto-scored, even though `scenario` can technically carry
options; brief §4.2's own six-item objective-type list never names `scenario`.

### 1.3 Scoring policy reuses one existing field, adds two narrowly-scoped ones — never invents a per-question config system

The only pre-existing scoring knob was `ExaminationVersion.allowPartialCredit` (M08). Two new fields
were added: `negativeMarkingEnabled: Boolean @default(false)` and `negativeMarkingFraction: Decimal?
@db.Decimal(4,3)`. Brief §4.2's "never invent scoring rules when the question version does not
define them" is read as *use only what is defined*, not *refuse to score*. `single_choice`/
`true_false`/`fill_blank` are always forced to all-or-nothing scoring regardless of the version's own
flag, since brief §4.2 only offers partial-credit language for `multiple_select`/`matching`/
`ordering`. A per-question score can go negative under negative marking (never clamped per
question); only the exam-level total is floored at zero — a deliberate, documented rounding/
precision decision (brief §4.4).

### 1.4 Result versioning and immutability

`ExaminationResult.resultVersion: Int` + `isCurrent: Boolean`, protected by a partial unique index
(`WHERE is_current = true`) so a re-evaluation always supersedes the old row (`isCurrent: false,
supersededAt: now()`) and inserts a new one — never mutates the old one's scoring. DB triggers
(defense-in-depth beyond RLS/grants, matching every prior milestone's own precedent) block any
`UPDATE` to `ExaminationResult`'s scoring fields once `classification` leaves
`pending_manual_evaluation`, with the one anticipated exception being the manual-evaluation finalize
step itself. `ResultQuestion` locks permanently once `manualEvaluationStatus = 'completed'`; its core
allocation fields (`questionId`/`questionVersionId`/`sequence`/`maxMarks`) are immutable always.
`CriterionMark` cannot be written once its parent question is `completed`. `scoringConfigSnapshot:
Json` freezes the exact passing/negative-marking/partial-credit/evaluation-method configuration used
for that run — a re-evaluation can score against a corrected configuration without altering history.

### 1.5 Evaluation processing is API/worker-split, exactly mirroring existing precedent

`EvaluationModule` (API process) exposes only `EvaluationTriggerService` — the one piece three
independent code paths call once each, at the exact moment an `ExaminationAttempt` transitions into
`submitted`/`timed_out` (`ExaminationSessionsService.submit()`'s `justSubmitted` branch,
`finalizeIfExpired()`'s own transition branch, and `ExaminationTimeoutProcessor`). It creates the
`Evaluation` row via `AdminPrismaService` (the table grants `INSERT` to `app_admin` only — evaluation
is system-owned), catching the benign "already active" `P2002` unique-violation from a partial index
(`evaluations_one_active_per_attempt`, `WHERE status IN ('pending','processing')`), then enqueues a
BullMQ job with `jobId: evaluation.id` for queue-level dedup on top of the DB-level one.
`EvaluationEngineService`/`EvaluationProcessor` are registered **only** in `queue-worker.module.ts`,
never exported from `EvaluationModule` — the same pattern `BulkImportProcessor`/
`QuestionImportProcessor`/`ExaminationTimeoutProcessor` already use. The new
`examination-evaluation` queue is registered in both `queue.module.ts` (producer) and
`queue-worker.module.ts` (producer + consumer) with `attempts: 3`, exponential backoff, and
`removeOnComplete`/`removeOnFail` limits — a new, documented convention for this milestone (no prior
queue in this codebase set these explicitly).

### 1.6 Manual evaluation and rubric design

`EvaluationCriterion` is scoped to `QuestionVersion` (authored once, reused by every candidate who
answers that exact version) — deliberately **not** subject to M07's content-immutability trigger,
since no brief requirement calls for locking a rubric after publish. `CriterionMark` is one row per
criterion per manually-evaluated `ResultQuestion`. `ManualEvaluationService.submitMarks` validates
each mark against its criterion's `maxMarks`, and only once *every* criterion for a question has a
mark does it sum them (clamped to the question's own `maxMarks`) and mark the question
`manualEvaluationStatus: 'completed'`; if that was the last pending subjective question for its
result, a private `recomputeResultTotals` helper re-derives section/domain membership (re-joining
`ExaminationQuestion` rather than duplicating blueprint-owned data on `ResultQuestion`) and re-runs
the same pure `scoreExamination` aggregator the auto-evaluation path uses, then finalizes the parent
result and its sections. This entire flow runs through the ordinary tenant-scoped (`app_user`)
transaction, not `AdminPrismaService` — the DB trigger is the real protection boundary here, not the
database role, a deliberate choice documented in the service's own file header. Candidate-visible
feedback is one string per question (`ResultQuestion.evaluatorFeedback`); the fine-grained rubric and
`CriterionMark.comment` stay academy-staff-only — never exposed to a candidate (brief §4.3/§4.9).

### 1.7 Re-evaluation and release are separate, both audited, both reversible-only-forward

`AcademyResultsService.initiateReEvaluation` creates a `ReEvaluationRequest` (one pending per attempt
at a time, enforced at the application level — a deliberate simplification over a DB partial index,
since the request's id needs to flow explicitly through the BullMQ job data for the engine to update
it on completion) and calls the same trigger/engine path a fresh submission uses. A re-evaluation of
an attempt with subjective questions starts that question over at `pending_manual_evaluation` again
— criterion marks are tied to the old `ResultQuestion` row's id and do not carry forward
automatically. This is a deliberate design choice, not an oversight: re-evaluation is used when
something about the scoring *context* changed, so a fresh human look is the safer default over
silently reusing stale marks against a potentially different configuration; it is exercised and
documented (not merely assumed) by the e2e suite's re-evaluation test. `transitionRelease` implements
`pending_review → approved → released` (or straight to `released`) plus `withhold` from any state,
writing an append-only `ResultReleaseEvent` row per transition (mirroring the
`ExaminationReview`-vs-`AuditLog` split from M08) in addition to the generic audit log.

### 1.8 Pre-existing Milestone 09 trigger gap found and fixed

M09's `check_candidate_response_writable()` trigger blocked **every** `UPDATE` to
`candidate_responses` once the parent attempt was terminal — including the `markedScore` column M09
itself explicitly reserved "so M10 can populate it without a new migration" (`MILESTONE_09_REPORT.md`
§1.5). This was a real defect relative to M09's own stated intent, caught by inspection during this
milestone's mandatory §2 review, not by a test failure. Fixed via `CREATE OR REPLACE FUNCTION` in
this milestone's first migration: when the attempt is terminal, an `UPDATE` that changes only the
score (i.e. `response`/`question_id`/`question_version_id`/`attempt_id` all unchanged from `OLD`) is
now permitted; any other change while terminal is still rejected exactly as before.
`CandidateResponse.markedScore` is written by the evaluation engine as a denormalized mirror of the
*current* result's score — `ResultQuestion.marksAwarded` remains the real system of record, since it
is versioned and `markedScore` is a single mutable column that cannot hold re-evaluation history.

## 2. Database changes

Three additive migrations, all applied (`npx prisma migrate deploy`); 22 migrations total (19
pre-existing + 3 new). No destructive change to any existing table; no data loss.

**`20261225083127_evaluation_scoring_and_results`** — the main migration:
- New fields: `ExaminationVersion.negativeMarkingEnabled`/`negativeMarkingFraction`;
  `ExaminationSection.passingThreshold` (nullable — no threshold means that section never fails the
  exam on its own; uses the parent version's own `passingThresholdType`, no separate per-section
  type column).
- New enums: `EvaluationStatus`, `ResultClassification`, `ResultReleaseStatus`, `EvaluatorType`,
  `ManualEvaluationStatus`, `ReEvaluationRequestStatus`, `ResultReleaseAction`.
- New tables: `evaluations`, `examination_results`, `result_sections`, `result_questions`,
  `evaluation_criteria`, `criterion_marks`, `re_evaluation_requests`, `result_release_events` —
  matching the brief's own §5 conceptual entity names.
- Two partial unique indexes: `evaluations_one_active_per_attempt`
  (`attempt_id WHERE status IN ('pending','processing')`) and
  `examination_results_one_current_per_attempt` (`attempt_id WHERE is_current = true`).
- Grants and `FORCE ROW LEVEL SECURITY` + policies on all eight new tables, each proven in
  `evaluation-tenant-isolation.spec.ts` against real PostgreSQL (candidate self-match, academy
  parent-derived match, cross-candidate/cross-academy denial, `app_admin` bypass). Every join-based
  policy was traced against the tables it joins through before being written, to rule out the RLS
  recursion class of bug M09 hit once (`questions`/`question_versions`'s own policies never
  reference `evaluation_criteria`/`criterion_marks`, confirmed a DAG).
- Three new trigger functions (`check_examination_result_immutable`, `check_result_question_immutable`,
  `check_criterion_mark_writable`) plus the `check_candidate_response_writable` fix from §1.8.

**`20261225085123_result_sections_manual_finalize_update`** — grants `UPDATE` on `result_sections`
to `app_user` (originally append-only, worker-written) and adds `check_result_section_writable`
(fires on `UPDATE` only, never `INSERT` — the initial rows are always inserted once by the worker,
and gating `INSERT` on the parent's classification would incorrectly reject the very first write for
a purely-objective exam whose result is never `pending_manual_evaluation`), so manual-evaluation
finalize can recompute section totals.

**`20261225090637_result_sections_update_policy`** — **a bug the previous migration introduced,
caught and fixed within this same milestone**, before any other code depended on it: the preceding
migration granted the `UPDATE` privilege but never added an RLS policy permitting it. With `FORCE
ROW LEVEL SECURITY` and only a `FOR SELECT` policy defined, Postgres requires an applicable policy to
even *locate* a row for `UPDATE`, independent of the table-level grant — so `app_user`'s `UPDATE` was
silently finding zero rows (`P2025`). Found by `evaluation-tenant-isolation.spec.ts`'s own
manual-finalize trigger tests, not by inspection — this is exactly why that integration suite exists.
Fixed with a `result_sections_update` policy mirroring the one already on `result_questions`.

## 3. Module architecture

A new `src/modules/evaluation/` module — no M02 placeholder existed for it (confirmed by reading
`app.module.ts`'s full import list and `BACKEND_MILESTONE_PLAN.md`; see §0). `EvaluationModule`
(API process): imports `QueueModule`; provides/exports `EvaluationTriggerService`; registers
`ResultsController`/`ResultsService` (candidate-facing), `AcademyResultsController`/
`AcademyResultsService`, `ManualEvaluationController`/`ManualEvaluationService`,
`ReportingController`/`ReportingService`. Imported by both `AppModule` directly and by
`CandidatesModule` (so `ExaminationSessionsService`/`ExaminationTimeoutProcessor` can inject
`EvaluationTriggerService`). `EvaluationEngineService`/`EvaluationProcessor` are declared only as
direct providers in `queue-worker.module.ts`, never exported from `EvaluationModule` (§1.5).

## 4. API endpoints

All under the existing `/api/v1` prefix, existing auth/error/Swagger/pagination conventions
unchanged.

**Candidate-facing** (`ResultsController`, flat `sessions/:sessionId/...` convention, gated by the
existing `exam.attempt` permission — no new candidate permission invented):
`GET candidates/me/results`, `GET sessions/:sessionId/result`,
`GET sessions/:sessionId/result/summary`, `GET sessions/:sessionId/result/sections`,
`GET sessions/:sessionId/result/questions`, `GET sessions/:sessionId/result/history`.

**Academy result management** (`AcademyResultsController`, under `academies/:academyId`):
`GET results` (`result.view`), `GET results/:resultId` (`result.view`),
`GET attempts/:attemptId/result-history` (`result.view`),
`GET evaluations/pending` (`result.evaluate`),
`POST results/:resultId/approve|release|withhold` (`result.release`),
`POST attempts/:attemptId/re-evaluate` (`result.evaluate`).

**Manual evaluation** (`ManualEvaluationController`, under `academies/:academyId`):
`GET/POST question-versions/:questionVersionId/criteria` (`result.evaluate`),
`PATCH/DELETE criteria/:criterionId` (`result.evaluate`),
`POST result-questions/:resultQuestionId/marks` (`result.evaluate`).

**Reporting** (`ReportingController`, under `academies/:academyId`, `reports.view` — the existing,
previously-unused permission): `GET examinations/:examinationId/reports/performance|attempts|
sections|questions`, `GET evaluations/status`.

Three new RBAC permissions (`result.view`/`result.evaluate`/`result.release`, `RoleScope.academy`):
`ACADEMY_ALL` (Owner/Administrator) gets all three; Academy Manager and Examination Manager get
`result.view` only; Reviewer gets `result.view` + `result.evaluate` (the human-grader persona,
consistent with its existing blueprint-review `exam.grade`) but deliberately **not**
`result.release` — release stays Owner/Administrator-only, mirroring `examination.publish` being
separate from `exam.grade`. The seed script was re-run against the live database (idempotent
upserts): 68 permissions seeded (up from 65), roles updated.

## 5. Security / tenant isolation

Scoring is entirely server-side; no candidate-submitted mark, percentage, or pass/fail value is ever
trusted or read. Unreleased results are invisible to a candidate regardless of classification
(`requireReleasedCurrentResult` 404s before any data is returned). Cross-candidate and cross-academy
access are denied at two independent layers — application-level ownership checks and real PostgreSQL
RLS (both proven directly, not assumed, in `evaluation-tenant-isolation.spec.ts` and the e2e suite).
Answer keys, rubric criteria, and evaluator-only fields (`CriterionMark.comment`, the rubric itself)
never appear in any candidate-facing response — proven by a raw-body regex sweep in the e2e suite, the
same technique M09 established for delivery. Every scoring/manual-evaluation/release/re-evaluation
action is written to the audit log in addition to the DB trigger's own immutability guarantee. A
candidate with no staff role for an academy gets a `404` (not `403`) from any `:academyId`-scoped
staff route — existence hidden before the permission check even runs, the same behavior M05/M09
already established for the staff roster.

## 6. Test results

- `npx tsc --noEmit` / `npm run lint` / `npm run build` / `npm run format:check` — all clean.
- `npm run test` — **172 passed, 1 skipped** (the same pre-existing Testcontainers skip), up from
  122/1. New: `test/unit/objective-scoring.spec.ts` (26 tests — all six scorers across
  all-or-nothing/negative-marking/partial-credit/partial-credit-with-negative-marking/unanswered/
  clamping/duplicate-pair cases), `test/unit/scoring-engine.spec.ts` (10 tests — section/domain
  aggregation, marks-vs-percentage threshold classification, forced `pending_manual_evaluation`,
  negative-total flooring, zero-question `incomplete`, grade resolution, `weighted_domain` method),
  `test/integration/evaluation-tenant-isolation.spec.ts` (14 tests, real RLS — see §2; this suite
  caught the one real bug reported in §2's third migration before it reached any dependent code).
- `npm run test:e2e` — **108 passed**, up from 95. New: `test/e2e/evaluation-and-results.e2e-spec.ts`
  (13 tests) — the full pipeline through real HTTP/RBAC: a mixed seven-question attempt (all six
  objective types answered correctly, one subjective) submitted and evaluated (the worker-side
  engine invoked directly, the same "processor invoked directly, not via a real worker" convention
  `bulk-import.spec.ts`/`question-import.spec.ts` already use for proving processor logic; the real
  asynchronous BullMQ hop itself was separately verified — see below), result hidden pre-release,
  rubric authoring, RBAC-denied manual-eval/release for a candidate and for a Reviewer attempting
  release, marks submission finalizing the result (30→35 marks, `pass`, grade `A`), approve→release,
  candidate seeing the correct full result with no answer-key/rubric/criterion leak, academy
  list/filter/detail with criterion marks, a full re-evaluation producing a new, traceable result
  version while preserving the original in history, and candidate-visible history correctly
  excluding the not-yet-released re-evaluation result.
- **Manual live smoke test of the real asynchronous pipeline** (not the direct-invocation convention
  above): a standalone script built a minimal exam/attempt directly against the live database,
  enqueued a genuine BullMQ job via a real `Queue` client, started the compiled worker process
  (`node dist/src/worker.js`) against the live PostgreSQL/Redis, and confirmed the worker consumed
  the job and produced a correct result (`status: completed`, `totalMarksAwarded: 5`,
  `classification: pass`) within two seconds — proving the full queue-to-result path, not just the
  pure logic beneath it. The worker was then stopped and the fixture rows cleaned up; the one-off
  script was removed afterward (not a permanent deliverable).
- Live infrastructure re-verified at the start of this milestone: PostgreSQL at `localhost:5432`,
  Redis at `192.168.1.143:6379`, Keycloak's `master` realm OIDC discovery (200) — all reachable
  throughout, no interruption.

## 7. Known limitations / deferred (by design, not oversight)

- No AI-assisted evaluation of any kind — explicitly excluded (brief §4.3/§10); the subjective
  evaluation foundation (rubric, criteria, manual marks/feedback) is built so a later milestone can
  add AI assistance without changing this schema.
- Reporting (brief §4.11) is deliberately a foundation, not a dashboard: four DB-aggregated endpoints
  (`groupBy`/`aggregate`, never loading full row sets into memory) and one evaluation-status-counts
  endpoint, gated by the existing `reports.view` permission — no new analytics UI or frontend.
- Re-evaluation does not carry forward previously-entered criterion marks to the new result version
  (§1.7) — a deliberate safety choice, not an oversight.
- No certificate issuance, no commerce/subscription concepts, no proctoring — all explicitly excluded
  by brief §10, and nothing here implements them.
- `EntitlementService`'s unrestricted-development-mode warning (M09) is unchanged by this milestone;
  real entitlement enforcement remains deferred to the commerce milestone.

## Recommendation

Milestone 10 is complete, verified against real infrastructure (no mocks substituted for RLS,
Postgres triggers, BullMQ, or the candidate/academy-facing HTTP surface), and ready for review.
Branch remains `backend`; nothing committed; no frontend files touched. Per the brief's own closing
instruction: **stop here. Do not start Milestone 11 until explicitly approved.**
