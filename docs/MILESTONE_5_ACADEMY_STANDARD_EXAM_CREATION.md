# Academy initiative · Milestone 5: Academy Standard Certification Creation

Status: complete (2026-12-23), awaiting user review, uncommitted.

## 1. Approach

The Academy side already had a first version of Standard Certification: a certification table, a preview page, and a step
in the examination editor. The table and preview were replaced by a guided workflow. The function that builds the
examination, the Milestone 3 selection rules, the examination editor and the examination lifecycle are reused.

## 2. Entry screen

`Create examination` still offers **Standard Certification** and **Custom Certification**, with the descriptions from the
specification. Custom remains preselected and its wizard starts on the same screen as before.

## 3. Workflow

Address: `/academy/examinations/standard`. The selection is part of the address, so refresh and Back work.

| Step | What the Academy does |
|---|---|
| 1. Authority | Search and select an active certification authority. Inactive ones are listed but can't be selected |
| 2. Certification | Search and select one of that authority's active certifications |
| 3. Template | Select the published template version |
| 4. Standard | Read the official configuration, marked "Central examination standard — managed by Platform Admin" |
| 5. Mock details | Enter the mock examination's own information |
| 6. Review | Check both parts, shown separately, and create the draft |

What the Academy typed is kept in the browser until the draft is created or discarded. The old preview address
(`/academy/examinations/blueprint/…`) opens step 3.

## 4. Template selection

- `eligibleVersion()` uses `validateTemplateSelection()` from Milestone 3. Only the published version of an active,
  unarchived, unexpired template is offered. A template has one published version at a time.
- Otherwise the screen says "No published examination template is currently available for this certification." and offers
  a way back. Typing a later step into the address doesn't skip this.
- A value without official disclosure is shown as Not disclosed, Not applicable or Requires verification.
- The fictional sample authority is not shown to Academies.

**Prototype control.** No real template is published in the demo data, because no person has verified one. Step 3
therefore offers "Simulate platform publication" for CCNA (as before) and now PMP. The template is then labelled
"Simulated review (prototype control), not checked by a person". Where official sources disagree, the control leaves the
value without an official figure. It never picks a side.

## 5. Mock examination configuration

| Setting | Stored in |
|---|---|
| Name, description for candidates, candidate instructions | existing `basic` fields |
| Availability, access conditions, candidate visibility | existing `availability` and `eligibility` |
| Internal description (Academy only) | new optional `certification.internalDescription` |
| Mock format, question count, duration | existing mock settings |

A full-length mock uses the official figures. The existing short and domain-based formats are kept and are marked "mock
configuration". A note that the mock is not the official examination is always added to the candidate texts.

In the examination editor, Standard examinations now show these as read-only: examination type, sections, planned
questions, section time, domain names and weights, and the duration of a full-length mock when it is official. Custom
examinations have no such limits.

## 6. Snapshot

- The draft stores `authorityId`, `certificationId`, `blueprintId` (template), `blueprintVersion` (template version id) and
  `officialBlueprintSnapshot`: version number, template name, parameters, rules, domains, weights, sections, formats and
  sources.
- `keepTemplateSnapshot()` runs on every edit of an examination and keeps these values, whatever the edit does.
- Publishing a newer version changes no examination. The editor mentions the newer version; using it means creating a new
  examination.
- Question selection starts as pending. The status is calculated from the examination, not stored.

## 7. Validation

`createStandardExam()` reads the catalogue again when the draft is saved. It refuses when:

- the authority or certification is inactive, or they don't belong together;
- the template belongs to another certification, is archived, or the version is not the published one;
- the official content differs from what the Academy reviewed;
- the name, dates or mock settings are missing or invalid;
- the finished snapshot doesn't match the selection.

The reason is shown, no draft is saved, and no other version is chosen. The existing checks still block submitting an
examination without the required questions.

## 8. Academy ownership and permissions

- The draft belongs to the current Academy and needs the existing "Create exams" permission.
- **Fixed:** several examination pages, including the editor, opened an examination of another Academy when its id was
  typed into the address. Examinations are now found and changed only within the current Academy.
- Academies have no way to edit templates. Platform Admin screens are unchanged.

## 9. Custom Certification regression

Creating a custom draft, editing sections, duration, domains and weights, adding a question and opening an existing custom
examination all work in the browser. The data and business logic are unchanged. Shared editor files were edited, but the
new limits apply only to Standard examinations. Two visible texts changed: the list label is now "Custom Certification",
and "No certification blueprint" is now "No examination template".

## 10. Files

Created: `src/services/examCreation/standardCreation.ts`, `src/features/vendor/examinations/standardCreate.tsx`,
`src/data/validation/validateStandardCreation.ts`, this document.

Modified: in `src/features/vendor/examinations/`: `standard.tsx`, `wizard.tsx`, `evaluation.tsx`, `availability.tsx`
(shared option lists), `kit.tsx`, `home.tsx`, `certMeta.tsx`; `src/features/vendor/VendorWorkspace.tsx`;
`src/services/examCreation/{index,createExamFromBlueprint,demoPublication}.ts`; `src/types/vendorExaminations.ts` (two
optional fields); `src/data/validation/validateWorkflows.ts`; `docs/DEVELOPMENT_PROGRESS.md`.

## 11. Testing results

| Check | Before | After |
|---|---|---|
| Type-check, build | OK | OK |
| `npm run validate:data` | 40/40 | 40/40 |
| `npm run validate:workflows` | 53/53 | 59/59 (6 new) |
| Lint | no lint script | — |

| Scenario (browser) | Result |
|---|---|
| A. Create a PMP mock examination | Passed; PMP was published with the prototype control |
| B. No available template | Passed |
| C. Template version changes, also during the workflow | Passed; the newer version was written into the test browser's data |
| D. Custom Certification | Passed |
| E. Another Academy's examination | Passed on 9 examination addresses |
| F. Refresh | Passed |

There were no console errors, and three steps were checked at phone width. Of 105 screens compared with Milestone 4, 101
are identical; the other four are the entry screen, the workflow, the examination list and the examination details.

## 12. Known limitations

- Questions are chosen with the existing editor steps. The complete integration is Milestone 6.
- Authorities have no logos in the data, so an abbreviation or icon is shown.
- CCNA has no official question count, so a full-length mock needs the Academy's own number.
- Several question-selection texts still say "blueprint".
- Data is stored in one browser. Ownership is enforced by the screens, not by a server.
