# VCS — Development Progress

Resume point for the frontend restructuring. Update at the end of every work session and before any usage/context limit.

## Current milestone

**Academy initiative · Milestone 8: Full Integration, End-to-End Testing and Prototype Readiness.**
Complete (2026-12-23), awaiting user review, uncommitted.
- Fixed: completed results and candidate access followed the newest exam version (critical); wrong activity dates; fixed sample
  figures on the Academy dashboard and in question usage; a dead button; a wrong publish text; milestone wording; role names.
- Added: two illustrative Standard examples (`EX-NW-21`, `EX-NW-22`), data schema 6 with a one-time upgrade,
  `validateIntegration.ts` (7 tests).
- Results: type-check 0 errors · build OK · `validate:data` 45/45 · `validate:workflows` 85/85 · 120 browser scenarios passed ·
  170 screens at three widths without overflow or console errors.
- Docs: `docs/MILESTONE_8_FINAL_INTEGRATION_REPORT.md`, `docs/PROTOTYPE_DEMO_GUIDE.md`
- **Next: nothing started. Production backend and API work waits for the user's instructions.**

| Milestone | Status |
|---|---|
| 1. Codebase Audit and Implementation Plan | Completed |
| 2. Vendor-to-Academy Terminology Migration | Completed |
| 3. Authority and Template Data Model | Completed |
| 4. Platform Admin Template Management | Completed with known limitations (one role submits and approves; not in Audit Logs) |
| 5. Academy Standard Certification Creation | Completed with known limitations (real templates need the simulated publication) |
| 6. Academy Question Integration | Completed |
| 7. Custom Certification Verification | Completed with known limitations (engine limits shown as warnings) |
| 8. Final Integration | Completed with known limitations (report, section 13) |

**Academy initiative · Milestone 7: Custom Certification Verification and Regression Testing.**
Complete (2026-12-23), committed as `307e3f4`.
- Tested: Custom creation, configuration, selection, pools, validation, lifecycle, candidate attempt and result, data saved
  by the original version, Standard Certification, two Academies. The original version was built and compared side by side.
- Fixed: published randomized pools followed later question edits; delivery didn't check question ownership; a published
  examination disappeared for candidates when a new version was started; ignored domain weights and section times weren't
  named; a false threshold warning on new examinations; leftover "blueprint" wording on Standard mock screens.
- Created: `validateCustomCertification.ts` (9 tests).
- Modified: `domainAttachment.ts`, `examRuntime.ts`, `bridge.ts`, `kit.tsx`, `availability.tsx`, `mock.tsx`, `results.tsx`,
  examination types (one optional field), `validateWorkflows.ts`.
- Results: type-check 0 errors · build OK · `validate:data` 40/40 · `validate:workflows` 78/78 · all browser scenarios passed ·
  105 screens unchanged.
- Known issues: randomized examinations published earlier have no recorded pool; engine limits are shown as warnings; see the doc.
- Doc: `docs/MILESTONE_7_CUSTOM_CERTIFICATION_REGRESSION.md`
- Followed by Milestone 8.

**Academy initiative · Milestone 6: Academy Question Integration.**
Complete (2026-12-23), committed as `fafa2bb`.
- Functionality: question bank view, template formats in the eligibility rules, a reason for every refusal, more filters,
  moving questions between domains, recorded versions for randomized pools, official and Academy numbers shown separately,
  and a question summary. Question Management and the candidate engine are reused.
- Fixed: a randomized pool of a published Standard examination followed later question edits.
- Created: `templateFormats.ts`, `questionSummary.ts` (services), `questionIntegration.tsx` (screens),
  `validateQuestionIntegration.ts` (tests).
- Modified: `domainAttachment.ts`, `examRuntime.ts`, question screens in `src/features/vendor/examinations/`,
  `VendorWorkspace.tsx`, examination types (one optional field), existing tests. Full list in the doc.
- Results: type-check 0 errors · build OK · `validate:data` 40/40 · `validate:workflows` 69/69 · scenarios A–H passed ·
  105 screens compared with Milestone 5.
- Known issues: earlier drafts with formats the template doesn't accept now show blocking errors; examinations published
  before this milestone have no recorded pool versions.
- Doc: `docs/MILESTONE_6_ACADEMY_QUESTION_INTEGRATION.md`
- Followed by Milestone 7.

**Academy initiative · Milestone 5: Academy Standard Certification Creation.**
Complete (2026-12-23), committed as `bce8fb8`.
- Functionality: guided creation (authority → certification → published template version → official standard → mock
  details → review → draft), a permanent template snapshot, a fresh check when the draft is saved, and official values
  read-only in the examination editor. Custom Certification keeps its behaviour.
- Fixed: examinations of another Academy could be opened by typing their address.
- Created: `standardCreation.ts` (service), `standardCreate.tsx` (screens), `validateStandardCreation.ts` (tests).
- Modified: examination screens in `src/features/vendor/examinations/`, `VendorWorkspace.tsx`, exam-creation services,
  examination types (two optional fields). Full list in the doc.
- Results: type-check 0 errors · build OK · `validate:data` 40/40 · `validate:workflows` 59/59 · scenarios A–F passed in a
  browser · 105 screens compared with Milestone 4.
- Known issues: no real template is published, so trying the workflow needs the prototype control or a Platform Admin
  review; some question-selection texts still say "blueprint".
- Docs: `docs/MILESTONE_5_ACADEMY_STANDARD_EXAM_CREATION.md`.
- Followed by Milestone 6.

**Academy initiative · Milestone 4: Platform Admin Template Management.**
Complete (2026-12-23), since committed (`1e78e75`).
- Functionality: management of certification authorities, certifications and examination templates; an editor for
  parameters, domains, sections, formats, rules and sources; simulated research with review and conversion to a draft;
  Draft → Under review → Approved → Published, plus archiving.
- Created: `authorities.tsx`, `templates.tsx`, `structure.tsx`, `fields.tsx`, `sources.tsx` and `lifecycle.tsx` in
  `src/features/admin/blueprints/`; `src/services/blueprints/editing.ts`;
  `src/data/validation/validateTemplateAdmin.ts`; `docs/MILESTONE_4_ADMIN_TEMPLATE_MANAGEMENT.md`.
- Modified: the other files in `src/features/admin/blueprints/`; `AdminWorkspace.tsx` (menu) and `router.ts`; blueprint,
  template and exam-creation services; types; storage upgrade (collections schema 5); certification seeds (fictional
  samples only); tests; README and architecture docs.
- Results: type-check 0 errors · build OK · `validate:data` 40/40 · `validate:workflows` 53/53 · the 20 specified
  scenarios passed in a browser · 105 screens compared with Milestone 3.
- Known issues: one admin role, so no separation between submitter and approver; domain topics can't be edited; actions
  are in version history, not in Audit Logs; no real template is published until a person verifies it.
- Followed by Milestone 5 (above).

**Academy initiative · Milestone 3: Certification Authority and Standard Examination Template Data Model.**
Complete (2026-12-23), since committed (`3ab8474`). Data layer only; no new screens.
- Models: `CertificationAuthority`, `Certification`, `StandardExamTemplate` and `StandardExamTemplateVersion`, made by
  extending the blueprint records in place. New: sections, ranges, question allocation, six more rules, disclosure and
  verification statuses, frozen sources, locked versions, selection checks, checked repositories.
- Examinations: `examinationReferenceOf()` gives Academy, authority, certification, template, version and snapshot.
- Catalogue: 9 authorities, 25 certifications, 6 templates (4 empty drafts). Nothing is approved or published.
- Modified: types, blueprint and exam-creation services, storage upgrade (collections schema 4), certification seeds.
  Created: `src/services/examTemplates/`, `immutability.ts`, a migration and a test module. Full list in the doc.
- Results: type-check 0 errors · build OK · `validate:data` 40/40 · `validate:workflows` 45/45 · 105 screens compared ·
  upgrade of data saved by the Milestone 2 build tested in a browser.
- Known issues: no editor yet for sections, ranges, allocations and format rules; admin screens read authorities as
  loaded at start-up; versions published earlier have no frozen sources.
- Docs: `docs/MILESTONE_3_DATA_MODEL.md`.
- Followed by Milestone 4 (above).

**Academy initiative · Milestone 2: Vendor-to-Academy Terminology Migration.**
Complete (2026-12-23), since committed (`acc17b6`).
- Done: interface text, sample data, identifiers, data fields and routes now say Academy; old links redirect; saved
  browser data is upgraded from schema 2 to 3 with the same records, ids and owners; current-behaviour docs updated.
- Files: 168 source files changed, new `src/data/migrations/academyTerminology.ts`. Full list in the milestone doc.
- Results: type-check 0 errors · build OK · `validate:data` 40/40 · `validate:workflows` 33/33 · 103 screens compared
  between the old and new builds · upgrade of real saved data tested in one browser.
- Remaining: source folder and file names still say `vendor`; old saved log lines keep their wording.
- Docs: `docs/MILESTONE_2_TERMINOLOGY_MIGRATION.md`.
- Followed by Milestone 3 (above).

**Academy initiative · Milestone 1: Codebase Audit and Implementation Plan.**
Audit and plan complete (2026-12-23), awaiting user review, uncommitted. Read-only milestone: no application source changed.
- Status: architecture, terminology, examination, Question Management and certification audits all complete.
- Files created: `docs/MILESTONE_1_CODEBASE_AUDIT.md`, `docs/MILESTONE_1_IMPLEMENTATION_PLAN.md`. Updated: this file.
- Findings: both creation paths, versioned templates, domain mapping and simulated AI research already exist under
  Provider / Blueprint / Vendor names, so the plan extends them. "Vendor" occurs 6,941 times in 317 files; 684 are
  display text to migrate, 3,401 are identifiers, keys, routes or data links to keep.
- Known issues: the official structure of Standard exams is editable and deviations only warn; switching a Standard
  exam to Randomized skips domain validation; Certification Authorities have no management screen, and ISACA and ISC2
  are missing; no template is published in the seed; Custom listings show 65 questions / 90 minutes; only two
  organizations are linked to the marketplace; question usage is seed-only. Several were found by reading and not
  reproduced; see audit §9.
- Baseline: type-check 0 errors · `validate:data` 38/38 · `validate:workflows` 31/31. Build and browser not run.
- Followed by Milestone 2 (above).
- Note: the Blueprint entries below say "uncommitted"; that work has since been committed (HEAD `2d5a033`).

**Blueprint initiative · Milestone 4: Standard Certification Examination Runtime Compatibility.**
Complete (2026-12-23), **approved by the user (2026-12-23)**, uncommitted. Milestone 5 not started — waiting for its spec.
- The candidate engine and Question Management are unchanged (empty diff). The new adapter
  `src/services/examRuntime.ts` turns a published examination version into what the engine already consumes:
  product sizes, sections and weights, and an engine profile with pinned-version items, navigation and scoring.
  Standard exams run one engine section per blueprint domain.
- Only real behaviour is configured. `runtimeIssues()` reports unsupported rules (untimed, negative marking,
  scaled/rubric/readiness/hybrid evaluation, domain/section thresholds, official breaks, official formats without an
  engine equivalent) and adapted rules (per-question marks, per-attempt draws, official navigation, unscored
  questions, passing score), each with a mock alternative. Shown in validation and on the validation page.
- Candidate screens show "Independent mock examination — not an official … exam": blueprint, vendor exam, vendor
  pass threshold (official only if published), mock performance, and domain performance. Results carry a
  "Mock result" badge. Blueprint mocks are listed under their own certification.
- Results: type-check 0 errors · build OK · `validate:data` 38/38 · `validate:workflows` 31/31 (M4 setup + 12
  acceptance tests). Browser: CCNA EX-NW-12 approved → published → bought → started → refreshed mid-exam →
  submitted → mock result with domain results. Demo data reset afterwards.
- Known limitations (documented, not fixed): no breaks / untimed / negative marking / per-question marks / domain
  thresholds; draws per entitlement; product section weights follow the latest published exam version.
- Docs: `docs/STANDARD_EXAM_RUNTIME_REPORT.md`, `docs/STANDARD_CERTIFICATION_QA.md`.

**Blueprint initiative · Milestone 3: Vendor-Owned Question Attachment and Blueprint-Based Examination Configuration.**
Complete (2026-12-23), **approved by the user (2026-12-23)**, uncommitted.
- Rule kept: the vendor owns and creates every question; the blueprint supplies domains and weights only. No AI or
  seed questions were added. Question Management, banks, review, approval and versioning are unchanged (empty diff).
- Wizard step 3 gains *Blueprint domains* (Standard only): distribution table (official weight → weight-based count
  by largest remainder → Required with per-domain override and reset; Available / Attached / Remaining / status),
  Manual or Randomized method per domain, mapping rules (question subject or taxonomy item, suggestions by name only,
  never auto-applied), and individual mapping for unmapped or ambiguous questions.
- Method A reuses the existing selection workspace: a domain selector, a "mapped to this domain" filter, and
  `attachQuestion()` (same org, approved live version, not archived/rejected, no duplicate, mapping must agree).
- Method B reuses the existing randomized-pool step and rules: one pool per domain (banks, types, difficulty split,
  draw), candidates = the existing pool candidates filtered to the domain.
- Validation (existing checklist): per-domain required count, shortages, duplicates, ownership/approval, unmapped or
  incompatible domains, pool validity, total vs mock total. Preview: blueprint coverage panel (identity, version,
  domains, required/attached/missing, bank sources, duration, coverage %, missing requirements).
- Service: `src/services/examCreation/domainAttachment.ts` (pure), `questionEligibility.ts` (moved unchanged from
  kit.tsx and re-exported). Types: `Item.domainId?`, `CertificationMeta.domainPlan?`, `sectionDomains?`.
- Results: type-check 0 errors · build OK · `validate:data` 38/38 · `validate:workflows` 18/18 (2 new M3 checks).
  Browser: CCNA 20-question mock → accept "Network security" → 4.0 → attach 4 questions manually → map
  "Identity & access" → 2.0 → randomized pool 2/2/1 (valid) → preview coverage 45% with missing requirements listed;
  custom exam EX-NW-02 selection unchanged. Demo data reset afterwards.
- Docs: `docs/BLUEPRINT_QUESTION_ATTACHMENT.md`.

**Blueprint initiative · Milestone 2: Standard and Custom Certification Examination Creation.**
Complete (2026-12-23), **approved by the user (2026-12-23)**, uncommitted.
- Scope: Examination Management creation flow only. Question Management, question banks and the question
  workflow are unchanged (empty diff). No new exam model: `Config.certification?` is optional metadata.
- Create examination now offers Standard Certification (catalogue → blueprint preview → mock type → draft) or
  Custom Certification (the existing manual wizard; templates also create Custom drafts).
- `createExamFromBlueprint()` (`src/services/examCreation/`) fills the existing Config (basic, sections, rules,
  items, pool, evaluation, scoring, availability, attempts, access, eligibility) from a **published** blueprint
  version plus mock settings (full-length, short practice, domain-based). Items are always empty; official values
  only where the provider states them; metadata: creationMode, certificationId, blueprintId, blueprintVersion,
  officialBlueprintSnapshot, mockConfigurationOverrides.
- Wizard: new optional sub-step *Certification blueprint* (Standard only) to view the snapshot and re-apply mock
  settings; deviation warning in the validation checklist. List: Certification + Mock format columns, Creation filter.
  Details: Certification summary.
- Prototype control: "Simulate platform publication" (catalogue browser, only while nothing is published) publishes
  CCNA v2.0 through the real M1 workflow as a simulated reviewer, in the browser store only.
- Results: type-check 0 errors · build OK (existing chunk warning) · `validate:data` 38/38 ·
  `validate:workflows` 16/16 (4 new M2 checks). Browser: Standard path (simulate → preview → create CCNA full-length
  with vendor count 100 → switch to domain practice → structure/evaluation/validation/list), Custom path and a
  template draft; no new console errors.
- Docs: `docs/EXAM_CREATION_INTEGRATION.md`.

**Blueprint initiative · Milestone 1: Certification Blueprint Catalogue and AI-Assisted Discovery Architecture.**
Complete (2026-12-22), **approved by the user (2026-12-23)**, uncommitted. Milestone 2 not started — waiting for its spec.
- Scope: exam blueprint catalogue only. Question Management, question banks and the exam wizard are unchanged;
  wizard integration is not started.
- Data: `src/data/seed/certifications/` — `providers.json` (6), `certifications.json` (6), `blueprints.json`
  (2 blueprints, 4 versions), `blueprint-sources.json` (57 evidence statements), `blueprint-discovery-jobs.json` (6).
  Registered in `src/data/seed/index.ts` (SEED_VERSION updated). Never written at runtime.
- Research (2026-12-22, official sources only): PMP 2026 (ECO July 2026 and rev. 11 Aug 2026) + PMP 2021 baseline;
  CCNA 200-301 v1.1 and v2.0 (exam topics PDFs, Cisco CCNA exams page). Values not stated by the provider are
  Unknown / Needs verification. Two source conflicts recorded (PMP break placement; CCNA v1.1 languages).
  AWS, Azure, CompTIA Security+, ITIL 4 Foundation: catalogue records only, research queued, codes unverified.
- Nothing is published in the seed: no person has verified the fields yet.
- Code: `src/types/certifications.ts`, `src/data/domain/certifications.ts`, `src/services/blueprints/`
  (model, validation, workflow, research adapter), `src/features/admin/blueprints/` (catalogue, review workspace,
  discovery). Wired into `src/features/admin/AdminWorkspace.tsx` (nav group, Jump-to group, provider) and
  `src/app/router.ts` (`/admin/certifications…`).
- Validation: `src/data/validation/validateDemoData.ts` section 9 (6 blueprint checks).
- Results: type-check 0 errors · `npm run build` OK (existing chunk-size warning) · `validate:data` 38/38 ·
  `validate:workflows` 12/12. Browser check: catalogue, review workspace, field verify, conflict resolution,
  discovery job and simulated research run; no console errors.
- Full verify → publish was run as a script against the real workflow code (CCNA v2.0): verification blocked until
  every field and cited source was reviewed; publish made only that version vendor-selectable; a new version reset all
  verifications; a known value without evidence was refused. Not clicked through field-by-field in the browser.
- Docs: `CERTIFICATION_BLUEPRINT_ARCHITECTURE.md`, `AI_BLUEPRINT_DISCOVERY_DESIGN.md`, `BLUEPRINT_VERIFICATION_POLICY.md`.
- Dev note: after editing `src/data/seed/index.ts` with the dev server running, reload the page fully (hot reload
  re-runs the data modules before initialization).
- Milestone 2 followed (see above).

**Milestone 7: Final Frontend QA and Delivery.** QA complete (2026-12-21), **uncommitted**. Milestones 5 and 6 are
also still uncommitted.
- Results: `docs/FINAL_QA_REPORT.md` (completed / incomplete / deferred) and `docs/WORKSPACE_FUNCTIONALITY_REPORT.md`.
- Final state:
  - type-check 0 errors;
  - `npm run build` OK (Vendor chunk warning);
  - `validate:data` 32/32;
  - `validate:workflows` 12/12;
  - 233 URLs load directly;
  - all 6 workflows run in the UI.
- M7 code fixes:
  - `src/app/App.tsx`: corporate onboarding access and the confirmation order reference;
  - `src/features/corporate/CorporateWorkspace.tsx`: restores Harbor for other personas;
  - `src/features/marketplace/PublicWorkspace.tsx` and `market/pages.tsx`: not-found pages for unknown vendor and checkout status; order on the confirmation page;
  - `market/components.tsx`: confirmation shows the real order reference;
  - `src/features/vendor/VendorWorkspace.tsx`: question bank needs `qb.view`;
  - `src/features/vendor/commerce/listings.tsx`: publish notice wording.
- M7 docs: README rewritten; `FINAL_QA_REPORT.md` and `WORKSPACE_FUNCTIONALITY_REPORT.md` created; M7 notes added to the other docs.
- Next action: user review → "Approve M7?" → commit M5–M7 only when the user asks.
- Open follow-ups (see QA report §11):
  - finance catalogue entries for 7 products;
  - evaluation that completes without the submitted page open;
  - Vite 8 upgrade (npm audit);
  - splitting the Vendor chunk.

**Milestone 6 — Frontend Persistence, UI Refinement and Error Handling:** deliverables complete (2026-12-21), uncommitted
(Milestone 5 is also still uncommitted).
- Type-check 0 errors · `validate:data` 32/32 · `validate:workflows` 12/12 · responsive scan 43 screens × 9 widths clean.
- Details: `docs/FRONTEND_REFINEMENT_REPORT.md`.
- Open item: split the Vendor workspace chunk (1.0 MB) by section; remove remaining unused data-module constants.

**Milestone 5 — Cross-Workspace Integration and Business Workflows:** complete; details in `docs/BUSINESS_WORKFLOWS.md`.

Milestones 1–3 are complete and committed (f9ebb54, 1d66b4c — the latter's message says "MILESTONE 4"; it contains Milestone 3).

### Milestone 5 — last completed task
- `src/services/workflows/`: shared repositories over DemoStore (`keepRepository`), stable ids (`wf:seq`), workflow history
  (`wf:events`), purchases with duplicate guard and serialised writes, platform transactions, corporate sales, exam
  profiles, vendor-application and listing-review sync with Platform Admin.
- Wired into `bridge.ts`, `App.tsx`, `PublicWorkspace.tsx` (Add-to-cart guard), candidate checkout (`portal/home.tsx`),
  corporate checkout (`portal/commerce.tsx`).
- `npm run validate:workflows` (`scripts/validate-workflows.mjs`, `src/data/validation/validateWorkflows.ts`).
- `src/data/domain/*.ts`: joined top-level statements split onto their own lines (formatting only).

### Milestone 5 — user verification (pending)
1. Done in Milestone 6: both suites pass (12/12, 32/32).
2. Manual walk-through in `docs/BUSINESS_WORKFLOWS.md` §4.

## Milestone 3 record

## Last completed task

- `scripts/migrate-demo-data.mjs` (one-off; refuses to run again) converted the 14 data modules:
  - 198 JSON collections in `src/data/seed/<domain>/`, with the manifest `src/data/seed/index.ts`;
  - types in `src/types/`;
  - data modules in `src/data/domain/` (datasets read with `dataset()`);
  - originals kept in `src/data/legacy/`;
  - 83 files' imports rewritten from `@/data/seed/*` to `@/data/domain/*`.
- `src/data/repositories/`:
  - `Repository<T>`, `DocumentRepository<T>`, `PersistenceAdapter`, `SeedSource`;
  - `BaseRepository`, `JsonSeedRepository`, `PersistentRepository`, `PersistentDocumentRepository`;
  - `BrowserPersistenceAdapter`, `MemoryPersistenceAdapter`, `ViteJsonSeedSource`, `createRepositoryFactory`.
- `src/services/dataInitialization.ts`: `initializeDemoData`, `dataset`, `repositories`, `dataStatus`, `resetDemoData`.
- `src/main.tsx`: initializes demo data, then imports the app; shows loading and error states.
- `src/app/App.tsx`: Reset demo data calls `resetDemoData()`, reloads, then shows the toast.
- `src/data/validation/validateDemoData.ts` + `scripts/validate-demo-data.mjs` + `npm run validate:data`.
- Docs: `DATA_ARCHITECTURE.md` (new), folder READMEs, root `README.md`.

## User verification (pending)

1. `npm run validate:data`: every line should read PASS.
2. `npm run dev`, then open http://localhost:5173/. First launch shows "Loading demo data…" briefly, then the landing page. DevTools → Application → Local Storage should hold `vcs-demo:collections:v1:*` keys.
3. Walk each workspace (marketplace, admin, vendor, candidate, examination, corporate): same screens and sample data as before.
4. Make a change (e.g. vendor question edit, corporate department), refresh: the change is still there.
5. Toolbar → Reset demo data → the page reloads with the "Demo data reset" toast and the original data; the selected persona is kept.
6. Cross-workspace: buy a product as a candidate, then check it in the vendor and corporate views as in the journeys; demo journeys 1–5.

## Pending tasks

1. User verification (above). Fix anything found by editing `src/` directly; do not re-run the migration scripts.
2. After approval: delete `src/data/legacy/` and the legacy part of the validation suite.
3. Recommended next data milestone: move the screens' writes from `useKeep`/demo store to `repositories()` screen by screen, with before/after checks (see `DATA_ARCHITECTURE.md` §7).
4. Earlier plan items still open: populate `hooks/` and `utils/`; move the module shells to `layouts/`.

## Changed files (Milestone 3)

| Path | Change |
|---|---|
| `src/data/seed/**/*.json`, `src/data/seed/index.ts` | Created (198 collections, manifest) |
| `src/data/seed/*.ts` (14) | Removed: moved to `src/data/domain/` (converted) and `src/data/legacy/` (original) |
| `src/data/domain/*.ts` | Created (converted data modules) |
| `src/data/legacy/*.ts` | Created (original datasets, for validation) |
| `src/types/*.ts` | Created (14 type modules) |
| `src/data/repositories/*.ts` | Created |
| `src/data/validation/validateDemoData.ts` | Created |
| `src/services/dataInitialization.ts` | Created |
| `src/main.tsx`, `src/app/App.tsx` | Initialization before app load; reset flow |
| 83 files under `src/app`, `src/features`, `src/services` | Import path `@/data/seed/*` → `@/data/domain/*` only |
| `scripts/migrate-demo-data.mjs`, `scripts/validate-demo-data.mjs` | Created |
| `package.json` | `validate:data` script |
| `README.md`, folder READMEs, `docs/DATA_ARCHITECTURE.md`, this file | Updated / created |

Preserved untouched: all of `magicpath/`, git history, rollback snapshot.

## Next action

Wait for the user's test results. Nothing from Milestone 3 is committed yet.
