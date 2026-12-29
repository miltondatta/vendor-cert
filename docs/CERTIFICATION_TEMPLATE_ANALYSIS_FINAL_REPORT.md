# Certification exam blueprint and template library: final analysis report

Date: 2026-12-29. Branch `dev`, commit `4be4183`. Analysis only. Implementation waits for approval.

Supporting documents in `docs/`:

| Document | Content |
|---|---|
| `CERTIFICATION_TEMPLATE_CURRENT_STATE_AUDIT.md` | What exists, with evidence |
| `CERTIFICATION_EXAM_BLUEPRINT_REQUIREMENTS.md` | Rules, workflows, decisions |
| `CERTIFICATION_TEMPLATE_DATABASE_GAP_ANALYSIS.md` | Proposed data model |
| `CERTIFICATION_TEMPLATE_BACKEND_GAP_ANALYSIS.md` | Services and APIs |
| `CERTIFICATION_TEMPLATE_FRONTEND_GAP_ANALYSIS.md` | Screens |
| `AI_BLUEPRINT_DISCOVERY_ARCHITECTURE.md` | AI design and technology |
| `CERTIFICATION_SOURCE_AND_IP_ASSESSMENT.md` | Source terms and legal questions |
| `CERTIFICATION_TEMPLATE_IMPLEMENTATION_ROADMAP.md` | Phases |

## 1. Conclusion

The authority registry and catalogue are real and solid. **A reusable exam template does not exist in the backend.** A detailed version exists in the browser prototype, but its catalogue is empty and it is not connected. AI discovery has a real review workflow around a simulated AI, and exam creation does not use its result.

The feature is feasible with the current technology. The library should be built first with manual entry. AI should come later as a help for reviewers, because several authorities forbid robots or AI use of their content.

## 2. Architecture

### Today

```mermaid
flowchart TD
  subgraph Admin screens
    A1[Authorities, Certifications]
    A2["'Examination Templates'<br/>= AI requests"]
  end
  subgraph Academy screens
    B1[Standard creation and wizard]
    B2[(Browser storage<br/>catalogue empty)]
  end
  subgraph Backend
    C1[Governance API]
    C2[AI discovery API<br/>simulated AI]
    C3[Examinations API]
  end
  A1 --> C1
  A2 --> C2
  B1 --> B2
  C2 -. "not connected" .- C3
  B1 -. "not connected" .- C3
```

### Proposed

```mermaid
flowchart TD
  SRC[Official documents] --> RULE{Source rule}
  RULE -->|AI allowed| AI[AI extraction in existing worker]
  RULE -->|not allowed| MAN[Manual entry]
  AI --> DR[Draft with evidence]
  MAN --> DR
  DR --> REV[Field review] --> PUB[Published by another person]
  PUB --> LIB[(Official template versions, locked)]
  LIB --> ACA[Academy copy, optional]
  LIB --> EX[Exam version with snapshot]
  ACA --> EX
  EX --> FLOW[Existing review, publish, delivery, scoring]
  LIB --> MON[Review reminders and permitted checks]
  MON --> DR
```

### Core data

```mermaid
erDiagram
  AUTHORITY ||--o{ CERTIFICATION : issues
  CERTIFICATION ||--o{ CERTIFICATION_EXAM : requires
  CERTIFICATION_EXAM |o--o{ TEMPLATE : described_by
  ACADEMY |o--o{ TEMPLATE : owns
  TEMPLATE ||--|{ TEMPLATE_VERSION : has
  TEMPLATE_VERSION ||--o{ DOMAIN : contains
  TEMPLATE_VERSION ||--o{ FIELD_RECORD : describes
  FIELD_RECORD ||--o{ EVIDENCE : supported_by
  TEMPLATE_VERSION |o--o{ EXAM_VERSION : used_by
```

The existing data model stops at `AUTHORITY` and `CERTIFICATION`, with `EXAM_VERSION` linked to a certification only through its exam. The existing and proposed workflows are drawn in the audit (§6.1) and the requirements (§5).

## 3. The 18 questions

1. **Are reusable templates already supported?** No, not in the backend. In the prototype, yes, with an empty catalogue.
2. **What can they configure?** Nothing in the backend. The prototype covers identity, size, time, domains, sections, formats, navigation, breaks and scoring. AI results cover domains, weights and topics. The full comparison is in the audit, §5.2.
3. **Why do Academies enter values manually?** There is no template to select, exams cannot record one, approved AI results lack the needed fields, and Academies cannot read them.
4. **What can be reused?** Authorities, catalogue, exam versions and approval, AI interface and worker, storage, audit, isolation pattern, unused template permissions, and the prototype's rules and screens.
5. **What is missing?** Template tables and API, exam link, field evidence, manual entry, Academy templates, source rules, monitoring, live AI, and a connection between Academy screens and the backend.
6. **How should official templates be maintained?** As locked versions, drafted by the platform, verified field by field against a stored source, published by a second person, with a review date.
7. **How can AI collect and structure information?** From documents a person supplies, where the source permits it. AI returns fields with quotes; code checks the quotes; the result becomes a draft.
8. **How is accuracy verified?** By a person comparing each value with the source passage. Confidence never counts as proof.
9. **How does the Super Admin approve and publish?** An 8-step process with a checklist, using permissions that already exist but are not used.
10. **How do Academies customise without changing the original?** They get a full copy linked to the exact official version. The database refuses writes to the original.
11. **How are custom Academy templates supported?** The same tables with an Academy owner and row-level security.
12. **How are versions maintained?** Numbered and dated, never overwritten or deleted. Exams store the version and a snapshot.
13. **How are changes identified?** Review reminders first, then official APIs, then page checks where permitted. A change creates a proposal only.
14. **Which database entities are needed?** Ten tables for the library, one for monitoring, a later one for question mapping, and additions to source documents and exam versions.
15. **Which backend and frontend changes?** One new module and extensions to three; new library, review and "My templates" screens; connection of the Academy exam area.
16. **Which technology and AI approach?** The existing backend, worker, queue and storage, plus one replaceable language model provider. No n8n, crawler, browser automation or vector database.
17. **What are the risks?** See section 5.
18. **What is the sequence?** Decisions and fixes → catalogue → official library → Academy connection and use → AI → monitoring.

## 4. Gap analysis

Classes: **F** fully implemented · **P** partially implemented · **N** not integrated · **M** missing · **R** requires redesign · **T** requires additional technology · **B** requires business decision.

### Overview

| # | Feature | Class | Priority |
|---|---|---|---|
| G01 | Authority registry | F (source rules M) | Medium |
| G02 | Certification catalogue | P | High |
| G03 | Official template library | M | High |
| G04 | Academy use of official templates | N | High |
| G05 | Academy exam area on the backend | N | High |
| G06 | Exam keeps its template version | M | High |
| G07 | Verification and evidence | P, R | High |
| G08 | Approval roles | P, B | High |
| G09 | Academy custom and adapted templates | M | High |
| G10 | Scoring settings needed by templates | P | High |
| G11 | AI extraction | P, T | Medium |
| G12 | AI result display | R | High |
| G13 | Source rules and legal basis | M, B | High |
| G14 | Monitoring of changes | M | Medium |
| G15 | Section timing, navigation, breaks | P, B | Medium |
| G16 | Question-to-domain mapping | P | Medium |
| G17 | Existing PMP approval | B | High |
| G18 | Taxonomy management | P | Low |
| G19 | Tenant isolation, audit, file storage | F | None |

### Details

**G01 Authority registry**
- Current: create, edit, activate and deactivate work. Files: `platform-governance/certification-authorities.*`. Entity: `certification_authorities`. API: `/certification-authorities`. Screen: `blueprints/authorities.tsx`.
- Gap: no source rules; status not enforced for new exams.
- Business impact: a deactivated authority can still be used. Technical impact: small addition.
- Solution: source rules table, status checks.

**G02 Certification catalogue**
- Current: certifications, categories, codes and status. Files: `certifications.service.ts`, `academy-certifications.service.ts`. Entities: `certifications`, `categories`, `certification_levels`. API: `/platform-admin/certifications`, `/certifications`. Screen: `blueprints/catalogue.tsx`.
- Gap: no separate exams, dates, retirement or structured level.
- Business impact: exam changes and multi-exam credentials cannot be shown. Technical impact: templates need the exam entity.
- Solution: `certification_exams`.

**G03 Official template library**
- Current: none in the backend; the prototype model is complete. Files: `src/types/certifications.ts`, `src/services/blueprints/`, `src/services/examTemplates/`. Entities: none. API: none. Screen: `blueprints/templates.tsx` shows AI requests only.
- Gap: whole feature.
- Business impact: no standard, repeatable mock exams. Technical impact: new module and tables.
- Solution: Phase 2.

**G04 Academy use of official templates**
- Current: prototype flow. Files: `vendor/examinations/standardCreate.tsx`, `standard.tsx`, `examCreation/createExamFromBlueprint.ts`. Entities and API: none.
- Gap: catalogue empty; no read access; no creation API.
- Business impact: Academies type everything. Technical impact: move rules to the backend.
- Solution: Phase 3B.

**G05 Academy exam area on the backend**
- Current: backend complete for its scope, screens browser-only. Files: `VendorWorkspace.tsx`, `src/features/vendor/**`, `modules/examinations/**`. Entities: `examinations`, `examination_versions`, `questions`. API: `/academies/:id/examinations/**`.
- Gap: no connection; eight evaluation methods shown, two supported.
- Business impact: Academy exams are not saved on the platform. Technical impact: largest dependency.
- Solution: Phase 3A.

**G06 Exam keeps its template version**
- Current: `official_blueprint_snapshot` holds the exam's own content. File: `examination-blueprints.service.ts:380`. Entity: `examination_versions`. API: `…/publish`. Screen: prototype summary in `certMeta.tsx`.
- Gap: no template link or official snapshot.
- Business impact: cannot prove what a mock was based on. Technical impact: additive columns.
- Solution: version id, snapshot and setting sources.

**G07 Verification and evidence**
- Current: whole-version approve or reject. File: `blueprint-discovery.service.ts:267`. Entities: `blueprint_draft_versions`, `blueprint_source_documents`. API: `…/versions/:id/review`. Screen: `templates.tsx`.
- Gap: no editing, field decisions, page reference or conflict handling; 0 source files stored.
- Business impact: "official" cannot be defended. Technical impact: field records and evidence tables.
- Solution: Phase 2.

**G08 Approval roles**
- Current: `certification.manage` covers everything; template permissions unused. Files: `roles.catalogue.ts`, `permissions.catalogue.ts`. Entity: `role_permissions`. API: AI platform routes. Screen: `templates.tsx`.
- Gap: requester can approve; Platform Admin can approve.
- Business impact: no second check. Technical impact: small.
- Solution: use existing permissions, block self-approval.

**G09 Academy custom and adapted templates**
- Current: fixed starter list, `home.tsx:384`. Entities and API: none; clone works only inside one exam.
- Gap: whole feature.
- Business impact: repeated work per exam. Technical impact: same tables as G03 with isolation.
- Solution: Phase 3B.

**G10 Scoring settings**
- Current: the engine supports weighted domains and negative marking. Files: `scoring-engine.ts`, `objective-scoring.ts`, `create-blueprint.dto.ts`. Entities: `examination_versions`, `examination_evaluation_rules`. API: `…/blueprints`. Screen: `evaluation.tsx` (browser).
- Gap: no API sets them; clone loses some; lock trigger does not cover them.
- Business impact: template weights would not affect results. Technical impact: small to medium.
- Solution: Phase 3A.

**G11 AI extraction**
- Current: queue, worker, interface, simulated provider. Files: `modules/ai/**`. Entities: `ai_generation_jobs`, `ai_usage_records`, `blueprint_draft_versions`. API: `/platform-admin/ai/blueprint-discovery`. Screens: `discovery.tsx`, `templates.tsx`.
- Gap: no live provider, page references or full fields.
- Business impact: slower template entry, but no blocker. Technical impact: provider adapter.
- Solution: Phase 4.

**G12 AI result display**
- Current: screen and worker use different data shapes. Files: `templates.tsx:22-30`, `ai-provider.interface.ts`. Entity: `blueprint_draft_versions.domains`. API: `GET …/:requestId`.
- Gap: new results probably cannot be opened (read, not reproduced).
- Business impact: the discovery workflow would stop at review. Technical impact: one shared, validated shape.
- Solution: Phase 0.

**G13 Source rules and legal basis**
- Current: none; uploads are always marked official (`templates.tsx:172`). Entity: `blueprint_source_documents.source_type`. API: `…/sources`.
- Gap: no permission record per source.
- Business impact: legal exposure. Technical impact: rule check before any AI or fetching.
- Solution: Phase 0 and 1.

**G14 Monitoring**
- Current: none. Reusable: repeated jobs in `identity-sync.processor.ts`, notifications, `ssrf-guard.ts`. Entities, API and screens: none.
- Gap: outdated templates would go unnoticed.
- Business impact: Academies sell outdated mocks. Technical impact: small for reminders.
- Solution: Phase 5.

**G15 Section timing, navigation, breaks**
- Current: section duration stored only; one overall time limit. File: `examination-sessions.service.ts`. Entity: `examination_sections`. API: candidate session routes. Screen: wizard options in the browser.
- Gap: not enforced; shuffle mixes sections.
- Business impact: mocks feel different from the real exam. Technical impact: changes to exam delivery, which is sensitive.
- Solution: describe first, enforce later.

**G16 Question-to-domain mapping**
- Current: one free-text tag per question. File: `schema.prisma:1504`. Entity: `questions.domain_tag`. API: question routes. Screen: `domains.tsx` (browser).
- Gap: no reliable link to template domains.
- Business impact: Academies pick questions by hand. Technical impact: mapping table.
- Solution: after 3B.

**G17 Existing PMP approval**
- Current: approved by misclick; no source file; unverified fields. Evidence: restore report §7. Entity: `blueprint_draft_versions`. API: `…/review`. Screen: `templates.tsx`.
- Gap: the status claims more than was checked.
- Business impact: wrong official data if published. Technical impact: none today, because nothing uses it.
- Solution: load as draft and re-verify.

**G18 Taxonomy management**
- Current: read-only. File: `taxonomy.service.ts`. Entities: `industries`, `categories`, `certification_levels`. API: `GET /certification-categories`, `/certification-levels`. Screen: category selection only.
- Gap: no changes without a seed script.
- Business impact: low. Technical impact: small.
- Solution: Phase 1.

**G19 Isolation, audit and storage**
- Current: row-level security, append-only audit and private storage work and are tested. Files: `TenantContextService`, `object-storage.service.ts`. Entities: `audit_logs`, policies. API and screens: used throughout.
- Gap: none; new tables must follow the pattern. No action.

## 5. Risks

| Type | Risk | Level | Control |
|---|---|---|---|
| Legal | Source terms forbid robots, AI input or copying (ISACA, CompTIA, Cisco, AWS site; PMI unverified) | High | Source rules, lawyer, manual default, permission requests |
| Legal | Trademarks and logos imply endorsement | Medium | Text names only, independence notice |
| Legal | AI-generated study questions; CompTIA states it does not authorise this | High for that feature | Separate permission; off by default |
| Technical | Academy exam area is not connected | High | Phase 3A with its own analysis |
| Technical | Template weights shown but not scored | High | Expose weighted scoring before 3B |
| Technical | AI invents values | Medium | States, quote checks, person decides |
| Operational | Too few reviewers for two-person approval | High | Name a second reviewer before Phase 2 |
| Operational | Templates become outdated | Medium | Review dates |
| Operational | Accidental approval, already happened once | Medium | Checklist and confirmation |

## 6. Limits of this analysis

- Screens were read, not run. Display defects are stated as read, not reproduced.
- PMI's terms could not be read. EC-Council, ISC2 and PeopleCert were not checked.
- No AI provider was tested and no cost was measured.
- Phase 3A was sized only by the absence of API calls and option differences; it needs its own analysis.

## 7. Next step

Implementation has not started. Needed first: approval or changes to the roadmap, decisions B1–B7 in the requirements document, and legal advice on the questions in the source assessment.
