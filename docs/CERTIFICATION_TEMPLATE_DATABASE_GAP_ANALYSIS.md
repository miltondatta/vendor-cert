# Certification templates: database gap analysis

Date: 2026-12-29. Logical proposal only. No migration was written or run.

## 1. Existing tables

| Table | Use for this feature | Gap |
|---|---|---|
| `certification_authorities` | Reuse as is | Source rules missing |
| `industries`, `categories`, `certification_levels` | Reuse | `certifications.level` is not linked to levels; no subcategory |
| `certifications` | Reuse as is | No exam entity, dates or retirement |
| `academy_certification_associations` | Reuse as is | None |
| `blueprint_discovery_requests` | Reuse as the AI job request | `current_version_id` stays set after archiving |
| `blueprint_source_documents` | Extend | No web address, title, publication date, retrieval date, file hash or page positions |
| `blueprint_draft_versions` | Reuse as raw AI output, kept separate from official data | Unvalidated JSON in two different shapes; domains and weights only |
| `examinations`, `examination_versions` and children | Reuse; add a template link | No template reference; lock trigger misses later columns; no navigation or breaks |
| `ai_generation_jobs`, `ai_usage_records`, `ai_prompt_templates` | Reuse | Discovery does not record its prompt version |
| `question_banks`, `questions` | Reuse | One free-text `domain_tag` per question; no link to a template domain |
| `audit_logs` | Reuse | None |

### Why not extend `blueprint_draft_versions` into the template?

It would be the smallest change, but it is the wrong home:
- It means "what an AI produced". Rules 10 and 11 need that kept apart from what a person verified.
- Manual entry has no AI job, and custom Academy templates may have no certification.
- Domain content is unvalidated JSON, so the database cannot link a question or section to a domain.

### Why not reuse `examination_versions`?

It belongs to one Academy's exam and requires question count, duration, marks and pass mark to be filled in. An official template must be able to say "not disclosed".

The names below follow the family that was originally planned and deferred (`schema.prisma:4198-4216`), and match the existing `certification.template.*` permissions.

## 2. Proposed model

```mermaid
erDiagram
  certification_authorities ||--o{ certifications : issues
  certification_authorities ||--o{ authority_source_policies : "allows sources"
  certifications ||--o{ certification_exams : "requires"
  certification_exams |o--o{ certification_templates : "described by"
  academies |o--o{ certification_templates : "owns (Academy kinds)"
  certification_templates ||--|{ certification_template_versions : has
  certification_template_versions |o--o{ certification_template_versions : "based on / supersedes"
  certification_template_versions ||--o{ template_domains : contains
  template_domains ||--o{ template_topics : contains
  certification_template_versions ||--o{ template_sections : contains
  certification_template_versions ||--o{ template_field_records : "state per field"
  template_field_records ||--o{ template_field_evidence : "supported by"
  source_documents ||--o{ template_field_evidence : "quoted in"
  authority_source_policies |o--o{ source_documents : governs
  certification_template_versions ||--o{ template_reviews : "decided in"
  blueprint_draft_versions |o--o{ certification_template_versions : "proposed"
  source_documents ||--o{ source_checks : "monitored by"
  certification_template_versions |o--o{ examination_versions : "used by"
```

`source_documents` is `blueprint_source_documents` extended, not a second file table.

## 3. Entities

### 3.1 `certification_exams` (new)

- **Purpose:** separates a credential from its exams and codes.
- **Key fields:** certification id, code, name, status (`planned`, `active`, `retiring`, `retired`), available from, retires on, official exam link.
- **Relationships:** many per certification. **Owner:** same as the certification. **Isolation:** through the certification.
- **Versioning:** none; content changes are template versions.
- **Migration note:** one row can be created per existing certification that has a code. Certifications without one get a row only when a person confirms the code.

### 3.2 `certification_templates` (new)

- **Purpose:** the template as a lasting item; its content is in versions.
- **Key fields:** kind (`official`, `academy_custom`, `academy_adapted`), owner type, academy id, certification exam id, title, status, current published version id.
- **Rules:** official ⇒ no academy id and an exam id; Academy kinds ⇒ academy id; custom ⇒ exam optional. One official template per exam.
- **Isolation:** Academy rows only for their Academy; official rows readable by all Academies only when they have a released version.

### 3.3 `certification_template_versions` (new)

- **Purpose:** one fixed edition.
- **Key fields:** template id, version number, label (for example an authority's own version name), status, effective from and to, last verified on, change summary, supersedes version id, based-on version id, source draft id, author, publisher, dates.
- **Content fields, all nullable:** exam code as printed, total questions, minimum and maximum questions, scored, unscored, duration, question types, navigation, breaks, scoring method, passing score and unit, negative marking, partial credit, languages, delivery.
- **Versioning:** numbered within the template; locked once published. Only status, dates of withdrawal and the superseded mark may change.

### 3.4 `template_domains`, `template_topics`, `template_sections` (new)

- **Purpose:** content structure as real rows, so sections, questions and scoring can refer to it.
- **Domain fields:** version id, code, name, order, weight, weight minimum and maximum, official question count, suggested mock count.
- **Topic fields:** domain id, parent topic id, code, title, order.
- **Section fields:** version id, name, order, duration, question count, domain links.
- **Locked** with their version.
- A stable `domain_key` is carried across versions when a domain continues, so question mappings survive an update.

### 3.5 `template_field_records` (new)

- **Purpose:** state, origin and verification for each field, without a column set per field.
- **Key fields:** version id, field path (for example `duration_minutes` or `domain:<id>.weight`), state, kind (official, AI-extracted, platform suggestion, Academy setting), verification status, verified by and at, AI confidence, note.
- **Rule:** `unknown`, `not_disclosed` and `not_applicable` require an empty value.

### 3.6 `template_field_evidence` (new)

- **Purpose:** links a field to an exact place in a stored source.
- **Key fields:** field record id, source document id, page or section, quoted text (short), quote match result, reviewer, decision.
- Two sources with different values create a conflict flag that blocks publishing.

### 3.7 `authority_source_policies` (new)

- **Purpose:** what the platform may do with each source, as data.
- **Key fields:** authority id, web domain or path, collection mode (`manual_only`, `api`, `approved_fetch`), AI processing (`not_allowed`, `allowed`, `with_permission`), AI permission reference, monitoring allowed, licence note, terms link, terms checked by and on, next check date.
- **Default for a new source:** `manual_only` and AI `not_allowed`.

### 3.8 `source_documents` (extend `blueprint_source_documents`)

- **Add:** source policy id, web address, title, publisher, document revision, publication date, retrieval date, retrieved by, content hash, page map, supersedes document id.
- **Change:** the request id becomes optional, so manually entered templates can cite documents too.

### 3.9 `template_reviews` (new) and `source_checks` (new)

- `template_reviews`: append-only decisions (submitted, changes requested, verified, published, suspended, retired) with person, time and note. Follows `examination_reviews`.
- `source_checks`: date, method, result (`unchanged`, `changed`, `unreachable`), old and new hash, resulting draft. One row per check.

### 3.10 `examination_versions` (extend)

- **Add:** template version id (nullable, delete restricted), template snapshot, setting sources (official, suggested or Academy, per setting), mock format.
- **Add to sections:** template domain id (nullable). The existing `domain_tag` remains.
- **Later, if enforced in delivery:** navigation mode and breaks.
- **Fix:** extend the lock trigger to negative marking, availability and snapshots. Availability may need to stay changeable by decision.
- Keep `official_blueprint_snapshot`; document its real meaning. Renaming can wait.

### 3.11 Question mapping (later)

`question_topic_mappings`: question id, `domain_key` or topic, mapped by. Needed to pick questions by domain automatically.

## 4. Ownership and isolation

| Data | Read | Write |
|---|---|---|
| Source policies, checks, field evidence of unpublished versions | Platform | Platform |
| Official versions: published, superseded, retired, suspended | All Academies | Platform |
| Official versions: draft, in review, verified, rejected | Platform | Platform |
| Academy templates and versions | Owning Academy | Owning Academy |

Row-level security is required on every new table. Child tables take their rule from the version, as `question_versions` does today. Academies get no write grant on official rows, so a code error cannot change them.

Also required: an Academy row's based-on version must be an official published version or belong to the same Academy. A trigger should enforce this, like the existing consistency triggers.

## 5. Reuse or new

| Need | Decision |
|---|---|
| Authority, certification, taxonomy, association | Reuse |
| Exam per certification | New table |
| Template and versions | Two new tables |
| Domains, topics, sections | Three new tables |
| Field state and evidence | Two new tables |
| Source rules and checks | Two new tables |
| Review decisions | One new table |
| Source files | Extend existing |
| AI requests, output, usage, prompts | Reuse |
| Exam link | Extend existing |

Eleven new tables: ten for the library and one (`source_checks`) only for monitoring. Question mapping would add one more later.

## 6. Data migration notes

- Every change is additive. No table or column is dropped.
- There are no exams or questions yet, so no exam data needs converting.
- The PMP and CCNA rows may be copied into **draft** template versions. None should start as published.
- Keep the 8 existing AI drafts unchanged as history.
- Existing exams, if any exist by then, keep an empty template link.
