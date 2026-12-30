# Phase 3A – Official Certification Template Integration: Completion Report

Date: 2026-12-30. Branch `dev`, based on commit `8097264`. Nothing in this task has been committed.

## 1. Executive summary

An Academy can now browse the published official templates, choose one exact version, and create an examination from it. The template fills in the settings and sections. The Academy can change them, and every setting shows whether it is official, comes from the template without being official, or is the Academy's own. The examination keeps the exact template ID, version ID and an unchangeable copy of that version.

The examination remains an ordinary draft. Review, approval, publication, locks, suspension and date changes work as before.

All backend unit tests and the examination tests against PostgreSQL pass. **Two things have not been checked:** the screens have not been used in a browser with a real sign-in, and the migration has been applied to `vendor_cert_test` only (section 11).

## 2. Preflight findings

- The working tree was clean at the start. The earlier Phase 3A work was already committed, although its report described it as uncommitted.
- `vendor_cert_test` had 41 migrations, including `20270103090000` (template library) and `20270104090000` (examination locks), both finished.
- `vendor_cert` has 39 migrations and neither of those two. It holds no examinations.
- The examination module had nowhere to store a template reference. `official_blueprint_snapshot` is the examination's own content, written at publication, so it could not be used.
- The published-template API existed, but had no filters, no version choice and no eligibility check.

## 3. Implemented functionality

| Requirement | Result |
|---|---|
| Browse, search, filter | Text, authority, certification, category and domain. Only filter values that lead to a published template are offered |
| Exact version | The person chooses the version; nothing is preselected. Another version is never used in its place |
| Eligibility | Must be published, within its effective dates, of an exam that is not retired, an active certification and an active authority |
| Transfer | Questions, marks, duration, pass mark, scoring method, domain weights, negative marking, partial credit, sections, question types |
| Origin | Worked out by comparing the stored settings with the snapshot, so it cannot disagree with them |
| Snapshot | Stored with the draft, in the same transaction. A new version of the examination keeps the same snapshot |

What the template does not state is never filled in. The Academy is asked for it, and creation is refused until it is given.

Some values are shown but not applied, each with its reason:

- A pass mark in another unit, such as a scaled score.
- A scoring method that is only described in words.
- Domain weights given as ranges, or that do not add up to 100%.
- Delivery, navigation, breaks, languages, minimum, maximum and unscored questions. Examinations have no such settings, or the Academy sets them itself.

Templates state no marks per section. The total is divided by the number of questions, and the creation screen says so. If section sizes are not stated, the draft starts with one section.

## 4. API changes

All paths start with `/academies/:academyId`. No new permission was added.

| Path | Method | Permission |
|---|---|---|
| `/exam-templates` | GET, now with `q`, `authorityId`, `certificationId`, `categoryId`, `domain` | `examination.view` |
| `/exam-templates/filters` | GET, new | `examination.view` |
| `/exam-templates/:id` | GET, now with `versions` | `examination.view` |
| `/examinations/from-template/:templateId/versions/:templateVersionId` | GET, new | `examination.create` |
| `/examinations/from-template` | POST, new | `examination.create` |
| `/examinations/:id/blueprints/:versionId/template` | GET, new | `examination.view` |

Unknown, unreleased or mismatched versions get 404. Replaced, suspended, withdrawn or otherwise ineligible ones get 409 with the reason.

## 5. Database changes

One new migration, `20270105090000_examination_template_source`. It was necessary because there was no place for the IDs and the snapshot. It adds the table `examination_template_sources` and changes no existing object. The migration tool reported 29 additions and nothing changed or removed.

The database itself enforces the main rules:

- Rows can be added, but not changed or deleted by any account, including the owner.
- Only a published version of an official template, for the same certification, can be linked, and only to a draft.
- The snapshot must be of the linked version.
- Row-level security limits rows to the Academy of the examination.

**Difference from the design documents:** they planned columns on `examination_versions`. A separate table was used because new columns would have broken most examination queries on `vendor_cert`, which is not migrated.

**Rollback** (this deletes the stored template links and snapshots; export them first if they are needed):

```sql
DROP TABLE examination_template_sources;
DROP FUNCTION check_examination_template_source();
DROP FUNCTION refuse_examination_template_source_change();
```

Then remove the row for `20270105090000_examination_template_source` from `_prisma_migrations`, and return to the earlier code. This rollback has not been run.

## 6. Frontend changes

All inside the existing examination screens, with the existing components:

- **Create examination** starts with a choice: an official template, or own settings. Own settings work as before.
- **Choose an official template**: search, four filters, paging, and separate messages for "none published" and "no match".
- **Version choice**: the full structure, with origins and sources, is shown before the choice is confirmed.
- **Creation form**: filled in from the template. A table compares each setting with the template while it is edited.
- **Examination overview**: linked template and version, origins, a view of the snapshot, and a notice if the version has since been replaced, suspended or withdrawn.
- **Official template page**: a "Create examination" button for people who may create one.

The notice that templates "can't be linked yet" is gone.

## 7. Security and tenant isolation

- The server reads the template itself. Requests containing template content, a certification, another Academy or a snapshot are refused.
- Academies see only released versions, enforced by row-level security as before. Names of authors, verifiers and publishers, quotations and storage keys are not in the answers or the snapshot.
- Another Academy can neither read nor add a link. This was tested in PostgreSQL with the real `app_user` account.
- No endpoint changes a template or a snapshot.
- Creation is recorded in the audit log with the template and version IDs.

## 8. Tests

| Command | Result |
|---|---|
| `npm run test:unit` (backend) | 751 passed, 0 failed (34 files) |
| `npx vitest run --config vitest.db.config.ts examination-locks examination-templates` | 66 passed, 0 failed: 58 existing lock tests, 8 new |
| `npm run validate:blueprints` | 137 passed, 0 failed |
| `npm run validate:data` | 36 passed, **9 failed**. Output identical on a clean copy of `8097264` |
| `npm run validate:workflows` | **Stops with "Version not found."** The same on a clean copy of `8097264` |

The first run of the new database tests had one failure, caused by the test: its pattern for a person's ID also matched the authority's ID. The pattern was corrected.

The Phase 2 database suite was not repeated, as the brief asked. The changed catalogue is covered by the new database tests.

The 12 points of the brief:

| Point | Covered by |
|---|---|
| Browsing, filtering, details | Unit, database |
| Exact version; ineligible version refused | Unit, database |
| Creation; correct transfer | Unit, database |
| Immutable snapshot; kept after revision | Unit, database |
| Tenant isolation | Unit, HTTP, database |
| Permissions | HTTP tests with the real guards |
| Lifecycle; question selection and publication | Database: draft to published with different author, reviewer and publisher |

## 9. Build and quality

| Check | Result |
|---|---|
| Backend type check, lint, build | Passed |
| Frontend type check and build | Passed. Vite warns about large chunks |
| `npm run format:check` | **Fails** for 461 files, mostly because this Windows checkout uses CRLF line endings. Ignoring line endings, 8 files fail; none was changed here |

The frontend has no lint script.

## 10. Files

**Created**

- `backend/prisma/migrations/20270105090000_examination_template_source/migration.sql`
- `backend/src/modules/certification-templates/dto/catalogue-query.dto.ts`
- `backend/src/modules/examinations/dto/create-from-template.dto.ts`
- `backend/src/modules/examinations/examination-template-mapping.ts`
- `backend/src/modules/examinations/examination-templates.controller.ts`
- `backend/src/modules/examinations/examination-templates.service.ts`
- `backend/test/database/examination-templates.db-spec.ts`
- `backend/test/unit/examination-templates.spec.ts`
- `src/features/academy-exams/templates.tsx`
- `docs/PHASE_3A_TEMPLATE_INTEGRATION_COMPLETION_REPORT.md`

**Modified**

- `backend/prisma/schema.prisma`
- `backend/src/modules/certification-templates/`: `academy-certification-templates.controller.ts`, `certification-templates.module.ts`, `template-catalogue.service.ts`
- `backend/src/modules/examinations/`: `examination-blueprints.service.ts`, `examinations.module.ts`, `examinations.service.ts`
- `backend/test/support/memory-prisma.ts`
- `backend/test/unit/`: `certification-templates-permissions.spec.ts`, `examination-management.spec.ts`, `examination-permissions.spec.ts`
- `docs/backend/API_SPECIFICATION.md`
- `scripts/validate-blueprint-ui.mjs`
- `src/features/academy-exams/`: `api.ts`, `exams.tsx`
- `src/features/vendor/examinations/officialTemplates.tsx`

## 11. Limitations and blockers

1. **`vendor_cert` is not migrated**, as instructed. It needs all three migrations (`20270103090000`, `20270104090000`, `20270105090000`) before this code is used with it. Until then official templates, the template panel of an examination and "Start new version" fail there.
2. **Not checked in a browser or with a real Keycloak sign-in.** The screens' components were rendered in Node, and permissions were tested over HTTP with a stand-in for the signed-in user.
3. **An existing examination cannot be linked to a template or moved to another version.** A new examination is needed. This follows the design documents.
4. **One selectable version per template.** The database allows one published version at a time, so the choice currently has one entry.
5. **The database tests leave synthetic records** in `vendor_cert_test`, because decisions and snapshots cannot be deleted. Their IDs or titles contain `syn-` or `SYNTHETIC`.
6. **Domain names must match the questions.** Weighted scoring uses the template's domain names, so questions need exactly the same ones.

There is no open blocker for the integration itself.

## 12. Phase 3A acceptance checklist

- [x] Browse, search and filter published official templates
- [x] See details and structure before choosing
- [x] Choose an exact version; ineligible versions refused
- [x] Exact template and version IDs stored
- [x] Supported configuration taken over; nothing invented
- [x] Official and Academy values distinguished
- [x] Immutable snapshot, unchanged after a template revision
- [x] Lifecycle, separation of duties and locks preserved
- [x] Tenant isolation and permissions enforced by the backend
- [x] Tests, type checks, lint and builds run and reported
- [ ] Checked in a browser with real accounts
- [ ] Migrations applied to `vendor_cert` (needs approval)

## 13. Git status

Branch `dev`, HEAD `8097264`. 16 files modified and 10 created, all uncommitted. Nothing was pushed.

## 14. Continuity record

- `examinations` imports `certification-templates`, never the other way round.
- What is taken over from a template is decided in one place: `examination-template-mapping.ts`.
- Eligibility is decided in `selectionBlocker` in `template-catalogue.service.ts`. The database repeats only the check for "published".
- Next steps, each needing approval: review and commit, browser check with real accounts, migration of `vendor_cert`.
- Phase 3B has not been started.
