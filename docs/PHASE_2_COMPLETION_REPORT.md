# Phase 2 completion report: Official Certification Template Library

Date: 2026-12-30. Replaces the earlier report of the same name, which was written with commit `b614d6d` and claimed more than that commit contained.

## 1. Executive summary

Phase 2 is **code complete but not operational**. The code passes every check that can run without a database. Its migration has not been applied, and its database rules have never been executed.

Commit `b614d6d` already contained a first implementation. It was audited against the brief and corrected in place. The main defects found:

- A second version of any template could never have been published: the database trigger rejected it.
- A version returned for changes could not be edited again.
- An author could verify their own work after a colleague copied it, and a person who verified one field could publish.
- A field rejected by the reviewer did not block verification.
- Documents of other exams, including Academy uploads, could be cited as official evidence.
- Saving the structure form deleted objectives and other domain details.
- The Academy screen did not exist, although the earlier report said it did. The two administration pages had no address.

Nobody can publish today: the database has one platform role holder, and three separate people are needed. This is intended.

## 2. Preflight findings

- Branch `dev`, base commit `b614d6d`. The working tree was clean before this work.
- Permissions `certification.template.view/create/verify/publish` are defined in the code catalogue, which decides access.
- **The Phase 0 grant refresh has not been done.** In the database, `certification.template.view` is missing, Template Reviewer still has the old publish grant, and there is no `Template Publisher` role row. Access is unaffected, because grants are read from code, but Template Publisher cannot be assigned until the row exists.
- Active platform role holders: Super Admin 1; Platform Admin, Template Reviewer, Platform Support and Finance Administrator 0.
- PostgreSQL, Keycloak, Redis, SeaweedFS and the mail server accept connections. Only reachability was checked.
- There is no separate test database.

## 3. Phase 1 migration status: evidence

Read with a read-only transaction on `_prisma_migrations`:

- `20270102090000_certification_exam_foundation` **is applied**: finished 2026-12-29T17:17:47Z, one step, not rolled back. Its tables and ownership trigger exist.
- `20270103090000_certification_template_library` (Phase 2) **is not applied**, and none of its tables exist.

## 4. Source-policy enforcement

- `CertificationSourcePolicyService` reads `authority_source_policies` through `AuthoritySourcePoliciesService`. No hardcoded policy map is in use; the old name appears only in two comments.
- An authority without a policy is manual-only. The table has no rows, so this applies to all of them.
- Phase 2 calls no AI provider and does not read the text of documents. A person's upload is the manual route; the policy in force is recorded with it.
- A value marked as AI-extracted cannot be submitted unless the authority's policy allows it (tested). No screen or endpoint can enter one.

## 5. Implemented functionality

- **Templates:** create (one per exam, optional unique code), list, filter, archive, restore.
- **Versions:** draft, edit with a revision check, new version from any earlier one, compare, history.
- **Content:** domains with exact or ranged weights, objectives, sub-objectives, sections, questions, marks, duration, pass mark, question types, scoring and delivery settings. An unknown value stays empty and never becomes zero or "no".
- **Origin of values:** each value is declared as official (needs an official document), a platform recommendation, or unknown, undisclosed or not applicable. Academies see this next to the value.
- **Lifecycle:** draft, in review, changes requested, rejected, verified, published, superseded, suspended, retired. "Submitted" in the brief is "in review".
- **Academies:** view published versions only.

No official content was invented and no template was created.

## 6. Database schema and migration

`backend/prisma/migrations/20270103090000_certification_template_library`: 9 tables, 7 enums, checks, 12 triggers, grants and 5 row-level security policies. No existing table is changed. As it is not applied anywhere known, it was corrected in place. Design notes: `PHASE_2_SCHEMA_DIFFERENCES.md`.

Changes in this work: `code`, `total_marks` and `frozen_fields`; nullable yes/no fields; one published version per template; a trigger that enforces the order of statuses and the matching decision; stricter author, verifier and publisher checks; append-only decisions; unpublished titles hidden from Academies.

Checked without a database: every statement Prisma expects from `schema.prisma` is in the migration, and all SQL and trigger bodies parse with PostgreSQL's own parser. That does not prove that they behave as intended.

## 7. API endpoints and permissions

Under `/platform-admin/certification-templates` (26 endpoints; `V` is `/:id/versions/:versionId`):

| Permission `certification.template.` | Endpoints |
|---|---|
| `view` | `GET /`, `/:id`, `/:id/compare`, `V`, `V/blockers`, `V/history`, `V/source-documents`, `V/source-documents/:documentId/content` |
| `create` | `POST /`, `/:id/versions`, `V/source-documents`, `V/submit`; `PATCH V`; `PUT V/fields/:fieldPath/evidence`; `DELETE V/evidence/:evidenceId` |
| `verify` | `POST V/field-decisions`, `V/verify`, `V/request-changes`, `V/reject` |
| `publish` | `POST V/publish`, `V/return`, `V/suspend`, `V/reinstate`, `V/retire`, `/:id/archive`, `/:id/restore` |

For Academies: `GET /academies/:academyId/exam-templates` and `/:id`, with `examination.view`. No permission was added.

## 8. Frontend screens and workflows

- `/admin/official-templates`: list, filters, creation. The template page has structure, evidence and review, and history; versions and the people involved; and the workflow buttons.
- `/admin/template-verification`: versions waiting for a reviewer, and verified versions waiting for a publisher.
- `/academy/examinations/official`: published templates, read-only, with sources and an independence notice.

Buttons appear only for people whose role allows the step. When a step is blocked, the page says why, including when too few separate people are available.

## 9. Governance and test evidence

| Rule | Tested |
|---|---|
| An author cannot decide, verify, return, reject or publish | Yes |
| Editing, uploading, declaring or submitting makes someone an author | Yes |
| Copying unapproved work keeps its authors | Yes |
| The verifier, earlier verifiers and field reviewers cannot publish | Yes |
| A Super Admin has no bypass | Yes |
| Too few people: publication stays blocked and the reason is shown | Yes |
| Whoever suspended a version cannot reinstate it | Yes |
| Refused attempts are written to the audit log | Yes |
| Two publications at once: one succeeds | Yes, with the in-memory database |
| The same rules inside the database | **No, never executed** |

## 10. Tests

| Command | Result |
|---|---|
| `npm run test:unit` (backend) | 590 passed, 0 failed, 27 files |
| of which `certification-templates.spec.ts` | 75 passed |
| of which `certification-templates-permissions.spec.ts` | 9 passed: every endpoint for each of six platform roles, and Academy access, over HTTP |
| `npm run validate:blueprints` | 59 passed, 0 failed, template views and button rules included |
| `npm run validate:data` | **9 failed**, 36 passed. The same 9 fail on `b614d6d` |
| `npm run validate:workflows` | **Fails** with "Version not found". Fails on `b614d6d` too |

Not run: backend integration and end-to-end tests, because they use the shared development database. The screens were not opened in a browser.

The last two scripts check the browser demo data, which this phase does not use. They were left as they are.

## 11. Build, lint and type check

| Check | Result |
|---|---|
| Backend type check and full lint | Pass |
| Backend compile (`tsconfig.build.json`) | Pass |
| Frontend type check and Vite build | Pass, with a warning about chunk size |
| Prettier on the template module and its tests | Pass (17 files failed before) |

Builds were written outside the repository.

## 12. Files

**Created**
- `backend/src/modules/certification-templates/template-fields.ts`, `dto/create-version.dto.ts`, `dto/nullable.decorators.ts`
- `backend/test/unit/certification-templates-permissions.spec.ts`
- `src/features/admin/certification-templates/evidence.tsx`, `rules.ts`, `structure.tsx`
- `src/features/vendor/examinations/officialTemplates.tsx`

**Modified**
- `backend/prisma/schema.prisma` and the Phase 2 `migration.sql`
- the services, controllers, module and DTOs in `backend/src/modules/certification-templates/`
- `backend/test/unit/certification-templates.spec.ts` (rewritten), `scripts/validate-blueprint-ui.mjs`
- `detail.tsx`, `kit.tsx`, `library.tsx`, `verification.tsx` in `src/features/admin/certification-templates/`
- `src/app/router.ts`, `src/services/auth/access.ts`, `src/features/vendor/VendorWorkspace.tsx`
- `docs/PHASE_2_SCHEMA_DIFFERENCES.md`, `docs/PLATFORM_ROLE_PERMISSION_MATRIX.md`, this report

**Deleted:** none.

## 13. Security and tenant isolation

- The backend checks permission, state and identity on every request. An Academy role can open only its own Academy's catalogue, and no platform endpoint (tested).
- Academies never receive staff identities, quotations or storage addresses (tested).
- A request cannot set status, verifier or other protected fields (tested).
- Uploads are checked by content as well as by name. Downloads are audited.
- Row-level security, grants and triggers are written but **have never run**.

## 14. Known limitations and outstanding issues

1. The migration is not applied, so the feature returns errors in the running application.
2. The database rules are untested. They need an approved test database.
3. The Phase 0 role and permission refresh is outstanding, and `Template Publisher` does not exist in the database. Its state in Keycloak was not checked.
4. There are not enough people to publish.
5. The screens have not been used by a signed-in person.
6. No notification is sent when a version needs a reviewer or publisher. The queue page shows them.
7. An uploaded file stays in storage if saving its record then fails.
8. No pilot template exists. That needs real, permitted sources and the open legal decision Q5.
9. `template_section_domains` from the target design is not built, so sections are not linked to domains.
10. The full lock on reviewed AI drafts (N9) is not part of this work.

## 15. Acceptance criteria

| Criterion | Status |
|---|---|
| Phase 1 migration status verified | Done |
| Source policy enforced from the database, manual by default | Done |
| Template structure, evidence and origin of values | Done in code |
| Lifecycle, versioning and immutability | Done in code; database part untested |
| Three-person rule without bypass | Done in code; database part untested |
| Blocked publication explained | Done |
| Administration screens | Done; not checked in a browser |
| Academies view published templates only | Done in code; row-level security untested |
| Audit log | Done in code |
| Unit tests | Done |
| Integration tests | **Incomplete:** no approved test database |
| Migration applied | **Incomplete:** needs approval |
| Role and permission refresh confirmed | **Incomplete:** checked, and found not done |
| An official template published end to end | **Incomplete:** needs the three items above and three people |

## 16. Migration status and rollback

**Not executed.** Before applying it to shared data, run it on a separate test database.

There is nothing to roll back now. After applying it, and only while its tables hold nothing that must be kept: drop the 9 tables (children first), the functions created by the migration, then the 7 enums, and mark the migration as rolled back in Prisma. Later corrections should be new migrations.

## 17. Git status

Branch `dev`, base commit `b614d6d`. All changes in section 12 are in the working tree. Nothing was committed or pushed.

## 18. Next steps before and for Phase 3A

1. Review this work.
2. Approve a separate test database, then run the migration and test its triggers, grants and row-level security there.
3. Approve applying the migration to the development database.
4. Approve the role and permission refresh (`db:seed`; review what it changes first), and create Template Publisher in Keycloak.
5. Appoint a separate reviewer and publisher.
6. Check the screens with signed-in accounts.
7. Phase 3A, only after approval: start with its part 1, backend corrections, once decisions Q8 to Q11 are made.

## CONTINUITY RECORD FOR RESUMPTION

- **Last completed task:** corrections to Phase 2, their tests, and this report.
- **Status:** code complete, not operational. Phase 3A not started.
- **Files changed:** section 12, uncommitted on `dev`.
- **Tests executed:** 590 backend unit tests and 59 screen checks passed. Two demo-data scripts fail, as they did before.
- **Remaining tasks:** database tests, applying the migration, role refresh, staffing, browser check.
- **Blockers:** approval for a test database and for the migration; three separate people.
- **Exact next action:** wait for the review and approval of this report. Then create the approved test database and run the migration there.
