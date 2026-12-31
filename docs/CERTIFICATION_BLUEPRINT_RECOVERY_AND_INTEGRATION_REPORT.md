# Certification Blueprint Recovery and Integration Report

Date: 2026-12-31. Database used for this work: `vendor_cert_test` only; for a later change to `vendor_cert`, see section 13. Nothing was committed, pushed or deployed.

## Result

Two certifications have recovered blueprint content: **PMP** and **CCNA**, two versions each. All four versions are in the test database as **unverified drafts**, and Platform Admins can view and edit them.

**The final acceptance condition is still open.** Academies cannot use the real PMP and CCNA blueprints yet. Three different members of your staff must first check them against the official documents and publish them. This follows your decision to keep the three-person rule. The whole Academy flow was tested with a copy of the PMP content that is labelled "TEST COPY, not official".

## Each recovered blueprint and its status

| Blueprint | Exam code | Domains / topics | In the test database | Platform Admin | Academies |
|---|---|---|---|---|---|
| PMP 2026 | PMP | 3 / 26 | Version 2, draft, unverified | Visible, editable | Not until published |
| PMP 2021 (superseded by 2026) | PMP | 3 / 35 | Version 1, draft, unverified | Visible, editable | Not until published |
| CCNA v2.0 (from 2027-02-03) | 200-301 | 5 / 29 | Version 2, draft, unverified | Visible, editable | Not until published |
| CCNA v1.1 (until 2027-02-02) | 200-301 | 6 / 53 | Version 1, draft, unverified | Visible, editable | Not until published |
| AWS SAA-C03, AZ-104, Security+, ITIL 4 Foundation | – | None | Certification only. The old records were empty | Certification visible | No blueprint |

Status of the 33 declared fields in each version:

| | Known | Needs verification | Unknown | Not applicable | Of these, sources conflict |
|---|---|---|---|---|---|
| PMP 2026 | 16 | 11 | 6 | 0 | 1 (break policy) |
| PMP 2021 | 14 | 7 | 12 | 0 | 0 |
| CCNA v2.0 | 10 | 8 | 14 | 1 | 0 |
| CCNA v1.1 | 7 | 11 | 14 | 1 | 1 (languages) |

"Known" means that the recovered record states a value. **No field of any version is verified.**

## 1. Locations inspected

The seed backup, the SQL dump, Git history on all branches, the prototype code and `magicpath/`. The full list is in `CERTIFICATION_BLUEPRINT_RECOVERY_INVENTORY.md`, section 2. The only source of blueprint content is `demo-seed-backup-2026-12-27/certifications/`.

## 2. Recovered

- 4 blueprint versions, with 57 citations of 6 official PMI and Cisco documents
- 9 authorities
- 25 certifications

## 3. Not found

- **No record at all:** AWS DVA-C02 and SOA-C02, CCIE Enterprise Infrastructure, AI-102, DP-203, CGEIT, CySA+, PenTest+.
- **Certification found, but no exam structure:** every other target certification. Nothing was invented for them.

## 4. Original, incomplete, generic or unverified

- **PMP and CCNA:** written by the prototype's simulated AI research step, which cites official documents. No copy of those documents was kept. They are imported as "recorded by AI research, unverified".
- **Four empty records** (SAA-C03, AZ-104, Security+, ITIL 4): incomplete, so not imported as blueprints.
- **Suggested question counts per domain:** calculated by the prototype, and shown as not official.
- **Question types:** the closest match on this platform to the official formats, marked as a platform recommendation. Formats without a match are named, not guessed.
- **Fictional sample authority and its certifications:** left out.

## 5. Schema and migration

Migration `20270109090000_blueprint_recovery` only adds. The project's own check reported: "8 additions to the schema. It changed and removed nothing that existed before."

| Column | Purpose |
|---|---|
| `certification_template_versions.exam_details` | Facts in words: break policy, question formats, randomisation, attempt limits, candidate instructions, official dates and so on (18 in total). Each has its own status |
| `certification_template_versions.import_ref` | Unique reference to the recovered record |
| `template_field_records.citations` | What an imported value cites. It is not accepted as evidence |

Two new triggers keep these unchanged once a version is submitted. No new tables or modules.

## 6. Import and duplicate prevention

```
npm run db:import-recovered-blueprints              # dry run, test database
npm run db:import-recovered-blueprints -- --apply   # writes to vendor_cert_test
```

- Any other database must be named with `--database=<name>`.
- It only adds, and leaves existing records as they are, so later edits are kept.
- Records are matched by authority code, certification, exam code and `import_ref`. It runs in one transaction, one import at a time.
- First run: 9 authorities, 25 certifications, 2 exams, 2 blueprints and 4 versions added. Every later run added 0.
- The recorded author is a system account without roles that cannot sign in.

## 7. API changes

- `GET /platform-admin/certification-templates`: new text search `q` (title, certification, exam code). Rows now include authority, certification, exam code and a count of verified, unverified, recommended, undisclosed and unknown fields.
- Reading, editing, comparing and copying a version include `examDetails`. Limits for scoring, navigation and delivery text were raised, because recovered text was longer.
- A new version now keeps the notes and citations of its fields. Notes were lost before.
- The Academy's exam preview lists these details as information that is not transferred into the exam.

## 8. Platform Admin

- **Exam Blueprints** (previously "Official Templates") lists the database records, with search and filters for authority, certification and status.
- The detail page shows and edits the full structure, rules and candidate information. Each value says whether it is verified, unverified, in conflict, not disclosed, unknown or a platform recommendation.
- Citations are shown on the Evidence tab with a note that they are not evidence.
- Already present and kept: create, versions, publish, and authorities with name, website and description. **Unpublish** is the existing suspend action, renamed.
- The former "Examination Templates" page showed AI research requests. It is now called **AI Research Requests** and says that these are not blueprints.

## 9. Academy

- **Exam Blueprints** lists published blueprints only, with search and filters for authority, certification, category and domain, and an empty state.
- The full structure is shown first, then **Create mock exam from blueprint**.
- Duration, question count, domain weights, question types and sections are filled in where the blueprint has them, and can be changed.
- The exam belongs to the Academy and keeps the blueprint, its version and a copy of it. The central blueprint cannot be changed from an Academy.

## 10. Files

**Created**
- `backend/prisma/migrations/20270109090000_blueprint_recovery/migration.sql`
- `backend/scripts/recovered-blueprints.ts`, `backend/scripts/import-recovered-blueprints.ts`
- `backend/test/unit/recovered-blueprints.spec.ts`, `backend/test/e2e/exam-blueprints.e2e-spec.ts`
- `docs/CERTIFICATION_BLUEPRINT_RECOVERY_INVENTORY.md` and this report

**Modified, backend**
- `package.json` (import command; also `prestart:dev` from your earlier request), `prisma/schema.prisma`
- `src/modules/certification-templates/`: `academy-template-origins.ts`, `official-templates.service.ts`, `template-catalogue.service.ts`, `template-content.ts`, `template-fields.ts`, `dto/template-query.dto.ts`, `dto/update-template-version.dto.ts`
- `src/modules/examinations/`: `examination-template-mapping.ts`, `examination-to-template.ts`
- `test/database/certification-templates.db-spec.ts` (expects 16 triggers instead of 14)

**Modified, frontend**
- `src/features/admin/AdminWorkspace.tsx`
- `src/features/admin/blueprints/`: `kit.tsx`, `templates.tsx`
- `src/features/admin/certification-templates/`: `detail.tsx`, `evidence.tsx`, `kit.tsx`, `library.tsx`, `structure.tsx`
- `src/features/academy-exams/templates.tsx`, `src/features/vendor/VendorWorkspace.tsx`, `src/features/vendor/examinations/officialTemplates.tsx`
- `scripts/validate-blueprint-ui.mjs`

## 11. Tests and actual results

| Command | Result |
|---|---|
| Backend and frontend `tsc --noEmit` | 0 errors |
| `npm run test:unit` | 869 of 869 passed |
| `npm run test:db` | 113 of 114 passed. The failure was the trigger count. After updating it, that file passed 22 of 22; the full suite was not repeated |
| `npm run test:e2e`, in two groups, redirected to `vendor_cert_test` | 163 of 164 tests passed, see below |
| `npm run validate:blueprints` (screens rendered without a browser) | 0 failed |
| Frontend production build | Succeeded |

- **Remaining e2e failure:** `academies.e2e-spec.ts` (ownership transfer) expects `/me/contexts` without `permissions`. Commit `8097264` added that field earlier. This work did not touch it, and I did not change the test.
- **Platform-admin e2e:** its tests passed, but its cleanup failed because the test database had no other Super Admin. After adding a synthetic one it passed 18 of 18.
- **`exam-blueprints.e2e-spec.ts` (15 tests)** covers search, status display, repeat import, adding by hand, hidden until published, no Academy edits, customised exam, kept source, restart, unpublish, and an exam without a blueprint. File storage was replaced by a stand-in.

`npm run test:e2e` uses the addresses in `.env`, which name `vendor_cert`. **Run without redirecting them, the existing suites write to `vendor_cert`.** Only the new suite redirects itself.

## 12. Limitations and outstanding work

1. **Publishing PMP and CCNA.** Upload the official documents, confirm or correct each field, then have three different people submit, verify and publish. The page lists what is missing.
2. **PMP and CCNA are in `vendor_cert` as unverified drafts** (see section 13). They still need the checks in point 1 above.
3. **Not checked in a real browser with a signed-in user.**
4. `npm run db:seed` resets the names and websites of the 9 authorities to its own values, including later edits. It already worked this way.
5. `prisma generate` could not replace its engine file while your backend was running. The generated code was updated and the tests ran with it. Repeat it once with the backend stopped.
6. **Added to the test database:** the import, the standard roles and reference data (`prisma/seed.ts`), a synthetic Super Admin without a login, and synthetic records of the test runs. Published test versions cannot be deleted by design.

## 13. `vendor_cert` was not modified during this work

Checked read-only after all tests: its newest migration is still `20270108090000_source_monitoring`, none of the new columns exist, and it contains no test or import accounts.

**Afterwards, with your approval:** the migration `20270109090000_blueprint_recovery` was applied to `vendor_cert`, because the running backend needs its columns. It was the only pending migration.

The import was then also run there with your approval. It added 2 exams, 2 blueprints, 4 draft versions, their audit log entries and the system account recorded as author. The 9 authorities and 25 certifications already existed and were not changed. Academies see none of the drafts.
