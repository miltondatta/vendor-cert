# Examination creation: Standard and Custom Certification

Blueprint initiative · Milestone 2. This document describes how the Academy's examination creation flow uses the
certification blueprint catalogue from Milestone 1 (see `CERTIFICATION_BLUEPRINT_ARCHITECTURE.md` and
`BLUEPRINT_VERIFICATION_POLICY.md`).

## Scope

- Changed: the start of Examination Management's creation flow, the examination list and details, and one optional
  wizard sub-step.
- Not changed: Question Management, question creation, question banks, question review, approval and versioning.
  `git diff` on `src/features/vendor/questions`, `src/data/domain/vendorQuestions.ts`, `src/types/vendorQuestions.ts` and
  `src/data/seed/vendor` is empty.
- No new examination model or engine. A Standard Certification examination is an ordinary `Exam` whose `Config` carries
  optional certification metadata.
- Question selection from blueprints is **not** part of this milestone. It comes in Milestone 3.

## The two paths

`Academy → Examination Management → Create examination` (`/academy/examinations/new`) now opens with a choice.

| Path | What happens |
| --- | --- |
| **Custom Certification** | The existing manual wizard, unchanged: name, code, type, sections, duration, question counts, scoring, evaluation, rules, availability, attempts, eligibility. Templates also create Custom drafts. No blueprint is required. |
| **Standard Certification** | Catalogue browser → blueprint preview → mock settings → `createExamFromBlueprint()` → the same wizard, opened on the new *Certification blueprint* sub-step. |

## Screens

| Route | Screen |
| --- | --- |
| `/academy/examinations/new` | Creation path choice. The Custom path shows the original start form. |
| `/academy/examinations/standard` | Catalogue browser. Search by name or code, filter by provider and category, and a "Selectable only" filter. Each row shows the active blueprint versions with their status and the overall blueprint status. Only rows with a **Published** version can be opened. Other rows say why they can't be used. |
| `/academy/examinations/blueprint/<versionId>` | Blueprint preview and mock settings. Any version that is not currently published shows "can't be selected". |
| `/academy/examinations/edit/<examId>?filter={"step":"blueprint"}` | Wizard step 1 sub-step *Certification blueprint*, shown only for Standard examinations. |

### Blueprint preview

The preview shows:

- **Certification identity:** certification, exam code, issuing organization, blueprint version, effective dates,
  document revision and publication date.
- **Official examination requirements:**
  - duration, total, scored and unscored questions, and number of sections;
  - question formats, break policy and break restrictions;
  - navigation, section restrictions, scoring method, passing score, approach mix, delivery modes and languages.
  - A value the provider does not state is shown as *Unknown*, *Not disclosed* or *Not applicable*, with "Not stated by
    the provider". It is never estimated.
- **Domains and weights:** the official weight, the topics, and the *recommended mock questions*. The recommended
  count is labelled "platform suggestion · not official".
- **Source references:** numbered links to the official documents. Each official value cites its sources with
  `[n]` markers.
- **Mock examination settings:** the Academy's own choices (see below). These are kept visually apart from the official
  requirements.

### Mock examination types

| Type | Question count | Duration | Domains |
| --- | --- | --- | --- |
| Full-length mock | Official count, fixed, when stated. Otherwise the Academy enters it (for example, CCNA). | Official duration, fixed, when stated. Otherwise the Academy enters it. | All. One section. |
| Short practice examination | Academy-defined. Must be lower than the official count when one is stated. | Academy-defined. Must be shorter than the official duration when one is stated. | All. One section. |
| Domain-based practice | Academy-defined. | Academy-defined. | Academy selects one or more domains. Each becomes a section. |

Planned questions per domain use the official weights with the largest-remainder method, so they always add up to the
question count. For domain-based practice the weights are rescaled to the selected domains. These are planning targets
only: no questions are attached.

## `createExamFromBlueprint()`

`src/services/examCreation/createExamFromBlueprint.ts`

```ts
createExamFromBlueprint(
  sel: { certification, provider?, blueprint, version, evidence },
  settings: { format: 'full' | 'short' | 'domain'; questionCount: number | null; durationMinutes: number | null; domainIds: string[] },
  base: Config,            // newConfig(...) — the existing defaults, with the Academy's taxonomy
  opts: { at: string; takenCodes: string[] },
): Config
```

Guards. It throws `ExamCreationError` when:

- the version is not `Published` or is not the blueprint's `publishedVersionId`;
- the version contains question-like content (`findQuestionContent`);
- the version has data errors (`versionIssues`);
- the mock settings are invalid (`mockSettingIssues`).

Mapping onto the existing `Config` (every existing field is kept):

| Config field | Standard Certification value |
| --- | --- |
| `basic` | Name `<certification> – <mock type>`. The code is unique in the Academy's format, e.g. `200-301-MOCK`, `PMP-PRACTICE`. Short description, description and instructions state that this is an independent practice examination, not the official one. The type is `timed` (full), `fixed` (one section) or `section` (several domains). Taxonomy comes from the Academy: the category whose name matches the certification category, otherwise the organization default. Subcategory and certification domain are left for the Academy. |
| `sections` | One section with the planned count, or one section per selected domain. The planned domain split is in the section description. For a full-length mock, the official break policy is added to the section instructions when it is stated. |
| `rules` | Duration from the settings, timer and auto-submit on. Navigation keeps the Academy default: official navigation rules are text and are not turned into settings. |
| `items` | **Always empty.** |
| `pool` | No banks, subjects, tags or types, and a draw of 0. |
| `evaluation` | Method *Domain-based scoring* with the blueprint domains and their official weights (rescaled to 100). Thresholds start at 0 because providers don't publish domain pass marks; the Academy sets them. |
| `scoring`, `availability`, `attempts`, `access`, `eligibility` | The Academy's usual defaults from `newConfig`, unchanged. |
| `certification` (new, optional) | See below. |

### Certification metadata (backward compatible)

`Config.certification?: CertificationMeta` (`src/types/vendorExaminations.ts`):

| Field | Meaning |
| --- | --- |
| `creationMode` | `'standard'` or `'custom'`. |
| `certificationId`, `blueprintId`, `blueprintVersion` | Catalogue references (`blueprintVersion` is the version id, e.g. `BPV-CCNA-20`). They are `null` for Custom. |
| `officialBlueprintSnapshot` | Read-only copy of the published version when the draft was created: identity, parameters, rules and domains as `{ state, value, evidenceIds }`, plus source references. Only `known` fields keep a value. It holds no questions. |
| `mockConfigurationOverrides` | Mock type, question count and duration, each with `source: 'official' \| 'academy'`. Also the included domains, the planned questions per domain and when the settings were applied. |

Compatibility:

- A Config **without** `certification` is a Custom Certification examination (`certificationOf()` and `isStandard()`
  in `src/data/domain/vendorExaminations.ts`). Seed examinations and drafts saved before this milestone need no
  migration.
- `newConfig()` (used by the manual wizard and templates) now sets `CUSTOM_CERTIFICATION`.
- Duplicating an examination or creating a new version copies the Config, metadata included.

### After creation

- The new draft opens in the existing wizard on *Certification blueprint*. That sub-step shows the snapshot and its
  official requirements, and lets the Academy change the mock settings. **Apply mock settings** (`applyMockSettings()`)
  updates `basic.type`, `sections`, `rules.duration`, `evaluation.domains` and `domainWeights`. It also updates the name
  if the Academy hasn't changed it. Everything else is kept, including any attached questions whose section still exists.
- The other wizard steps stay editable as usual. If the structure or duration is later changed in those steps, the
  *Certification blueprint* step and the validation checklist show a warning ("Certification blueprint settings").
  Nothing is blocked.
- If the platform later publishes a newer blueprint version, the examination stays on its snapshot. The sub-step says
  that a newer version exists.
- The draft starts with the usual blocking validation errors for an examination with no questions. The Academy selects
  questions from their own banks in *Question selection*.

## Examination list and details

- All examinations: new **Certification** column (Standard or Custom badge, certification name and blueprint version)
  and **Mock format** column. Both can be hidden in *Columns*. There is a new **Creation** filter, and search also matches
  the certification name. The existing columns, type and status are unchanged.
- Examination details → Overview: a *Certification* section with the creation mode, certification, issuing
  organization, blueprint version, mock format and planned settings.

## Where the Academy reads the catalogue

Platform Admin owns the blueprint records. The admin screens store their review state in the browser demo store under
`adm:bp:certifications`, `adm:bp:blueprints` and `adm:bp:evidence`. `src/services/examCreation/catalogue.ts` reads
those keys, falling back to the JSON seed, and never writes them. In a real deployment this becomes a read-only API that
returns published versions only.

## Prototype control: simulated publication

No blueprint in the seed is published, because no person has reviewed the researched fields. To make the Standard path
testable, the catalogue browser shows **Simulate platform publication** while nothing is published.

`simulatePlatformPublication('BPV-CCNA-20')` (`src/services/examCreation/demoPublication.ts`) runs the real Milestone 1
workflow functions:

1. Needs Review.
2. Verify each field. A field still marked "Needs verification" is recorded as *Unknown*, never given a value.
3. Mark the cited sources as reviewed.
4. Verified, then Published.

The actor is recorded as "Simulated platform reviewer (prototype control)". It refuses versions with unresolved source
conflicts (PMP 2026 has one), which a person must resolve in Platform Admin. It changes only the browser demo store;
**Reset demo data** undoes it.

## Checks

`npm run validate:workflows` adds four "M2 Exam creation" checks:

1. Nothing is selectable before publication, and a Needs Review version is not offered.
2. Custom drafts keep the manual defaults and are marked Custom. A Config without metadata is treated as Custom.
3. A published CCNA v2.0 blueprint:
   - produces a Config with every existing field, no items, no pool banks and complete metadata;
   - uses the official 120 minutes and needs an Academy question count, because the count is not disclosed;
   - plans domain questions that add up, and keeps the undisclosed total as not known;
   - gets a unique code;
   - rejects a short practice examination at the official duration;
   - applies domain-based practice correctly and keeps the Academy's policies.
4. PMP 2026 defaults to the official 180 questions and 240 minutes. A full-length mock refuses a non-official count,
   short-practice defaults are valid, and the Needs Review version cannot create an examination.

## Files

- `src/services/examCreation/`: `catalogue.ts`, `createExamFromBlueprint.ts`, `demoPublication.ts`, `index.ts`
- `src/features/vendor/examinations/standard.tsx`: path choice, catalogue browser, blueprint preview, mock settings,
  and the *Certification blueprint* sub-step
- `src/features/vendor/examinations/certMeta.tsx`: list cell and details summary
- Changed:
  - `src/types/vendorExaminations.ts`: `CertificationMeta` and related types, and optional `Config.certification`
  - `src/data/domain/vendorExaminations.ts`: `CUSTOM_CERTIFICATION`, `certificationOf`, `isStandard`, and `newConfig`
    sets Custom
  - `src/features/vendor/examinations/home.tsx`: `useInsertExam`, list columns and filter, details summary
  - `kit.tsx`: the wizard sub-step and a validation warning
  - `wizard.tsx`: the path choice
  - `src/features/vendor/VendorWorkspace.tsx`: routes and labels
  - `src/data/validation/validateWorkflows.ts`: the checks above

## Not in this milestone (Milestone 3)

- Selecting and attaching questions against the planned questions per domain. This will use the existing Question
  Management records and the existing selection workspace.
- Mapping question subjects to blueprint domains for domain-based scoring.
