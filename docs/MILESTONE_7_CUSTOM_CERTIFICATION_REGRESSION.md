# Academy initiative · Milestone 7: Custom Certification Verification and Regression Testing

Status: complete (2026-12-23), awaiting user review, uncommitted.

## 1. Method

- Reviewed every change to the examination code between `6d70797` (the last commit before Standard Certification, called
  "the original" below) and `fafa2bb` (Milestone 6).
- Built the original and ran it beside the current version, so "as before" is a comparison and not an opinion.
- Wrote each defect as a failing test first, fixed it, then reran everything.

Baseline before any change: type-check 0 errors, build OK, `validate:data` 40/40, `validate:workflows` 69/69. There were no
failing checks to separate from new ones. The project has no lint script.

## 2. How Custom Certification works

| Part | Where | Notes |
|---|---|---|
| Entry | `wizard.tsx` (`WizardIntro`) | Two options; Custom is preselected and opens the original wizard |
| Record | `Exam` → versions → `Config` | New ones have `certification.creationMode: 'custom'`. Records without `certification` count as Custom |
| Standard-only behaviour | `isStandard` / `isBlueprintExam` | Template steps, locks, mapping and template formats are behind these two checks |
| Question selection | `SelectStep`, `RandomStep` | Own banks, approved versions, one pool for the whole examination |
| Validation and lifecycle | `kit.tsx` (`validate`, `setStatus`) | Shared by both types |
| Delivery | `examRuntime.ts` → existing candidate engine | Shared by both types |

A Custom record never needs an authority, template, template version or snapshot. There is one engine and one lifecycle.

## 3. Results

| Area | Result | How it was checked |
|---|---|---|
| Entry point | Pass | Browser: both options shown, no authority asked for in Custom |
| Configuration, all steps | Pass | The same 909 actions in the original and the current version for section-based and randomized examinations; the saved settings were identical at all 38 comparison points. The only text difference is the engine compatibility warning on the validation page |
| Evaluation settings | Pass | Every method chosen and filled in, in both versions |
| Question selection, versions | Pass | Comparison, service tests, browser |
| Randomized pool | Fixed (defects 1, 2) | Service tests; browser: publish, edit every question, take the exam |
| Validation | Fixed (defects 4, 5) | Service tests, browser |
| Lifecycle | Fixed (defect 3) | Browser: draft → submit → the author can't review → another member approves → publish → locked → new version |
| Candidate examination, evaluation, result | Pass | Browser: get access, start, answer, submit, result; score checked against the answer key |
| Persistence | Pass | Refresh and change of person during the scenarios |
| Phone width | Pass | No sideways scrolling (Milestone 5 and 6 scenarios) |

### Existing data
- The 12 seeded examinations (14 versions) have no certification information. All load as Custom and are not rewritten.
- Browser data saved by the original build (13 examinations each, two sets) opened in the current version with identical
  examination records. Every editing step opened, and one edit was saved without changing any other setting.
- No migration was needed. No user data was deleted or reset.

### Standard Certification
All Milestone 5 and 6 browser scenarios were rerun and passed: template selection, eligibility, read-only standard, snapshot,
question attachment, mapping, pools, validation, draft persistence, new template versions. 105 screens across all workspaces
show the same text as before the fixes.

### Academy isolation
- A member of two Academies sees only the active Academy's examinations and questions.
- From the second Academy, Northwind's examinations (details, editor, review, publishing, versions), a question and a bank
  were refused by address. From Northwind, nine addresses of the other Academy's examination were refused.
- An Academy user can't open Platform Admin, where templates are managed.
- This is prototype isolation in the browser. Real protection needs a server.

## 4. Defects

| # | Defect | Root cause | Origin | Fix |
|---|---|---|---|---|
| 1 | A published Custom randomized examination changed when questions were later edited, added or archived, although the screen says the pool is fixed at publishing | The pool was worked out from current questions at every delivery | The promise is in the original; it was never implemented | The question versions are recorded at publishing (`publishedPool`, one optional field) and delivered from there |
| 2 | A pool that named another Academy's bank would have delivered its questions. The screens don't offer such banks | Delivery didn't check who owns the question | Earlier Standard Certification work (delivery adapter) | Delivery and recording use only the Academy's own questions |
| 3 | A published examination disappeared for candidates as soon as a new version was started, although the app says it stays live | The candidate list looked at the examination's status, not at its live version | Original | The live version is listed until it is replaced or the examination is archived |
| 4 | Knowledge-domain weights and section time limits were not applied for candidates, and the Academy wasn't told | Missing from the compatibility list | Engine limit; list from earlier Standard Certification work | Both are now named as warnings with an alternative |
| 5 | Every new Custom examination warned about pass thresholds nobody had set | The check ignored the evaluation method | Earlier Standard Certification work | Only the chosen method's thresholds count |
| 6 | Standard mock screens still said "blueprint" in some places and "template" in others | Texts left from before the rename | Earlier Standard Certification work | Wording changed in five places |

Regression tests cover 1–5. Defect 6 is text only.

## 5. Tests

- New: `src/data/validation/validateCustomCertification.ts`, 9 tests, part of `npm run validate:workflows`.
- Final: type-check 0 errors · build OK · `validate:data` 40/40 · `validate:workflows` 78/78.
- The browser scenarios are scripts outside the project, because the project has no browser test framework.

Manual repeat of the main scenario:
1. As the Academy Owner: Create Examination → Custom → Fixed. Fill in the basic information, add four questions, choose
   "Available to all eligible candidates", submit for review.
2. As the Academy Admin: open the review, tick the checklist, approve, publish.
3. As the Candidate: open the exam in Explore Exams, get free access, take it, submit, open Results.
4. As the Academy Owner: create a new version. As the Candidate: the exam is still in Explore Exams.

## 6. Known issues, not changed

- Randomized Custom examinations published before this milestone have no recorded pool and still follow current questions.
  Publishing a new version records it.
- Engine limits shown to the Academy as warnings: untimed exams, negative marking, scaled, rubric, readiness and hybrid
  evaluation, thresholds, domain weights, section time limits. Supporting them means changing the engine.
- Scheduling a new version replaces the live one immediately, not on the scheduled date (original behaviour).
- The publish dialog says no candidate can take the exam, but examinations open to all or by invitation do reach candidates
  (original text).
- Descriptions generated for Standard drafts still use "blueprint" for the authority's published document.

## 7. Files

- Created: `src/data/validation/validateCustomCertification.ts`, this document.
- Modified: `src/types/vendorExaminations.ts`, `src/services/examCreation/domainAttachment.ts`, `src/services/examRuntime.ts`,
  `src/services/bridge.ts`, `src/features/vendor/examinations/kit.tsx`, `src/features/vendor/examinations/availability.tsx`,
  `src/features/examination/mock.tsx`, `src/features/candidate/portal/results.tsx`,
  `src/data/validation/validateWorkflows.ts`, `docs/DEVELOPMENT_PROGRESS.md`, the Milestone 6 document (status line).
