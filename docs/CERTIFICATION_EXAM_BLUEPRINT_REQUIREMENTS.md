# Exam blueprint and template library: requirements

Date: 2026-12-29. Proposal for review; nothing here is implemented unless stated. Current state: `CERTIFICATION_TEMPLATE_CURRENT_STATE_AUDIT.md`.

## 1. Terms

| Term | Meaning |
|---|---|
| Certification | The credential, for example PMP |
| Certification exam | One exam that leads to it, with its own code and dates |
| Official template | The platform's verified record of what an authority publishes about an exam |
| Academy template | A template an Academy owns: made from scratch, or adapted from an official one |
| Template version | One fixed edition of a template |
| Mock exam | An exam an Academy builds and sells. Never the official exam. |

## 2. The three template categories

### 2.1 Official templates

**Feasible.** Authorities, certifications, approval workflow, file storage and roles exist. The template entity itself is missing.

Required on each version: authority, certification, exam code, blueprint version, sources, effective date, last verification date, status and approval status. Adding an authority must need no code change; that already holds for authorities, and must also hold for source rules, which are therefore data and not code.

### 2.2 Academy custom templates

**Feasible.** Same structure, owned by an Academy, visible only to it. The existing owner-type and row-level security pattern used by `certifications` fits.

### 2.3 Academy-adapted templates

**Feasible.** The brief's example works like this:

```mermaid
flowchart LR
  O["Official template version<br/>(locked)"] -->|"based on"| A["Academy template version<br/>60 questions, 90 minutes"]
  A -->|"copied when created"| E["Mock exam version<br/>stores template version + snapshot"]
  O -.->|"never written to"| A
```

Options considered:

| Option | Result |
|---|---|
| Store only the differences and combine them at read time | Rejected. A later official change could silently alter an Academy's template. |
| Copy without a link | Rejected. Origin and update notices are lost. |
| **Copy, with a permanent link to the exact official version** | **Recommended.** The Academy's copy is complete and stable, differences are calculated for display, and the official row is never touched. |

An Academy may also create a one-off mock directly from an official version without saving a template.

## 3. Information a template version holds

Every field has a **state** as well as a value, so that "unknown" is never confused with zero:

`known` · `unknown` · `not_disclosed` · `not_applicable` · `needs_verification`

| Group | Fields |
|---|---|
| Identity | Exam code, blueprint version, language(s), effective from, effective to, retirement date, last verified |
| Size and time | Total questions (number or range), scored, unscored, duration, number of sections |
| Content | Domains (code, name, weight or weight range, official question count if published), topics, tasks |
| Format | Question types, delivery method, navigation rules, breaks |
| Scoring | Method, passing score, negative marking, partial credit |
| Sections | Name, order, duration, domains covered |

Weights must support ranges: Microsoft's AZ-104 study guide publishes ranges, while ISACA's CISA outline publishes exact percentages.

An official template must never contain question text, answers or sample questions. The prototype already has a detector for this (`findQuestionContent`, `src/services/blueprints/validation.ts:21`).

## 4. Four kinds of value

| Kind | Meaning | Can Academies see it? | How it is shown |
|---|---|---|---|
| 1. Official | Published by the authority and verified by a named person against a stored source | Yes | "Official" with source link and date |
| 2. AI-extracted | Proposed by AI, waiting for verification | No | Platform reviewers only |
| 3. Platform recommendation | Calculated by the platform, for example questions per domain | Yes | "Platform suggestion, not official" |
| 4. Academy setting | Chosen by the Academy | Own Academy; candidates see the resulting exam | "Set by Academy" |

Kind is stored per field, not per template.

## 5. Workflows

### 5.1 Official template

```mermaid
stateDiagram-v2
  [*] --> draft: manual entry or AI proposal
  draft --> in_review: submit
  in_review --> draft: changes requested
  in_review --> rejected
  in_review --> verified: every field decided
  verified --> published: publisher, not the author
  published --> superseded: newer version published
  published --> retired: exam withdrawn
  published --> suspended: serious error found
  suspended --> published: confirmed correct
  suspended --> superseded: corrected version published
```

Rules for publishing:
1. Every field is decided: verified, or explicitly unknown, not disclosed or not applicable.
2. Every known official field has at least one source with document, location and retrieval date.
3. No open conflicts and no question content.
4. Exact weights add up to 100, or the exception is explained. Ranges must be able to reach 100.
5. The publisher is not the person who drafted it. This matches the separation already described for the Template Reviewer role.
6. Confidence scores are shown to reviewers but never satisfy a rule.
7. An AI draft can never reach `published` without steps 1–5.

`suspended` is added because a published error affects paying Academies; it stops new use without touching existing exams.

### 5.2 Academy exam creation

```mermaid
flowchart TD
  S[Create exam] --> Q{Start from}
  Q -->|Official template| C[Choose authority, certification, version]
  Q -->|My templates| M[Choose saved template]
  Q -->|Blank| B[Today's manual path]
  C --> V[View official details and sources]
  V --> F[Full-length, short or by domain]
  F --> K[Adjust; changes marked 'Set by Academy']
  M --> K
  K --> T[Optional: save as my template]
  K --> D[Draft exam with template version recorded]
  B --> D
  D --> P[Attach own questions by domain]
  P --> R[Existing validate, review, publish]
```

If an official value is unknown, the Academy must enter its own value. The platform never fills it in.

## 6. Check against the 15 business rules

| # | Rule | Today | Needed |
|---|---|---|---|
| 1 | Super Admin owns the official library | Partial: `certification.manage` also lets Platform Admin approve | Use the existing `certification.template.*` permissions |
| 2 | Academies use approved official templates | No | Read API, exam link |
| 3 | Academies cannot change official templates | Yes by default; Academies have no access | Keep, and enforce in the database |
| 4 | Academies create their own templates | No | Academy template API and screens |
| 5 | Academy templates are isolated | Pattern exists | Row-level security on new tables |
| 6 | Academies adapt official templates | Prototype only | Copy with link (2.3) |
| 7 | Original stays unchanged | Approved AI drafts are locked | Lock published versions, including child rows |
| 8 | Templates are versioned | Partial | Template versions with dates |
| 9 | Exams keep the template version used | No | Version id and snapshot on the exam version |
| 10 | AI drafts are not automatically official | Yes: approval needed | Keep. Also stop one person requesting and approving. |
| 11 | Evidence is traceable | No: file name only | Per-field evidence |
| 12 | Unknown stays unknown | Prototype yes; backend has no states | Field states |
| 13 | Official and mock settings are distinguishable | Prototype only | Source mark per setting |
| 14 | Retired and old versions stay available | Exam versions yes | Same for templates; no deletion |
| 15 | No unauthorised changes | Partial | Permissions, triggers, audit |

Result: 3 and 10 hold today; 1, 5, 7, 8, 14 and 15 are partly met; 2, 4, 6, 9, 11, 12 and 13 are not met in the backend.

## 7. Non-functional requirements

- **Tenant isolation:** enforced in the database, tested with two Academies.
- **Audit:** every state change and field decision is recorded in the existing append-only log.
- **Notices:** Academies are told when a version they use is superseded, suspended or retired. Their exams never change by themselves.
- **Independence notice:** every mock based on an official template states that it is an independent practice exam, not endorsed by the authority. The prototype already writes this text.
- **Continuity:** the blank path keeps working; existing exams need no change.

## 8. Decisions needed

| # | Decision | Recommendation |
|---|---|---|
| B1 | May Platform Admin draft official templates, or only Super Admin? | Let Platform Admin draft; Super Admin and Template Reviewer verify and publish |
| B2 | Must the verifier and publisher be two people? | One is enough if they are not the author. This needs at least two platform people. |
| B3 | What happens to the accidentally approved PMP version? | Do not carry it over as published. Re-verify it as the first pilot. |
| B4 | Which certifications first? | Two or three whose sources the platform may use (see `CERTIFICATION_SOURCE_AND_IP_ASSESSMENT.md`) |
| B5 | Is the official library included in every plan? | Business choice; the existing plan features can control it |
| B6 | May an exam be created for a retired template? | No new exams; existing ones continue |
| B7 | Should navigation, breaks and section timing be enforced during exams, or only described? | Describe first; enforce in Phase 3 or later |
