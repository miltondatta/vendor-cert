# Milestone 1 — Implementation Plan

**Initiative:** Academy Terminology and Examination Template Enhancement
**Date:** 2026-12-23 · **Status:** proposed; nothing here is implemented.
**Evidence:** [MILESTONE_1_CODEBASE_AUDIT.md](MILESTONE_1_CODEBASE_AUDIT.md) (risk numbers R1–R11 refer to it)

## 1. Approach

**Rename what users see, extend what exists, and keep internal names stable.** The current entities already match the target model. The plan adds one new data concept, a list of locked fields on Standard exams, and one new admin screen, Certification Authorities.

Constraints for every milestone: frontend only; JSON and browser storage; no real AI, API or new dependency; existing design system unchanged.

## 2. Target architecture

### 2.1 Entity map

| Target entity | Existing type | Change |
|---|---|---|
| Certification Authority | `CertificationProvider` (`src/types/certifications.ts`) | Rename in UI; make editable; add ISACA and ISC2 |
| Certification | `Certification` | None |
| Examination Template | `CertificationBlueprint` | Rename in UI |
| Template Version | `BlueprintVersion` | Rename in UI |
| Academy | `OrgProfile`, `ORG-*` (`src/types/vendorIdentity.ts`) | Rename in UI |
| Academy Question Bank | `Bank` (`src/types/vendorQuestions.ts`) | None; `orgId` is the owner |
| Academy Question | `Question` | None; `orgId` is the owner |
| Academy Mock Examination | `Exam` with `Config.certification` (`src/types/vendorExaminations.ts`) | Add locked-field policy |
| Candidate | Candidate personas, `Entitlement`, `Attempt` | None |

### 2.2 Relationships

```
Certification Authority 1 ── * Certification 1 ── 0..1 Examination Template 1 ── * Template Version
      (providerId)                  (blueprintId)                (versions[])            │
                                                                                          │ one Published at a time,
                                                                                          │ copied as a snapshot
Academy 1 ── * Question Bank 1 ── * Question 1 ── * Question Version                      ▼
   │  (orgId)          (bankId)            (versions[])  └── pinned by ──► Academy Mock Examination ──► Candidate
   └───────────────────────── orgId ─────────────────────────────────────►  (Config per version)     (entitlement,
                                                                                                       attempt)
```

### 2.3 Ownership rules

| Data | Owner | Academy may |
|---|---|---|
| Authorities, certifications, templates, versions | Platform Admin | View published versions |
| Banks, questions, answers | Academy | Create and manage its own only |
| Mock exam policy: price, access, attempts, schedule, feedback | Academy | Edit freely |
| Official structure inside a Standard exam | Template Version | View only |

Templates never contain questions. `findQuestionContent()` already enforces this and stays in force.

## 3. Milestones and dependencies

| # | Milestone | Depends on | Main risk |
|---|---|---|---|
| **2** | **Academy terminology migration** | 1 | Breaking values used in logic (R2) |
| 3 | Certification Authorities and template naming | 2 | Unverified facts in seed (R10) |
| 4 | Custom path protection and fixes | 2 | Shared code with Standard (R3) |
| 5 | Standard path: locked official structure | 3, 4 | Existing drafts that deviate (R9) |
| 6 | Question Management: ownership labels, usage, reusable domain mapping | 5 | Mapping conflicts |
| 7 | AI research experience | 3 | Looking like real AI |
| 8 | Full regression and documentation | 2–7 | — |

Milestone 4 comes before 5 so that Custom exams have regression tests before the shared wizard changes. Milestones 4 and 7 can move independently once their dependencies are met.

**Gate for each milestone:** `npm run build`, `npm run validate:data`, `npm run validate:workflows`, and a browser check of the changed screens.

## 4. Milestone 2: terminology migration strategy

### 4.1 Rules

1. **No global find and replace.** Work file by file from audit Appendix A.
2. Change class 1 text only. Class 2 stays.
3. Do not rename identifiers, folders, storage keys, dataset keys or IDs.
4. Keep class 3b values such as `'Vendor'` in data and comparisons. Translate them when displayed.
5. Check grammar: "a vendor" becomes "an Academy".

### 4.2 Wording

| Current | New |
|---|---|
| Vendor / Vendors | Academy / Academies |
| Vendor Owner, Vendor Admin | Academy Owner, Academy Admin |
| Vendor Workspace, Vendor Portal | Academy Workspace |
| Vendor Verification, Vendor application | Academy Verification, Academy application |
| Vendor Profile | Academy Profile |
| Vendor Payouts, vendor earnings | Academy Payouts, Academy earnings |
| Vendor access code | Academy access code |
| Vendor pass mark | Academy pass mark |
| Become a Vendor | Register your Academy |
| Technology vendor; vendor certification | **Unchanged** |

### 4.3 Steps

| Step | Files | Work |
|---|---|---|
| 2.1 Label helper | New `src/utils/terminology.ts` | Maps stored values to labels, e.g. `'Vendor Member'` → "Academy Member". Unknown values pass through |
| 2.2 Shell and menus | `src/app/screens.tsx`, `src/app/journeys.ts`, `src/app/unified/embed.tsx`, `src/layouts/AppShell.tsx` | Workspace names. Update the `unifyMenu()` pattern in the same change |
| 2.3 Admin | `src/features/admin/operations/*`, `core/*`, `finance/*`, `blueprints/*`, `AdminWorkspace.tsx` | Text; use the helper for types, scopes and plan audiences |
| 2.4 Academy workspace | `src/features/vendor/**` | Text only |
| 2.5 Public and sign-in | `src/features/authentication/*`, `src/features/marketplace/**` | Text, including Bengali, Arabic, French and Spanish strings |
| 2.6 Candidate, corporate, engine | `src/features/{candidate,corporate}/portal/*`, `src/features/examination/{mock,start}.tsx` | Text |
| 2.7 Service messages | `src/services/bridge.ts`, `src/services/workflows/reviews.ts`, `src/services/examCreation/*` | Notices and error text |
| 2.8 Seed text | `src/data/seed/**` (78 occurrences) | Same edit in `src/data/legacy/*` (R5); new `SEED_VERSION` (R6) |
| 2.9 Guard | `src/data/validation/validateDemoData.ts` | New check: no "vendor" in seed display text outside an allow-list |

`src/data/legacy` then stops being an untouched original. The originals remain in `magicpath/` and in git history.

### 4.4 URLs

Keep `/vendor/*`, `/admin/vendors/*` and `/marketplace/vendors/*` in Milestone 2. If Academy URLs are wanted, add them later in `src/app/router.ts` as the primary form while still accepting the old ones. This is decision 2 in §10.

### 4.5 Done when

- No class 1 text remains in the five workspaces.
- Commission rules, user types, moderation filters and the workspace menu behave as before.
- A browser with data saved before the change still opens its exams, questions and products.

## 5. Milestone 3: authorities and templates

| File | Change |
|---|---|
| `src/data/seed/certifications/providers.json` | Add ISACA and ISC2: name, type and official website only. No exam facts |
| `src/features/admin/blueprints/BlueprintModule.tsx` | Add authority state with `useKeep('bp:providers', …)`; expose it in `BpCtxT` |
| New `src/features/admin/blueprints/authorities.tsx` | List, details, create, edit, deactivate |
| `src/features/admin/blueprints/catalogue.tsx` | Read authorities from state; add certification create and edit |
| `src/features/admin/blueprints/{blueprint,discovery}.tsx` | Read authorities from state; show "Examination Template" and "Template Version" |
| `src/services/examCreation/catalogue.ts` | Add `providers` to `BP_STORE`, so the Academy side sees admin edits |
| `src/features/admin/AdminWorkspace.tsx`, `src/app/router.ts` | "Certification Authorities" navigation entry and route |
| `src/features/vendor/examinations/home.tsx` | Rename the starters page to "Custom exam starters" |

Authorities with certifications can be deactivated but not deleted. Also add **domain add and remove** in `DomainsTab`, with a matching function in `workflow.ts`; without it, a template cannot be completed from an empty draft.

## 6. Milestone 4: Custom path preservation

Path B keeps its present behaviour. All new restrictions apply only when `isStandard(c)` is true.

| Work | File |
|---|---|
| Regression test first: create → fill → validate → approve → publish → sit → result, for a fixed and a randomized Custom exam | `src/data/validation/validateRuntime.ts` |
| Assert that an exam without `certification` metadata has no locked fields | `src/data/validation/validateWorkflows.ts` |
| R4: read real question count and duration in `examSize()` | `src/services/bridge.ts` |
| R7: find the marketplace record through `marketVendorId`, and handle Academies that have none | `src/services/bridge.ts` |
| R8: remove the Northwind fallback, or limit it to Northwind products | `src/services/workflows/examProfiles.ts` |
| Derive exam and question ID prefixes from the organization, keeping existing IDs | `examinations/home.tsx`, `questions/questions.tsx` |

Reproduce R4 and R7 in the browser before fixing them; both were found by reading.

## 7. Milestone 5: Standard path

### 7.1 Flow

| Step | Existing screen | Change |
|---|---|---|
| Certification Authority | `StandardCatalogue` | Add as the first choice |
| Certification | `StandardCatalogue` | Filter by authority |
| Examination Template | `BlueprintPreviewPage` | Wording; show source and verification date |
| Academy Mock Examination | `createExamFromBlueprint()` | Record the locked-field policy |
| Question selection | `SelectStep`, `PoolStep`, `RandomStep` | None |
| Domain mapping | `DomainsStep` | Counts become read-only |
| Validation | `validate()`, `ValidateStep` | Official deviations block submission |
| Publish | `ExamReviewWorkspace`, `PublishPage` | Show the template version and conformance |

### 7.2 What is locked

| Setting | Full-length mock | Short practice / domain-based |
|---|---|---|
| Domains and official weights | Locked | Locked; domain-based may include fewer domains |
| Sections and exam type | Locked | Set by the chosen format |
| Duration, question count | Locked where official | Academy chooses in Mock settings, then calculated |
| Questions per domain | Calculated from weights | Calculated from weights |
| Navigation | Locked where the engine supports the official rule | Academy |
| Pass mark | Academy, labelled as unofficial unless published | Academy |
| Access, attempts, schedule, feedback, price | Academy | Academy |

Where the authority does not publish a value, the Academy sets it and the screen says so. CCNA's question count is one example.

### 7.3 Files

| File | Change |
|---|---|
| New `src/services/examCreation/standardPolicy.ts` | `lockedFields(c)`, `conformanceErrors(c)`, `restoreOfficial(c)`; pure functions |
| `src/features/vendor/examinations/kit.tsx` | **Fix R11 first:** run domain checks for every Standard exam. Report conformance as errors |
| `src/features/vendor/examinations/wizard.tsx` | `BasicStep`, `StructureStep`, `RulesStep`: read-only official fields with a reason |
| `src/features/vendor/examinations/evaluation.tsx` | Lock method and domain weights |
| `src/features/vendor/examinations/domains.tsx` | Remove count override for Standard |
| `src/services/examCreation/domainAttachment.ts` | `setOverride()` rejects Standard exams |
| `src/data/validation/validateWorkflows.ts` | Tests for each lock, the bypass, and restore |

Locks are enforced in validation as well as on screen, so older drafts and direct state changes are caught. **Existing drafts that deviate are never changed silently:** they show the differences and a "Restore official structure" action. Published versions are not affected.

## 8. Milestone 6: Question Management

| Work | File |
|---|---|
| Show the owning Academy on banks and questions | `src/features/vendor/questions/{home,questions}.tsx` |
| Calculate usage from saved exams instead of the seed-only field | New selector in `src/services/`; used by `questions/{kit,home,questions,analytics}.tsx` |
| Optional reusable domain mapping, so it is not repeated for each exam | Academy-level map in a new `ven:` key, read by `questionDomain()` after the exam's own mapping |
| Status and version filters in question selection | `SelectStep` in `wizard.tsx` |

The mapping is stored beside questions, not inside them. Existing questions, versions and exams stay valid without conversion.

## 9. Milestone 7: AI research experience

The current module covers most of the request. This milestone improves clarity and fills gaps.

| Requirement | Today | Change |
|---|---|---|
| Select authority and certification | Provider and certification pickers | Use authority state; suggest its certifications |
| Research and extraction | Ten simulated steps | Keep; label "Simulated" on each result |
| Structure, domains, weights, duration, formats, rules | Extracted into typed fields | Add an extraction summary |
| Sources and verification status | Per field and per statement | Keep |
| Missing or conflicting information | States and conflict resolution | Add one "Needs attention" list |
| Draft for human review | Creates a version | Keep |
| Authorized approval and publication | Any admin can do both | Add a template-approver persona; the approver cannot be the person who requested the research |

Files: `src/features/admin/blueprints/{discovery,blueprint}.tsx`, `src/services/blueprints/{researchAdapter,workflow}.ts`, `src/data/seed/certifications/blueprint-discovery-jobs.json`, `src/data/seed/platform/personas/roles.json`.

**Certifications without prepared data must keep returning an empty draft.** Any new prepared result needs a cited official source. `RemoteBlueprintResearchAdapter` stays unused.

## 10. Decisions needed

| # | Decision | Recommendation | Needed before |
|---|---|---|---|
| 1 | Keep the product name "Vendor Certification Simulator"? | Keep: it refers to certifications issued by technology vendors | M2 |
| 2 | Change `/vendor` URLs to `/academy`? | Not in M2; add later with old links still working | M2 |
| 3 | Use "Academy" for professional associations and solo trainers too? | Yes, one term; the organization type stays visible | M2 |
| 4 | Replace "Blueprint" with "Examination Template" everywhere users see it? | Yes, in M3. "Blueprint" may still describe the authority's source document | M3 |
| 5 | Should a full-length mock fail validation when the Academy has too few questions? | Yes, as today; offer the short practice format instead | M5 |

## 11. Documentation to update

| Milestone | Documents |
|---|---|
| Every milestone | `docs/DEVELOPMENT_PROGRESS.md` |
| M2 | `README.md`, `docs/BUSINESS_WORKFLOWS.md`, `docs/DATA_ARCHITECTURE.md` |
| M3 | `docs/CERTIFICATION_BLUEPRINT_ARCHITECTURE.md` |
| M5 | `docs/EXAM_CREATION_INTEGRATION.md`, `docs/BLUEPRINT_QUESTION_ATTACHMENT.md` |
| M7 | `docs/AI_BLUEPRINT_DISCOVERY_DESIGN.md`, `docs/BLUEPRINT_VERIFICATION_POLICY.md` |

Migration reports and QA records from earlier work are historical and keep their original wording.
