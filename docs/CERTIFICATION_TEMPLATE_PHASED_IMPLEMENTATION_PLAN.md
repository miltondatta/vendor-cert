# Certification templates: phased implementation plan

Date: 2026-12-29. **No phase has started. Each phase needs separate approval, and phases are not combined.**

Finding numbers (D, N, BE, FE) are explained in the reconciliation document, decisions (Q) in the assessment report.

## Overview

```mermaid
flowchart LR
  P0[0 Corrections and<br/>governance] --> P1[1 Exams and<br/>source rules]
  P1 --> P2[2 Official library]
  P0 --> P3A[3A Academy exams<br/>on the backend]
  P1 --> P3A
  P2 --> P3B[3B Academy<br/>template use]
  P3A --> P3B
  P2 --> P4[4 AI extraction]
  P2 --> P5[5 Monitoring]
  P3B --> P5
```

| Phase | Relative size | Useful on its own |
|---|---|---|
| 0 | Small | Yes: safe approvals |
| 1 | Medium | Yes: correct catalogue |
| 2 | Large | Partly: library ready, not yet used by Academies |
| 3A | **Largest** | Yes: real Academy exams, without templates |
| 3B | Medium | Yes: first complete result for Academies |
| 4 | Medium | Yes: less typing |
| 5 | Small to medium | Yes: templates stay current |

The order follows the brief. After Phase 1, Phases 2 and 3A do not depend on each other and could be built in parallel by two teams.

### Rules for every phase

1. Failing test first for each defect that is corrected.
2. All existing tests pass; exam creation without a template is always tested.
3. New Academy data gets isolation tests with two Academies.
4. Migrations are reviewed as SQL, rehearsed on a separate database, and named after `20270101090000` (N14).
5. Backup before every migration.
6. A phase report, then a stop for approval.

---

## Phase 0: Critical corrections and governance

**Objectives.** Make the AI proposal area work correctly, close the self-approval gaps, correct the PMP record, and set the source rules.

**Dependencies.** Approval of this plan. Decisions Q1, Q2, Q4.

**Tasks**

| No. | Task | Finding |
|---|---|---|
| 0.1 | One validated result format for worker, API and screen. The screen shows both restored and new results. | D1 |
| 0.2 | Regenerate works after a generated result; add the platform route | D2, N7 |
| 0.3 | Job errors reach the queue; retries are safe to run twice; failure usage records the real provider | D6 |
| 0.4 | Requester cannot approve own AI result; review needs `certification.template.verify` | D3, BE-06 |
| 0.5 | Exam and question review compare the version's author | N1, N6 |
| 0.6 | Archiving and approving keep the request correct; uploads only in suitable states; one start at a time | D4, N8 |
| 0.7 | Add `certification.template.view`; give it to Super Admin, Platform Admin and Template Reviewer; give `.create` to Platform Admin | N11 |
| 0.8 | Save AI decisions together with their audit entry | N15 |
| 0.9 | Screen: choose the source type, retry button, version count, authority name, confirmation with checklist | D5, D7, D8, FE-04, FE-06 |
| 0.10 | Blueprint analysis limited to the caller's organization and platform data | N5 |
| 0.11 | After 0.6: archive PMP version 2 through the application, with a reason | Q4 |
| 0.12 | Written source rule per authority: manual, AI off. No live provider is connected. | BE-15 |

**Files and modules.** `ai/blueprint-discovery.*`, `ai/blueprint-analysis.*`, `ai/platform-blueprint-discovery.controller.ts`, `examinations.service.ts`, `questions.service.ts`, `permissions.catalogue.ts`, `roles.catalogue.ts`, `src/features/admin/blueprints/*`, related tests.

**Database.** No migration. The normal permission seed adds one permission and its role grants. One data correction (0.11).

**API.** New platform `regenerate`; stricter `review`; version count in the list.

**Frontend.** The four platform certification screens only.

**Security.** Closes the known self-approval gaps. With one platform person, nobody can approve an AI result that this person requested. That is intended.

**Tests.** Worker output shown on the screen format; regenerate after success; failure, retry and no duplicate version; self-approval refused for AI results, exams and questions, including after a clone; roles; audit entry exists for each decision.

**Acceptance criteria**
- A simulated result appears on the detail page without an error, checked in a browser.
- The requester receives 403 when approving, and the refusal is in the audit log.
- A failed job is retried and creates at most one version.
- PMP shows no approved version, and its history is complete.

**Risks**

| Risk | Response |
|---|---|
| Retry creates duplicates or charges quota twice | Idempotent job, test with forced failure |
| An Academy with one member can no longer approve own cloned exams | Correct behaviour; business side is Q9 |

**Exit.** Criteria met, report delivered, people for verifying and publishing named (Q3) or their absence accepted.

---

## Phase 1: Certification exams and authority governance

**Objectives.** Record exams separately from certifications, store source rules as data, and enforce lifecycle states.

**Dependencies.** Phase 0. Separate test database (Q12).

**Tasks**

1. Table and API for certification exams: code, variant, dates, status.
2. Source policy table and API, with safe defaults.
3. Extend source documents: origin, revision, dates, hash, policy.
4. Block uploads, AI extraction and AI question generation that the policy does not permit. Question generation accepts only a blueprint version the organization may use (N13).
5. New exams only for an active certification with an active authority. Existing exams continue.
6. Taxonomy management for categories and levels; connect `level` to the list.
7. Propose exam rows for the 16 certifications with a code; a person confirms each.
8. Move the file storage service out of the AI module.

**Files and modules.** `platform-governance/*`, `ai` (policy check, storage), `examinations.service.ts` (eligibility), `schema.prisma`, one or two migrations, `authorities.tsx`, `catalogue.tsx`.

**Database.** New: `certification_exams`, `authority_source_policies`. Extended: `blueprint_source_documents`.

**API.** Exams per certification, source policies, taxonomy writes.

**Frontend.** "Exams" and "Source rules" tabs, taxonomy screen.

**Security.** Policies changed only with `authority.manage`, with old and new values in the audit log. Academies cannot read policies.

**Tests.** Defaults without a policy; refused upload and AI run; inactive authority or certification; Academy-owned certifications; clean database build from all migrations.

**Acceptance criteria**
- One certification can hold several exams with different codes and dates.
- An AI run for a source without permission is refused by the backend.
- An inactive authority blocks new exams and leaves existing ones unchanged.

**Risks**

| Risk | Response |
|---|---|
| Wrong migration order | Name rule, test on an empty database |
| Existing level texts do not match the list | Report first, change only after confirmation |

**Exit.** Every authority has a policy record checked by a person, including the three whose terms were not examined.

---

## Phase 2: Official template library

**Objectives.** Create, verify, publish and version official templates, by hand and without AI.

**Dependencies.** Phase 1. Q1, Q3. **Legal answer Q5 before real content is published**; development can use invented sample data that is clearly marked as such.

**Tasks**

1. Template tables, triggers and isolation rules.
2. Move the validation rules from the prototype to the backend, with tests.
3. Official template service, workflow service, version comparison.
4. Evidence per field; source documents without an AI request.
5. Separation of duties in service and database.
6. Editor, review screen, publish screen, library.
7. Job that marks replaced versions.
8. Full lock for reviewed AI drafts (N9).
9. Pilot: enter PMP, AWS SAA and CCNA by hand, as far as permitted.

**Files and modules.** New `certification-templates`; `schema.prisma`, migrations, `notifications`, `src/features/admin/blueprints/*` and new template screens.

**Database.** Ten new tables: templates, versions, domains, topics, sections, section-domain links, field records, evidence, reviews, contributors. Triggers for locks and separation.

**API.** `/platform-admin/certification-templates/**`.

**Frontend.** Four new platform screens; the current list moves to "Research results".

**Security.** The central phase for approval rules. Evidence stays platform-only.

**Tests.** Every blocking rule; every state change, allowed and refused; contributor who edited only once; verifier who tries to publish; two simultaneous decisions; direct database changes to a published version with the administrator connection; Academy cannot read a draft.

**Acceptance criteria**
- A template goes from draft to published by the required number of people.
- No single account can complete all steps, Super Admin included.
- A published version cannot be changed, neither through the API nor directly in the database.
- "Not disclosed" stays visible from entry to publication and is never shown as zero.

**Risks**

| Risk | Response |
|---|---|
| No permission to use the content | Q5; build with sample data; order of pilots follows the answers |
| Too few people | Q3 before the pilot |
| Reviewing every field is slow | Group fields by source passage; AI in Phase 4 |

**Exit.** At least one pilot template published through the complete workflow, or a written decision to proceed without one because legal clearance is pending.

---

## Phase 3A: Academy exams on the backend

**Objectives.** Replace the browser-only exam and question screens with real ones. No template function yet.

**Dependencies.** Phases 0 and 1. Decisions Q8 to Q11.

**Tasks, in two parts that can be approved separately**

*Part 1: backend corrections*
1. Exam content locked from submission; unpublishing no longer reopens a version (N2).
2. Clone and republish with pools (N3); domain kept for drawn questions (N4); unbiased shuffle (N19).
3. API for scoring method, weights, negative marking, availability, deadline, section pass mark (BE-08). Complete clone (BE-09).
4. Percent pass mark required for weighted scoring (N17).
5. Extended lock for published versions (N10).
6. Publishing uses `examination.publish` (Q8).

*Part 2: screens*

7. Data layer, then question banks and questions, question review, exam list and details, exam wizard, exam review and publication.
8. Remove browser storage from each area as it is connected; hide unsupported options (Q10).
9. Start frontend tests and an automated frontend check.

**Files and modules.** `examinations/*`, `questions/*`, `evaluation/*`, `roles.catalogue.ts`, `src/features/vendor/questions/*`, `src/features/vendor/examinations/*` (together about 4,800 lines), `src/services/examCreation/*`, `.github/workflows`.

**Database.** One migration: extended lock trigger. New columns only if needed for pool origin.

**API.** Extended exam version requests; a changed publish permission.

**Frontend.** The largest change of the project.

**Security.** First real Academy content. Permissions come from the backend, not from the sample accounts in the prototype.

**Tests.** Complete run without a template: bank → questions → exam → review → publish → attempt → result. Weighted scoring with pools. Clone after publication. Two Academies. Main routes in a browser.

**Acceptance criteria**
- An Academy completes that run with data stored in PostgreSQL, and after signing in elsewhere it sees the same data.
- No question or exam screen reads or writes browser storage for business data.
- An approved exam cannot be changed without a new review.
- A pool-based exam with domain weights gives the result calculated by hand.

**Risks**

| Risk | Response |
|---|---|
| Size | Two parts, area by area, each usable |
| Prototype promises more than the backend can do | Q10 before starting; hide instead of imitate |
| Marketplace, finance and candidate screens rely on browser exams | List dependencies first; keep them clearly marked as sample data |

**Exit.** The run above demonstrated. Remaining browser-only areas listed.

---

## Phase 3B: Academy template use

**Objectives.** Academies select official templates, adapt them, save their own, and create exams with a permanent snapshot.

**Dependencies.** Phases 2 and 3A. Q6, Q13.

**Tasks**

1. Catalogue of selectable official versions.
2. Create an exam from a template: full, short or by domain.
3. Allocation of questions to domains; every setting marked with its origin.
4. Snapshot and template link on the exam version.
5. Adapted and custom templates, save an exam as a template.
6. Notices for new, retired and suspended versions, with a comparison.
7. Independence notice for Academies and candidates.

**Files and modules.** `certification-templates` (Academy part), `examinations`, `notifications`, `src/features/vendor/examinations/*`.

**Database.** Optional columns on `examination_versions` and `examination_sections`; snapshot lock.

**API.** `/academies/:id/exam-templates/**`, `/academies/:id/examinations/from-template`.

**Frontend.** Template library, details, starting points of the wizard, differences, update notice. Replaces the five fixed starters.

**Security.** Academies can never write to official rows. Copies run in the Academy's own context.

**Tests.** New official version leaves existing exams and copies unchanged; retired and suspended templates; undisclosed values; allocation always adds up; copying another Academy's template refused; creation without a template unchanged.

**Acceptance criteria**
- An exam created from version 1 is identical after version 2 is published.
- The Academy sees which values are official, suggested or its own.
- An adapted template names its exact official version.
- Affected Academies receive a notice, and only they do.

**Risks**

| Risk | Response |
|---|---|
| Users take a suggestion for an official value | Origin label on every value |
| Domain distribution cannot be met with the Academy's questions | Show missing questions per domain before review |

**Exit.** One Academy completes an exam from each of the three template types and one without a template.

---

## Phase 4: AI-assisted extraction

**Objectives.** Shorten data entry for sources that permit it. People still verify and publish.

**Dependencies.** Phase 2. Written permission for at least one source. Provider, contract, region and budget approved.

**Tasks.** Provider connection; page positions in extracted text; fixed output format; checks in code; "create draft" replaces "approve"; prompt versions; limits for cost and use; test set of permitted documents with known answers.

**Files and modules.** `ai/*`, `certification-templates`, review screen.

**Database.** Prompt version and quality data on existing AI tables. No new table expected.

**API.** `create-draft`; the AI `review` endpoint is withdrawn.

**Frontend.** AI proposals beside the source, lowest confidence first.

**Security.** Hidden instructions in documents, data leaving the platform, key storage. AI has no tools and no write access.

**Tests.** Test set; documents with hidden instructions, contradictions, missing values, question content; provider failure; limits.

**Acceptance criteria**
- No AI value reaches an Academy without a person's decision.
- A value that is missing in the document is returned as unknown in every test case.
- A quotation that is not in the document is detected in every test case.
- Cost per document is recorded.

**Risks**

| Risk | Response |
|---|---|
| Permission is not granted | The phase waits; manual entry continues |
| Plausible but wrong values | Quotation check, person decides, accuracy measured before release |

**Exit.** Measured accuracy accepted by the owner of the library.

---

## Phase 5: Monitoring and lifecycle

**Objectives.** Notice changes at the authorities and keep templates current.

**Dependencies.** Phase 2 for reminders, 3B for Academy reports.

**Tasks.** Review date per template with reminders; overview of overdue templates; "Report a change" for Academies; warnings before retirement; official APIs and page comparison only where the policy permits it.

**Files and modules.** `certification-templates`, `platform-governance`, `notifications`, worker.

**Database.** New: `source_checks`.

**API.** List and record checks; report a change.

**Frontend.** Monitoring overview, notice of retirement.

**Security.** Fixed list of addresses, address guard, no bypassing of blocks or sign-ins.

**Tests.** Due dates; unreachable source; unchanged and changed source; policy without monitoring permission.

**Acceptance criteria**
- Every published template has a next review date.
- A detected change creates a task or draft and never changes a published version.

**Risks**

| Risk | Response |
|---|---|
| Too many false alarms | Start with reminders only |
| Changes are missed | Yearly review at the latest, Academy reports |

**Exit.** One complete cycle shown: change noticed, new version published, Academies informed.

---

## If work is interrupted

Each phase report states the last completed task, changed files, applied migrations, open tasks and the next step.
