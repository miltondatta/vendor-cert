# Phase 3B – Academy Template Use: Completion Report

Date: 2026-12-30. Branch `dev`, based on commit `8097264`. Nothing has been committed.

## 1. Executive summary

An Academy can now create an examination from an official template at full length, shortened, or by domain. It can adapt an official template, write its own, save an examination as a template, and version, archive and reuse its templates. It is told when an official template it uses gets a new version, is suspended, is retired or can no longer be used, and it can compare versions. Official templates, existing examinations and their snapshots are never changed by any of this.

All unit tests, all database tests, lint and both builds pass. **Two things remain open:**

- **The screens have not been used in a browser with a real sign-in.** They were type-checked, built, and rendered in a script with sample data.
- **The migrations are applied to `vendor_cert_test` only.** `vendor_cert` lacks four migrations that this code needs (section 11).

## 2. Preflight findings

- The working tree held the uncommitted Phase 3A completion work. It was kept and extended.
- `20270105090000_examination_template_source` was applied and finished on `vendor_cert_test`, and absent from `vendor_cert`.
- The template tables already had an Academy owner, the kinds `academy_custom` and `academy_adapted`, `copied_from_version_id` and `dismissed_official_version_id`. What was missing: write access for Academies, rules for the life of their versions, and a place for the official version behind an adapted template.
- The existing permissions cover every action. No role or permission was added.
- The existing notification service and queue could carry the new notices.

## 3. Requirement to existing code

| Requirement | Existing code used | Added |
|---|---|---|
| Browse and choose official templates | Phase 3A catalogue and screens | "Adapt for your Academy" |
| Create an examination | `from-template`, `examination-template-mapping.ts` | `format`, `allocation`, a plan before saving |
| Questions per domain | Sections, draw rules, `domainTag` of questions | Calculation and check of the allocation |
| Own templates | Template tables, version immutability trigger, structure editor | Service, routes, policies, triggers, screens |
| Exact source and snapshot | `examination_template_sources` | One column for the official version behind an adapted template |
| Notices | Notifications module | Four events and the choice of recipients |
| History | Audit log | A readable history per template |

## 4. Implemented functionality

| Brief | Result |
|---|---|
| 5.1 Full, short, by domain | Done |
| 5.2 Domain allocation | Done, by hand or drawn from question banks |
| 5.3 Origins | Done: official, suggested, the Academy's own, unknown or not disclosed |
| 5.4 Adapted templates | Done |
| 5.5 Custom templates | Done |
| 5.6 Save an examination as a template | Done |
| 5.7 My Templates | Done |
| 6 Notifications | Done |
| 7 Comparison | Done |
| 8 Independence notice | Done, one shared text for Academy and candidate screens |

## 5. Academy template ownership model

- Every template and version carries the Academy's ID. The owner comes from the route and is never accepted from a request.
- Owner, kind, certification and official source never change, for any database account.
- Versions go from draft to published to superseded. There is one draft at a time, and published versions cannot be changed.
- Archiving stops new use and changes. Existing examinations go on, and the template can be restored. Nothing is deleted.
- Own templates are never "verified" and never labelled official.

## 6. Official template adaptation model

- Only the published version of an official template that can be used for new examinations can be adapted. The person names the exact version.
- The copy is a separate template of the Academy. Every version of it names the same official version.
- A value that still equals the official one keeps its official origin. A changed value is shown as the Academy's own. This is worked out by comparison, so it cannot disagree with the content.
- To use a newer official version, the Academy makes a new copy. An existing copy never moves on by itself.

## 7. Full, short and domain-based creation

- **Full:** everything the template states and the examination supports.
- **Short:** the Academy enters its own totals and duration. The number of questions must be below the template's.
- **By domain:** the Academy chooses domains and gives questions or marks for each.

Before saving, the screen shows for each domain the questions needed, usable and missing, and the totals, duration and scoring. The server checks the same again on creation and refuses what cannot be satisfied. The chosen version and its snapshot are stored in the same transaction as the draft.

## 8. Domain allocation

- Each domain becomes a section, so selection and scoring use the same domains.
- A question belongs to a domain through the tag on its version. A question of another domain in such a section is reported and blocks submission.
- Suggestions come from numbers or weights in the template, name their basis and say they are not a requirement. Without such data there is no suggestion.
- Domain weights apply only if every domain used has one and they add up to 100%. Otherwise weighted scoring is switched off and the person is told.

## 9. Setting origin

Each value shows its origin in the template, the examination, the comparison and the notices. Unknown and undisclosed values stay so and are never turned into zero or a default. What is required but not stated is asked for.

## 10. API changes

All paths start with `/academies/:academyId`. Details are in `docs/backend/API_SPECIFICATION.md`.

- New: `/my-templates` with 14 routes.
- New: `/examinations/from-template/plan`, `/examinations/:id/blueprints/:versionId/save-as-template`, `/exam-templates/:id/impact`.
- Extended: `POST /examinations/from-template` accepts `format`, `allocation`, `marksPerQuestion` and `drawFromBankIds`. Requests without them work as before.
- Changed: activating or closing a certification, exam or authority now answers 409 if someone else changed its status at the same moment.

## 11. Database changes and migration status

Migration `20270106090000_academy_templates`, reviewed as SQL before it was applied:

| Part | Reason |
|---|---|
| Column `examination_template_sources.official_template_version_id`, nullable, with foreign key and index | The exact official version behind an adapted template had no place |
| Index on `copied_from_version_id` | Finding the Academies that adapted a version |
| Triggers on templates and versions | Fixed owner, kind and source; order of version states |
| Ten row-level policies and grants for `app_user` | Academies write their own rows only. None allows writing an official row |
| Function `check_examination_template_source` replaced | Accepts the Academy's own published templates. The checks for official templates are the same |

No table was added, and no existing column, constraint, policy or row was changed. The replaced function is the only existing definition that differs.

| Database | Migrations | State |
|---|---|---|
| `vendor_cert_test` | 43 | Applied |
| `vendor_cert` | 39, newest `20270102090000` | **Not touched.** Lacks `20270103090000`, `20270104090000`, `20270105090000` and `20270106090000` |

**Rollback.** The script below was run on `vendor_cert_test` in a transaction that was then undone: all 23 statements worked, and afterwards the database was as before. Roll the application back first. Own templates and examination links stay in the tables. The earlier code does not know own templates, so look at examinations made from them before a rollback on a database in use.

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP POLICY certification_templates_academy_insert ON certification_templates;
DROP POLICY certification_templates_academy_update ON certification_templates;
DROP POLICY certification_template_versions_academy_insert ON certification_template_versions;
DROP POLICY certification_template_versions_academy_update ON certification_template_versions;
DROP POLICY template_domains_academy_insert ON template_domains;
DROP POLICY template_domains_academy_delete ON template_domains;
DROP POLICY template_topics_academy_insert ON template_topics;
DROP POLICY template_topics_academy_delete ON template_topics;
DROP POLICY template_sections_academy_insert ON template_sections;
DROP POLICY template_sections_academy_delete ON template_sections;

REVOKE INSERT ON certification_templates FROM app_user;
REVOKE UPDATE ("title", "status", "dismissed_official_version_id", "updated_at") ON certification_templates FROM app_user;
REVOKE INSERT, UPDATE ON certification_template_versions FROM app_user;
REVOKE INSERT, DELETE ON template_domains, template_topics, template_sections FROM app_user;

DROP TRIGGER certification_template_versions_academy_chk ON certification_template_versions;
DROP FUNCTION check_academy_template_version();
DROP TRIGGER certification_templates_academy_chk ON certification_templates;
DROP FUNCTION check_academy_template();

-- As in 20270105090000.
CREATE OR REPLACE FUNCTION check_examination_template_source()
RETURNS TRIGGER AS $$
DECLARE
  v_examination_id TEXT;
  v_exam_status examination_version_status;
  v_exam_certification TEXT;
  v_template_id TEXT;
  v_status template_version_status;
  v_kind certification_template_kind;
  v_certification TEXT;
BEGIN
  SELECT ev.examination_id, ev.status, e.certification_id
    INTO v_examination_id, v_exam_status, v_exam_certification
    FROM examination_versions ev JOIN examinations e ON e.id = ev.examination_id
    WHERE ev.id = NEW.examination_version_id;
  SELECT tv.template_id, tv.status, t.kind, t.certification_id
    INTO v_template_id, v_status, v_kind, v_certification
    FROM certification_template_versions tv JOIN certification_templates t ON t.id = tv.template_id
    WHERE tv.id = NEW.template_version_id;

  IF v_exam_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'examination_template_sources: a template is linked only when a draft is created';
  END IF;
  IF v_template_id IS DISTINCT FROM NEW.template_id THEN
    RAISE EXCEPTION 'examination_template_sources: the version does not belong to this template';
  END IF;
  IF v_kind IS DISTINCT FROM 'official' THEN
    RAISE EXCEPTION 'examination_template_sources: only an official template can be linked';
  END IF;
  IF v_certification IS DISTINCT FROM v_exam_certification THEN
    RAISE EXCEPTION 'examination_template_sources: the template is for another certification';
  END IF;
  IF NEW.template_snapshot ->> 'id' IS DISTINCT FROM NEW.template_id
    OR NEW.template_snapshot -> 'version' ->> 'id' IS DISTINCT FROM NEW.template_version_id THEN
    RAISE EXCEPTION 'examination_template_sources: the snapshot is of another version';
  END IF;

  -- A further version of the same examination keeps the template it came from,
  -- unchanged, even after that template version was replaced or withdrawn.
  IF v_status IS DISTINCT FROM 'published' AND NOT EXISTS (
    SELECT 1 FROM examination_template_sources s
    JOIN examination_versions ev ON ev.id = s.examination_version_id
    WHERE ev.examination_id = v_examination_id
      AND s.template_version_id = NEW.template_version_id
      AND s.template_snapshot = NEW.template_snapshot
  ) THEN
    RAISE EXCEPTION 'examination_template_sources: only a published template version can be selected';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP INDEX "certification_template_versions_copied_from_version_id_idx";
-- Loses the direct reference only: it is also in template_snapshot -> 'basedOn'.
ALTER TABLE "examination_template_sources" DROP COLUMN "official_template_version_id";

DELETE FROM _prisma_migrations WHERE migration_name = '20270106090000_academy_templates';
COMMIT;
```

## 12. Frontend changes

- New pages **My Templates** and **Template Updates** in the examination menu.
- Create examination: a third way to start, "One of our templates", and the panels for length, domains and the check.
- Examination: "Save as template", and the template tab shows the official source of an own template.
- Official template: "Adapt for your Academy".
- Exam dashboard: a hint when there were template updates in the last 30 days.
- The structure editor of the platform is reused for own templates, with "Suggested number of questions" in place of the official number.

## 13. Notification implementation

- Events: `certification_template.new_version`, `.suspended`, `.retired`, `.unavailable`. The last one covers an exam, certification or authority that is no longer active.
- Recipients: staff of Academies with an examination or active adapted template based on the version. Archived ones do not count.
- The notice is stored in the same transaction as the change, so a change is reported once. Closing something that was already unusable is not reported again.
- Each notice links to the comparison. The notices are kept as the history.
- The notice of a suspension cannot be switched off. The others follow the person's preferences.

## 14. Security and tenant isolation

Tested with two Academies with separate data, both through the services and directly as the database account `app_user`:

- An Academy cannot list, read, change or use another Academy's template.
- An Academy cannot write any official record.
- Owner, kind and source cannot be changed, not even by the administrator account.
- A notice reaches only Academies that are affected, and its text names only the recipient's own Academy.
- Creating, changing, publishing, versioning, archiving and restoring are audited.
- The separation of author, verifier and publisher, and of exam author, reviewer and publisher, is unchanged.

## 15. Test commands and results

| Command (in `backend`) | Result |
|---|---|
| `npx vitest run test/unit`, in two halves | 35 files, 786 passed |
| `npx vitest run --config vitest.db.config.ts academy-templates` | 17 passed |
| `… certification-templates.db` | 22 passed |
| `… examination-templates examination-locks` | 66 passed |

| Command (in the root folder) | Result |
|---|---|
| `npm run validate:blueprints` | 158 passed, 0 failed |
| `npm run validate:data` | 36 passed, 9 failed. The same 9 failed on the clean commit `8097264` |
| `npm run validate:workflows` | Stops with "Version not found.", as on the clean commit `8097264` |

| Test point of the brief | Where |
|---|---|
| Full, short, by domain; allocation; missing questions | `academy-templates` unit and database tests |
| Origin labels | Unit tests and `validate:blueprints` |
| Adapted, exact version, custom, from an examination | Database tests |
| Draft, versions, archive, restore, reuse | Database tests |
| Isolation and write protection | Database tests, route permission tests |
| Notices and recipients | Database tests |
| Comparison and snapshots | Unit and database tests |
| Creation without a template, Phase 3A lifecycle | Existing unit tests, `examination-templates` and `examination-locks` |

Some older tests were adjusted. They counted triggers, policies and grants, or expected that Academies cannot write templates at all. They now check the new rules exactly, including that nothing official can be written.

The database tests add synthetic records to `vendor_cert_test`. None were deleted.

## 16. Build and quality

| Check | Result |
|---|---|
| Backend `npm run lint` | No errors or warnings |
| Backend `npm run build` | Passed |
| Frontend `npm run build`, including type check | Passed, with the notice that some chunks exceed 500 kB |

The frontend has no lint script. `format:check` in the backend already failed for the whole repository because of line endings. Only files of this task were formatted.

## 17. Files created and modified

Since `8097264`, including the uncommitted Phase 3A completion work that this phase extends:

```text
mod backend/prisma/schema.prisma
mod backend/src/modules/certification-templates/academy-certification-templates.controller.ts
mod backend/src/modules/certification-templates/certification-templates.module.ts
mod backend/src/modules/certification-templates/official-templates.service.ts
mod backend/src/modules/certification-templates/template-catalogue.service.ts
mod backend/src/modules/certification-templates/template-workflow.service.ts
mod backend/src/modules/examinations/examination-blueprints.service.ts
mod backend/src/modules/examinations/examination-review-policy.ts
mod backend/src/modules/examinations/examinations.module.ts
mod backend/src/modules/examinations/examinations.service.ts
mod backend/src/modules/notifications/default-templates.ts
mod backend/src/modules/notifications/notifications.constants.ts
mod backend/src/modules/platform-governance/certification-authorities.service.ts
mod backend/src/modules/platform-governance/certification-exams.service.ts
mod backend/src/modules/platform-governance/certifications.service.ts
mod backend/test/database/certification-templates.db-spec.ts
mod backend/test/support/memory-prisma.ts
mod backend/test/unit/certification-templates-permissions.spec.ts
mod backend/test/unit/certification-templates.spec.ts
mod backend/test/unit/examination-management.spec.ts
mod backend/test/unit/examination-permissions.spec.ts
mod docs/backend/API_SPECIFICATION.md
mod scripts/validate-blueprint-ui.mjs
mod src/features/academy-exams/api.ts
mod src/features/academy-exams/exams.tsx
mod src/features/academy-exams/settings.tsx
mod src/features/admin/certification-templates/structure.tsx
mod src/features/candidate/portal/kit.tsx
mod src/features/examination/start.tsx
mod src/features/vendor/VendorWorkspace.tsx
mod src/features/vendor/examinations/officialTemplates.tsx
new backend/prisma/migrations/20270105090000_examination_template_source/migration.sql
new backend/prisma/migrations/20270106090000_academy_templates/migration.sql
new backend/src/modules/certification-templates/academy-template-origins.ts
new backend/src/modules/certification-templates/academy-templates.controller.ts
new backend/src/modules/certification-templates/academy-templates.service.ts
new backend/src/modules/certification-templates/dto/academy-template.dto.ts
new backend/src/modules/certification-templates/dto/catalogue-query.dto.ts
new backend/src/modules/certification-templates/template-content.ts
new backend/src/modules/certification-templates/template-notices.module.ts
new backend/src/modules/certification-templates/template-notifier.service.ts
new backend/src/modules/certification-templates/template-updates.service.ts
new backend/src/modules/certification-templates/template-usage.ts
new backend/src/modules/examinations/dto/create-from-template.dto.ts
new backend/src/modules/examinations/examination-allocation-plan.ts
new backend/src/modules/examinations/examination-template-mapping.ts
new backend/src/modules/examinations/examination-templates.controller.ts
new backend/src/modules/examinations/examination-templates.service.ts
new backend/src/modules/examinations/examination-to-template.ts
new backend/src/modules/identity/staff-with.ts
new backend/test/database/academy-templates.db-spec.ts
new backend/test/database/examination-templates.db-spec.ts
new backend/test/support/official-template-library.ts
new backend/test/unit/academy-templates.spec.ts
new backend/test/unit/examination-templates.spec.ts
new docs/PHASE_3A_TEMPLATE_INTEGRATION_COMPLETION_REPORT.md
new docs/PHASE_3B_COMPLETION_REPORT.md
new src/features/academy-exams/allocation.tsx
new src/features/academy-exams/changes.tsx
new src/features/academy-exams/mine.tsx
new src/features/academy-exams/templates.tsx
new src/features/examination/independence.tsx
```

## 18. Limitations and blockers

1. The screens need a check in a browser with real accounts of an Academy and the platform.
2. `vendor_cert` needs four migrations before this code runs on it. This needs separate approval.
3. E-mail delivery of the new notices was not tested end to end. Tests cover the stored notices and their texts.
4. Usable questions are counted per domain by an exact match of the domain name. Untagged questions are not counted.
5. A suspended official version stops drafts based on it from being submitted or published. A retired one gives a warning only.
6. Saving an examination as a template leaves out questions, question banks, dates, instructions, attempts and section marks. The dialog says so.
7. The list of template updates reads the person's own notices, so staff who joined later do not see earlier ones. The comparison itself is available to them.

## 19. Acceptance checklist

| Point | State |
|---|---|
| Full, short and domain-based creation | Done, tested |
| An allocation that cannot be satisfied is refused | Done, tested |
| Adapted, custom and saved templates | Done, tested |
| Versions, archive, restore, reuse | Done, tested |
| Official templates unchanged, own templates isolated | Done, tested on the database |
| Notices only to affected Academies, once per event | Done, tested |
| Comparison without automatic changes | Done, tested |
| Snapshots unchanged, creation without a template works | Done, tested |
| Independence notice | Done, checked in the rendered components |
| Screens checked in a browser | **Open** |
| `vendor_cert` untouched | Confirmed by a read-only query |
| Phase 4 not started | Confirmed |

## 20. Git status

Branch `dev`, commit `8097264a3ee38c97aaf79161115369322168cfce`. All work is uncommitted and nothing is staged. Nothing was pushed, reset or reverted.

## 21. Continuity record

- **Last completed task:** Phase 3B, with this report.
- Own templates: `academy-templates.service.ts`. Origins of their values: `academy-template-origins.ts`.
- Allocation: `examination-allocation-plan.ts`. Examination to template: `examination-to-template.ts`.
- Who is affected by a change: `template-usage.ts`. Notices: `template-notifier.service.ts`.
- Applied migrations must not be edited. Further changes need a new migration.
- Next steps, each needing approval: review and commit, browser check, migration of `vendor_cert`, Phase 4.
