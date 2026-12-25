# Milestone 07 — Question Bank and Question Management

Status: **complete, pending the user's review and approval** (2026-12-25).

## 0. A note on milestone numbering

`BACKEND_MILESTONE_PLAN.md` originally numbered this scope **"M06 — Question Bank and Question
Management"**. The project's actual Milestone 06 was retasked to Certification Authority/Catalog
management instead (documented in `MILESTONE_06_REPORT.md` §0, itself following the same pattern
Milestone 04 set). This is the same renumbering pattern repeating a second time, not a new
decision. The implementation fills in the pre-existing `src/modules/questions/` Milestone 02
structural placeholder — not a new top-level module — consistent with how Milestone 06 filled in
`platform-governance/` rather than creating a new module tree. Every file inside this module uses
the brief's own suggested directory name (`question-banks`) in its content, but the module itself
keeps its original path/filename so `app.module.ts`'s import did not need to change.

Before any code was written: `backend` was confirmed as the active branch, and the working tree
was clean — the user had committed Milestone 06's work ("Third backend commit and covers
milestone-06") between sessions, which is treated as explicit approval of Milestone 06 (stronger
than the implicit-approval precedent used for Milestone 05→06).

## 1. Design decisions and deviations from the design docs

### 1.1 Platform ownership added to a design the docs described as "Academy-owned"

`DATABASE_DESIGN.md` §5 is literally titled **"Question Management (Academy-owned)"** — it never
anticipated a platform-owned half. The brief explicitly requires one (§6: "Platform-owned Question
Banks... Managed by authorized platform roles... may be made available to approved Academies").
Resolved the same way Milestone 06 resolved an analogous gap for `certifications`: added an
`ownerType` discriminator column (reusing `CertificationOwnerType` directly — the same enum, not a
near-duplicate), with `academyId` nullable for platform rows. `QuestionBank`/`Question` both carry
this column; `QuestionVersion`/`QuestionOption`/`QuestionReview` do not (see §1.5).

### 1.2 Two new platform-scope permissions

`qb.view`/`qb.manage`/`question.view`/`question.create`/`question.update`/`question.review` are
all seeded **academy-scope only** (`RBAC_DESIGN.md` §2) — unlike `certification.view`/`.create`,
there was no existing platform-scope sibling permission to broaden the way Milestone 06 broadened
`certification.manage`. Added two new platform-scope permissions instead: `question_bank.manage`
(bank CRUD/lifecycle) and `question.manage` (question create/update/review/publish/archive — one
broad verb, the same convention `certification.manage` already uses). Distinct id strings from the
academy `qb.*`/`question.*` family, so no scope collision. Granted to Super Admin and Platform
Admin only (mirroring exactly where `certification.manage`/`authority.manage` sit).

### 1.3 Platform-owned banks are not publicly browsable

Unlike Milestone 06's certification catalog (deliberately open to any authenticated user), a
platform-owned question bank is reachable only via `/platform-admin/question-banks` +
`question_bank.manage`/`question.manage`. The brief's "may be made available to approved
Academies" implies a sharing/grant mechanism, but no endpoint in brief §16 actually specifies one,
and inventing an ACL/grant model with no concrete requirement driving its shape would be scope
creep. Academies get no read access to platform-owned bank content in this milestone — documented
as a real, deliberate limitation (§8 below), not an oversight.

### 1.4 No `AcademyCertificationAssociation`-style sharing entity for question banks

Following directly from §1.3: since platform-owned banks are not exposed to Academies at all in
this milestone, there is nothing analogous to Milestone 06's `AcademyCertificationAssociation` to
build here. Revisit together with §1.3 in a future milestone if sharing becomes a real requirement.

### 1.5 Direct vs. parent-derived RLS columns

`DATABASE_DESIGN.md` §5's own FK list gives `questions` a direct `academy_id` column but gives
`question_versions`/`question_options`/`question_reviews` none. Honored exactly: `Question.academyId`
is a real, RLS-scoped column (copied once from its bank at creation, enforced never to drift by a
trigger — §2); the three child tables use parent-derived (subquery) RLS policies instead, per the
brief's own §17 instruction ("Implement parent-derived RLS policies... for child tables"). This
also matches the brief's §20 tenant-isolation test list almost verbatim.

### 1.6 Route paths: nested under `/academies/:academyId/...`, not the brief's flat suggestion

Brief §16 suggests flat paths (`/api/v1/question-banks`, `/api/v1/questions`, ...). Every one of
this codebase's Academy-owned resources since Milestone 05 is nested under
`/academies/:academyId/...` specifically because `TenantGuard` resolves tenant context from that
path parameter — a flat path has no way to supply it. Kept the nested convention (same deviation,
same justification, as Milestone 06's association routes); the brief's own routes are explicitly
"suggested", and §16 itself says to "align endpoint names with the existing codebase". The
platform-owned half uses flat `/platform-admin/question-banks` / `/platform-admin/questions`
paths, matching the brief's shape exactly there (no tenant to resolve).

### 1.7 Review/publication actions modeled as sub-routes of the question, not a separate `:reviewId` resource

Brief §16 suggests a separate `question-reviews` resource keyed by its own `:reviewId`. Since a
`QuestionReview` row is an append-only audit entry for an action taken against the question's
*current* version — never something fetched and acted on by its own id — every review action
(`submit-review`/`approve`/`reject`/`request-revision`/`publish`/`unpublish`/`archive`) is a
sub-route of `/questions/:questionId/...` instead, with `GET /questions/:questionId/reviews` for
history. This satisfies every capability brief §11 actually asks for ("Retrieve pending review
questions" is answered by `GET /questions?status=in_review`; "view review history" by the `reviews`
route) without inventing an addressable resource nothing else needs.

### 1.8 Added `unpublish` beyond the brief's literal action list

Brief §12 prose explicitly says "Unpublish where permitted" but §16's own illustrative endpoint
list never names a route for it. Added `POST .../questions/:questionId/unpublish`
(published → approved) — the same kind of judgment-call addition as Milestone 06's `reactivate`.

### 1.9 Published-version immutability enforced at the database level, not just by convention

Brief §10.3/§10.4/historical-integrity language is treated as a hard requirement, not a
recommendation. A trigger on `question_versions` rejects any `UPDATE` to a version's authored
content (`content`/`title`/`scenarioContent`/`explanation`/etc.) once its `status` is
`published`/`superseded`/`archived` — status-only transitions (e.g. `published` → `superseded`
when a newer version publishes) still succeed. A second trigger on `question_options` rejects any
insert/update/delete once its parent version reaches that same state. Neither table carries a
`DELETE` grant for any application role at all (`app_user` or `app_admin`) — append-only is
enforced by the grants, the same precedent `audit_logs`/`question_reviews` already set, not only by
service-layer discipline.

### 1.10 Editing rule: in-place while draft, a new version for everything else

Brief §10.2 ("editing a published question must create a new version") and §10.4 ("draft edits
must not modify an already published version") are read together as one rule, applied uniformly:
if a question's current version is still `draft`, an edit updates that same row in place (nothing
historical exists yet to protect). For every other status — `in_review`, `changes_requested`,
`approved`, `published`, `rejected` — an edit always creates a brand-new version
(`versionNumber + 1`, `previousVersionId` set, status reset to `draft`), leaving the version that
was actually reviewed/published completely untouched. This is a deliberate simplification: a
stricter, more uniform rule than the brief's literal wording (which only explicitly calls out the
published case), favoring historical integrity over workflow convenience for the in-review/
changes-requested cases too.

### 1.11 Author/reviewer separation enforced as a data-level check, not a separate permission

`RBAC_DESIGN.md`'s "Reviewer" persona note (and `roles.catalogue.ts`'s own comment, since
Milestone 03) already flagged this as deferred until the Questions milestone existed. Implemented
now as `QuestionsService.reviewDecision`'s `actorId === question.authorId` check (`ForbiddenException`,
403) — the same approach `certification`/other domains in this codebase use for ownership checks,
and consistent with the academy side never having split `question.review` into separate
"author"/"reviewer" permission strings.

### 1.12 A brand-new `AcademyCertificationAssociation`-style entity was *not* needed here

Unlike Milestone 06, nothing in this milestone required inventing a wholly new entity beyond what
`DATABASE_DESIGN.md` §5 already names (`question_banks`, `questions`, `question_versions`,
`question_options`, `question_reviews`) plus the bulk-import pair
(`question_import_jobs`/`rows`, modeled directly on Milestone 04's `BulkImportJob`/`Row`). The
design doc's `question_usage` table is the one exception — deferred, see §8.

### 1.13 Question content as one JSON envelope, options denormalized out of it

Matches `DATABASE_DESIGN.md` §5's own wording exactly ("`question_options`... denormalized out of
`content jsonb`"). `QuestionVersion.content` is the one source of truth for every type's payload;
`QuestionOption` rows exist only for `single_choice`/`multiple_select`/`scenario` (when it carries
options)/`matching`/`ordering` — a queryable projection, never a second source of truth. Per-type
validation (`question-content.validator.ts`) is one plain function with a `switch` on
`QuestionType`, not nine DTO subclasses — class-validator cannot express a discriminated union
cleanly, and a single function keeps "avoid designing a schema that requires major changes
whenever a new question type is introduced" (brief §7) true in practice: adding a tenth type means
adding one `case`, not a schema migration.

### 1.14 Taxonomy reuse, no new write API

`QuestionBank.categoryId` reuses Milestone 06's global `Category` table directly (no parallel
question-specific category table). "Academy custom tags" (brief §9) are the free-text
`QuestionVersion.tags String[]` array — filterable via `has`, with no normalized lookup table,
since brief §16 names no tag-management endpoint that would need one. No write API is added for any
global taxonomy from this module — Academy users cannot modify it, matching brief §9's explicit
constraint, by simply never exposing a route that would let them.

### 1.15 `question_usage` deferred

`DATABASE_DESIGN.md` §5's `question_usage` table exists to link a question version to an
`examination_version_id` — a table that does not exist yet (examinations remain a Milestone 02
placeholder, and this brief explicitly excludes examination creation/delivery). Building
`question_usage` now would mean a table with no real foreign key target and no endpoint that could
ever populate it. Deferred in full to the Examinations milestone, documented as a known gap (§8),
not an oversight.

## 2. Database changes

New enums: `QuestionBankStatus` (active/inactive/archived — `inactive` added beyond the design
doc's 2-value enum for a reversible deactivate distinct from the terminal archive, same pattern as
`CertificationStatus`), `QuestionType` (9 values, matching the brief's own list and
`DATABASE_DESIGN.md`'s "9 enum values" note exactly), `QuestionDifficulty` (easy/medium/hard/expert),
`QuestionStatus` (7 values, matches the design doc's `questions.status` exactly),
`QuestionVersionStatus` (7 values — swaps `rejected` for `superseded` vs. `QuestionStatus`, since
only a version can be superseded), `QuestionReviewKind`, `QuestionImportJobStatus`,
`QuestionImportRowStatus`. `CertificationOwnerType` is reused directly for bank/question ownership
(no new enum).

New models: `QuestionBank`, `Question`, `QuestionVersion`, `QuestionOption`, `QuestionReview`,
`QuestionImportJob`, `QuestionImportRow`. Back-relations added to `User`, `Academy`, `Category`,
`Certification`.

Migration `20261225053329_question_bank_management`, hand-appended with:

- `question_banks_ownership_chk` — CHECK: `platform` rows require `academyId IS NULL`; `academy`
  rows require it set. Mirrors `certifications_ownership_chk` exactly.
- `questions_academy_consistency_chk` — a trigger (not a CHECK, since it needs a cross-table
  lookup) rejecting any `INSERT`/`UPDATE OF bank_id, academy_id` on `questions` whose `academy_id`
  does not match its bank's `academy_id`. Guards against the one way `Question.academyId` could
  otherwise drift from its single source of truth.
- `question_versions_immutability_chk` — a trigger rejecting any `UPDATE` to a version's authored
  content once its status is `published`/`superseded`/`archived` (status-only changes still pass).
- `question_options_immutability_chk` — a trigger rejecting any insert/update/delete on an option
  whose parent version has reached that same locked state.
- Grants: `question_banks`/`questions`/`question_import_jobs`/`question_import_rows` get
  `SELECT, INSERT, UPDATE` for `app_user`, full CRUD for `app_admin`. `question_options` gets full
  CRUD for both (freely edited while its version is still draft; the trigger guards the rest).
  `question_versions` gets `SELECT, INSERT, UPDATE` for **both** roles — no `DELETE` grant at all.
  `question_reviews` gets `SELECT, INSERT` for **both** roles — no `UPDATE`/`DELETE` grant at all
  (append-only, same precedent as `audit_logs`).
- RLS enabled + forced on all seven new tables. `question_banks`/`questions` use a direct-column
  policy (`owner_type = 'platform' OR academy_id = current_setting(...)` /
  `academy_id IS NULL OR academy_id = current_setting(...)`). `question_versions`/`question_options`/
  `question_reviews` use parent-derived (subquery) policies with no column of their own.
  `question_import_jobs` uses a direct, always-required `academy_id` policy (platform bulk import
  is out of scope); `question_import_rows` is parent-derived via `job_id`.

Applied via `prisma migrate deploy` (11 migrations total). `permissions.catalogue.ts`: two new
platform-scope permissions. `roles.catalogue.ts`: both granted to Super Admin/Platform Admin; the
stale Milestone 03 "Reviewer" role note (which said the self-review check was "deferred... no such
tables exist yet") updated to point at the now-real implementation. No new seed data was needed
beyond the permission re-seed (63 permissions, up from 61; role counts unchanged).

## 3. Pre-existing gaps found this milestone

None. Pre-implementation verification (brief §4) re-confirmed Milestones 02–06 remain fully
operational (full `npm run test`/`test:e2e` green before any new code was written) and found no
blocking defect in any prior milestone's implementation.

## 4. Module architecture

`src/modules/questions/` (Milestone 02 placeholder, filled in):

- `question-banks.service.ts` / `.controller.ts` (academy, `/academies/:academyId/question-banks`)
  / `platform-question-banks.controller.ts` (`/platform-admin/question-banks`) — one shared
  service, branching on whether `ActorContext.academyId` is present (RLS path via
  `TenantContextService`) or absent (platform path via `AdminPrismaService`), the same shared-service
  shape Milestone 06's `CertificationsService` used.
- `questions.service.ts` / `.controller.ts` / `platform-questions.controller.ts` — the same
  shared-service split, covering create/edit/versioning/review/publish/archive/search/duplicate-check.
- `question-content.validator.ts` — the one per-type validation + content/option-building function.
- `duplicate-detection.service.ts` — normalized-hash exact match + bounded word-overlap near match.
- `question-import.constants.ts` / `.service.ts` / `.processor.ts` / `.controller.ts` — CSV bulk
  import via BullMQ, mirroring `BulkImportService`/`BulkImportProcessor` (Milestone 04) exactly.
- `questions.module.ts` — declares all five controllers and four services.

`queue.module.ts` (API process) registers the `question-import` queue's producer side;
`queue-worker.module.ts` (worker process) registers its consumer (`QuestionImportProcessor`) plus
the services it needs (`QuestionsService`, `QuestionBanksService`, `DuplicateDetectionService`) —
same split as `BulkImportProcessor`.

## 5. API endpoints

**Question banks** — academy: `GET/POST /academies/:academyId/question-banks`,
`GET/PATCH /.../:bankId`, `POST /.../:bankId/{activate,deactivate,archive}`,
`GET /.../:bankId/questions`. Platform: identical shape under `/platform-admin/question-banks`.

**Questions** — academy: `GET/POST /academies/:academyId/questions`,
`POST /.../check-duplicates`, `GET/PATCH /.../:questionId`, `GET /.../:questionId/versions[/:versionId]`,
`GET /.../:questionId/reviews`, `POST /.../:questionId/{submit-review,approve,reject,
request-revision,publish,unpublish,archive}`. Platform: identical shape under
`/platform-admin/questions`.

**Bulk import** — `POST /academies/:academyId/question-imports?bankId=...` (multipart CSV upload),
`GET /.../question-imports[/:importId[/errors]]`, `POST /.../:importId/{confirm,retry}`.

Permissions: `qb.view`/`qb.manage` gate academy banks; `question.view`/`.create`/`.update`/`.review`
gate academy questions (reads/creates/edits/review-publish respectively);
`question_bank.manage`/`question.manage` gate the entire platform-owned surface.

## 6. Security / tenant isolation

Four-layer chain unchanged (AuthGuard → TenantGuard → PermissionGuard → RLS). Never trusts a
client-supplied `ownerType`/`academyId`/`authorId`/`reviewerId`/publication status — `Question.academyId`
is copied server-side from its bank at creation and guarded against drift by a trigger;
`authorId`/`reviewerId` are always the authenticated actor. Private Academy content never appears
in another Academy's listing or search (the ownership filter is explicit in every query, not only
relied on via RLS's broader `owner_type = 'platform' OR ...` branch, which — like Milestone 06's
`certifications` — is unconditional on both read and write by Postgres's `WITH CHECK` default; the
same accepted, documented limitation, mitigated by `PermissionGuard` gating every platform write
before it reaches the database). Answer-bearing fields (`isCorrect`, `correctAnswer`,
`acceptedAnswers`) are returned to any caller who can already read the question at all — this
milestone has no separate "candidate-facing, answers withheld" view, exactly as brief §15 scopes it
("candidate-facing question delivery and answer protection will be implemented in later
milestones").

## 7. Test results

- `npx tsc --noEmit` / `npm run lint` / `npm run build` / `npm run format:check` — all clean.
- `npm run test` — **79 passed, 1 skipped** (unrelated Docker-dependent spec), up from 65/1. New:
  `test/integration/question-tenant-isolation.spec.ts` (10 tests, real RLS — direct-column and
  parent-derived policies, the ownership CHECK, the academy-consistency trigger, and both
  immutability triggers) and `test/integration/question-import.spec.ts` (4 tests, a directly
  invoked `QuestionImportProcessor` against the real database, mirroring `bulk-import.spec.ts`).
- `npm run test:e2e` — **53 passed**, up from 43. New: `test/e2e/question-management.e2e-spec.ts`
  (10 tests) — platform-owned bank/question lifecycle including the self-review 403 and the
  published-version-never-changes proof; Academy-owned bank/question CRUD, the full submit →
  request-revision (reason required) → re-edit → re-submit → approve → publish cycle, review
  history, duplicate-check, cross-Academy 404s, and the bulk-import upload/confirm HTTP surface.
- Manual boot smoke test: all new routes mapped with correct literal-before-dynamic ordering
  (`check-duplicates` registered ahead of `:questionId`), `/api/v1/health` → 200, an unauthenticated
  `/api/v1/platform-admin/question-banks` → 401.

## 8. Known limitations / deferred (by design, not oversight)

- Platform-owned question banks have no sharing/grant mechanism to Academies (§1.3/§1.4) — no
  endpoint in brief §16 specifies one.
- `question_usage` (real usage tracking against examinations) is fully deferred — no
  `examination_versions` table exists yet to reference (§1.15).
- No normalized `question_tags`/`question_categories` lookup tables — free-text
  `QuestionVersion.tags[]` plus the reused global `Category` suffice for this milestone's filtering;
  no tag-management endpoint was requested.
- Duplicate detection is deterministic normalization + exact hash + bounded word-overlap similarity
  — no external AI/vector search, per brief §14's explicit instruction; "near" matches are a
  judgment-call heuristic (Jaccard similarity on word sets, threshold 0.75), not a tuned production
  algorithm.
- Bulk import is Academy-scoped only; platform bulk import was not built (no requirement forces it).
- No automatic subjective-answer scoring (`short_answer`'s `rubric` is preserved, never evaluated)
  — per brief §7's explicit instruction, deferred to the Examinations milestone.
- `min_reviewers` on `QuestionBank` is stored but not yet enforced by a reviewer-count check —
  policy metadata only, as flagged in its own field description.

## Recommendation

Milestone 07 is complete, verified against real infrastructure (no mocks substituted for RLS,
BullMQ, or Postgres triggers), and ready for review. Branch remains `backend`; nothing committed;
no frontend files touched. Per the brief's own closing instruction: **stop here. Do not start
Milestone 08 until explicitly approved.**
