# Certification exam blueprint and template library: master architecture

Date: 2026-12-29. Architecture baseline. Nothing described here as proposed has been built.

| Read also | For |
|---|---|
| `CERTIFICATION_TEMPLATE_CURRENT_STATE_RECONCILIATION.md` | Evidence and findings (D…, N…, BE-…) |
| `CERTIFICATION_TEMPLATE_TARGET_DATABASE_DESIGN.md` | Tables, versions, snapshots |
| `CERTIFICATION_TEMPLATE_API_AND_MODULE_DESIGN.md` | Endpoints and modules |
| `CERTIFICATION_TEMPLATE_SECURITY_AND_GOVERNANCE.md` | Roles, approval, sources |
| `CERTIFICATION_TEMPLATE_PHASED_IMPLEMENTATION_PLAN.md` | Work per phase |
| `CERTIFICATION_TEMPLATE_MASTER_ASSESSMENT_REPORT.md` | Summary and decisions (Q…) |

## 1. Business architecture

### 1.1 Goal

Academies prepare candidates with mock exams that follow the published structure of a certification exam. The platform maintains that structure once, with its sources, and each Academy reuses it. The platform never provides real exam questions.

### 1.2 Terms

| Term | Meaning |
|---|---|
| Academy | The customer organization. Never called "Vendor". |
| Certification Authority | The body that owns a certification, such as PMI or Cisco |
| Candidate | The student who takes an exam |
| Certification exam | One exam of a certification, with its own code |
| Official Template | Structure taken from the authority's published information and verified by the platform |
| Academy Template | Created by an Academy, private to it |
| Adapted Template | An Academy's independent copy of one exact Official Template version |

"Official" describes the source of the values. It does not mean the authority approved the template.

The code still uses `vendor` in folder names. Renaming them is not part of this work, but no new screen text uses the word for Academies.

### 1.3 The 15 steps

| Step | Part of the system | Phase |
|---|---|---|
| 1–2 Authorities, certifications, exams | `platform-governance` | 1 |
| 3 Collect from permitted sources | Source policies, uploads | 1, 2 |
| 4 Create drafts, by hand or permitted AI | `certification-templates`; `ai` | 2; 4 |
| 5 Evidence per field | `certification-templates` | 2 |
| 6–7 Verify, then publish by another person | `certification-templates` | 2 |
| 8 Versioned central storage | `certification-templates` | 2 |
| 9–10 Browse, select, create an exam | `certification-templates`, `examinations` | 3B |
| 11 Change permitted settings | `examinations` | 3B |
| 12 Add own questions | `questions`, `examinations` | 3A |
| 13 Save custom and adapted templates | `certification-templates` | 3B |
| 14 Fixed snapshot per exam | `examinations` | 3B |
| 15 Notify of changes | `notifications` | 3B |

**Exam creation without a template stays available in every phase.**

### 1.4 Who does what

```mermaid
flowchart TD
  subgraph Platform
    A[Author<br/>Platform Admin] --> B[Verifier<br/>Template Reviewer]
    B --> C[Publisher<br/>another authorized person]
  end
  C --> D[(Official library)]
  subgraph Academy
    E[Exam team] -->|select| F[Exam draft + snapshot]
    E -->|adapt| G[Adapted template]
    E -->|own| H[Custom template]
    G --> F
    H --> F
    E -->|no template| F
    F --> I[Own questions, review, publish]
  end
  D --> E
  I --> J[Candidate]
```

## 2. Logical architecture

```mermaid
flowchart TB
  UI[React application<br/>Platform and Academy areas] -->|HTTPS + Keycloak token| API[NestJS API]
  UI --> KC[Keycloak]
  API --> KC
  subgraph Backend
    API --> GOV[platform-governance]
    API --> TPL[certification-templates - new]
    API --> EX[examinations, questions]
    API --> AI[ai]
    API --> N[notifications, audit]
  end
  API --> PG[(PostgreSQL)]
  API --> R[(Redis / BullMQ)]
  R --> W[Worker]
  W --> PG
  W --> S3[(SeaweedFS)]
  API --> S3
  W --> M[Mail server]
  W -.->|Phase 4, if permitted| P[AI provider]
```

### Main architecture decisions

| No. | Decision | Reason |
|---|---|---|
| AD-01 | Extend the existing backend; one new module | Same data, permissions and transactions. A separate service adds cost without benefit. |
| AD-02 | Certification exams become their own records | One certification can have several exams and codes |
| AD-03 | One table set for all three template types | Same content and rules; ownership differs |
| AD-04 | AI proposals and templates are separate | AI output can never become official by a status change |
| AD-05 | Normal columns for values, one record per field for state and evidence | Values can be checked and used; "unknown" stays explicit |
| AD-06 | Adapting creates a full copy with a link to its source version | Academies are independent of later changes |
| AD-07 | Each exam stores the template version and a separate snapshot | An exam never changes because a template does |
| AD-08 | Fixed versions and separation of duties are enforced in the database as well | N1 and N2 show that a check in the service alone can be missed |
| AD-09 | Separation is by person and version, not by role | A Super Admin holds all permissions |
| AD-10 | One new permission; no parallel permission system | The catalogue covers the rest |
| AD-11 | Source permission is stored as data and defaults to manual, AI off | Terms differ per authority and change |
| AD-12 | No new infrastructure | Volumes are small; existing services are sufficient |
| AD-13 | Review reminders before automated monitoring | Works for every authority without legal risk |
| AD-14 | Prototype rules move to the backend | The browser cannot be trusted with rules |

## 3. Backend architecture

Modules and services are described in the API document. Rules for new code:

- **Thin controllers, one place for status changes.** Only the workflow service moves a template between states.
- **Rules as pure functions**, tested without a database. The prototype's validation and allocation rules are already written this way.
- **Changes in one transaction:** record, decision, audit entry and notification.
- **Academy work runs in tenant context.** The unrestricted connection is used only for platform work.
- **Worker jobs can run twice safely** and report failure so that they are retried.

Allocation of questions to domains uses the largest-remainder method, so the parts always add up to the total. When weights are ranges or unknown, the Academy must confirm the distribution, and it is labelled as a suggestion.

## 4. Frontend architecture

### 4.1 Situation

Platform screens for authorities, certifications and AI requests use the backend. **All Academy exam and question screens keep their data in the browser.** Connecting them is Phase 3A, and it is the largest work package.

### 4.2 Platform screens (Phases 1 and 2)

| Screen | Change |
|---|---|
| Certification | New tab "Exams" |
| Authority | New tab "Source rules" |
| Examination Templates | Becomes the real official library |
| AI results | Move under Research Workspace as "Research results" |
| Template editor | Values, state, source and evidence per field; domains, topics, sections |
| Review screen | Value beside its source; decision per field; list of blockers |
| Publish screen | Checklist, affected Academies, effective date |

Actions a person may not take are shown disabled with the reason, for example "You worked on this version, so another person must publish it."

### 4.3 Academy screens (Phases 3A and 3B)

| Screen | Change |
|---|---|
| Question banks, questions, review | Connect to the backend |
| Exams, wizard, review, publication | Connect to the backend |
| Exam templates | Replaces the five fixed starters with: Official, Our templates |
| Template details | Values with their origin; "Not disclosed by the authority" shown in words |
| Create exam | Three starting points: official template, own template, empty |
| Exam details | Template used, differences from it, notice of a newer version |

### 4.4 Technical rules

- Reuse the existing components, provenance badges and `apiClient`.
- Add a small data layer per feature with typed requests and shared loading, error and permission states. No new state library is required.
- **Switch each area completely.** One screen must never mix browser data with backend data.
- Remove or hide options the backend cannot execute (N16, Q10).
- Navigation, breaks and section times are described at first and not enforced. The screen must say so.
- Add frontend tests and an automated check from Phase 3A on. Neither exists today.
- Accessibility: status by text as well as color, keyboard operation, labelled fields.

## 5. Database architecture

Thirteen new tables, small additions to four existing ones, only additive changes. Row-level security protects Academy data. Triggers protect published versions. Details are in the database document.

Two snapshots must not be confused: `template_snapshot` is the template as chosen; `official_blueprint_snapshot`, which already exists, is the exam as published.

## 6. API architecture

Versioned REST under `/api/v1`, with existing conventions. Platform and Academy routes are separate. Academies read released versions only. The server reads templates itself and does not accept official values from the browser.

## 7. Security architecture

The existing four layers stay: Keycloak sign-in, organization check, permission, database isolation. Added are the per-person approval rules, the database locks and audit entries saved in the same transaction. Details are in the security document.

## 8. AI architecture

**AI is optional. The library works fully without it, and no AI provider is connected today.**

```mermaid
flowchart LR
  A[Document uploaded by a person] --> B{Source policy}
  B -->|not allowed| M[Manual entry]
  B -->|allowed| C[Extract text with page numbers]
  C --> D[Provider returns fields in a fixed format]
  D --> E[Checks in code]
  E --> F[Proposal]
  F -->|person accepts| G[Template draft]
  M --> G
  G --> H[Verify and publish by people]
```

| Topic | Design |
|---|---|
| Provider | Existing provider interface, extended. No supplier is assumed; compare at least two on permitted documents. |
| Output | One validated format for worker, API and screen. This also corrects D1. |
| Checks in code | Quotation is found on the stated page; the number occurs in it; weights are plausible; exam code matches; no question content |
| Unknown values | Stay unknown. Knowledge from outside the document is not permitted. |
| Confidence | Orders the reviewer's list only. It never approves or hides anything. |
| Traceability | Model, prompt version, document hash and cost are stored |
| Cost | Limits per task and per month; the existing usage records are extended |
| Not used | Crawlers, workflow tools such as n8n, vector databases, browser automation |

Question generation is a separate feature with its own permission per authority. This project does not extend it.

## 9. Integration architecture

| Integration | Direction | Failure behaviour |
|---|---|---|
| Keycloak | Sign-in | Existing behaviour |
| Redis | Jobs | Templates can still be edited and published. Notifications are stored first and sent later. |
| SeaweedFS | Files | Upload fails with a clear message; existing templates stay usable |
| Mail | Notifications | Retried; the message inside the application is independent of it |
| AI provider | Phase 4 | Request marked as failed, retry possible, manual entry always available |
| Authority APIs | Phase 5 | Check marked "unreachable"; nothing changes |

Academies can later receive template events through the existing webhooks. This is not planned at first.

## 10. Deployment and infrastructure

- Two processes as today: API and worker. The worker must run for notifications and AI.
- The existing PostgreSQL, Keycloak, Redis, SeaweedFS and mail server are reused. No connection setting changes. New settings appear only in Phase 4.
- **Order of a release:** backup, migration, permission seed, backend and worker, frontend.
- **Feature switches:** the library and Academy template use are switched on separately, so a problem can be stopped without undoing a migration.
- **Test database:** automated tests currently use the shared development database. A separate one is recommended before the first migration (Q12). `testcontainers` is already a development dependency, and the automated build already uses a temporary database.
- PostgreSQL is version 17 locally and 16 in the automated build. They should match before triggers are added.
- **Monitoring:** failed jobs, templates waiting for review, templates past their review date, refused approvals.

### Quality targets

| Area | Target |
|---|---|
| Browse the library | Under one second at normal load |
| Create an exam from a template | Under two seconds, all or nothing |
| Library size | 500 templates with 10 versions each without a design change |
| History | Published versions and decisions are never deleted |

These are proposed targets. Nothing has been measured.

## 11. Outside this architecture

- Real or remembered exam questions
- Enforcing section times, navigation and breaks
- Sharing templates between Academies
- Selling templates
- Fully automatic collection or publication
