# Academy initiative · Milestone 4: Platform Admin Template Management

Status: complete (2026-12-23), awaiting user review, uncommitted.

## 1. Approach

Platform Admin already had a certification catalogue, a field-by-field version review and simulated research. Those
screens were extended, not duplicated. They use the Milestone 3 model, workflow and checks. No backend, API, database or
AI service was added.

## 2. Navigation and screens

The admin menu group "Certification Blueprints" is now **Certification Management**.

| Menu item | Address | Screens |
|---|---|---|
| Certification Authorities | `/admin/authorities` | List with search and status filter; details with certifications; create, edit, activate, deactivate |
| Certifications | `/admin/certifications` | List with search and filters for authority, category and status; details; create, edit, activate, deactivate |
| Examination Templates | `/admin/examination-templates` | Dashboard with counts, filters and actions; template details with all versions; version editor |
| Research Workspace | `/admin/certifications/discovery` | Research list; new research; research report |

- Section ids `bp-catalog` and `bp-discovery` and the old version address still work, so saved links open.
- The screens are inside the existing Platform Admin area and its access check. Other users see the existing
  "can't open Platform Admin" page.

## 3. Components

All in `src/features/admin/blueprints/`.

| File | Contents |
|---|---|
| `authorities.tsx` (new) | Authority screens and form |
| `catalogue.tsx` | Certification screens and form |
| `templates.tsx` (new) | Template dashboard and details |
| `blueprint.tsx` | Version page and editor tabs; the tabs are shared with the research report |
| `structure.tsx` (new) | Domains and sections |
| `fields.tsx` (new) | One official value: status, correction, sources, conflict, note (moved out of `blueprint.tsx`) |
| `sources.tsx` (new) | Source reference form |
| `lifecycle.tsx` (new) | The steps offered for each status, their confirmations, and the create dialogs |
| `discovery.tsx` | Research Workspace |
| `kit.tsx`, `BlueprintModule.tsx` | Labels, status badges, shared state with checked saves |

Services: `src/services/blueprints/editing.ts` (new) changes drafts; `lifecycleBlockers()` in
`src/services/examTemplates/validation.ts` says why a version can't be approved or published.

## 4. Editing a template

A template is created as an empty draft in which every official value requires verification. The editor has these tabs:
Basic information, Parameters, Domains, Sections, Question formats, Rules, Sources, Verification & review, Compare
versions and History.

- Every value has a disclosure status: Officially disclosed, Not disclosed, Not applicable, Requires verification, or
  Not found in official sources. An officially disclosed value needs a source.
- Domains and sections can be added, edited, reordered and removed in drafts and during review.
- Weight ranges, question ranges and format-specific rules are added only when the authority publishes them.
- Creating a certification never creates a template.

## 5. Simulated research

1. Choose the authority, the certification, and optionally a code and an official URL.
2. "Start AI Examination Research" plays six stages from prepared JSON. The screen says it is a simulation.
3. The report shows documents, conflicts, and each value with its status: Verified, Unverified, Not disclosed, Requires
   review or Conflicting sources.
4. The admin reviews and corrects values, sources and conflicts in the same editor.
5. "Create template draft" adds a Draft to the certification's template, creating the template when there is none.

The result stays on its research record until step 5 and can't publish anything. Prepared results exist for PMP, CCNA and
the fictional samples. For any other certification the result is empty; nothing is guessed. A run interrupted by a page
reload can be run again.

## 6. Verification

- Research and new sources are never marked verified. A person verifies each value and confirms each source.
- Only https pages on the authority's own domains are accepted as sources.
- A verification can be taken back, a value rejected, and a note added to one value or to the version.
- Approval is refused while a value is open, a conflict is unresolved, a source is unreviewed, the numbers don't fit
  together, a value has no official source, or there is no domain.

## 7. Lifecycle

Draft → Under review → Approved → Published. The stored status names from the existing workflow were kept:
`Needs Review` is shown as Under review, `Verified` as Approved, and `Superseded` as Historical.

- Every step asks for confirmation.
- A published version can't be edited. "New version" copies it to a draft whose values must be verified again.
- Publishing a newer version makes the earlier one historical and keeps it unchanged.
- Archiving stops new use of a template and editing of its versions. It can be restored.
- Academy examinations keep the version and snapshot they were created with.
- Certifications that are inactive, or whose authority is inactive, can't be selected for new Academy examinations.

## 8. Demo data

| To see | Open |
|---|---|
| Published template with an earlier version | Sample Service Associate (fictional) |
| Under review, with a source conflict | PMP |
| Drafts that require verification | AWS SAA, AZ-104, Security+, ITIL 4 Foundation |
| Research with gaps and a conflict | Sample Operations Associate (fictional), JOB-0007 |
| Research without any documentation | Start the queued AWS research |

The published sample belongs to a **fictional authority** ("Example Certification Board"), because no real template has
been verified by a person. Its values are labelled as samples, never as official or verified, and Academies can't see
it. No value of a real examination was added or changed.

## 9. Persistence

Same browser storage as before: authorities, certifications, templates, sources and research. Collections move from
schema 4 to 5 once, which only adds the fictional samples. Saved changes are kept and no reset is suggested.

## 10. Testing results

| Check | Before | After |
|---|---|---|
| Type-check, build | OK | OK (existing chunk-size warning) |
| `npm run validate:data` | 40/40 | 40/40 |
| `npm run validate:workflows` | 45/45 | 53/53 (8 new) |
| Lint | no lint script | — |

- **Browser:** all 20 scenarios of the specification passed, with no console errors. They include the full path from a new
  authority to a published template and its second version, a page reload, and access as an Academy user.
- **Upgrade:** a correction saved in the Milestone 3 build was kept, and 198 other saved collections were unchanged.
- **Other screens:** 105 compared with the Milestone 3 build. All 72 outside Platform Admin are identical. Of the 33 admin
  screens, 29 differ only in the menu and 4 are the certification screens changed here.
- One Milestone 3 test, "nothing is published in the initial catalogue", now leaves out the fictional authority.

## 11. Known limitations

- The prototype has one Platform Admin role, so the same person can submit, approve and publish.
- Topics inside a domain are shown but can't be edited.
- Sources belong to the certification, so editing one affects every draft that cites it. Published versions keep their
  own copy, except versions published before Milestone 3.
- These actions appear in each version's history, not in the platform's Audit Logs screen.
- Academy screens still say "blueprint" and "provider", and show the stored status names. They were out of scope.
- An examination code typed for a research run is recorded with the run; it does not change the prepared result.
