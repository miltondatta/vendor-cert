# Milestone 1 — Codebase Audit

**Initiative:** Academy Terminology and Examination Template Enhancement
**Date:** 2026-12-23 · **Audited commit:** `2d5a033` (branch `dev`) · **Scope:** read-only; no application source was changed.
**Companion:** [MILESTONE_1_IMPLEMENTATION_PLAN.md](MILESTONE_1_IMPLEMENTATION_PLAN.md)

## 1. Summary

1. **Most of the requested examination capability already exists.** Both creation paths, a versioned template catalogue with human approval, question-to-domain mapping, simulated AI research with evidence, and delivery to candidates are implemented. They use different names (*Provider*, *Blueprint*, *Vendor*). Later milestones should rename and extend them, not build parallel models.
2. **The main functional gap is that the official structure is not locked.** An organization can change the sections, duration, exam type, scoring weights and per-domain counts of a Standard exam. The only official-value check produces warnings, which do not block submission (§5.3).
3. **"Vendor" appears 6,941 times in 317 files, but only 684 are display text to rewrite.** 3,401 are identifiers, keys, routes or data links. Renaming those would break saved browser data for no visible benefit (§4).
4. **Certification Authorities are read-only seed data.** No screen creates or edits them, and ISACA and ISC2 are missing.
5. **No template is published in the seed**, so an Academy cannot start Path A until an admin approves one or the CCNA demo control is used.

### How findings were established

Findings come from reading source and seed data, plus the baseline checks below. No browser session was run for this milestone. Items marked **(by reading)** are defects inferred from code and not reproduced.

| Baseline check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npm run validate:data` | 38 passed, 0 failed |
| `npm run validate:workflows` | 31 passed, 0 failed |
| `npm run build`, browser test | Not run |

## 2. Current architecture

| Area | Finding | Location |
|---|---|---|
| Stack | React 18, TypeScript 5.9 (strict), Vite 5, Tailwind CSS 4, npm. Runtime dependencies are `react` and `react-dom` only | `package.json`, `vite.config.ts`, `tsconfig.json` |
| Entry | `main.tsx` initializes demo data, then loads the app | `src/main.tsx`, `src/app/App.tsx` (`VcsPrototype`) |
| Routing | Custom History-API router: route tables with `encode` / `decode` | `src/app/router.ts` |
| Workspaces | Five lazy-loaded hosts: public, admin, vendor, candidate, corporate | `src/features/*/*Workspace.tsx` |
| Layout and navigation | Admin and vendor hosts define their own sidebars; shared top-bar parts and shells are in AppShell | `src/layouts/AppShell.tsx`, `src/features/admin/core/kit.tsx`, `src/features/vendor/organization/kit.tsx` |
| Design system | Tokens in CSS; about 40 shared components | `src/styles/index.css`, `src/components/ui/index.tsx`, `src/components/icons/index.tsx` |
| State | React context per host. `useKeep(key, init)` persists slices | `src/app/unified/embed.tsx`, `src/services/demoStore.ts` |
| Seed data | 203 JSON collections and a typed manifest | `src/data/seed/`, `src/data/seed/index.ts` |
| Business logic | Mostly pure TypeScript services | `src/services/` |
| Original prototype | MagicPath source, preserved and excluded from the build. The live exam engine differs from it in imports only; the wizard has since gained the Standard path | `magicpath/` |

### 2.1 Persistence

Two browser-storage layers exist. Both use names containing organization terminology:

| Layer | Keys | Effect of renaming |
|---|---|---|
| Seed collections | `vcs-demo:collections:v1:<collection>`, e.g. `vendor/questions/questions` | The collection is seeded again under the new name; saved data is orphaned |
| Screen state | One envelope, `vcs-prototype:data:v2`, with `ven:`, `adm:`, `pub:`, `corp:`, `cand:<id>:` and `wf:` entries | Saved exams, questions, products and applications stop being found |

`ven:exams`, `ven:questions` and `ven:products` are read directly by `src/services/bridge.ts`, `src/services/workflows/examProfiles.ts`, `src/services/workflows/reviews.ts` and `src/features/examination/mock.tsx`. Admin template data is under `adm:bp:*` (`BP_STORE` in `src/services/examCreation/catalogue.ts`).

**Saved collections win over new seed files.** After a seed edit, returning browsers show old text until demo data is reset. The "sample data changed" notice appears only if `SEED_VERSION` also changes.

### 2.2 Prototype authentication and permissions

- Sign-in is simulated by a persona selector: `src/app/toolbar.tsx`, `src/data/seed/platform/personas/`.
- Organization permissions: 32 (`org.*`, `team.*`, `qb.*`, `exam.*`, `mkt.*`, `fin.*`, `an.*`) in 8 system roles plus custom roles. Checked through `useOrg().can()` in `src/features/vendor/organization/kit.tsx`.
- Reviewers cannot approve their own questions or exams.
- **Gap:** Platform Admin has no separate "template approver" role. Any admin persona can review, verify and publish.

## 3. Module inventory

| Module | Responsibility | Main files |
|---|---|---|
| Marketplace | Public catalogue, organization pages, checkout | `src/features/marketplace/market/{pages,components}.tsx`, `pricing.ts` |
| Authentication | Sign-in, registration, organization application | `src/features/authentication/{entry,vendor,account}.tsx` |
| Organization workspace | Profile, team, roles, settings | `src/features/vendor/organization/` |
| Question Management | Banks, questions, import/export, review, analytics | `src/features/vendor/questions/` |
| Examination Management | Creation, wizard, review, publishing, versions | `src/features/vendor/examinations/` |
| Commerce and finance | Products, listings, storefront; earnings, payouts | `src/features/vendor/{commerce,finance}/` |
| Platform operations | Verification, moderation, taxonomy, organizations, users | `src/features/admin/{operations,core}/` |
| Platform finance | Commission, payouts, reports, plans | `src/features/admin/finance/` |
| Certification templates | Catalogue, versions, AI discovery | `src/features/admin/blueprints/`, `src/services/blueprints/` |
| Candidate portal and engine | Purchase, delivery, results | `src/features/candidate/portal/`, `src/features/examination/` |
| Corporate portal | Bulk purchase and assignment | `src/features/corporate/portal/` |

## 4. Terminology findings

### 4.1 Method and totals

Every case-insensitive occurrence of "vendor" in tracked text files was counted (lock files excluded). In live TypeScript, the syntax tree separated display text from identifiers, comments and compared values. Classification is rule-based and was spot-checked, not reviewed line by line, so each M2 edit still needs a human read.

| Class | Meaning | Action |
|---|---|---|
| **1 Text** | Training-provider wording shown to users | Migrate to Academy |
| **2 External** | Technology vendor, or the product name | Keep |
| **3a Identifier** | Variable, type, file, key, route or ID | Keep; see plan §4 |
| **3b Value** | Display-like string used in logic or stored data, e.g. `'Vendor'` | Keep the value; translate it on display |
| **4 Comment / History** | Code comments, docs, legacy baseline, MagicPath | Update only where it helps |

| Area | 1 Text | 2 External | 3a Identifier | 3b Value | 4 Comment | 4 History | Total |
|---|---|---|---|---|---|---|---|
| docs + READMEs (22 files) | 0 | 0 | 0 | 0 | 0 | 364 | 364 |
| root + scripts (4 files) | 0 | 2 | 23 | 0 | 0 | 0 | 25 |
| magicpath/ (92 files) | 0 | 0 | 0 | 0 | 0 | 1810 | 1810 |
| src/ live code (137 files) | 606 | 9 | 1266 | 44 | 242 | 0 | 2167 |
| src/data/legacy/ (14 files) | 0 | 0 | 0 | 0 | 0 | 329 | 329 |
| src/data/seed/ (48 files) | 78 | 7 | 2112 | 49 | 0 | 0 | 2246 |
| **Total (317 files)** | **684** | **18** | **3401** | **93** | **242** | **2503** | **6941** |

Appendix A gives the breakdown for every live, seed and root file.

### 4.2 Terms listed in the brief

Counts ignore case and include singular and plural forms. A zero means the exact phrase is absent, not that the feature is.

| Term | Live `src/` | Seed | Legacy | Docs | MagicPath | Main live location | Class |
|---|---|---|---|---|---|---|---|
| Vendor (all forms) | 2167 | 2246 | 329 | 364 | 1810 | Appendix A | Mixed |
| Vendor Owner | 2 | 1 | 1 | 3 | 3 | `src/app/journeys.ts`; `seed/platform/personas/roles.json` | 1 |
| Vendor Admin | 5 | 1 | 1 | 0 | 8 | `src/layouts/AppShell.tsx` | 1 |
| Vendor Workspace | 32 | 7 | 2 | 15 | 31 | `src/features/candidate/portal/account.tsx`; `ws-label.json` | 1 |
| Vendor Management | 0 | 0 | 0 | 0 | 0 | Feature is "Vendor Verification" plus "Organizations" | — |
| Vendor Profile | 12 | 8 | 9 | 0 | 21 | `src/features/admin/operations/moderation.tsx` | 1 and 3b |
| Vendor Products | 2 | 0 | 0 | 4 | 1 | Workspace modules use "Products" | 1 |
| Vendor Question Bank | 0 | 0 | 0 | 0 | 0 | UI says "Question banks" | — |
| Vendor Analytics | 0 | 0 | 0 | 0 | 0 | UI says "Analytics" | — |
| Vendor Payouts | 14 | 1 | 1 | 2 | 15 | `src/features/admin/finance/payouts.tsx`, `AdminWorkspace.tsx` | 1 |
| Vendor Examination | 7 | 0 | 0 | 0 | 0 | Comments and messages | 1 and 4 |

Also in scope but not listed in the brief: Vendor Portal, Vendor Verification, Vendor application, Become a Vendor, vendor access code, vendor earnings, vendor pass mark, Vendor Terms.

### 4.3 Class 1: where the display text is

| Surface | Files with the most text |
|---|---|
| Verification and moderation | `src/features/admin/operations/{verify,moderation,taxonomy}.tsx` |
| Platform finance | `src/features/admin/finance/{payouts,finance,commission,reports,settings}.tsx` |
| Organization registration | `src/features/authentication/{vendor,entry,account}.tsx` |
| Candidate and corporate | `src/features/candidate/portal/{account,home,results}.tsx`, `src/features/corporate/portal/commerce.tsx` |
| Marketplace | `src/features/marketplace/market/{pages,components}.tsx`. Five-language strings need translating, not only the English |
| Exam delivery | `src/features/examination/{mock,start}.tsx` |
| Cross-workspace notices | `src/services/workflows/reviews.ts`, `src/services/bridge.ts` |
| Personas and guides | `src/app/journeys.ts`; `roles.json` and `ws-label.json` in `src/data/seed/platform/personas/` |

### 4.4 Class 2: keep unchanged

- Provider type `'Technology vendor'`: `src/types/certifications.ts:51` and `src/data/seed/certifications/providers.json`. In that file, Cisco is a "Networking vendor" and CompTIA is "Vendor-neutral".
- "Recognized professional and vendor certifications": `src/features/admin/blueprints/catalogue.tsx:59`.
- **Product name "Vendor Certification Simulator (VCS)"**: `index.html`, `package.json`, `src/app/screens.tsx`, invoices, site footer and platform settings. "Vendor certification" is the industry term for certifications issued by companies such as Cisco. Kept unless the product is deliberately rebranded.

### 4.5 Class 3: internal names and logic

| Item | Why it needs care |
|---|---|
| `vendorId`, `vendorEarn`, `vendors` | Most of the 3,401 identifiers, mainly in finance transactions |
| `OrgType 'Vendor'`, `UserType 'Vendor Member'` | `src/types/admin.ts`. Compared in `orgs.tsx`, `users.tsx`, `dashboard.tsx`; stored in seed and browser data |
| `RuleScope 'Vendor'`, plan audience `'Vendor'` | `src/types/platformFinance.ts`. Controls which commission rule applies: **renaming one side silently changes commission** |
| `ContentType 'Vendor Profile'`, `Source 'Vendor access code'` | `src/types/adminOperations.ts`, `src/types/candidate.ts` |
| `WsId 'vendor'`, `/vendor/*`, `/admin/vendors/*`, `/marketplace/vendors/*` | Router, journeys, bookmarks and storage namespace selection |
| `unifyMenu()` pattern `Vendor workspace` | `src/app/unified/embed.tsx` matches menu items **by label text**. Renaming the label without the pattern leaves duplicate workspace entries |
| Validation text | `src/data/validation/*` contains "vendor" in check names |

## 5. Examination module findings

### 5.1 Inventory

| Capability | Component or function | Reuse for Standard |
|---|---|---|
| Entry and path choice | `WizardIntro` (`wizard.tsx`), `CreationPathChoice` (`standard.tsx`) | As is |
| Catalogue, preview, mock type | `StandardCatalogue`, `BlueprintPreviewPage`, `MockSettingsForm` (`standard.tsx`) | Extend: choose authority first |
| Draft creation | `createExamFromBlueprint()`, `applyMockSettings()` | As is |
| Wizard frame | `EditorFrame`, `STEPS` (7 steps) (`kit.tsx`) | As is; Standard sub-steps already conditional |
| Structure, type, rules | `BasicStep`, `StructureStep`, `RulesStep` (`wizard.tsx`) | **Needs locking** |
| Domain distribution and mapping | `DomainsStep` (`domains.tsx`), `domainAttachment.ts` | Extend: lock counts |
| Question selection | `SelectStep` (`wizard.tsx`) | As is |
| Randomized pools | `PoolStep`, `RandomStep`; one pool per domain in Standard | As is |
| Evaluation and scoring | `EvalStep`, `ScoringStep` (`evaluation.tsx`) | **Needs locking** (weights) |
| Availability, attempts, access, eligibility | `availability.tsx` | As is; Academy policy |
| Validation and submission | `validate()` (`kit.tsx`), `ValidateStep`, `SubmitStep` | Extend: blocking checks |
| Review, publish, versions, compare | `review.tsx` | As is |
| Dashboard, list, details, starters | `home.tsx` | Rename the starters page (§5.5) |

The exam lifecycle is Draft → In Review → Changes Requested / Approved → Published or Scheduled → Archived. Each exam version stores its full `Config` and pins each question version, so later question edits do not change a published exam.

### 5.2 Candidate delivery and results

Published exams reach candidates through `syncPublishedExams()` / `syncVendorListings()` (`bridge.ts`) → `ensureProfile()` (`examProfiles.ts`) → `buildRuntimeExam()` (`examRuntime.ts`) → `ExamStart`, `ExamRoom`, `ExamDone` (`src/features/examination/`) → `results.tsx`. Mock results are labelled as independent and unofficial.

`runtimeIssues()` states what the engine cannot do: breaks, untimed exams, negative marking, domain pass thresholds, and scaled, rubric, readiness or hybrid evaluation. Different marks per question are treated as equal within a section. A random draw is fixed per purchase.

### 5.3 Gap: the official structure is editable

| Official element | Current behaviour in a Standard exam |
|---|---|
| Sections | `StructureStep` allows adding, removing, renaming and resizing |
| Duration and navigation | `RulesStep` and section minutes are editable |
| Exam type | `BasicStep` can switch it, including to Randomized |
| Domain weights and evaluation method | `EvalStep` checks only the user's role, not the creation path |
| Questions per domain | `setOverride()` lets the organization replace the calculated count |

`officialDeviations()` compares only duration and total planned questions. `validate()` records its output as **warnings**, so it never blocks submission.

**Validation bypass (by reading):** domain checks run only when `isBlueprintExam(c) && !t.random` (`src/features/vendor/examinations/kit.tsx:77`). Changing a Standard exam's type to Randomized therefore skips domain coverage and mapping validation.

### 5.4 Gaps by path

| Path A: Standard | Path B: Custom |
|---|---|
| Official structure not locked | Published listing size: see R4 |
| Nothing published in the seed | Randomized exams cannot vary per attempt |
| No authority-first selection | Unsupported evaluation methods are selectable, with a warning |
| Full mocks run without breaks | No regression test covers the whole Custom path from wizard to result |
| Demo questions cover cloud security, so PMP and CCNA show shortages | Exam ID prefixes are hard-coded by organization (`home.tsx:28`) |

### 5.5 Naming collision

The organization workspace already has an **"Exam templates"** page (`TemplatesPage`, five hard-coded Custom starters). The brief uses **"Examination Template"** for official templates. The existing page needs a new name, such as "Custom exam starters".

## 6. Question Management findings

| Topic | Finding |
|---|---|
| Structure | `Bank` → `Question` → `Version`. Nine question types |
| Ownership | **Already present:** `Bank.orgId` and `Question.orgId`. `useQm()` filters to the active organization |
| Approval | Draft → In Review → Changes Requested / Approved → Published; also Rejected, Archived. Self-review is blocked |
| Versioning | Editing an approved question appends a draft version; `liveVersion()` returns the latest approved one |
| Selection for exams | Same organization, approved, not archived or rejected (`isAttachable`, `versionOk`) |
| Selection filters | Search, bank, type, difficulty, subject, tag; domain in Standard. **No status or version filter:** each row shows them, and only approved versions can be added |
| Domain mapping | Stored per exam in `domainPlan`, by subject/taxonomy rule or by individual question. Not stored on the question, so it is repeated for each exam |
| Randomized pools | Bank, subject, tag, type and difficulty split |

**Academy ownership needs no new field or module.** `orgId` already means "owning Academy". Adding `academyId` would create two sources of truth.

**Usage tracking gap (by reading):** `Question.usage` is populated by seed data only; no code adds an entry when an exam uses a question. "Used in published exam" warnings (`questions/home.tsx:184`, `questions/questions.tsx:155`) therefore miss exams created in the app. Pinned versions still protect those exams.

## 7. Certification functionality findings

| Function | Status | Evidence |
|---|---|---|
| Certification Authority list | **Mock data, read-only** | `PROVIDERS` in `src/data/domain/certifications.ts`; no create or edit screen |
| Certification catalogue | Implemented | `catalogue.tsx`; 6 certifications |
| Certification creation | Partial | Only as a side effect of a research request (`NewResearchPage`) |
| Categories | Fixed type | `CertificationCategory`; not linked to platform taxonomy |
| Examination templates | Implemented as Blueprints | `CertificationBlueprint`: PMP and CCNA only |
| Template versions | Implemented | `BlueprintVersion`, `createVersion()`, `compareVersions()` |
| Domains and weights | Implemented, field by field | `DomainsTab`, `correctField()`. **No screen to add or remove a domain was found**, so an empty draft cannot be completed by hand |
| Verification | Implemented | Every field and cited source must be human-verified: `verifyBlockers()` |
| Publication | Implemented | `publish()` supersedes the previous version |
| AI research | **Simulated** | `SimulatedBlueprintResearchAdapter` replays JSON for PMP and CCNA; others return an empty draft |
| Live research service | **Placeholder** | `RemoteBlueprintResearchAdapter` always throws |

**Seed state**

| Item | State |
|---|---|
| Authorities | PMI, Cisco, AWS, Microsoft, CompTIA, PeopleCert. **Missing: ISACA, ISC2** |
| PMP 2026 | Needs Review; break-policy conflict unresolved |
| PMP 2021 | Superseded |
| CCNA v2.0 | AI Research Completed; the question count is unknown |
| CCNA v1.1 | Needs Review |
| AWS SAA-C03, AZ-900, Security+, ITIL 4 | No template |

A second, unrelated certification list exists for the marketplace (`Cert` in `src/types/marketplace.ts`; 17 records). Its `body` field is plain text. `blueprintCert()` in `bridge.ts` bridges the two when a Standard exam is published.

## 8. Reusable components

| Need | Reuse |
|---|---|
| Admin pages | `AdminHeader`, `KpiTile`, `Panel`, `EmptyState`, `ConfirmDialog`, `Alert`, `Badge` |
| Template review | `FieldTable`, `FieldRow`, `DomainsTab`, evidence, conflict and compare screens in `blueprint.tsx` |
| Template rules | `src/services/blueprints/{model,validation,workflow}.ts` |
| Research | `BlueprintResearchAdapter` interface, `useRunResearch()`, `DiscoveryHome`, `NewResearchPage` |
| Standard creation | All of `src/services/examCreation/` |
| Wizard | `EditorFrame`, `STEPS`, `useSet`, `validate`, `Check` |
| Questions | `QuestionTable`, `QuestionView`, `TypeTag`, `DiffTag`, `QBadge` |
| Delivery | `examRuntime.ts` and the unchanged engine |
| Persistence | `useKeep`, `keepRepository`, `readKeep` / `writeKeep` |
| Tests | `validateDemoData.ts`, `validateWorkflows.ts`, `validateRuntime.ts` |

## 9. Risks and existing defects

| ID | Risk or defect | Severity | Handling |
|---|---|---|---|
| R1 | Bulk replacement renames storage keys and loses saved work | High | Never replace globally; freeze identifiers |
| R2 | Renaming compared values breaks commission rules, user types or moderation | High | Keep values; map labels on display |
| R3 | Locking Standard steps affects Custom exams, which share them | High | Gate on `isStandard(c)`; add a Custom regression test first |
| R4 | Custom listings show 65 questions / 90 minutes whatever the exam contains. `examSize()` (`bridge.ts:94`) reads fields that `Config` does not have **(by reading)** | Medium | Fix in the Custom preservation milestone |
| R5 | Editing seed text fails `validate:data`, which requires equality with `src/data/legacy` | Medium | Change both together; MagicPath keeps the originals |
| R6 | Returning browsers keep old seed text | Medium | Change `SEED_VERSION`; tell testers to reset demo data |
| R7 | One Academy has up to three records (organization, marketplace, finance) under two ID schemes, `ORG-*` and `v-*`. `VENDOR_OF` (`bridge.ts:90`) maps only ORG-2001 and ORG-2003; the sync **skips every other organization's products and exams (by reading)** | Medium | Resolve through `OrgProfile.marketVendorId` |
| R8 | `itemsFromVendorQuestions` falls back to Northwind (ORG-2001) content | Medium | Remove the assumption with R7 |
| R9 | Existing Standard drafts may already deviate from official values when locking arrives | Medium | Show the difference and offer "Restore official structure"; never change silently |
| R10 | Seeded authority facts could be wrong or outdated | Medium | Add authorities without exam facts; require evidence |
| R11 | Standard validation bypass (§5.3) | High | First fix in the Standard milestone |

## Appendix A — Occurrences by file (live source, seed and root files)

Paths under `docs/`, `magicpath/` and `src/data/legacy/` are entirely class 4 and are totalled in §4.1. Within live code, a bare `'Vendor'` that is assigned rather than compared is counted as text; check it against the types in §4.5 before editing.

| File | 1 Text | 2 External | 3a Identifier | 3b Value | 4 Comment | 4 History | Total |
|---|---|---|---|---|---|---|---|
| `index.html` | 0 | 1 | 0 | 0 | 0 | 0 | 1 |
| `package.json` | 0 | 1 | 1 | 0 | 0 | 0 | 2 |
| `scripts/migrate-demo-data.mjs` | 0 | 0 | 10 | 0 | 0 | 0 | 10 |
| `scripts/migrate-magicpath.py` | 0 | 0 | 12 | 0 | 0 | 0 | 12 |
| `src/app/App.tsx` | 1 | 0 | 18 | 0 | 0 | 0 | 19 |
| `src/app/journeys.ts` | 13 | 0 | 19 | 0 | 0 | 0 | 32 |
| `src/app/reference/p01.tsx` | 2 | 0 | 4 | 0 | 0 | 0 | 6 |
| `src/app/reference/p02.tsx` | 0 | 0 | 1 | 0 | 1 | 0 | 2 |
| `src/app/reference/p07.tsx` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/app/reference/p08.tsx` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/app/router.ts` | 0 | 0 | 33 | 0 | 0 | 0 | 33 |
| `src/app/screens.tsx` | 1 | 1 | 1 | 0 | 0 | 0 | 3 |
| `src/app/unified/embed.tsx` | 0 | 0 | 0 | 0 | 2 | 0 | 2 |
| `src/components/ui/index.tsx` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/data/domain/adminOperations.ts` | 0 | 0 | 0 | 0 | 1 | 0 | 1 |
| `src/data/domain/authentication.ts` | 0 | 0 | 3 | 0 | 0 | 0 | 3 |
| `src/data/domain/candidate.ts` | 1 | 0 | 10 | 0 | 3 | 0 | 14 |
| `src/data/domain/corporate.ts` | 0 | 0 | 2 | 0 | 1 | 0 | 3 |
| `src/data/domain/marketplace.ts` | 0 | 0 | 6 | 0 | 0 | 0 | 6 |
| `src/data/domain/personas.ts` | 0 | 0 | 2 | 0 | 0 | 0 | 2 |
| `src/data/domain/platformFinance.ts` | 0 | 0 | 29 | 1 | 5 | 0 | 35 |
| `src/data/domain/vendorCommerce.ts` | 0 | 0 | 23 | 0 | 2 | 0 | 25 |
| `src/data/domain/vendorExaminations.ts` | 0 | 0 | 16 | 0 | 2 | 0 | 18 |
| `src/data/domain/vendorFinance.ts` | 1 | 0 | 22 | 1 | 5 | 0 | 29 |
| `src/data/domain/vendorIdentity.ts` | 0 | 0 | 16 | 0 | 3 | 0 | 19 |
| `src/data/domain/vendorQuestions.ts` | 0 | 0 | 23 | 0 | 2 | 0 | 25 |
| `src/data/seed/candidate/cert-goals.json` | 0 | 0 | 2 | 0 | 0 | 0 | 2 |
| `src/data/seed/candidate/entitlements.json` | 0 | 0 | 0 | 1 | 0 | 0 | 1 |
| `src/data/seed/candidate/faq.json` | 3 | 0 | 0 | 0 | 0 | 0 | 3 |
| `src/data/seed/candidate/orders.json` | 1 | 0 | 0 | 1 | 0 | 0 | 2 |
| `src/data/seed/certifications/blueprints.json` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/data/seed/certifications/providers.json` | 0 | 6 | 0 | 0 | 0 | 0 | 6 |
| `src/data/seed/index.ts` | 0 | 0 | 355 | 0 | 0 | 0 | 355 |
| `src/data/seed/marketplace/products.json` | 0 | 0 | 16 | 0 | 0 | 0 | 16 |
| `src/data/seed/platform/admin/activity.json` | 2 | 0 | 0 | 0 | 0 | 0 | 2 |
| `src/data/seed/platform/admin/org-growth.json` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/data/seed/platform/admin/org-notes.json` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/data/seed/platform/admin/orgs.json` | 0 | 0 | 0 | 9 | 0 | 0 | 9 |
| `src/data/seed/platform/admin/platform.json` | 0 | 0 | 4 | 0 | 0 | 0 | 4 |
| `src/data/seed/platform/admin/roles.json` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/data/seed/platform/admin/user-dist.json` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/data/seed/platform/admin/users.json` | 0 | 0 | 0 | 14 | 0 | 0 | 14 |
| `src/data/seed/platform/finance/adjustments.json` | 1 | 0 | 4 | 0 | 0 | 0 | 5 |
| `src/data/seed/platform/finance/audit.json` | 3 | 0 | 0 | 0 | 0 | 0 | 3 |
| `src/data/seed/platform/finance/payouts.json` | 2 | 0 | 113 | 0 | 0 | 0 | 115 |
| `src/data/seed/platform/finance/plans.json` | 4 | 0 | 0 | 3 | 0 | 0 | 7 |
| `src/data/seed/platform/finance/products6.json` | 0 | 0 | 16 | 0 | 0 | 0 | 16 |
| `src/data/seed/platform/finance/rules.json` | 2 | 0 | 2 | 2 | 0 | 0 | 6 |
| `src/data/seed/platform/finance/scope-rank.json` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/data/seed/platform/finance/txns.json` | 0 | 0 | 1496 | 0 | 0 | 0 | 1496 |
| `src/data/seed/platform/identity/invites.json` | 0 | 0 | 2 | 0 | 0 | 0 | 2 |
| `src/data/seed/platform/identity/memberships.json` | 0 | 0 | 4 | 0 | 0 | 0 | 4 |
| `src/data/seed/platform/identity/personas.json` | 3 | 0 | 1 | 0 | 0 | 0 | 4 |
| `src/data/seed/platform/operations/apps.json` | 23 | 0 | 1 | 0 | 0 | 0 | 24 |
| `src/data/seed/platform/operations/cases.json` | 6 | 0 | 0 | 3 | 0 | 0 | 9 |
| `src/data/seed/platform/operations/checklist.json` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/data/seed/platform/operations/extra-orgs.json` | 0 | 0 | 0 | 8 | 0 | 0 | 8 |
| `src/data/seed/platform/operations/extra-users.json` | 0 | 0 | 0 | 8 | 0 | 0 | 8 |
| `src/data/seed/platform/operations/mod-history.json` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/data/seed/platform/operations/report-cats.json` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/data/seed/platform/operations/reports.json` | 4 | 0 | 0 | 0 | 0 | 0 | 4 |
| `src/data/seed/platform/operations/tax.json` | 1 | 0 | 68 | 0 | 0 | 0 | 69 |
| `src/data/seed/platform/personas/people.json` | 0 | 0 | 13 | 0 | 0 | 0 | 13 |
| `src/data/seed/platform/personas/roles.json` | 7 | 0 | 7 | 0 | 0 | 0 | 14 |
| `src/data/seed/platform/personas/ws-icon.json` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/data/seed/platform/personas/ws-label.json` | 1 | 0 | 1 | 0 | 0 | 0 | 2 |
| `src/data/seed/vendor/commerce/covers.json` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/data/seed/vendor/commerce/disclosures.json` | 1 | 1 | 0 | 0 | 0 | 0 | 2 |
| `src/data/seed/vendor/commerce/eligibility.json` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/data/seed/vendor/commerce/sf-kinds.json` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/data/seed/vendor/organization/activity.json` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/data/seed/vendor/organization/orgs.json` | 0 | 0 | 3 | 0 | 0 | 0 | 3 |
| `src/data/seed/vendor/organization/perms.json` | 2 | 0 | 0 | 0 | 0 | 0 | 2 |
| `src/data/seed/vendor/organization/platform-only.json` | 2 | 0 | 0 | 0 | 0 | 0 | 2 |
| `src/data/validation/validateDemoData.ts` | 7 | 0 | 15 | 0 | 0 | 0 | 22 |
| `src/data/validation/validateRuntime.ts` | 7 | 0 | 5 | 0 | 3 | 0 | 15 |
| `src/data/validation/validateWorkflows.ts` | 9 | 0 | 20 | 0 | 3 | 0 | 32 |
| `src/features/admin/AdminWorkspace.tsx` | 14 | 0 | 8 | 0 | 0 | 0 | 22 |
| `src/features/admin/blueprints/blueprint.tsx` | 8 | 0 | 0 | 0 | 0 | 0 | 8 |
| `src/features/admin/blueprints/catalogue.tsx` | 5 | 1 | 2 | 0 | 0 | 0 | 8 |
| `src/features/admin/blueprints/discovery.tsx` | 2 | 0 | 0 | 0 | 0 | 0 | 2 |
| `src/features/admin/core/dashboard.tsx` | 11 | 0 | 6 | 2 | 0 | 0 | 19 |
| `src/features/admin/core/kit.tsx` | 4 | 0 | 2 | 1 | 0 | 0 | 7 |
| `src/features/admin/core/orgs.tsx` | 19 | 0 | 12 | 12 | 1 | 0 | 44 |
| `src/features/admin/core/users.tsx` | 1 | 0 | 0 | 5 | 0 | 0 | 6 |
| `src/features/admin/finance/commission.tsx` | 21 | 0 | 52 | 7 | 1 | 0 | 81 |
| `src/features/admin/finance/finance.tsx` | 35 | 0 | 55 | 0 | 0 | 0 | 90 |
| `src/features/admin/finance/kit.tsx` | 0 | 1 | 5 | 0 | 0 | 0 | 6 |
| `src/features/admin/finance/payouts.tsx` | 43 | 0 | 53 | 0 | 3 | 0 | 99 |
| `src/features/admin/finance/reports.tsx` | 17 | 0 | 34 | 0 | 1 | 0 | 52 |
| `src/features/admin/finance/settings.tsx` | 14 | 2 | 0 | 0 | 0 | 0 | 16 |
| `src/features/admin/operations/moderation.tsx` | 26 | 0 | 10 | 4 | 2 | 0 | 42 |
| `src/features/admin/operations/taxonomy.tsx` | 16 | 0 | 7 | 0 | 0 | 0 | 23 |
| `src/features/admin/operations/verify.tsx` | 43 | 0 | 1 | 0 | 3 | 0 | 47 |
| `src/features/authentication/account.tsx` | 12 | 0 | 18 | 2 | 0 | 0 | 32 |
| `src/features/authentication/entry.tsx` | 10 | 0 | 35 | 0 | 0 | 0 | 45 |
| `src/features/authentication/kit.tsx` | 3 | 0 | 12 | 0 | 0 | 0 | 15 |
| `src/features/authentication/vendor.tsx` | 26 | 0 | 33 | 0 | 4 | 0 | 63 |
| `src/features/candidate/CandidateWorkspace.tsx` | 2 | 0 | 4 | 0 | 0 | 0 | 6 |
| `src/features/candidate/portal/account.tsx` | 24 | 0 | 12 | 0 | 1 | 0 | 37 |
| `src/features/candidate/portal/billing.tsx` | 7 | 1 | 7 | 2 | 0 | 0 | 17 |
| `src/features/candidate/portal/exams.tsx` | 3 | 0 | 7 | 0 | 0 | 0 | 10 |
| `src/features/candidate/portal/home.tsx` | 11 | 0 | 19 | 0 | 1 | 0 | 31 |
| `src/features/candidate/portal/kit.tsx` | 3 | 0 | 11 | 0 | 1 | 0 | 15 |
| `src/features/candidate/portal/learning.tsx` | 3 | 0 | 0 | 0 | 0 | 0 | 3 |
| `src/features/candidate/portal/results.tsx` | 8 | 0 | 9 | 0 | 0 | 0 | 17 |
| `src/features/corporate/CorporateWorkspace.tsx` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/features/corporate/portal/assign.tsx` | 4 | 0 | 15 | 0 | 0 | 0 | 19 |
| `src/features/corporate/portal/commerce.tsx` | 17 | 1 | 29 | 0 | 1 | 0 | 48 |
| `src/features/corporate/portal/home.tsx` | 3 | 0 | 3 | 0 | 0 | 0 | 6 |
| `src/features/corporate/portal/insight.tsx` | 4 | 0 | 21 | 0 | 0 | 0 | 25 |
| `src/features/corporate/portal/people.tsx` | 4 | 0 | 0 | 0 | 0 | 0 | 4 |
| `src/features/examination/finish.tsx` | 2 | 0 | 3 | 0 | 0 | 0 | 5 |
| `src/features/examination/mock.tsx` | 5 | 0 | 5 | 0 | 3 | 0 | 13 |
| `src/features/examination/room.tsx` | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| `src/features/examination/start.tsx` | 3 | 0 | 5 | 0 | 0 | 0 | 8 |
| `src/features/marketplace/PublicWorkspace.tsx` | 12 | 0 | 52 | 0 | 0 | 0 | 64 |
| `src/features/marketplace/market/components.tsx` | 14 | 1 | 47 | 0 | 3 | 0 | 65 |
| `src/features/marketplace/market/pages.tsx` | 14 | 0 | 44 | 0 | 6 | 0 | 64 |
| `src/features/vendor/VendorWorkspace.tsx` | 1 | 0 | 49 | 0 | 3 | 0 | 53 |
| `src/features/vendor/commerce/domains.tsx` | 0 | 0 | 5 | 0 | 0 | 0 | 5 |
| `src/features/vendor/commerce/kit.tsx` | 1 | 0 | 16 | 0 | 0 | 0 | 17 |
| `src/features/vendor/commerce/listings.tsx` | 7 | 0 | 9 | 0 | 0 | 0 | 16 |
| `src/features/vendor/commerce/pricing.tsx` | 3 | 0 | 6 | 0 | 0 | 0 | 9 |
| `src/features/vendor/commerce/products.tsx` | 1 | 0 | 12 | 0 | 0 | 0 | 13 |
| `src/features/vendor/commerce/storefront.tsx` | 7 | 0 | 6 | 0 | 1 | 0 | 14 |
| `src/features/vendor/commerce/whitelabel.tsx` | 2 | 0 | 6 | 0 | 0 | 0 | 8 |
| `src/features/vendor/examinations/availability.tsx` | 0 | 0 | 7 | 0 | 0 | 0 | 7 |
| `src/features/vendor/examinations/certMeta.tsx` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/features/vendor/examinations/domains.tsx` | 1 | 0 | 5 | 0 | 1 | 0 | 7 |
| `src/features/vendor/examinations/evaluation.tsx` | 0 | 0 | 5 | 0 | 0 | 0 | 5 |
| `src/features/vendor/examinations/home.tsx` | 0 | 0 | 6 | 0 | 0 | 0 | 6 |
| `src/features/vendor/examinations/kit.tsx` | 0 | 0 | 5 | 0 | 0 | 0 | 5 |
| `src/features/vendor/examinations/review.tsx` | 1 | 0 | 6 | 0 | 0 | 0 | 7 |
| `src/features/vendor/examinations/standard.tsx` | 2 | 0 | 5 | 0 | 2 | 0 | 9 |
| `src/features/vendor/examinations/wizard.tsx` | 0 | 0 | 8 | 0 | 1 | 0 | 9 |
| `src/features/vendor/finance/analytics.tsx` | 0 | 0 | 6 | 0 | 0 | 0 | 6 |
| `src/features/vendor/finance/earnings.tsx` | 14 | 0 | 6 | 0 | 1 | 0 | 21 |
| `src/features/vendor/finance/finance.tsx` | 7 | 0 | 5 | 0 | 0 | 0 | 12 |
| `src/features/vendor/finance/kit.tsx` | 2 | 0 | 5 | 0 | 0 | 0 | 7 |
| `src/features/vendor/finance/payouts.tsx` | 2 | 0 | 6 | 0 | 1 | 0 | 9 |
| `src/features/vendor/finance/reports.tsx` | 0 | 0 | 6 | 0 | 0 | 0 | 6 |
| `src/features/vendor/organization/dashboard.tsx` | 0 | 0 | 3 | 0 | 1 | 0 | 4 |
| `src/features/vendor/organization/kit.tsx` | 5 | 0 | 9 | 0 | 5 | 0 | 19 |
| `src/features/vendor/organization/org.tsx` | 2 | 0 | 11 | 0 | 1 | 0 | 14 |
| `src/features/vendor/organization/roles.tsx` | 0 | 0 | 3 | 0 | 1 | 0 | 4 |
| `src/features/vendor/organization/settings.tsx` | 0 | 0 | 3 | 0 | 0 | 0 | 3 |
| `src/features/vendor/organization/team.tsx` | 2 | 0 | 3 | 0 | 0 | 0 | 5 |
| `src/features/vendor/questions/analytics.tsx` | 0 | 0 | 3 | 0 | 0 | 0 | 3 |
| `src/features/vendor/questions/editor.tsx` | 0 | 0 | 6 | 0 | 0 | 0 | 6 |
| `src/features/vendor/questions/home.tsx` | 0 | 0 | 5 | 0 | 0 | 0 | 5 |
| `src/features/vendor/questions/io.tsx` | 0 | 0 | 4 | 0 | 0 | 0 | 4 |
| `src/features/vendor/questions/kit.tsx` | 0 | 0 | 2 | 0 | 0 | 0 | 2 |
| `src/features/vendor/questions/questions.tsx` | 0 | 0 | 5 | 0 | 0 | 0 | 5 |
| `src/features/vendor/questions/review.tsx` | 0 | 0 | 4 | 0 | 0 | 0 | 4 |
| `src/layouts/AppShell.tsx` | 7 | 0 | 5 | 0 | 0 | 0 | 12 |
| `src/services/blueprints/researchAdapter.ts` | 0 | 0 | 0 | 0 | 1 | 0 | 1 |
| `src/services/blueprints/validation.ts` | 0 | 0 | 1 | 0 | 2 | 0 | 3 |
| `src/services/bridge.ts` | 4 | 0 | 23 | 0 | 10 | 0 | 37 |
| `src/services/dataRecovery.ts` | 0 | 0 | 2 | 0 | 2 | 0 | 4 |
| `src/services/demoStore.ts` | 0 | 0 | 0 | 0 | 1 | 0 | 1 |
| `src/services/examAccess.ts` | 0 | 0 | 0 | 0 | 1 | 0 | 1 |
| `src/services/examCreation/catalogue.ts` | 1 | 0 | 0 | 0 | 3 | 0 | 4 |
| `src/services/examCreation/createExamFromBlueprint.ts` | 0 | 0 | 2 | 0 | 11 | 0 | 13 |
| `src/services/examCreation/domainAttachment.ts` | 0 | 0 | 3 | 0 | 6 | 0 | 9 |
| `src/services/examCreation/questionEligibility.ts` | 0 | 0 | 2 | 0 | 1 | 0 | 3 |
| `src/services/examRuntime.ts` | 2 | 0 | 5 | 0 | 1 | 0 | 8 |
| `src/services/workflows/corporate.ts` | 0 | 0 | 0 | 0 | 1 | 0 | 1 |
| `src/services/workflows/events.ts` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/services/workflows/examProfiles.ts` | 2 | 0 | 5 | 0 | 4 | 0 | 11 |
| `src/services/workflows/index.ts` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/services/workflows/reviews.ts` | 13 | 0 | 10 | 0 | 14 | 0 | 37 |
| `src/services/workflows/transactions.ts` | 0 | 0 | 7 | 0 | 2 | 0 | 9 |
| `src/styles/index.css` | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| `src/types/admin.ts` | 0 | 0 | 5 | 2 | 0 | 0 | 7 |
| `src/types/adminOperations.ts` | 0 | 0 | 2 | 2 | 1 | 0 | 5 |
| `src/types/authentication.ts` | 0 | 0 | 8 | 0 | 1 | 0 | 9 |
| `src/types/candidate.ts` | 0 | 0 | 2 | 1 | 1 | 0 | 4 |
| `src/types/certifications.ts` | 0 | 1 | 0 | 0 | 2 | 0 | 3 |
| `src/types/corporate.ts` | 0 | 0 | 0 | 0 | 1 | 0 | 1 |
| `src/types/examProfiles.ts` | 0 | 0 | 2 | 0 | 0 | 0 | 2 |
| `src/types/marketplace.ts` | 0 | 0 | 4 | 0 | 4 | 0 | 8 |
| `src/types/personas.ts` | 0 | 0 | 2 | 0 | 1 | 0 | 3 |
| `src/types/platformFinance.ts` | 0 | 0 | 9 | 2 | 3 | 0 | 14 |
| `src/types/vendorCommerce.ts` | 0 | 0 | 0 | 0 | 22 | 0 | 22 |
| `src/types/vendorExaminations.ts` | 0 | 0 | 2 | 0 | 19 | 0 | 21 |
| `src/types/vendorFinance.ts` | 0 | 0 | 0 | 0 | 9 | 0 | 9 |
| `src/types/vendorIdentity.ts` | 0 | 0 | 1 | 0 | 15 | 0 | 16 |
| `src/types/vendorQuestions.ts` | 0 | 0 | 0 | 0 | 21 | 0 | 21 |
