# Academy initiative · Milestone 6: Academy Question Integration

Status: complete (2026-12-23), awaiting user review, uncommitted.

## 1. Approach

An earlier version of domain-based question selection already existed for Standard Certification: attaching questions to
domains, mapping rules, one randomized pool per domain, and validation. It was extended, not replaced. No question bank,
question module, randomization engine or examination engine was added.

What was missing and is now in place: template formats in the eligibility rules, a reason for every refusal, a question
bank view, more filters, moving a question between domains, recorded versions for randomized pools, a clear split between
official requirements and Academy settings, and a question summary.

## 2. Existing components reused

| Component | Used for |
|---|---|
| Question Management records and banks (`ven:questions`, `ven:banks`) | The only source of questions |
| `questionEligibility.ts` | Approval, version and pool rules |
| `domainAttachment.ts` | Attaching, mapping, pools, distribution and validation (extended) |
| Selection workspace, Randomized pool, Eligibility & versions | The same wizard screens as Custom, with Standard additions |
| `QuestionView` | Preview without answers or explanations |
| `examRuntime.ts` | Turns an examination into what the candidate engine runs |

## 3. Workflow

In the examination editor, step 3 "Question selection":

1. **Template domains**: mapping rules, target per domain, manual or randomized
2. **Question pool**: the Academy's question banks and their questions
3. **Selection workspace**: select, preview, move between domains, remove
4. **Randomized pool**: one pool per domain
5. **Eligibility & versions**: recorded versions and available updates
6. **Question summary**: totals, progress and problems

Validation, review and publishing are the existing steps. Submitting is blocked while a question requirement is unmet.

## 4. Ownership and isolation

- Only questions and banks of the current organization are listed, selected or drawn.
- Another Academy's question is refused without describing it. A bank of another Academy in a pool is a blocking error.
- An examination stores question ids and version numbers. Question records are never copied or changed.
- Templates contain no questions.

## 5. Eligibility

A question can be used when it belongs to the Academy, isn't archived or rejected, has an approved version, and has a
format the template accepts. It also can't already be in the examination, or be mapped to a different domain. The screen
states the reason next to each question that can't be selected.

**Template formats.** Official names are matched to question types by wording:

| Template | Accepted question types | Official formats with no equivalent |
|---|---|---|
| CCNA 200-301 v2.0 | Single answer, multiple select, matching, ordering | Performance-based |
| PMP 2026 | Single answer, multiple select, matching, scenario | Graphic-Based, Point and Click, Pull-down List |

"Multiple choice" alone accepts single and multiple answers. "Drag-and-drop" accepts matching and ordering, the closest
types available. When a template doesn't disclose its formats, nothing is restricted and the screen says so.

## 6. Manual selection

Filters: bank, status (including eligible and not eligible), format, difficulty, certification category, taxonomy domain,
subject, tag and text. Banks chosen in "Question pool" narrow the list; with none chosen, every bank is shown.

## 7. Domain mapping

- Mapping rules use the question's own subject or taxonomy. A question that matches no rule, or several, is mapped by hand.
- A selected question can be moved to another domain. If its metadata points elsewhere, the choice is saved in this
  examination only.
- Official domain names and weights can't be changed.

## 8. Randomized pools

The existing pool settings and draw are used: banks, formats, difficulty split, number to draw and strategy. A draw larger
than the eligible pool is a blocking error.

## 9. Version pinning

- Selected questions keep the version they were selected with, as before.
- **New:** each randomized pool records its questions and versions. Before, a pool followed the latest approved versions,
  so an edit could change a published examination.
- Editing the pool's settings or the mapping resolves the pool again and keeps the versions already recorded.
- Newer versions and newly eligible questions are reported. They are used only after "Update this pool" or "Use v… in this
  draft".
- A version that can no longer be used is reported and never replaced. A selected one blocks submission; one in a pool is a
  warning unless the pool becomes too small.
- A published examination keeps delivering its recorded versions, even if a question is archived later.

## 10. Distribution and validation

- **Official:** a count per domain is a requirement only when the authority defines it for every domain of a full-length
  mock. No current template does, so this was tested with sample values.
- **Recommended:** the split of the mock total by official weights, labelled as a suggestion.
- **Your target:** what the Academy decides. The examination must reach it before it can be submitted.
- An undisclosed official total is shown as such and never filled in.

## 11. Examination configuration

One optional field was added: `certification.domainPlan.poolPins`, the recorded versions per pool. Everything else uses
existing fields; chosen banks are kept in `pool.banks`. Older examinations open unchanged. A draft gets its recorded
versions at the next edit or when it is submitted.

## 12. Candidate engine

The engine is unchanged. The adapter in front of it now draws from the recorded pool versions. Tests confirm that
candidates get the same questions after edits, new questions and archiving.

## 13. Custom Certification regression

Custom examinations keep their screens, filters, pool rules and validation, and accept every question format. Every seeded
examination passes through the new code unchanged. Checked in a browser: selection, question pool, randomized pool and versions.

## 14. Files

**Created:** `src/services/examCreation/templateFormats.ts`, `src/services/examCreation/questionSummary.ts`,
`src/features/vendor/examinations/questionIntegration.tsx`, `src/data/validation/validateQuestionIntegration.ts`, this document.

**Modified**
- `src/services/examCreation/domainAttachment.ts`, `index.ts`: eligibility reasons, moving, recorded pools, official allocation
- `src/services/examRuntime.ts`: draws from recorded versions
- `src/services/bridge.ts`, `src/services/workflows/examProfiles.ts`: "certification domain" instead of "blueprint domain"
- `src/types/vendorExaminations.ts`: `PoolPin`, `poolPins`
- `src/features/vendor/examinations/domains.tsx`, `wizard.tsx`, `kit.tsx`; `src/features/vendor/VendorWorkspace.tsx`
- `src/data/validation/validateWorkflows.ts`, `validateRuntime.ts`. The PMP runtime tests used true/false and short-answer
  questions, which the PMP template doesn't list. Their setup now uses accepted formats; the checks are the same.

## 15. Testing

| Check | Result |
|---|---|
| Type-check | 0 errors |
| Build | OK |
| `npm run validate:data` | 40/40 |
| `npm run validate:workflows` | 69/69 (10 new) |
| Screens compared with Milestone 5 | 105 compared, 104 identical; the other is an upload progress animation |

| Scenario | Browser | Service tests |
|---|---|---|
| A Manual selection | Passed | Passed |
| B Randomized pool | Passed | Passed |
| C Ineligible question refused with a reason | Passed | Passed |
| D Academy isolation | Bank list only | Passed |
| E Version kept after an edit | Passed | Passed |
| F Template version kept | Passed | Passed |
| G Custom regression | Passed | Passed |
| H Persistence after refresh | Passed | Not applicable |

In the browser tests, the later question edits, the second template version and the final publication were written directly
to browser storage. Taking an examination was tested through the engine's own functions, not by clicking through it.

## 16. Known limitations

- Drafts made earlier with a format the template doesn't accept now show a blocking error for those questions.
- Examinations published before this milestone have no recorded pool versions and still follow the latest approved ones.
- When the newest version of a question is rejected, the whole question counts as rejected, even if an earlier version was
  approved. This is an existing rule and was kept.
- Formats are matched by wording, so a new official format name may need a new rule in `templateFormats.ts`.
- A full-length PMP mock needs 180 eligible questions; the demo Academy has far fewer.
- Data stays in the browser. Isolation is enforced by the interface, not by a server.
