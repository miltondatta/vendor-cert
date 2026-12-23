# Standard Certification Examination — Runtime Compatibility Report

Blueprint initiative · **Milestone 4** · 2026-12-23 · status: complete, approved by the user (2026-12-23), uncommitted.

This report says which parts of a Standard (blueprint-based) or Custom examination the **existing Candidate
Examination Engine** really runs, which parts are adapted, and which are not supported. Nothing listed as "not
supported" is presented to candidates as if it worked.

## 1. Scope and rules kept

- The candidate engine (`src/features/examination/engine.tsx`, `room.tsx`, `questions.tsx`) is **not replaced or
  changed** (empty diff). Question Management (banks, authoring, review, approval, versioning) is **not changed**
  (empty diff). Seed JSON is not modified at runtime.
- The vendor owns every question. The blueprint supplies identity, domains, weights and official parameters only.
- A mock score is never shown as an official certification result. The official passing score is shown only when
  the provider publishes it. Otherwise candidates see "Not published by the provider".

## 2. Architecture

```
Vendor Config (published version, pinned question versions)
        │  src/services/examRuntime.ts   ← new adapter (pure functions)
        ├─ runtimeIssues(cfg)            → unsupported / adapted rules + mock alternative
        ├─ buildRuntimeExam(cfg, qs, org, seed)
        │     items (engine Item[]), sections {name, weight, count, domainId}, duration, pass mark,
        │     policy (navigation, review, marking), scoring, sources {qid, v, section}
        └─ mockIdentity(exam, v)         → blueprint, vendor exam, vendor pass mark, official pass (if known)
        │
        ├─ bridge.syncPublishedExams     → marketplace Product p-exam-<id> (sizes, sections + counts, examId)
        ├─ bridge.syncVendorListings     → listings whose first exam is a blueprint exam use the same runtime sizes
        └─ examProfiles.ensureProfile    → engine Profile ex-<entitlement> built from the entitlement's exam version
                                            (seeded by the entitlement id, so a refresh rebuilds it identically)
Candidate engine (unchanged): newSession → room (timer, navigation, sections) → toAttempt → scoreOf
```

Supporting changes:
- `Product.sections[].count?` (optional). `sectionCounts()` uses the explicit counts when they add up to the
  product's question count. Otherwise it keeps the old proportional split, so existing products are unchanged.
- Blueprint mocks are listed under their own certification (provider, name, code from the blueprint snapshot).
  The entry is added to the in-memory catalogue only, never to seed files.
- Vendor validation adds the step *Candidate engine compatibility*. The validation page shows a *Runs as configured*
  / *Not supported or adapted* panel, with the mock alternative for each rule.
- Candidate screens show the mock identity panel on the exam start page, the submitted page and the result
  details: certification blueprint, vendor-created mock exam, vendor pass threshold (plus the official one if known),
  candidate mock performance, and domain-level performance. Results carry a "Mock result" badge.

## 3. Verification by runtime aspect

| Aspect | Status | How it works / evidence |
|---|---|---|
| Duration | Supported | `rules.duration` becomes the product and profile duration. The timer counts down and auto-submits. Tests 2–5; browser (30 min). |
| Question count | Supported | Count of delivered items: attached manual questions plus per-domain pool draws. Tests 2–5, 7; browser (9). |
| Sections | Supported | Custom: the vendor's sections. Standard: one engine section per included blueprint domain. Tests 3–5; browser (2.0 / 4.0). |
| Domain organization | Supported | Each section carries its `domainId`; manual items go to their mapped domain. Test 6. |
| Timer | Supported (always on) | Countdown, persisted across refresh. Untimed exams are **not supported** (see §4). |
| Navigation | Supported | free / linear (sequential) / section, plus previous/next, mark for review, change answers. Tests 3, 5; browser (sequential). |
| Randomization | Supported | Question order (`randQ`), option order, and seeded pool draws that keep the difficulty split. Test 7. |
| Break handling | **Not supported** for vendor exams | The engine has only one engine-defined break between sections, used by built-in profiles. Vendor and official break policies are not run (see §4). |
| Submission | Supported | Engine submission with an unanswered warning; the attempt is recorded with credit per section. Test 9; browser. |
| Evaluation | Supported for percent, pass/fail, weighted, domain | Section/domain percentage × weight, partial credit for multiple-select, manual review for short/essay. Tests 2, 8. |
| Result generation | Supported | Result details with the mock identity panel, vendor pass mark text, and domain results by blueprint domain. Test 10; browser. |
| Refresh / persistence | Supported | Session saved under `ex`. The profile is rebuilt deterministically from the entitlement seed. Test 11; browser. |
| Blueprint immutability | Supported | The published exam keeps its blueprint version and snapshot; a new blueprint version does not change it. Test 12. |

## 4. Not supported or adapted (shown to vendors, with the mock alternative)

| Rule | Level | What happens | Supported alternative |
|---|---|---|---|
| Untimed examination | Unsupported | The engine always runs a countdown. | The configured duration is enforced; use a long duration for relaxed practice. |
| Negative marking | Unsupported | Wrong answers score zero. | Turn negative marking off so candidates aren't told otherwise. |
| Scaled, rubric, readiness, hybrid evaluation | Unsupported | The engine reports a weighted percentage and a pass mark only. | Use percentage, pass/fail, weighted or domain-based evaluation. |
| Per-domain / per-section pass thresholds | Unsupported | Only the overall pass mark decides the result. | Domain results still show Strong / Moderate / Needs improvement bands. |
| Official break policy (e.g. PMP "two 10-minute breaks") | Unsupported | No configurable breaks; the timer runs continuously. | Short practice or domain-based practice for shorter sittings. |
| Official question formats without an engine equivalent (performance-based, drag-and-drop, hotspot, simulation…) | Unsupported | Not delivered. | Single choice, multiple select, matching, ordering, fill-in-the-blank, scenario. |
| Different marks per question | Adapted | Every question weighs the same inside its section or domain. | Use section or domain weights. |
| New random draw on every attempt | Adapted | Drawn once per candidate access: a retake shows the same questions in the same order. | Choose "per candidate" or "fixed form". |
| Section navigation with several domains in one section | Adapted | Each domain is its own engine section, so locking applies per domain. | Free navigation for a single-section mock. |
| Official navigation rules | Adapted | The mock uses the vendor's navigation setting. | — |
| Unscored (pretest) questions | Adapted | Every mock question is scored. | None needed. |
| Passing score | Adapted | Candidates see the vendor's pass mark, labelled as vendor-defined. | — |

Unsupported issues are shown for every exam. For Standard exams, adapted ones are shown too, as validation
warnings and on the validation page. They don't block publication, because the mock still runs correctly. They make
sure the vendor knows what candidates will actually get.

## 5. Known limitations (not fixed in M4)

1. **Marketplace product follows the latest published version.** *(Fixed in Academy Milestone 8: results use the version of the entitlement.)* The candidate's delivered questions come from the
   entitlement's own exam version. But the product's section weights, used by `scoreOf` for the overall percentage,
   come from the latest published version. If a vendor publishes a new version with different section weights, older
   attempts would be re-weighted on display. Fixing this needs version-aware products (Milestone 10, marketplace
   products).
2. Break handling, untimed exams, negative marking, per-question marks, domain thresholds, and scaled, rubric or
   readiness evaluation need changes to the candidate engine, which M4 forbids.
3. Random draws are per entitlement, not per attempt (see §4).
4. Display quirks found while testing and left as they are: an M2 domain-practice exam keeps the "Full-length mock"
   short description from creation, because `applyMockSettings` doesn't rewrite `basic.short` / `desc`.
   (Fixed in M4: an attempt shorter than one minute showed "Untimed" as its time taken; it now reads "Under 1 min".)
5. The full-length PMP mock (180 questions) can't be published from the demo data: the vendor has 22 eligible
   questions. Validation blocks it with 3 count errors, which is the intended behaviour.
