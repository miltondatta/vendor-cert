# Certification templates: backend gap analysis

Date: 2026-12-29. Proposal only; no endpoint or module was created.

## 1. What exists

| Area | Endpoints | State |
|---|---|---|
| Authorities | `GET/POST/PATCH /certification-authorities`, `/activate`, `/deactivate` | Complete, except that status is not enforced elsewhere |
| Platform catalogue | `/platform-admin/certifications` with history, activate, deactivate, archive | Complete for its model |
| Public catalogue | `GET /certifications`, `/certification-categories`, `/certification-levels` | Active platform rows only; taxonomy read-only |
| Academy certifications | `/academies/:id/certifications`, `/certification-associations` | Complete |
| Exam building | `/academies/:id/examinations/**` | Complete workflow; no template; some settings unreachable |
| AI discovery | `/platform-admin/ai/blueprint-discovery/**`, `/academies/:id/ai/blueprint-discovery/**` | Workflow real, AI simulated, output not used by exams |
| Prompts | `/platform-admin/ai/prompt-templates/**` | Works; no prompts stored |
| Templates | None | **Missing** |

## 2. Gaps

| # | Gap | Evidence | Priority |
|---|---|---|---|
| BE-01 | No template service or API | No route or table | High |
| BE-02 | Exam creation cannot start from a template or record one | `create-blueprint.dto.ts`, `examinations.service.ts:138` | High |
| BE-03 | Academies cannot read platform-approved results | Row-level security policy on `blueprint_discovery_requests` | High |
| BE-04 | No manual entry or correction of a draft | `blueprint-discovery.service.ts` has no edit method | High |
| BE-05 | No field-level evidence or verification | `reviewDecision` decides the whole version | High |
| BE-06 | Requester can approve own result; Platform Admin can approve | `reviewDecision`; `certification.manage` | High |
| BE-07 | Template permissions unused | Only in `permissions.catalogue.ts` and roles | High |
| BE-08 | Weighted scoring, negative marking, availability dates and enrolment deadline cannot be set through any API, though the engine uses them | No request class contains them; rule always created as `simple_pass_fail` (`examination-blueprints.service.ts:107`) | High |
| BE-09 | Clone drops negative marking, availability and section pass marks | `examination-blueprints.service.ts:173-301` | Medium |
| BE-10 | Inactive authority or certification can still be used for new exams | `examinations.service.ts:138` | Medium |
| BE-11 | Section timing, navigation and breaks not enforced; shuffle mixes sections | `examination-sessions.service.ts:138-170, 343` | Medium |
| BE-12 | Regenerate fails after a successful run | `blueprint-discovery.service.ts:170, 224` | Medium |
| BE-13 | Processor swallows errors; no retry | `blueprint-discovery.processor.ts` | Medium |
| BE-14 | No live AI provider | `ai-provider-registry.service.ts:23` | Medium (Phase 4) |
| BE-15 | No source rules, collection or monitoring | Not present | Medium (Phases 4–5) |
| BE-16 | Taxonomy has no write API | `taxonomy.service.ts` | Low |
| BE-17 | `examination.publish` not used; publishing needs `exam.grade` | Route permissions | Low, but affects the Examination Manager role |

BE-08 matters for templates: a domain-weighted official template could be stored and shown, but an exam built from it would still be scored as simple pass/fail.

## 3. Where it should live

| Option | For | Against | Verdict |
|---|---|---|---|
| Module in the existing backend | Same tenant rules, permissions, audit and transactions | None significant | **Library, approval, exam creation** |
| Existing background worker | Already runs AI and scheduled jobs through BullMQ | None significant | **Extraction, checks, notices** |
| Separate service | Independent scaling | Second security boundary; low volume does not justify it | Rejected |
| n8n | Quick visual automation | Not present in this project. Adds a service, credentials and a path around permissions and audit. | Rejected |
| Everything hybrid with n8n | | As above | Rejected |

**Recommendation: a new module in the backend plus jobs in the existing worker.** This is already the project's pattern, and repeated jobs already run this way (`identity-sync.processor.ts:39` uses `upsertJobScheduler`). No new infrastructure is needed.

```mermaid
flowchart LR
  subgraph Backend
    TM[certification-templates module<br/>new]
    EX[examinations module<br/>extended]
    PG[platform-governance<br/>extended]
    AI[ai module<br/>extended]
  end
  subgraph Worker
    XT[extraction job<br/>existing, extended]
    SC[source check job<br/>new]
    NT[notifications<br/>existing]
  end
  PG --> TM
  TM -->|createFromTemplate| EX
  AI -->|proposal to draft| TM
  AI --> XT
  SC -->|change found| AI
  TM --> NT
  TM --- DB[(PostgreSQL)]
  XT --- S3[(SeaweedFS)]
```

## 4. Proposed module `certification-templates`

| Service | Responsibility |
|---|---|
| Template service | Create, edit drafts, new version, compare versions |
| Template workflow service | Submit, verify field, resolve conflict, publish, suspend, retire |
| Template validation | Publish rules, ported from `src/services/blueprints/validation.ts` |
| Academy template service | Custom and adapted templates within one Academy |
| Exam-from-template service | Settings, domain allocation and snapshot, ported from `createExamFromBlueprint.ts`; writes through the examinations module |
| Source policy service (in `platform-governance`) | Allowed sources per authority |

### Proposed endpoints

Platform:

| Method and path | Permission |
|---|---|
| `GET /platform-admin/certification-templates`, `GET /:id`, `GET /:id/versions/:vid`, `GET /:id/compare` | `certification.manage` or any `certification.template.*` |
| `POST /platform-admin/certification-templates`, `POST /:id/versions`, `PATCH /:id/versions/:vid` | `certification.template.create` |
| `POST …/versions/:vid/submit` | `certification.template.create` |
| `POST …/versions/:vid/fields/decisions`, `/request-changes`, `/reject` | `certification.template.verify` |
| `POST …/versions/:vid/publish`, `/suspend`, `/retire` | `certification.template.publish` |
| `GET/POST/PATCH /platform-admin/certifications/:id/exams` | `certification.manage` |
| `GET/POST/PATCH /platform-admin/certification-authorities/:id/source-policies` | `authority.manage` |
| `POST /platform-admin/ai/blueprint-discovery/:id/versions/:vid/create-draft` | `certification.template.create` |

Academy:

| Method and path | Permission |
|---|---|
| `GET /certification-templates`, `GET /:id/versions/:vid` (released official versions only) | `certification.view` |
| `GET/POST/PATCH /academies/:id/exam-templates/**` | `examination.view` / `exam.manage` |
| `POST /academies/:id/exam-templates/from-official/:versionId` | `exam.manage` |
| `POST /academies/:id/examinations/from-template` | `examination.create` and `exam.manage` |

### Changes to existing code

- `examinations`: accept a template version, store snapshot and setting sources, expose BE-08 settings, check certification status, complete the clone.
- `ai`: fix BE-12 and BE-13, use one validated result shape, record prompt version, stop self-approval.
- `platform-governance`: exams per certification, source policies, taxonomy writes.
- Decide whether approving an AI result stays as a step. Recommendation: "accept as draft" instead, so there is one approval, on the template.

## 5. Security

- Lock published versions in the database as well as in code.
- Copying to an Academy must run in tenant context; read the official row through the released-only policy, not through the admin connection.
- Uploaded documents: keep type and size limits. Treat their text as untrusted data in AI prompts.
- Any fetching must go through `ssrf-guard` with a fixed list of permitted sites and must re-check each redirect.
- Add rate and cost limits per AI task; entitlement checks for Academy use exist already.
- Record every decision in the audit log. Do not log document contents.

## 6. Tests needed

- Rule tests for every publish rule, including "unknown value must be empty".
- Two-Academy isolation tests on every new table.
- Attempts to change a published version, directly in the database too.
- Creating an exam from a template, then publishing a newer template: the exam must not change.
- Author cannot publish; AI draft cannot be published directly.
- Domain counts always add up to the total.
- Existing suites: exam creation without a template must pass unchanged.
