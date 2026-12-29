# Certification templates: current-state audit

Date: 2026-12-29. Branch `dev`, commit `4be4183`. Analysis only: no code, schema, data or configuration was changed.

How it was checked: source code was read, the live database was queried read-only, and existing documents were compared with the code. Nothing was run in a browser for this audit. Statements marked **(read, not reproduced)** come from reading code only.

## 1. Summary

The platform has three separate pieces that do not connect:

| Piece | Where it lives | State |
|---|---|---|
| A. Full template model and "create exam from template" flow for Academies | Browser prototype: `src/types/certifications.ts`, `src/services/blueprints/`, `src/services/examTemplates/`, `src/services/examCreation/`, `src/features/vendor/examinations/` | Detailed and well designed, but works on browser storage. Its catalogue is now empty. |
| B. Real examination building | Backend: `backend/src/modules/examinations/` | Works through the API. Every value must be typed in. No screen uses it. |
| C. AI blueprint discovery and review | Backend: `backend/src/modules/ai/`; admin screens: `src/features/admin/blueprints/` | Real workflow with a simulated AI. Produces domains and weights only. Exam creation does not use its output. |

**There is no reusable exam template in the backend.** The admin screen called "Examination Templates" shows AI discovery requests (`src/features/admin/blueprints/templates.tsx:1-8`), not templates an exam can be created from.

## 2. Live data

| Table | Rows | Note |
|---|---:|---|
| `certification_authorities` | 9 | AWS, Cisco, CompTIA, EC-Council, ISACA, ISC2, Microsoft, PeopleCert, PMI. All active, none with a logo or country. |
| `certifications` | 25 | All platform-owned and active. Only 2 have an official exam link (PMP, CCNA). 9 have no code. |
| `industries` / `categories` / `certification_levels` | 1 / 9 / 6 | Seeded |
| `blueprint_discovery_requests` | 6 | PMP approved, CCNA generated, four empty drafts (AWS SAA, AZ-104, Security+, ITIL 4) |
| `blueprint_draft_versions` | 8 | Only 4 contain domains (PMP ×2, CCNA ×2) |
| `blueprint_source_documents` | 0 | No source file is stored for any of them |
| `ai_generation_jobs`, `ai_usage_records`, `ai_prompt_templates` | 0 | No AI job has ever run here |
| `academies` | 1 | |
| `examinations`, `examination_versions`, `questions`, `question_banks`, `academy_certification_associations` | 0 | |

**The one approved template was not verified.** PMP version 2 was approved by a misclick during manual testing, and it was later decided to leave it approved (`docs/CERTIFICATION_REFERENCE_DATA_RESTORE_REPORT.md` §7). The restored data itself shows no human-verified field: the research it came from has no reviewer, 11 of its 28 identity, parameter and rule fields still need verification, one of them because of an unresolved conflict. Its evidence ids (for example `EV-PMP26-03`) point to records that exist only in the backup folder, not in the database. **It must not be treated as an official template without a real review.**

## 3. Certification authorities

| Question | Finding | Evidence |
|---|---|---|
| Implemented? | Yes, end to end | `CertificationAuthority`, `backend/prisma/schema.prisma:493` |
| How managed? | Create, edit, activate, deactivate; no delete | `certification-authorities.service.ts:37-136`; permission `authority.manage` |
| Can PMI, AWS, Microsoft, Cisco, ISACA be registered? | Yes, already present. New ones need no code change. | Live data |
| Central registry? | Yes, one global table; Academies can read but not write | `GRANT SELECT … TO app_user` in migration `20261225050150_certification_management` |
| Super Admin configurable? | Yes. **Platform Admin can also manage it.** | `roles.catalogue.ts:111, 157` |
| Metadata | Name, short name, code, type, description, website, logo link, country, contact email and phone | Same model |
| Logo | A link field only; no upload, no record of permission to use it | Same model |
| Industries | One industry and nine categories, belonging to certifications rather than authorities | `Industry`, `Category` |

Gaps:
- No list of approved source websites and no record of an authority's usage terms.
- Taxonomy is read-only: `taxonomy.service.ts` has only `listCategories` and `listLevels`. The permission `taxonomy.manage` exists but no endpoint uses it.
- **Deactivating an authority has no effect on new exams.** `CERTIFICATION_AUTHORITY_AND_TEMPLATE_MANAGEMENT.md` says it blocks them, but no code checks authority status in the certification, examination or AI modules.

## 4. Certification catalogue

| Capability | State | Evidence |
|---|---|---|
| Certifications under authorities | Implemented. Platform rows must have an authority, Academy rows must have an Academy. | `schema.prisma:593` and check constraint |
| Categories | Implemented, one level, no subcategories | `Category` |
| Levels and specialisations | Partial. `level` is free text and not linked to `certification_levels`. No specialisation field. Live values "Foundational", "Fundamentals", "Core" and "Practitioner" are not in the levels table. | `schema.prisma:593` |
| Codes | Implemented, unique among platform certifications | Partial unique index |
| Status | `draft`, `active`, `inactive`, `archived` | `certifications.service.ts:157` |
| Versions and effective dates | **Missing** | No columns |
| Retirement | **Missing** as a dated event. `archived` is the closest. | |
| Several exams per certification | **Missing.** One certification has one code. A certification that needs two exams, or whose exam code changes, cannot be modelled. | |
| Link to templates | Indirect only, through `blueprint_discovery_requests.certification_id` | `schema.prisma:4442` |
| Academy-owned certifications | Implemented with tenant isolation | `academy-certifications.service.ts`, row-level security policy `certifications_tenant_isolation` |
| Academy offers a platform certification | Implemented | `AcademyCertificationAssociation`, `schema.prisma:643` |

`examinations.service.ts:138` accepts any existing certification id. It does not check that the certification is active or that the Academy offers it.

## 5. Exam templates

### 5.1 Capabilities

| Capability | Backend | Browser prototype |
|---|---|---|
| Entity | None. The planned `certification_templates` tables were deferred and never built (`schema.prisma:4198-4216`). | `StandardExamTemplate` and versions |
| Create, edit | AI output only; no manual entry, no correction | Yes (`blueprints/editing.ts`, `workflow.ts:72`) |
| Verify each field | No | Yes (`workflow.ts:39`) |
| Resolve conflicts | No | Yes (`workflow.ts:90`) |
| Assign, share | No | Published versions visible to all Academies |
| Version | Yes, for AI drafts | Yes, with change log |
| Ownership | Platform or Academy, for AI drafts | Platform |
| Approval | Yes: `under_review` → `approved` or `rejected` | Draft → Researched → Needs Review → Verified → Published → Superseded |
| Reuse when creating an exam | **No** | Yes (`createExamFromBlueprint.ts`) |
| Clone | Only inside the same examination (`examination-blueprints.service.ts:173`) | Via new drafts |
| Archive | Yes | Yes |
| Delete | No | No |
| Academy-specific saved templates | **No** | **No.** The Academy "Exam templates" page is a fixed list of starter types (`home.tsx:384`, constant `TPL`). |

### 5.2 What each model can hold

"Exam version" is `ExaminationVersion` with its sections and rule: one exam's own configuration, not a template. "AI draft" is `BlueprintDraftVersion`.

| Setting | Exam version (real) | AI draft (real) | Prototype template |
|---|---|---|---|
| Total questions | Yes, required | No | Yes, plus scored, unscored and range |
| Duration | Yes, required | No | Yes |
| Passing score | Yes, required (marks or %) | No | Yes, can be "not disclosed" |
| Scoring method | `simple_pass_fail` or `weighted_domain`; **API can only create the first** | No | Yes |
| Question types | Per section and per pool | No | Yes |
| Domains and weights | Section tag, plus rule weights (**no API to set them**) | Yes | Yes, plus ranges |
| Topics | No | Yes, as objectives | Yes |
| Sections | Yes | No | Yes |
| Section timing | Stored, **not enforced** | No | Yes |
| Negative marking | Stored and scored, **no API to set it** | No | Yes |
| Partial credit | Yes, stored, settable and scored | No | Yes |
| Randomisation | Questions and options. Questions are shuffled across the whole exam, so sections mix. | No | Yes |
| Difficulty distribution | Per section | No | No |
| Navigation rules | **No** | No | Yes |
| Breaks | **No** | No | Yes |
| Instructions | Yes | No | Yes |
| Attempt limits | Yes | No | No |
| Availability dates | Stored and checked, **no API to set them** | No | No |
| Exam code, effective dates | Exam code only | No | Yes |
| Per-field source and verification | No | Only as unvalidated JSON in restored rows | Yes |

Evidence: `schema.prisma:1853` (exam version), `schema.prisma:4511` (AI draft), `create-blueprint.dto.ts`, `examination-sessions.service.ts:138-170` (shuffle) and `assembleDelivery` (sections delivered without timing), `objective-scoring.ts`, `scoring-engine.ts`.

`ExaminationVersion.officialBlueprintSnapshot` is misleadingly named. It holds the exam's own sections, questions and rule at publishing, not anything official (`examination-blueprints.service.ts:380`).

### 5.3 Protection of finished versions

- Published exam versions are locked by a database trigger. **The trigger was not extended** when negative marking and availability were added later, so those columns, and the snapshot, are not protected.
- Approved AI drafts are locked by a trigger for domains, weights and status.

## 6. How an Academy creates an exam

### 6.1 Through the backend

```mermaid
flowchart TD
  A[Academy user] --> B[Pick a certification id<br/>not checked: active, offered]
  B --> C[POST examinations<br/>name, code, type, language]
  C --> D[POST blueprints<br/>questions, marks, duration, pass mark typed in]
  D --> E[POST sections, one by one<br/>name, domain, count, marks, types, difficulty]
  E --> F[POST questions or question pools]
  F --> G[validate]
  G -->|errors| E
  G --> H[submit-review]
  H --> I[approve by someone other than the author]
  I --> J[publish: pools drawn once, version locked]
  J --> K[Candidates can take it]
```

| Step | Answer |
|---|---|
| 1. Start | `POST /academies/:academyId/examinations`, permission `examination.create` |
| 2. Certification choice | A certification id is required |
| 3. Uses templates? | No |
| 4. Exam structure | Typed in, `create-blueprint.dto.ts` |
| 5. Domains | One free-text tag per section |
| 6. Questions | Chosen one by one, or by pool rules (banks, tags, difficulty, type) |
| 7. Scoring | Pass mark and partial credit; always simple pass/fail |
| 8. Validation | Counts, marks, duration, difficulty and types are cross-checked |
| 9. Review | Required; the author cannot approve their own exam (`examinations.service.ts:324`) |
| 10. Publishing | `POST …/publish` with permission `exam.grade`; `examination.publish` exists but is not used here |
| 11. Later changes | New version cloned inside the same exam |

### 6.2 Through the screens

No file under `src/features/vendor` calls the backend's examination, question or certification API. Exams are kept in browser storage (`VendorWorkspace.tsx`, header comment and `useKeep`).

- **Custom path:** a seven-step wizard with well over 50 inputs (`wizard.tsx`, `evaluation.tsx`, `availability.tsx`).
- **Standard path:** choose authority → certification → template → mock settings → draft (`standardCreate.tsx`). It reads the browser catalogue. All five files in `src/data/seed/certifications/` are empty arrays, and the admin screens now write to the backend instead. **An Academy therefore currently finds no template to choose.**

### 6.3 What is typed in that a template could supply

| Typed in today | Template could supply | Stays with the Academy |
|---|---|---|
| Exam code reference, certification domain, category | Yes | Own exam name and internal code |
| Total questions, duration | Yes, when officially stated | Shorter mock values |
| Sections: names, counts, order, timing | Yes | Changes for own mock |
| Domain names, codes, topics and weights | Yes | |
| Questions per domain | Yes, calculated from weights | Overrides |
| Question types | Yes | Limits of own question bank |
| Navigation, breaks | Yes (needs new engine support) | |
| Scoring method, passing score | Only when published; often it is not | Own mock pass mark |
| Negative marking, partial credit | Only when published | Own mock rule |
| Candidate instructions | Partly | Own text |
| Questions, pools, banks | **Never** | Always |
| Price, availability, attempts, eligibility, access code | No | Always |

### 6.4 Why Academies enter values by hand

1. The backend has no template to select, and an exam has no field to record one.
2. The approved AI result has no duration, question count, scoring or format.
3. An Academy cannot read platform results: the row-level security policy on `blueprint_discovery_requests` allows only the owning Academy or the requester, and no Academy endpoint returns platform rows.
4. The screens that do offer templates use an empty browser catalogue.

## 7. AI discovery as built

| Step | State | Evidence |
|---|---|---|
| Request for a certification | Works; platform certifications by platform roles only | `blueprint-discovery.service.ts:57` |
| Finding sources online | **None.** Files are uploaded by hand (PDF, DOCX, TXT, up to 20 MiB). | `uploadSource`, line 119 |
| Text extraction | `pdf-parse`, `mammoth`; no OCR, no web pages | `document-extraction.service.ts` |
| AI | **Simulated only.** Finds headings with a pattern, at most 12 domains, fixed confidence. No live provider is registered. | `simulated-ai-provider.service.ts`, `ai-provider-registry.service.ts:23-55` |
| Provider choice | Per task by configuration (`AI_PROVIDER`, `AI_MODEL_*`) | `configuration.ts` |
| Output | Domains, weights, objectives, flags | `ai-provider.interface.ts` |
| Review | Submit, approve, reject, archive | `reviewDecision`, line 267 |
| Usage and cost records, prompt versions | Tables and APIs exist; discovery does not record the prompt version | `blueprint-discovery.processor.ts` |

Defects found (read, not reproduced):

| # | Defect | Where |
|---|---|---|
| D1 | **The admin detail page is likely to fail on any newly generated result.** The page expects `weight.state`, `topics` and text flags; the worker writes `weightPct`, `objectives` and object flags. Only the restored rows match the page. | `templates.tsx:22-30, 102-117, 230-232` against `ai-provider.interface.ts:69` |
| D2 | Regenerating a `generated` result always fails: `requestRegeneration` allows it, `start` refuses it. | `blueprint-discovery.service.ts:170-186, 224` |
| D3 | The person who requested a result can approve it. | `reviewDecision` |
| D4 | After archiving, the request still names the archived version as current. | `archiveVersion` |
| D5 | Every uploaded file is marked "official" by the screen, whatever it is. | `templates.tsx:172` |
| D6 | Job failures are swallowed, so the queue never retries. | `blueprint-discovery.processor.ts` |
| D7 | The list always shows 0 versions, because the list API does not return them. | `templates.tsx` |
| D8 | No retry button after a failed or rejected run. | `templates.tsx` |

## 8. Roles

| Permission | Holders | Used by an endpoint? |
|---|---|---|
| `authority.manage`, `certification.manage` | Super Admin, Platform Admin | Yes. `certification.manage` also approves AI results. |
| `certification.template.create` | Super Admin only | **No** |
| `certification.template.verify`, `.publish` | Super Admin, Template Reviewer | **No** |
| `taxonomy.manage` | Super Admin, Platform Admin | **No** |
| `certification.create`, `examination.create`, `exam.manage` | Academy Owner, Administrator, Manager (Examination Manager holds `exam.manage`) | Yes |
| `ai.use` / `ai.review` | Academy authors / Reviewer, Owner, Administrator | Yes |

The role model for a governed template library is already designed and seeded. It has no feature behind it.

## 9. Reusable parts

- **Backend:** authority and catalogue module, exam versioning and approval, exam validation, AI provider interface, prompt versions, usage records, BullMQ worker, private file storage, address-safety guard for outgoing requests (`common/security/ssrf-guard.ts`), notifications, audit log, tenant isolation, unused template permissions.
- **Frontend rules:** field states, evidence model, publish blockers, question-content detection, domain allocation, mock settings, snapshot and "official versus Academy" marking. These are plain TypeScript with no screen code, so they can be ported to the backend.
- **Prototype screens:** `standardCreate.tsx`, `standard.tsx`, `domains.tsx`.
- **Research data:** the backup has 57 source citations for PMP and CCNA. Useful as a starting point for manual verification, not as verified data.
