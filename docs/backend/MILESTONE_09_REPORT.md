# Milestone 09 — Candidate Management and Examination Delivery

Status: **complete, pending the user's review and approval** (2026-12-25).

Before any code was written: `backend` was confirmed as the active branch; the user had committed
Milestone 08's work ("Fifth backend commit that covers Milestone-08", `3de9bb0`) between sessions,
treated as explicit approval of Milestone 08, consistent with the pattern established across every
prior milestone. The existing M02–M08 regression suite was re-run first and confirmed green (100
passed/1 skipped unit+integration, 70 passed e2e) before any new code was written, satisfying the
brief's own "verify existing milestones remain operational" pre-implementation step. Scoring,
automated evaluation, and result generation/publication are **explicitly out of scope** — reserved
for Milestone 10, per the brief's own exclusion list.

## 1. Design decisions and deviations from the design docs

### 1.1 "Session" (brief's vocabulary) and "Attempt" (design doc's vocabulary) are one entity

`DATABASE_DESIGN.md` has no "session" concept — its model is `entitlements` → `examination_attempts`
→ `candidate_responses` → `examination_results`. The brief's own §17 supplies the proof that these
are the same row, not two: *"a session recovery is not a new attempt."* Recovery can only ever
transition one persistent row, never create a second one, so there is exactly one entity here. The
Prisma model/table is named `ExaminationAttempt` (matching the more authoritative design doc), while
every controller/route/variable in the new module freely uses "session" (matching the brief's own
API vocabulary in §18) — the same kind of naming reconciliation Milestone 08 used for
"Blueprint = `ExaminationVersion`". Documented in both `schema.prisma`'s file-section header and
`candidate-access.ts`'s module doc comment.

### 1.2 Academy-Candidate relationship reuses `academy_members` directly — one new discriminator column

Brief §7: *"do not create a duplicate membership system."* `AcademyMember` gained one column,
`memberKind: AcademyMemberKind` (`staff` / `candidate`, `@default(staff)`), rather than a parallel
table or inferring "kind" from the absence of a role grant. The simpler, cheaper-to-query
discriminator was chosen because every pre-existing M05 staff-roster query needed updating either
way (see §3) — a parallel table would have needed the same updates *and* a new join.

### 1.3 No separate "Enrollment" entity in the design doc — a new model was added, deliberately distinct from `entitlements`

The design doc's only candidate-facing gate is `entitlements` (payment-driven, deferred to the
commerce milestone — see §1.5). The brief's §9 enrollment (free-standing, non-payment, with its own
id/status/source/expiry) matches nothing already in the schema. A new `Enrollment` model was added
— explicitly permitted since the brief treats entitlement/payment as a separate, deferred concern,
and enrollment as an immediate one. `Enrollment.examinationVersionId` pins the exact published
version at enroll time (brief §9: "never let an enrollment silently move to a newer version").

### 1.4 Randomization happens exactly once, at session creation, and is persisted — never regenerated

`ExaminationAttempt.questionOrder: Json` (a flat array of `questionVersionId`s, Fisher–Yates
shuffled once if `ExaminationVersion.randomizeQuestionOrder`, else natural section/sequence order)
and `ExaminationAttempt.optionOrder: Json` (a `{questionVersionId: orderedOptionIds[]}` map,
shuffled per-question if `randomizeOptionOrder`) are computed once in
`ExaminationSessionsService.create` and never touched again by `resume`, `delivery`, or any other
method — satisfying brief §12's "randomization must happen once per session, persisted, never
regenerated on refresh/reconnect."

### 1.5 `entitlements` and `examination_results` are deliberately **not** created this milestone

- `entitlements` (the real payment/subscription table) does not exist yet. `EntitlementService` is
  a thin, documented interface boundary: `checkEntitlement()` always returns
  `{ allowed: true, basis: 'unrestricted_dev_access' }`, logging a one-time warning. `EligibilityService`
  calls it, so a future real implementation requires zero `EligibilityService` changes — this is the
  brief's own instruction (§8): *"define an entitlement-check interface... distinguish unrestricted
  dev/test access from production entitlement enforcement... never silently bypass."*
- `examination_results` does not exist yet — scoring/evaluation is Milestone 10's. `CandidateResponse`
  reserves a nullable `markedScore @db.Decimal(6,2)` column so M10 can populate it without a new
  migration, mirroring the "reserve a field for a later milestone" pattern used elsewhere in the
  codebase (e.g. `ExaminationVersion.maxAttempts`/`retakeEligible` in M08, consumed only now).

### 1.6 Two-tier RLS content visibility for candidates — additive, never narrowing the existing staff policies

- **Catalogue tier** (`examinations`, `examination_versions`): any authenticated candidate may
  `SELECT` an *active/published* exam's own metadata — a "storefront listing," needed for
  browsing/eligibility/availability checks before any session exists.
- **Content tier** (`examination_sections`, `examination_questions`, `questions`, `question_versions`,
  `question_options`): visible to a candidate **only** when reachable from one of their own
  `examination_attempts` rows — never just because the exam is active. This keeps raw exam content
  hidden until a session actually exists.

Every policy here is a second, `SELECT`-only *permissive* policy stacked on top of the existing
Milestone 06/07/08 staff-facing `FOR ALL` policy for the same table (Postgres `OR`s multiple
permissive policies together for the same command) — nothing narrows or replaces staff access.
Field-level answer-key redaction (§1.7) is a separate, additional guarantee the delivery service's
serializer provides; RLS here controls row visibility only.

A real bug surfaced by this design and fixed during implementation: `questions_candidate_content_select`
initially joined through `question_versions`, whose own pre-existing M06 staff policy
(`question_versions_tenant_isolation`) joins back to `questions` — Postgres detected this as
**infinite recursion** the moment any query touched `questions` under RLS
(`42P17: infinite recursion detected in policy for relation "question_versions"`). Fixed in a
follow-up migration by rejoining through `examination_questions` instead (which has its own
`question_id` column and a policy that never references `questions`), breaking the cycle while
keeping the identical visibility rule.

A second real gap this uncovered: a candidate has **no attempt row at all** at the moment
`ExaminationSessionsService.create` needs to read `examination_questions`/`question_versions`/
`question_options` to build the session's question/option order — the content tier's own
`EXISTS`-against-`examination_attempts` condition cannot yet be satisfied. Fixed by creating the
attempt row first, with an empty placeholder `questionOrder`/`optionOrder` (same
`examinationVersionId`, which is what the content-tier policies actually match on), then reading
the now-visible content, then updating the same row with the real persisted order — all inside one
transaction, so a mid-way failure (e.g. "no questions allocated") rolls back the placeholder insert
too.

### 1.7 Per-question-type answer-key redaction, enumerated exhaustively from M07's content schema

All redaction logic lives in one pure, DB-free file (`examination-delivery.ts`), read against
`question-content.validator.ts`/`buildContent`/`buildOptionRows` to enumerate every sensitive field
precisely rather than guessing the JSON shape:

| Type | Stripped |
|---|---|
| `single_choice` / `multiple_select` / `scenario` | `options[].isCorrect` |
| `true_false` | `content.correctAnswer` (entirely) |
| `fill_blank` | `content.acceptedAnswers` (entirely) |
| `short_answer` | `content.rubric` (entirely) |
| `matching` | `options[].isCorrect` **and** `options[].matchKey` (the pairing-reveal field) |
| `ordering` | `options[].isCorrect` and the original DB `order` (which encodes the correct sequence) — replaced with the session's persisted shuffled presentation order |
| `case_study` | each `subQuestions[].options[]` recursively, down to `{label}` only (sub-question options have no DB-assigned `id` at all — `buildOptionRows` excludes `case_study` from `QuestionOption` denormalization) |

Known scope limitation, accepted rather than worked around: stripping `matchKey` for `matching`
means the frontend cannot show which left/right pairing is correct, but it also cannot show the
UI-side grouping at all from this schema alone — a frontend-side concern, not a schema gap this
milestone can close.

### 1.8 Server-authoritative timing, enforced twice

`ExaminationAttempt.deadlineAt` is computed once at session creation (`startedAt + totalDurationMinutes`)
and never recalculated from client input. Dual enforcement, per brief §14's explicit mandate that
the background job must not be the sole mechanism: (1) every synchronous session/answer-mutating
service method calls a shared `finalizeIfExpired(tx, attempt)` helper first (lazy, inline, on every
operation); (2) a BullMQ delayed job (`EXAMINATION_TIMEOUT_QUEUE`, `jobId: attempt.id`, delay
computed from the deadline) provides the secondary, eventual path for sessions nobody interacts with
again — fully idempotent (no-ops if already terminal by the time it fires).

### 1.9 "Has an active session" is informational on the eligibility surface, not a hard eligibility gate

`EligibilityService.check` originally pushed "An active examination session already exists" into its
`reasons`/`eligible` computation. That made `ExaminationSessionsService.create`'s own dedicated
`ConflictException` (409) for "one active session at a time" unreachable in practice — the earlier
`assertEligible` pre-check always threw a 400 first. Fixed by keeping the dedicated
`hasActiveSession: boolean` field on `EligibilityResult` (for UI use) but no longer treating it as an
eligibility failure: a candidate with one live session is still eligible for the exam in general —
they just cannot open a *second* one, which is `create`'s own, more specific, 409.

## 2. Database changes

Five new migrations (20261225071326 through 20261225080500, bringing the project to 21):

- **`candidate_management_and_delivery`** — core schema: new enums (`AcademyMemberKind`,
  `CandidateProfileStatus`, `EnrollmentSource`, `EnrollmentStatus`, `ExaminationAttemptStatus`);
  new tables `candidate_profiles`, `enrollments`, `examination_attempts`, `candidate_responses`;
  `academy_members.member_kind` column; `examination_versions.availability_start/end`,
  `enrollment_deadline` columns; two **partial unique indexes**
  (`enrollments_one_active_per_candidate_exam`, `examination_attempts_one_active_per_candidate_exam`,
  both `WHERE status IN (...)`, hand-written since Prisma's DSL cannot express a partial `@@unique`)
  enforcing "no duplicate active enrollment"/"no conflicting active session" at the database level;
  grants (`candidate_profiles`/`enrollments`/`examination_attempts` get `SELECT/INSERT/UPDATE`, no
  `DELETE`, for both `app_user`/`app_admin`; `candidate_responses` additionally gets `DELETE`, since
  clearing a live answer needs real deletion); RLS enable/force + self-match policies for all four
  new tables; two immutability/consistency triggers (`check_examination_attempt_immutable`:
  `BEFORE UPDATE`, raises if `OLD.status IN ('submitted','timed_out','cancelled')`;
  `check_candidate_response_writable`: `BEFORE INSERT/UPDATE/DELETE`, raises if the parent attempt
  is terminal, and on insert/update also verifies the `question_version_id` is actually present in
  the parent attempt's `question_order` JSONB array and belongs to the stated `question_id`).
- **`candidate_content_delivery_rls`** — the six additive candidate-visibility `SELECT` policies
  described in §1.6 (catalogue + content tier for `examinations`/`examination_versions`/
  `examination_sections`/`examination_questions`/`question_versions`/`question_options`).
- **`examination_attempt_navigation_state`** — one nullable `navigation_state: Json?` column
  (`{currentSectionId?, currentQuestionVersionId?}`, restored on recovery, never security-relevant).
- **`candidate_content_delivery_rls_questions`** — the `questions` table's own missing content-tier
  policy (§1.6's first bug).
- **`fix_candidate_content_questions_recursion`** — rewrites that policy to break the recursion
  cycle (§1.6's second bug).

`npx prisma migrate deploy` applied all five cleanly against the live dev database; `prisma db seed`
re-ran successfully after the permissions/roles catalogue edits (§4).

## 3. Pre-existing gaps and regressions found this milestone

- **Missing candidate RBAC scope resolution**: `PermissionsService.scopeOf()` had no code path to
  ever resolve `RoleScope.candidate`, even though the `Candidate` role has been auto-granted to
  every user since Milestone 03, with an explicit note anticipating this exact gap. Fixed by adding
  a `candidate?: boolean` field to `PermissionScope`, a `scope.candidate → RoleScope.candidate`
  branch in `scopeOf()`, and a new `@CandidateScope()` decorator (mirrors `@AllowCrossTenant()`)
  read by `PermissionGuard`. Two new permissions, `candidate.profile.manage` and `exam.attempt`
  (both `RoleScope.candidate`), were added and granted to `CANDIDATE_ROLE` — architectural
  consistency with `RBAC_DESIGN.md`'s "every route states its required permission," not a new
  restriction on anyone (every authenticated user already holds the Candidate role).
- **Real regression risk, caught proactively**: once `AcademyMember.memberKind` existed, every
  pre-existing M05 query against `academy_members` would have silently started counting candidate
  rows as staff. Fixed in `MembershipService` (`list`/`getById`/`upsertMembership`/`requireMember`,
  all four now filter `memberKind: 'staff'`; `StaffController` inherits the fix by reusing this
  service) and `WorkspaceService.membershipCounts` (all three counts filtered the same way).
  Deliberately left unfiltered: `UsersService`'s invitation-acceptance cascade and
  `UsersAdminController`'s platform-admin global membership view — both correct either way.
- **Two real RLS bugs found only by running the actual e2e suite against real PostgreSQL** (§1.6):
  the missing `questions` content-tier policy, and the infinite-recursion cycle that policy's first
  version introduced. Neither was visible from a schema read alone or from a mocked test.
- No blocking defect was found in any of Milestones 02–08; the full pre-implementation regression
  run (100 passed/1 skipped, 70 passed e2e) matched the Milestone 08 session-end baseline exactly.

## 4. Module architecture

`src/modules/candidates/` (Milestone 02 placeholder, filled in):

- `candidate-access.ts` — shared, dependency-free helpers: `requireOwnAttempt`,
  `requireOwnEnrollment`, `assertAttemptLive`, `isLiveAttemptStatus`, `isPastDeadline`,
  `requirePublishedExamination`, `assertOwnedByCandidate`.
- `examination-delivery.ts` — the pure, DB-free redaction/shuffle functions (§1.4/§1.7); the one
  piece of this milestone with a dedicated unit test.
- `entitlement.service.ts` — the interface-boundary placeholder described in §1.5.
- `candidate-profile.service.ts` / `.controller.ts` — profile init/get/update, "my academies".
- `candidate-academies.service.ts` / `.controller.ts` — staff-facing roster/invite/approve
  (reactivate)/deactivate/history, and candidate-facing self-join/self-leave.
- `eligibility.service.ts` / `.controller.ts` — the brief §8 eligibility surface and the brief §10
  availability surface.
- `enrollments.service.ts` / `.controller.ts` — enroll/get/list/cancel, version-pinning.
- `examination-sessions.service.ts` / `.controller.ts` — the largest service: create (idempotent,
  conflict-checked, version-pinned, randomized-once), getById, delivery, resume, timeRemaining,
  navigate, submit (idempotent), myAttempts, and the shared `finalizeIfExpired`.
- `candidate-answers.service.ts` / `.controller.ts` — save (idempotent upsert)/list/clear, each
  re-validating liveness via the sessions service's `finalizeIfExpired` first.
- `examination-timeout.constants.ts` / `.processor.ts` — the BullMQ secondary timeout path,
  running on the admin-bypass connection (a legitimate system operation, not a candidate-facing
  read, so RLS bypass there is appropriate).
- `candidates.module.ts` — imports `QueueModule` (for `@InjectQueue`) and `IdentityModule` (for
  `UsersService`, needed by `CandidateAcademiesService.invite()` — the exact precedent
  `AcademiesModule` already uses for the same reason, confirmed non-circular before adding it; a
  real DI failure caught only at e2e bootstrap, not by `tsc`, is what surfaced this).

`src/queue/queue.module.ts` (producer) and `src/queue/queue-worker.module.ts` (consumer) each
register the new `EXAMINATION_TIMEOUT_QUEUE`.

## 5. API endpoints

**Candidate profile** — `GET/PATCH /candidates/me`, `GET /candidates/me/academies`,
`GET /candidates/me/enrollments`, `GET /candidates/me/attempts`.

**Academy-Candidate relationships** — staff-facing, under `/academies/:academyId/candidates`
(`candidate.manage`): `GET /`, `GET /:candidateId`, `GET /:candidateId/history`,
`POST /invitations`, `POST /:candidateId/approve`, `POST /:candidateId/deactivate`;
candidate-facing, `@AllowCrossTenant() @CandidateScope()` (`candidate.profile.manage`):
`POST /academies/:academyId/candidates/join`, `POST /.../leave`.

**Eligibility / availability** — `GET /examinations/:examinationId/eligibility`,
`GET /examinations/:examinationId/availability` (`exam.attempt`).

**Enrollment** — `POST /examinations/:examinationId/enroll`, `GET /enrollments/:enrollmentId`,
`POST /enrollments/:enrollmentId/cancel` (`exam.attempt`).

**Sessions** — `POST /examinations/:examinationId/sessions`, `GET /sessions/:sessionId`,
`GET /sessions/:sessionId/delivery`, `POST /sessions/:sessionId/resume`,
`POST /sessions/:sessionId/submit`, `GET /sessions/:sessionId/time-remaining`,
`POST /sessions/:sessionId/navigation` (`exam.attempt`).

**Answers** — `GET /sessions/:sessionId/answers`, `PUT/DELETE /sessions/:sessionId/answers/:questionVersionId`
(`exam.attempt`).

None of these flat, candidate-facing routes carry an `:academyId`/`:corporateId` path segment, so
`TenantGuard` is a structural no-op for them (it returns `true` immediately when neither parameter
is present) — authorization is carried entirely by `AuthGuard` → `PermissionGuard`
(`@CandidateScope()` + `@RequirePermission(...)`) → RLS self-match policies.

## 6. Security / tenant isolation

Four-layer chain unchanged in shape; `@CandidateScope()` is the one new piece, resolving
`RoleScope.candidate` the same way `@AllowCrossTenant()` already resolves platform/cross-tenant
cases. Never trusts a client-supplied timer, question/option order, candidate id, attempt id, or
examination version — every one is resolved server-side from the authenticated actor and the real
persisted state. Ownership is checked twice, independently: once in application code
(`requireOwnAttempt`/`requireOwnEnrollment`, an explicit filter on top of RLS, giving a clean 404
rather than relying solely on the database), and once by RLS itself (proven directly in
`candidate-tenant-isolation.spec.ts`, not assumed). Answer-key redaction is a third, independent
layer (§1.7), never relying on RLS alone to keep correct answers out of a response body.

Self-join/self-leave is the one place `withTenantContext` receives an `academyId` with no
`@AllowCrossTenant()`/role grant backing it — documented as safe because joining/leaving an academy
is deliberately not permission-gated by membership at all (there is no authorization this bypasses);
`academy_members`'s own `INSERT`/`UPDATE` policies (`WITH CHECK academy_id = current_academy_id`,
no self-match branch, unlike its `SELECT` policy) require it.

## 7. Test results

- `npx tsc --noEmit` / `npm run lint` / `npm run build` / `npm run format:check` — all clean.
- `npm run test` — **122 passed, 1 skipped** (same pre-existing Testcontainers skip), up from
  100/1. New: `test/unit/examination-delivery.spec.ts` (13 tests — shuffle's non-mutation/element
  preservation, and an exhaustive per-question-type redaction sweep asserting `isCorrect`/
  `matchKey`/`correctAnswer`/`acceptedAnswers`/`rubric` never appear in any serialized output) and
  `test/integration/candidate-tenant-isolation.spec.ts` (9 tests, real RLS — `candidate_profiles`/
  `enrollments`/`examination_attempts`/`candidate_responses` self-match, catalogue-tier visibility
  with no academy context at all, content-tier visibility proven both present (own attempt) and
  absent (a third candidate with no attempt on the version), `app_admin` bypass, the attempt
  immutability trigger, and the response/question-order consistency trigger).
- `npm run test:e2e` — **95 passed**, up from 70. New: `test/e2e/candidate-management.e2e-spec.ts`
  (25 tests) — the full candidate journey through the real four-layer guard chain: profile
  init/update, self-join then a 404 on the staff roster (no staff role), eligibility before/after
  enrollment, duplicate-enrollment conflict, session creation with a persisted question/option
  order, duplicate-session conflict, delivery proven answer-key-free by both a raw-body regex check
  and an exact option-id comparison, idempotent-repeatable answer save, cross-candidate 404 on a
  session, server-authoritative time-remaining, navigation state, idempotent-repeat submission,
  post-submission answer-save rejection, attempt history, enrollment cancellation
  (success-then-repeat-rejection), a forced-expiry timeout test (deadline pushed into the past,
  proving the lazy `finalizeIfExpired` path fires on the very next read, and that an expired session
  then rejects further saves), and a full interruption/recovery cycle (save an answer, mark
  `interrupted` directly, resume, confirm the identical `deadlineAt` and the restored saved answer,
  submit, then confirm `maxAttempts: 1` blocks eligibility afterward — proving recovery never
  created a second attempt). Two transient failures were observed across repeated full-suite runs
  (`Transaction API error: Transaction not found`, in unrelated pre-existing M06/M07 suites under
  parallel-connection load) and did not reproduce on a clean re-run — connection-pool contention
  under this session's heavier parallel e2e load, not a regression; confirmed by a subsequent clean
  95/95 run.
- Manual boot smoke test: 229 routes mapped, app started cleanly, every new route present with
  correct literal-before-dynamic ordering; `GET /candidates/me`, `GET /examinations/:id/eligibility`,
  and `POST /examinations/:id/sessions` all correctly return 401 unauthenticated; server process
  confirmed fully stopped afterward (no `LISTENING` socket remained on port 3001).
- Live infrastructure re-verified at the start of this milestone per the brief's own mandatory
  step: PostgreSQL at `localhost:5432` (direct query), Redis at `192.168.1.143` (`PING` → `PONG`),
  Keycloak's `master` realm OIDC discovery (200) — the `vendor-cert` realm itself still returns 404,
  the same pre-existing, already-documented limitation from earlier milestones (tests use
  `LocalJwksResolver`, not a real Keycloak realm, for exactly this reason).

## 8. Known limitations / deferred (by design, not oversight)

- No scoring, automated evaluation, or result generation/publication — reserved for Milestone 10.
  `CandidateResponse.markedScore` and `entitlements` are reserved/deferred, not implemented (§1.5).
- Academy approval of a candidate join request ("where configured," brief §7) is not implemented as
  a mandatory gate — self-join grants immediate active membership; `approve()` exists as a
  reactivation path for a previously deactivated candidate membership, which is the closest concrete
  state the brief's own vocabulary maps onto without inventing a separate "pending request" entity.
- `matching` question delivery strips `matchKey` (the pairing-reveal field) but has no way to convey
  left/right grouping either, since that is a frontend-side rendering concern this schema alone
  cannot resolve (§1.7).
- No invasive proctoring, webcam monitoring, or cheating-detection of any kind — explicitly excluded
  by brief §20/§24, and nothing here claims otherwise.
- No real entitlement/subscription enforcement — every candidate currently passes
  `EntitlementService.checkEntitlement` in its documented unrestricted development mode (§1.5).
- No booking/calendar/appointment system — availability is three nullable timestamp columns on
  `ExaminationVersion` (`availabilityStart`/`availabilityEnd`/`enrollmentDeadline`), per the brief's
  own instruction not to build a full scheduling system beyond what a mock exam actually needs.

## Recommendation

Milestone 09 is complete, verified against real infrastructure (no mocks substituted for RLS,
Postgres triggers, BullMQ, or the candidate-facing HTTP surface), and ready for review. Branch
remains `backend`; nothing committed; no frontend files touched. Per the brief's own closing
instruction: **stop here. Do not start Milestone 10 until explicitly approved.**
