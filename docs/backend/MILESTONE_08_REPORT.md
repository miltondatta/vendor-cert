# Milestone 08 — Examination Management and Examination Blueprint

Status: **complete, pending the user's review and approval** (2026-12-25).

## 0. A note on milestone numbering

`BACKEND_MILESTONE_PLAN.md` originally numbered this scope **"M07 — Examination Management"**.
The project's actual Milestone 07 was retasked to Question Bank and Question Management instead
(documented in `MILESTONE_07_REPORT.md` §0), continuing the same renumbering pattern Milestones
04/06/07 already established. The implementation fills in the pre-existing Milestone 02
`src/modules/examinations/` structural placeholder — not a new top-level module — and that
module's path/filename did not need to change, so `app.module.ts`'s import is unchanged.

Before any code was written: `backend` was confirmed as the active branch, and the working tree
was clean — the user had committed Milestone 07's work ("Fourth backend commit that covers
Milestone-07") between sessions, treated as explicit approval of Milestone 07.

## 1. Design decisions and deviations from the design docs

### 1.1 Examinations are always Academy-owned this milestone — no platform-owned Examination entity

`DATABASE_DESIGN.md` §2.B/§4 describes `examinations.academy_id` with notably stronger language
than any other ownership note in the schema (a **"structural guarantee"**), stronger even than
`Certification`'s `owner_type` discriminator. The brief's own wording about platform-owned exam
templates never names a concrete endpoint or table that would need one, and the design's
"Standard path" (an exam referencing a platform-authored `certification_templates` family) stays
fully deferred — consistent with Milestone 06's own prior deferral of that same family, since this
brief never mentions "Standard/Custom" terminology, certification templates, or AI Blueprint
Discovery at all (AI provider integration is explicitly excluded by brief §24). Every `Examination`
references `certificationId` directly, which can itself point to either a platform- or
Academy-owned `Certification` row from Milestone 06 — that distinction already exists one layer up.

### 1.2 "Blueprint" is `ExaminationVersion` — no separate Blueprint entity

Brief §18's own route list never gives a blueprint an independent submit-review/approve/publish
lifecycle distinct from the examination it belongs to — only `create/list/get/update/clone/
validate` exist at the blueprint level. `ExaminationVersion` **is** the blueprint; sections/
question allocations/pools/the evaluation rule are its children. This avoids inventing a redundant
parallel entity while still satisfying every literal blueprint endpoint the brief names.

### 1.3 Two-tier status, deliberately not mirrored in lockstep (unlike Question/QuestionVersion)

`Examination.status` (`draft/active/inactive/archived`, 4 values) is the **operational**
(service-availability) lifecycle — `draft` until ever published once, `active ⇄ inactive` while
published and in/out of service, `archived` terminal. `ExaminationVersion.status`
(`draft/in_review/changes_requested/approved/published/superseded/rejected/archived`, 8 values,
mirrors `QuestionVersionStatus` exactly) is the **content/review** lifecycle that submit-review/
approve/reject/request-revision/publish/unpublish actually act on. This split was necessary because
brief §18 lists both an activate/deactivate/archive route group *and* an independent submit-review/
approve/publish route group on the same `Examination` resource — unlike Question, where both
dimensions moved together.

### 1.4 Question allocation: one discriminated endpoint, not a separate "pools" resource

Brief §18's "Question allocation" route group lists exactly 5 endpoints (create/list/update/
delete/validate on `.../blueprints/:blueprintId/questions[/:allocationId]`) — no distinct pools
resource is named anywhere, even though §11 requires both manual and rule-based selection.
`AllocateQuestionDto` is a discriminated body keyed by `selectionMethod: 'manual' | 'rule_based'`
(via `@ValidateIf`): a `manual` POST creates a concrete `ExaminationQuestion` row directly; a
`rule_based` POST creates an `ExaminationQuestionPool` **rule** row (not yet a concrete selection).
`GET` returns `{ manual, pools }` together; `PATCH`/`DELETE` on `:allocationId` dispatch by
checking which of the two tables the opaque `cuid()` id actually belongs to. A second,
request-level-only `POST .../questions/validate` (also named by brief §18) is implemented as a
thin alias of the blueprint-level validate — same computation, same result; nothing in the brief
distinguishes what a narrower "allocation-only" validation would even check beyond what the
combined structural validation already covers.

### 1.5 Rule-based pool resolution happens at publish time, not allocation time

Directly matches `DATABASE_DESIGN.md` §6's own wording: *"`examination_pool_pins` — Recorded pool
membership at publish time."* A pool stores only its rule (bank ids, domain tags, difficulties,
types, tags, draw count, marks-per-question, method fixed to `'random'`) until
`ExaminationsService.publish()` runs; at that point each pool's rule is resolved against real
eligible questions (published, matching filters, in the specified banks, excluding questions
already manually allocated in this blueprint to avoid duplicates), `drawCount` of them are drawn
(`Math.random()`-based shuffle, honoring `method: 'random'`), concrete `ExaminationQuestion` rows
are created (`selectionMethod: 'rule_based'`), and the resolved set is recorded append-only into an
`ExaminationQuestionPoolPin.questionVersionIds` row — making a published blueprint's question set
exactly as reproducible as a manually-built one. Pool satisfiability (does the eligible pool meet
`drawCount`?) is checked at validate time via a live eligible-count query, never cached; it is
**re-checked again, live, during the actual resolution inside `publish()`** — two pools can overlap
on the same eligible candidates, so an earlier pool's resolution can starve a later one even when
each pool looked individually satisfiable at validate time. Guarded by raising a `BadRequestException`
(rolling back the whole publish transaction) rather than silently publishing an incomplete exam —
documented as a known limitation in §8, not a correctness bug.

### 1.6 Blueprint validation is a pure, DB-free function

`examination-blueprint-validation.ts`'s `validateBlueprint(input)` takes a fully-loaded bundle
(version targets + sections + allocations with joined question type/difficulty + pools with a
precomputed `eligibleCount`) and does pure arithmetic/comparison — directly unit-testable with no
database. Checks: section question-count/marks sums vs. version targets; section duration sum vs.
total duration; per-section allocated-vs-target question count (manual + pool `drawCount`
combined); per-section question-type-restriction violations (error); per-section
difficulty-distribution shortfalls (warning only — pool-resolved questions aren't countable before
resolution); per-pool eligible-vs-`drawCount` shortfall (error); an always-empty
`duplicateQuestionIds` (reported for completeness per brief §12, but structurally impossible thanks
to the `@@unique([examinationVersionId, questionId])` constraint).

### 1.7 Immutable question-version pinning, checked only at allocation time — never re-checked later

So a published exam stays reproducible even if the underlying question is later unpublished for
unrelated reasons. One combined trigger (`check_examination_question_consistency`, `BEFORE INSERT
OR UPDATE` on `examination_questions`) enforces: (1) the pinned `question_version_id` actually
belongs to `question_id`; (2) that version's `status = 'published'` at write time; (3) the
question's `academy_id` is `NULL` (platform-shared) or matches the exam's own academy; (4) the
`section_id` belongs to the same `examination_version_id` as the allocation row. This directly
answers brief §19's "critical cross-tenant integrity" list with one database-level guard, not only
an application-level check — proven in `test/integration/examination-tenant-isolation.spec.ts`.

### 1.8 Immutability enforcement: one version-level trigger plus four child-table triggers

`check_examination_version_immutable()` (`BEFORE UPDATE` on `examination_versions`) blocks changes
to content-bearing columns once `OLD.status IN ('published','superseded','archived')`, while still
permitting status-only transitions and `reviewerId` changes. Four separately-named child-table
functions (`check_examination_section_immutable`, `check_examination_question_immutable`,
`check_examination_pool_immutable`, `check_examination_evaluation_rule_immutable`), each `BEFORE
INSERT OR UPDATE OR DELETE` on its own table, look up the parent version's status via
`COALESCE(NEW.examination_version_id, OLD.examination_version_id)` and reject any write once the
parent is locked. `examination_question_pool_pins` needs no trigger — append-only via grants alone
(same precedent as `question_reviews`).

### 1.9 `update()` only edits in place; `clone()` is the one explicit way to branch a new revision

Unlike Milestone 07's Question, which auto-forks a new version on any edit to a non-draft question,
a blueprint's children (sections/allocations/pools) are separate rows, not an inline JSON payload
— auto-forking on every edit would mean deep-copying the whole child-row set on every `PATCH`,
which is exactly what `clone()` already does. `PATCH .../blueprints/:blueprintId` therefore only
succeeds while `assertVersionEditable` allows it (not yet `published`/`superseded`/`archived`);
once locked, the caller must call `clone()` explicitly to start a new, editable draft version. This
was simpler and more consistent than reproducing Question's auto-fork shape for a structurally
different entity.

### 1.10 Shared, dependency-free access-helper functions instead of cross-service injection

`examination-access.ts` exports plain async functions — `requireExamination`, `requireVersion`,
`assertVersionEditable`, `countEligiblePoolCandidates` — rather than an injectable service. Each of
`ExaminationsService`/`ExaminationBlueprintsService`/`ExaminationSectionsService`/
`ExaminationAllocationsService` imports and calls these directly, avoiding service-to-service DI
edges purely for ownership/editability checks. `ExaminationsService.publish()` is the one place
that crosses into another service's logic, by calling
`ExaminationBlueprintsService.resolveAndSnapshotForPublish()` directly (a real, intentional
dependency, not a workaround) — `ExaminationSectionsService`/`ExaminationAllocationsService` stay
leaf services used only by their own controllers.

### 1.11 Permission mapping needed no new permissions or role-grant changes to the write/read surface

The catalogue already had `examination.view`/`examination.create`/`exam.manage`/
`examination.publish`/`exam.grade` (all academy-scope), seeded since early milestones but unused
until now. Mapped as: all GET routes → `examination.view`; `POST /examinations` →
`examination.create`; PATCH/activate/deactivate/archive/submit-review/blueprint-CRUD/clone/
sections/allocations/pools → `exam.manage`; approve/reject/request-revision/publish/unpublish →
`exam.grade`. Author/reviewer self-review separation is a data-level check
(`actorId !== authorId`, mirroring `QuestionsService.reviewDecision` exactly) — not a separate
permission, matching how the academy side never split `question.review` into author/reviewer
permission strings either.

## 2. Database changes

New enums: `ExaminationType`, `ExaminationStatus` (operational, 4 values), `ExaminationVersionStatus`
(content/review, 8 values, mirrors `QuestionVersionStatus`), `ExaminationDifficulty`,
`PassingThresholdType`, `ExaminationReviewKind` (mirrors `QuestionReviewKind`, 7 values),
`QuestionSelectionMethod`, `EvaluationMethod`.

New models: `Examination`, `ExaminationVersion` (append-only, no `deletedAt`), `ExaminationSection`,
`ExaminationQuestion`, `ExaminationQuestionPool`, `ExaminationQuestionPoolPin` (append-only),
`ExaminationEvaluationRule`, `ExaminationReview` (append-only). Back-relations added to `Academy`,
`Certification`, `User` (5 distinct relation names for author/reviewer pairs across Examination and
ExaminationVersion, plus the review-actor relation), `Question`/`QuestionVersion`
(`examinationQuestions`). `ExaminationSection.questionTypeRestrictions` and
`ExaminationQuestionPool.types`/`.difficulties` reuse the existing `QuestionType[]`/
`QuestionDifficulty[]` arrays directly rather than inventing parallel enums.

Three migrations, in the order they were actually needed:

- `20261225062524_examination_management` — the main migration: all 8 tables/8 enums, hand-appended
  with the version/section/question/pool/evaluation-rule immutability triggers, the combined
  cross-tenant/eligibility/structural consistency trigger on `examination_questions`, grants, and
  RLS enable/force + policies.
- `20261225062959_examination_pool_marks_per_question` — a small follow-up adding
  `marks_per_question DECIMAL(6,2) NOT NULL` to `examination_question_pools`, discovered as a
  missing field mid-DTO-writing (needed so pool-resolved questions get a concrete per-question mark
  value, matching `ExaminationQuestion.marks`). Generated as a clean, separate migration rather than
  hand-editing the already-applied first migration; safe because the table was brand new with zero
  rows.
- `20261225063353_examination_pool_section_required` — a second small follow-up making
  `examination_question_pools.section_id` required (was nullable in the first pass). The brief's
  blueprint model is section-centric (§10), and `ExaminationQuestion.sectionId` is already required
  — a pool with no section couldn't deposit its resolved rows anywhere consistent, so this was
  corrected before any pool-dependent service code was written against the nullable shape. Same
  "safe because the table is still empty" reasoning as the migration above.

Grants: `examinations` — `SELECT, INSERT, UPDATE` for `app_user` (no `DELETE`; soft-delete via
`deletedAt`, matching `Question`), full CRUD for `app_admin`. `examination_versions` — `SELECT,
INSERT, UPDATE` for **both** roles, no `DELETE` at all (append-only, matching `question_versions`).
`examination_sections`/`examination_questions`/`examination_question_pools` — full CRUD for both
(the brief requires DELETE endpoints for sections/allocations; the immutability triggers, not the
grants, are what stop a write once locked). `examination_question_pool_pins` — `SELECT, INSERT`
only for both (append-only). `examination_evaluation_rules` — `SELECT, INSERT, UPDATE` for both (no
`DELETE` — 1:1, always updated in place). `examination_reviews` — `SELECT, INSERT` only for both
(append-only, matching `question_reviews`/`audit_logs`).

RLS: direct on `examinations` (`academy_id = current_setting('app.current_academy_id', true)`, both
`USING` and `WITH CHECK` — no "platform visible unconditionally" branch, since no platform-owned
`Examination` exists this milestone). `examination_versions`/`examination_sections`/
`examination_questions`/`examination_question_pools`/`examination_evaluation_rules` each use a
2-hop `EXISTS` subquery (child → `examination_versions` → `examinations`).
`examination_question_pool_pins` uses a 3-hop subquery. `examination_reviews` uses a 1-hop subquery
directly to `examinations`.

Applied via `prisma migrate deploy` (14 migrations total, up from 11). `npx prisma generate` clean
after each of the three migrations.

## 3. Pre-existing gaps found this milestone

The seeded "Reviewer" academy role had permissions `['question.review', 'exam.grade']` only —
**missing `question.view` and `examination.view` entirely**. Since every GET/read route in both the
Questions (Milestone 07) and Examinations (this milestone) module is gated by a `.view` permission,
not `.review`/`exam.grade`, and `RequirePermission` supports only a single exact permission string
(no OR-alternative mechanism exists), a Reviewer could be asked to review or grade a submission but
could never actually `GET` it first — a genuine functional defect carried unnoticed from the
original Milestone 03 RBAC seed, through Milestone 07 as well. Fixed by adding `question.view` and
`examination.view` to the Reviewer role's permission array in `roles.catalogue.ts`, with the role's
`note` updated to document both the `exam.grade` reuse (RBAC_DESIGN.md's "exam.review" does not
exist as a distinct catalogue entry — `exam.grade` is the nearest real permission) and this
found-and-fixed gap. This is a strengthening fix (adds a read-only permission to an already
review-capable role) — it does not weaken any existing control.

## 4. Module architecture

`src/modules/examinations/` (Milestone 02 placeholder, filled in):

- `examination-access.ts` — shared, dependency-free helpers: `requireExamination`,
  `requireVersion`, `assertVersionEditable`, `countEligiblePoolCandidates`.
- `examination-blueprint-validation.ts` — the pure, DB-free `validateBlueprint` function (the one
  piece of this milestone with a dedicated unit test).
- `examinations.service.ts` / `.controller.ts` — exam-level CRUD, the operational lifecycle
  (activate/deactivate/archive), and the review workflow (submit-review/approve/reject/
  request-revision/publish/unpublish), plus `preview`/`history`/`pendingReviews`.
- `examination-blueprints.service.ts` / `.controller.ts` — blueprint (`ExaminationVersion`) CRUD,
  clone, validate, and the publish-time pool-resolution + snapshot helper
  `resolveAndSnapshotForPublish` that `ExaminationsService.publish()` calls directly.
- `examination-sections.service.ts` / `.controller.ts` — section CRUD under a blueprint.
- `examination-allocations.service.ts` / `.controller.ts` — manual `ExaminationQuestion` CRUD and
  rule-based `ExaminationQuestionPool` CRUD behind one discriminated `selectionMethod` body.
- `examinations.module.ts` — declares all four controllers and four services. No platform-owned
  surface exists this milestone, so there is only one controller per resource, unlike Milestone
  06/07's dual Academy/platform split.

## 5. API endpoints

All nested under `/academies/:academyId/...` (`TenantGuard` resolves tenant context from that path
parameter; brief §18's own flat suggestion was adapted the same way every Academy-owned resource
since Milestone 05 has been).

**Examinations** — `GET/POST /academies/:academyId/examinations`,
`GET /.../examinations/pending-reviews` (answers brief §18's `GET /examination-reviews/pending`),
`GET/PATCH /.../:examinationId`, `GET /.../:examinationId/{preview,history}`,
`POST /.../:examinationId/{activate,deactivate,archive,submit-review,approve,reject,
request-revision,publish,unpublish}`.

**Blueprints** — `GET/POST /.../examinations/:examinationId/blueprints`,
`GET/PATCH /.../:blueprintId`, `POST /.../:blueprintId/{clone,validate}`.

**Sections** — `GET/POST /.../blueprints/:blueprintId/sections`,
`PATCH/DELETE /.../:sectionId`.

**Question allocation** — `GET/POST /.../blueprints/:blueprintId/questions`,
`POST /.../questions/validate`, `PATCH/DELETE /.../questions/:allocationId`.

Permissions: `examination.view` gates every GET and the validate routes; `examination.create` gates
examination creation; `exam.manage` gates every other write (update, lifecycle, blueprint/section/
allocation CRUD, clone, submit-review); `exam.grade` gates approve/reject/request-revision/publish/
unpublish.

## 6. Security / tenant isolation

Four-layer chain unchanged (AuthGuard → TenantGuard → PermissionGuard → RLS). Never trusts a
client-supplied `academyId`/`authorId`/`reviewerId`/examination or version status/
`questionVersionId` — all are resolved server-side from the authenticated actor or the real current
state. Manual allocation never explicitly filters by academy in application code; it relies on the
same RLS-scoped `tx.question.findFirst` returning nothing for a cross-Academy question (proven in
`examination-management.e2e-spec.ts`'s "RLS hides it: 404" test), backstopped by the database
trigger described in §1.7/§1.8 for any path that might bypass tenant context (direct admin access,
a future bug). Published-version content is immutable at the database level, not only by
convention (§1.8), and append-only tables (`examination_versions`, `examination_reviews`,
`examination_question_pool_pins`) carry no `DELETE` grant for any application role.

## 7. Test results

- `npx tsc --noEmit` / `npm run lint` / `npm run build` / `npm run format:check` — all clean.
- `npm run test` — **100 passed, 1 skipped** (pre-existing Testcontainers spec, unrelated), up from
  79/1. New: `test/unit/examination-blueprint-validation.spec.ts` (10 tests, pure function, no
  database) and `test/integration/examination-tenant-isolation.spec.ts` (11 tests, real RLS —
  direct-column `examinations` policy and parent-derived child policies, the combined cross-tenant/
  eligibility/structural consistency trigger, and the version/section immutability trigger chain).
- `npm run test:e2e` — **70 passed**, up from 53. New: `test/e2e/examination-management.e2e-spec.ts`
  (17 tests) — full blueprint build-out (section + manual allocation + rule-based pool), a real
  RBAC 403 (member with no `exam.manage`/`examination.create`), a cross-Academy 404 on manual
  allocation (RLS-hidden question), structural validation, the review cycle (submit → self-approve
  rejected → a different reviewer approves → publish, with pool resolution proven by inspecting the
  resulting concrete `examQuestions` rows), the preview endpoint (confirmed never to contain
  `correctAnswer`), post-publish immutability, clone, cross-Academy examination 404, and
  reject/request-revision requiring a note.
- Manual boot smoke test: all new routes mapped with correct literal-before-dynamic ordering
  (`pending-reviews` ahead of `:examinationId`), app started cleanly, an unauthenticated
  `/api/v1/academies/:academyId/examinations` → 401.

## 8. Known limitations / deferred (by design, not oversight)

- Pool resolution at publish time checks each pool's satisfiability independently; two pools
  competing for the same eligible candidates can still (rarely) starve one another in the actual
  draw even though each looked satisfiable at validate time. Guarded by raising an error and rolling
  back the whole publish transaction rather than silently publishing an incomplete exam (§1.5) —
  not a correctness bug, but not a global bipartite-matching solution either.
- No platform-owned Examination/template path (§1.1) — the design's "Standard path" via
  `certification_templates`/AI Blueprint Discovery stays fully deferred, consistent with Milestone
  06's own prior deferral.
- Author/reviewer separation on sections/allocations is governed only by the blueprint version's
  own `editable` state, not a separate per-field lock — identical in spirit to Question's own model.
- No attempt enforcement whatsoever — `maxAttempts`/`retakeEligible`/randomization flags are stored
  metadata only, exactly as scoped by brief §13 ("prepare... for later attempt-tracking
  functionality... actual enforcement logic is out of scope").
- No candidate-facing delivery, timers, answer submission, scoring execution, or results — per
  brief §21's explicit exclusion list.

## Recommendation

Milestone 08 is complete, verified against real infrastructure (no mocks substituted for RLS,
Postgres triggers, or the review/publish workflow), and ready for review. Branch remains `backend`;
nothing committed; no frontend files touched. Per the brief's own closing instruction: **stop here.
Do not start Milestone 09 until explicitly approved.**
