# Certification templates: current-state reconciliation

Date: 2026-12-29. Branch `dev`, commit `bb57f6a`. Nothing in the application, database or infrastructure was changed.

This document checks the nine earlier analysis documents against the code and the live database. It holds the evidence that the other six documents rely on.

## 1. Result

- **The earlier findings are still accurate.** The earlier analysis was made at `4be4183`. The only later commit, `bb57f6a`, adds those nine documents. Backend and frontend code are identical.
- **None of the earlier gaps has been closed**, because no code has changed since.
- **This review found 19 further items** (N1–N19). Five are rated High. The most important ones concern exam approval and scoring, which templates will depend on.
- **Two earlier statements need correction** (section 6).

### How each finding was checked

| Label | Meaning |
|---|---|
| Live | Seen in the database through read-only transactions |
| Read | Follows from reading the code; not reproduced by running it |

I ran no application, no test suite and no screen. The integration tests write to the shared development database, so running them would have broken the "do not modify records" rule.

## 2. Earlier defects D1–D8

All eight are confirmed.

| ID | Defect | Status | Evidence |
|---|---|---|---|
| D1 | The admin detail page expects a different result shape from the one the worker writes, so a newly generated result is likely to crash it | Valid (Read) | `src/features/admin/blueprints/templates.tsx:111-112` reads `description.state` and `topics.length`; the worker writes a plain `description` and `objectives` |
| D2 | Regenerating a `generated` result always fails | Valid (Read) | `blueprint-discovery.service.ts:177-186` refuses the status that `:224-234` allows |
| D3 | The requester can approve their own result | **Proven (Live)** | `reviewDecision` (`:269`) has no such check; the PMP approval was made by its requester |
| D4 | After archiving, the request still points to the archived version and stays `approved` | Valid (Read) | `archiveVersion` (`:318`) updates only the version |
| D5 | Every upload is labelled "official" | Valid (Read) | `templates.tsx:172` |
| D6 | Job failures are swallowed, so the queue never retries | Valid (Read) | `blueprint-discovery.processor.ts:135` catches and does not rethrow; failure usage is always recorded as `simulated` (`:149-150`) |
| D7 | The list always shows 0 versions | Valid (Read) | `list` (`:95`) does not load versions |
| D8 | No retry after a failed or rejected run | Valid (Read) | `templates.tsx:208` shows the button only for `draft` |

## 3. Earlier gap lists

| List | Still valid | Resolved | Note |
|---|---|---|---|
| Backend BE-01 to BE-17 | 17 | 0 | BE-06 is wider than stated: see N1 and N6 |
| Frontend FE-01 to FE-06 | 6 | 0 | Cause of FE-04 found: `load()` uses `cert` before it is loaded (`templates.tsx:157`) |
| Overview G01 to G19 | 19 | 0 | G19 (isolation, audit) was rated "none missing"; see N15 |

"Resolved" is zero because no code has changed, not because a check failed.

## 4. New findings

### High

| ID | Finding | Evidence |
|---|---|---|
| **N1** | **A person can approve their own exam version.** The check compares the exam's original author, not the version's. Someone who clones a colleague's exam becomes the version's author and may approve it. | `examinations.service.ts:324`; clone sets the version author at `examination-blueprints.service.ts:200` |
| **N2** | **An exam can be changed after its review.** Only published, superseded and archived versions are locked. A version `in_review` or `approved` can be edited and then published. Unpublishing returns a used version to `approved`, which makes it editable again. | `assertVersionEditable` in `examination-access.ts`; `examinations.service.ts:373, 423` |
| **N3** | **Exams with question pools break on the second publish.** Publishing turns pools into fixed question rows and keeps the pools. After a clone or an unpublish both exist, are counted twice, and validation fails. | `examination-blueprints.service.ts:239-270, 315, 418` |
| **N4** | **Questions drawn from a pool lose their domain.** The row is created without `domainTag`, and the scoring engine skips questions without one. Domain-weighted scoring, which official templates need, would ignore them. | `examination-blueprints.service.ts:418-428`; `scoring-engine.ts:108` |
| **N6** | **The same self-approval gap exists for questions.** An edit by another person creates a version with a new author, but the check uses the question's original author. | `questions.service.ts:324, 453` |

### Medium

| ID | Finding | Evidence |
|---|---|---|
| **N5** | Blueprint analysis picks the newest discovery request of *any* organization for a certification, through the connection that bypasses isolation. A database trigger should then refuse the row, so I expect an error and not a leak. Protection should not depend on that. | `blueprint-analysis.service.ts:55-62`; trigger `check_blueprint_analysis_consistency` |
| **N7** | The platform has no regenerate route; only the Academy controller does. | `platform-blueprint-discovery.controller.ts`; `blueprint-discovery.controller.ts:97` |
| **N8** | Status changes are loose: files can be uploaded in any state, including approved; two simultaneous starts can both succeed; approving an older version replaces the current one. The live CCNA record has such an older version waiting in review. | `blueprint-discovery.service.ts:119, 170-203, 301`; Live |
| **N9** | An approved AI draft is only partly locked: flags, provider, model, reviewer and note can still change. Content under review is not locked. | Trigger `check_blueprint_draft_version_immutable` |
| **N10** | A published exam version is only partly locked. Not covered: negative marking, availability dates, enrolment deadline, the snapshot (`official_blueprint_snapshot`), `published_at` and the attempt note. | Live definition of `check_examination_version_immutable` |
| **N11** | Roles do not fit the proposed workflow. Platform Admin has no template permission. Template Reviewer can verify and publish but has no permission to *open* certifications or AI results. Examination Manager cannot create an exam, and holds a publish permission that no route uses. | `roles.catalogue.ts:112-177, 257`; `examinations.controller.ts:204` |
| **N12** | Only one person holds a platform role (Super Admin). Separation of duties cannot be staffed today. | Live |
| **N13** | AI question generation has no source or authority rule, although CompTIA's terms object to it. It also accepts any blueprint version id without checking approval or ownership. | `question-generation.service.ts:44-86` |
| **N14** | The latest migration is dated `20270101090000`, in the future. A new migration named with today's date would sort before it, and a new database would apply them in the wrong order. | `backend/prisma/migrations` |
| **N15** | Approval decisions are audited with a method that hides failures. A decision could be saved without an audit entry. A safe method exists and is used elsewhere. | `audit.service.ts:44, 51, 66`; AI and governance modules use `record` |
| **N16** | The browser prototype offers eight evaluation methods; the backend has two. | `src/data/seed/vendor/examinations/eval-methods.json`; `scoring-engine.ts` |
| **N17** | Domain weights have no effect on pass or fail when the pass mark is set in marks rather than percent. | `scoring-engine.ts:184` |

### Low

| ID | Finding | Evidence |
|---|---|---|
| **N18** | There are no subscriptions, and no plan includes the AI features. Academy blueprint discovery is therefore denied by default. This is a safe state and should stay until Phase 4. | `entitlements.service.ts`; Live |
| **N19** | Pool selection uses a biased shuffle. A correct shuffle already exists in the exam session service. | `examination-blueprints.service.ts:399` |

## 5. Live data

| Item | Value |
|---|---|
| Authorities | 9, all active |
| Certifications | 25; 9 without a code; 2 with an exam link (PMP, CCNA) |
| AI discovery requests / versions | 6 / 8 |
| Source documents, AI jobs, AI usage | 0 |
| Academies | 1 active, with one member (Owner) |
| Exams, questions, question banks, attempts | 0 |
| Subscriptions | 0 |
| Active platform roles | 1 Super Admin |

**No exam data exists, so exam tables can be changed now with little risk.** This advantage ends when Academies start using the backend.

### PMP

- Version 2 is `approved` and current. It was approved on 2026-12-27 by its own requester, with no note.
- `CERTIFICATION_REFERENCE_DATA_RESTORE_REPORT.md` section 7 records this as **a misclick during manual testing** and says the decision then was to leave it.
- The new brief asks for it to be corrected, which replaces that decision. The database allows only one route: archive the version. Because of D4, the request record must be corrected too.
- **No Academy is affected.** Academies cannot read these records, and nothing is generated from them.

### CCNA

Version 1 is `under_review`. Version 2 is `generated` and marked current, although nobody approved it.

All PMP and CCNA domain values are marked as extracted by AI and matched to a source. No person has verified them.

## 6. Corrections to earlier documents

The earlier documents were not edited.

| Document | Statement | Correction |
|---|---|---|
| `CERTIFICATION_AUTHORITY_AND_TEMPLATE_MANAGEMENT.md` | Deactivating an authority blocks new exams | No code does this (BE-10) |
| `CERTIFICATION_TEMPLATE_ANALYSIS_FINAL_REPORT.md`, G19 | Audit needs no work | Approvals need the safe audit method (N15) |
| Code comments and role notes | "Cannot review own submissions" is enforced | Only for the original author (N1, N6) |
| `package.json`, some comments | The application is frontend-only | Sign-in, administration and membership use the backend. The Academy's business areas do not. |

## 7. What was confirmed as sound

- One backend with a separate worker, both on the existing infrastructure.
- Row-level security is enabled and forced on certifications, questions, exam versions, attempts, AI drafts and audit entries.
- Questions can enter an exam only when published; a trigger enforces it.
- An enrolment stays on its exam version when a newer one is published.
- The scoring engine supports domain weights, negative marking and partial credit.
- No screen under `src/features/vendor` calls the backend. This remains the largest piece of work.
- PostgreSQL, Keycloak, Redis, SeaweedFS and the mail server were reachable. For Redis, SeaweedFS and mail only the network connection was checked.

## 8. Needs further investigation

| Topic | Why | When |
|---|---|---|
| Whether facts from official outlines may be entered by hand and used in a paid product | Legal question; decides whether the library can launch | Before Phase 2 content |
| PMI terms | The page refused automated reading | Before the PMP pilot |
| EC-Council, ISC2 and PeopleCert terms | Not checked | Before their templates |
| Whether the AWS documentation licence covers exam guides | Decides whether AWS can be the AI pilot | Before Phase 4 |
| How the restored PMP and CCNA values were originally read | Not recorded | Before reuse |
| D1, N1–N4 and N6 | Reproduce with tests before fixing | Phases 0 and 3A |
| Keycloak as the deciding source for roles | `AUTHORIZATION_SOURCE` is unset, so VCS's own records decide | Separate user-management decision |
