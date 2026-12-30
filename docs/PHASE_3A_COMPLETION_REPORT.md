# Phase 3A completion report

Academy examination management and backend integration. Date: 2026-12-30.

## 1. Executive summary

**Phase 3A is complete except for official templates, which are blocked.** An Academy can create an examination, fill it with questions, have it reviewed, publish, suspend, change its dates, revise and archive it. The screens use the backend and no longer browser storage.

- **Blocked:** linking official templates, because the Phase 2 migration is not applied to `vendor_cert`. See `PHASE_3A_TEMPLATE_BLOCKER_REPORT.md`.
- **Proven on PostgreSQL:** the lifecycle, the content locks and the separation of Academies, on `vendor_cert_test` only.
- **Not done:** a check with a real sign-in through Keycloak.

After this report was first written, the lock migration was applied to `vendor_cert_test` with explicit approval. `vendor_cert`, Keycloak and the infrastructure were not changed. Nothing is committed.

## 2. Preflight findings

| Check | Result |
|---|---|
| Phase 2 migration on `vendor_cert` | Not applied; 39 migrations, none of the Phase 2 tables |
| Phase 2 migration on `vendor_cert_test` | Applied; 40 migrations at the time. The Phase 2 database tests passed 22 of 22 earlier and were not repeated |
| Data in `vendor_cert` | No examinations, questions or question banks; one Academy with one member |
| Stored roles and permissions | Out of date for Phase 2. Access is decided by the code catalogue, so this does not affect Phase 3A |

As the brief requires, the independent work went ahead and the dependent work was reported.

## 3. Architecture assessment

The existing NestJS modules `examinations` and `questions` already had most of the lifecycle, so they were extended. There is no new service, model or role system. These defects were found and corrected:

- Publishing required the review permission (`exam.grade`) instead of `examination.publish`.
- Someone who had changed an examination could approve it, as only its author was excluded.
- Starting a new version took the published examination offline.
- Withdrawing a published version opened its content for editing again.
- Review decisions accepted unchecked input.
- The domain of a question could not be changed.
- Drawing questions at random was biased, and copied versions kept both the draw rule and its earlier result.

## 4. Implemented functionality

| Task | Status |
|---|---|
| 1. Examination management | Done: listing with search, status, type and pages; creation, drafts, versions, conflict detection |
| 2. Official template integration | **Blocked** |
| 3. Question banks and questions | Done: banks, nine question types, choice one by one or by draw rule. Objectives are recorded only as tags |
| 4. Evaluation methods | Done: only the two that are implemented are offered and accepted |
| 5. Q8 publication authority | Done |
| 6. Q11 post-publication changes | Done; the database locks are applied and tested on `vendor_cert_test` only |
| 7. Suspension | Done with `inactive`, shown as "Suspended" |
| 8. Frontend | Done for 12 of 13 screens; official template selection is blocked |
| 9. APIs | Done except template selection |
| 10. Migration | Applied to `vendor_cert_test`, not to `vendor_cert` |
| 11. Security | Done; row-level security tested on `vendor_cert_test` |
| 12. Tests | Done, with an in-memory store and on PostgreSQL |

## 5. Database changes

One new migration, `20270104090000_examination_content_lock`. It adds three trigger functions and six triggers. No table, column or row changes. Schema difference, reason, SQL review and rollback are in `PHASE_3A_DATABASE_CHANGE.md`. **It is applied to `vendor_cert_test` only.**

## 6. APIs

The full list is in `docs/backend/API_SPECIFICATION.md`, under "As implemented (Phase 3A)". New in this phase:

- `summary`, `options`, `review-readiness`, `withdraw-review` and `dates` for examinations
- `validation` for a version
- `available`, `sources` and `bulk` for choosing questions

`GET /me/contexts` now also returns the permissions in each Academy. The screens use them to decide what to offer; the backend checks every request itself.

## 7. Permissions

No new permission was created.

| Role | View | Create | Edit | Review | Publish |
|---|---|---|---|---|---|
| Academy Owner, Academy Administrator | yes | yes | yes | yes | yes |
| Examination Manager | yes | yes | yes | no | yes |
| Reviewer | yes | no | no | yes | no |
| Finance Manager, Candidate | no | no | no | no | no |

- Examination Manager received the existing `examination.create`.
- Nobody can review an examination they worked on, whatever their role.
- An Academy with one member cannot approve anything, and the screen says why. There is no bypass.

## 8. Question bank integration

- Only published questions of the Academy's own banks and of the platform's shared banks can be chosen.
- A chosen question is fixed to its version, marks and domain.
- A draw rule picks questions by bank, domain, difficulty and type. It draws once, at publication, so every candidate gets the same questions.
- Starting a new draft of a published question takes that question out of the choice until it is approved again. Examinations that already use it are not affected.

## 9. Template integration and snapshot

**Not implemented; blocked.** Nothing stands in for it, and the screens say so. The existing snapshot of the examination's own questions and settings is still stored at publication.

## 10. Examination lifecycle

Draft → Under review → Approved → Published, with these side paths:

| Action | Effect |
|---|---|
| Request changes | Back to the authors for editing |
| Reject | Final for that version; a new version can be started from it |
| Suspend, resume | Candidates lose and regain access |
| Start new version | The published version stays available until the new one is published |
| Withdraw | The version cannot be published again |
| Archive | Final |

After publication only the end date and the enrolment deadline can change. The old and new values are written to the audit log in the same transaction, so a change without an audit entry is not possible.

## 11. Frontend integration

The new screens are in `src/features/academy-exams`. They use the existing components, colours and menu. They have loading, empty and error states, messages next to fields, and a confirmation before each lifecycle step.

- **Still sample data:** question import and question analytics, now marked as such. Marketplace, finance and candidate pages also still use the sample examinations.
- **No longer reachable:** the prototype pages "Exam Templates" and "Evaluation Settings", which had no backend. Their files are kept.
- The dashboard figures "Published exams" and "Draft exams" now come from the backend.

## 12. Security and tenant isolation

- The Academy id in the address is checked against the caller's role in that Academy. Ids in the request body are refused.
- 38 examination routes were called for each of six roles, and again for a foreign Academy.
- Another Academy's examinations and questions are answered with "not found".
- Candidates get only the published version of an active examination.
- On `vendor_cert_test`, the application's own database account sees none of another Academy's examinations, versions, sections, questions, draw rules or banks, and cannot change its examinations.

## 13. Test commands and actual results

| Command | Result |
|---|---|
| `npm run test:unit` (backend, run as two halves) | **697 passed, 0 failed**, 33 files |
| `npm run validate:blueprints` (frontend) | Passed, 0 failed; now covers the examination and question screens |
| `npm run validate:data` | **36 passed, 9 failed**, as before this phase |
| `npm run validate:workflows` | **Fails** with "Version not found", as before this phase |
| `npx vitest run --config vitest.db.config.ts test/database/examination-locks.db-spec.ts` | **58 passed, 0 failed** on `vendor_cert_test` |
| Phase 2 database tests, `test/integration` | Not run |

**Database tests.** They use the real services and the three real database accounts. The locks are tried as the owner of the database, so that only the triggers can refuse. In the first full run 3 of 57 tests failed because of a mistake in the test: it added a question of another Academy, which an older trigger refused first. The test was corrected and one added; the migration was not changed. The synthetic data stays in `vendor_cert_test`, because published versions and audit entries cannot be deleted.

**Browser check.** The real application ran in Chrome against the real controllers, rules and permission checks, with sign-in replaced and an in-memory store. It covered:

- an examination from creation to a second version, by an author and a reviewer
- a question from creation to publication
- a conflicting edit, an incomplete submission, a role without access, and a phone width

It found two display flaws and one error that stopped the screens from opening; all are fixed. The setup for it was temporary and has been removed.

## 14. Build and quality results

| Check | Result |
|---|---|
| Backend type check, lint, build | Passed |
| Frontend type check, build | Passed; the existing warning about large files remains |
| Frontend lint | Does not exist in this project |

## 15. Files

No file was deleted.

**Created**

- `backend/prisma/migrations/20270104090000_examination_content_lock/migration.sql`
- `backend/src/modules/examinations/`: `examination-config.ts`, `examination-review-policy.ts`, `dto/change-dates.dto.ts`, `dto/examination-review-action.dto.ts`, `dto/question-choice.dto.ts`
- `backend/test/unit/`: `examination-config.spec.ts`, `examination-management.spec.ts`, `examination-permissions.spec.ts`, `question-revision.spec.ts`
- `backend/test/database/examination-locks.db-spec.ts`
- `src/features/academy-exams/`: `api.ts`, `common.tsx`, `exams.tsx`, `questions.tsx`, `selection.tsx`, `settings.tsx`
- `docs/`: `PHASE_3A_COMPLETION_REPORT.md`, `PHASE_3A_DATABASE_CHANGE.md`, `PHASE_3A_TEMPLATE_BLOCKER_REPORT.md`

**Modified**

- `backend/src/auth/permissions.service.ts`
- `backend/src/common/security/`: `roles.catalogue.ts`, `separation-of-duties.ts`
- `backend/src/modules/`: `audit/audit.service.ts`, `candidates/candidate-access.ts`, `questions/question-banks.service.ts`, `questions/questions.service.ts`
- `backend/src/modules/examinations/`: the services, controllers, access and validation files, and eight DTOs
- `backend/test/`: `support/memory-prisma.ts`, `unit/examination-suspension.spec.ts`, `unit/separation-of-duties.spec.ts`
- `src/features/vendor/`: `VendorWorkspace.tsx`, `organization/dashboard.tsx`
- `src/services/auth/AuthProvider.tsx`, `scripts/validate-blueprint-ui.mjs`
- `docs/backend/`: `API_SPECIFICATION.md`, `RBAC_DESIGN.md`

Also uncommitted, from the Phase 2 database tests: `backend/test/database/certification-templates.db-spec.ts` and `docs/PHASE_2_DATABASE_TEST_COMPLETION_REPORT.md`.

## 16. Known limitations

- The enrolment deadline is stored and shown, but candidate enrolment does not check it. Candidate work was excluded from this phase. The form says so.
- A section's pass mark is reported and does not fail a candidate on its own.
- Objectives have no structure of their own; questions carry domains and tags.
- Instructors can write questions but not submit them for review, because the role lacks `question.update`. This was so before and was not changed.
- The Academy in `vendor_cert` has one member, so nothing can be approved there yet.
- Links from marketplace and finance pages to sample examinations lead to "Examination not found", with an explanation.
- Search in question text distinguishes capital and small letters.

## 17. Acceptance checklist

| Criterion | Status |
|---|---|
| Persistent examination management through the backend | Done, tested on PostgreSQL |
| Question banks and selection connected | Done; selection tested on PostgreSQL, bank and question editing with an in-memory store |
| Official template selection, exact version, snapshot | **Not done, blocked** |
| Only implemented evaluation methods | Done |
| Q8: publication authority, second person, no bypass | Done |
| Q11: only two dates change, audited | Done; database locks **not applied to `vendor_cert`** |
| Suspension shown as "Suspended" | Done |
| Screens connected, prototype storage removed from them | Done for 12 of 13 |
| Tenant isolation | Done, tested on PostgreSQL |
| Unit tests, type checks, lint, builds | Passed |
| Integration tests on a database | Done on `vendor_cert_test` |
| Check with a real sign-in | **Not done** |

## 18. Migration status

| Migration | `vendor_cert` | `vendor_cert_test` |
|---|---|---|
| `20270103090000` (Phase 2) | Not applied | Applied |
| `20270104090000` (Phase 3A locks) | Not applied | Applied on 2026-12-30 |

Phase 3A works with the present schema of `vendor_cert`; it does not need either migration. Until the lock migration is applied to `vendor_cert`, some rules there are enforced only by the application.

## 19. Git

Branch `dev`, commit `58c8d1a`. All Phase 3A work is uncommitted in the working tree. Nothing was pushed.

## 20. Recommended next steps

1. Back up `vendor_cert` and apply both migrations.
2. Finish the official template integration (Task 2).
3. Check the screens with real sign-ins of at least two people in one Academy.
4. Start Phase 3B only after that and after explicit approval.

## CONTINUITY RECORD FOR RESUMPTION

| | |
|---|---|
| Last completed task | Lock migration applied to `vendor_cert_test` and tested |
| Status | Phase 3A complete except Task 2 (blocked) and a check with real sign-ins |
| Files changed | Section 15 |
| Tests and results | Sections 13 and 14: 697 unit tests and 58 database tests passed; two older frontend scripts fail as before |
| Remaining tasks | Task 2; both migrations on `vendor_cert`; check with real sign-ins |
| Blockers | Phase 2 migration not applied to `vendor_cert`; approval needed for any migration |
| Exact next action | With approval, back up `vendor_cert`, then apply `20270103090000` and `20270104090000` there with `prisma migrate deploy` |
