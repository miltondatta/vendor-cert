# Certification templates: target database design

Date: 2026-12-29. Design only. No migration was created and no schema was changed.

Finding numbers (N…, BE-…) refer to `CERTIFICATION_TEMPLATE_CURRENT_STATE_RECONCILIATION.md` and the earlier gap analysis.

## 1. Principles

1. Extend the existing PostgreSQL database and Prisma schema. No second database.
2. One set of template tables serves all three template types. Ownership columns tell them apart.
3. AI output and templates are separate. An AI result is a proposal; a template version is a reviewed record.
4. The database itself enforces what must never happen: changing a published version, reading another Academy's data, an author publishing their own work.
5. "Unknown" is a recorded state, never zero and never an empty guess.

## 2. Overview

```mermaid
erDiagram
  certification_authorities ||--o{ certifications : offers
  certification_authorities ||--o{ authority_source_policies : "has rules"
  certifications ||--o{ certification_exams : "has exams"
  certification_exams ||--o{ certification_templates : "described by"
  certification_templates ||--o{ certification_template_versions : "has versions"
  certification_template_versions |o--o{ certification_template_versions : "copied from"
  certification_template_versions ||--o{ template_domains : contains
  template_domains ||--o{ template_topics : contains
  certification_template_versions ||--o{ template_sections : contains
  template_sections ||--o{ template_section_domains : covers
  template_domains ||--o{ template_section_domains : "covered by"
  certification_template_versions ||--o{ template_field_records : "state of each field"
  template_field_records ||--o{ template_field_evidence : "supported by"
  blueprint_source_documents ||--o{ template_field_evidence : "cited in"
  authority_source_policies ||--o{ blueprint_source_documents : governs
  certification_template_versions ||--o{ template_reviews : decisions
  certification_template_versions ||--o{ template_version_contributors : "worked on by"
  certification_template_versions |o--o{ examination_versions : "used by"
```

## 3. New tables

Every table has an id and creation time. "Phase" says when it is added.

| Table | Purpose | Phase |
|---|---|---|
| `certification_exams` | Separates a certification from its exams and codes | 1 |
| `authority_source_policies` | What the platform may do with each source | 1 |
| `certification_templates` | The template as a lasting item | 2 |
| `certification_template_versions` | One edition, with its content | 2 |
| `template_domains`, `template_topics`, `template_sections`, `template_section_domains` | Content structure | 2 |
| `template_field_records` | State, origin and verification of each field | 2 |
| `template_field_evidence` | Link from a field to an exact place in a source | 2 |
| `template_reviews` | Decisions; rows can only be added | 2 |
| `template_version_contributors` | Everyone who worked on a version | 2 |
| `source_checks` | Result of each check for changes | 5 |
| `question_topic_mappings` | Links questions to template domains | After 3B |

This is 13 tables for Phases 1–5 and one later. The earlier proposal had 11. The two additions are:

- `template_section_domains`: a section can cover several domains.
- `template_version_contributors`: the database cannot enforce "the author may not publish" from one author column when several people edit a draft.

### 3.1 `certification_exams`

| Field | Notes |
|---|---|
| certification id, code, name | Code unique within an authority where present |
| variant label | For example "Core 1" |
| status | `planned`, `active`, `retiring`, `retired` |
| available from, retires on | Nullable |
| official exam link | |

Ownership follows the certification, so an Academy's own certifications can have exams too.

### 3.2 `authority_source_policies`

| Field | Default |
|---|---|
| authority id, web domain or path | |
| collection mode: `manual_only`, `api`, `approved_fetch` | `manual_only` |
| AI extraction: `not_allowed`, `allowed`, `with_permission` | `not_allowed` |
| AI question generation: same values | `not_allowed` |
| monitoring allowed | No |
| permission reference, licence note, terms link | |
| terms checked by, checked on, next check due | |

If no row exists, the application uses the defaults. A missing rule never means permission.

### 3.3 `certification_templates`

| Field | Notes |
|---|---|
| kind | `official`, `academy_custom`, `academy_adapted` |
| academy id | Empty for official, required for the other two |
| certification exam id | Required for official and adapted, optional for custom |
| title, status | Status: `active`, `archived` |
| dismissed official version id | Lets an Academy hide one "new version available" notice |

One official template per exam, enforced by a partial unique index. A check constraint ties kind to owner.

### 3.4 `certification_template_versions`

| Group | Fields |
|---|---|
| Lineage | template id, academy id, version number, label, supersedes version id, **copied-from version id**, AI draft id |
| Status | status, revision counter, change summary |
| Dates | effective from, effective to, last verified on, next review on, submitted, verified, published |
| Size and time | total questions, minimum, maximum, scored, unscored, duration, section count |
| Format | question types, delivery, languages, navigation, breaks |
| Scoring | method, passing score, unit, negative marking, partial credit |
| Sources | frozen list of source titles, links and dates that Academies may see |

- All content fields may be empty; `template_field_records` says why.
- `academy id` repeats the template's owner so that isolation rules stay simple. A trigger keeps the two equal.
- The revision counter prevents two editors from overwriting each other.

### 3.5 Structure tables

- **Domains:** code, name, order, weight, weight minimum and maximum, official question count, suggested mock count, `domain_key`.
- **Topics:** domain, optional parent topic, code, short title, order.
- **Sections:** name, order, duration, question count.

`domain_key` stays the same when a domain continues in the next version. It lets questions keep their mapping.

### 3.6 `template_field_records`

| Field | Values |
|---|---|
| field path | For example `duration_minutes` or `domain:<key>.weight` |
| state | `known`, `unknown`, `not_disclosed`, `not_applicable`, `needs_verification` |
| origin | `official_source`, `ai_extracted`, `platform_recommendation`, `academy_setting` |
| verification | `unverified`, `verified`, `rejected`, `conflict` |
| verified by, verified at, AI confidence, note | |

When a reviewer confirms an AI-extracted value against the source, its origin becomes `official_source`. The AI origin remains visible through the AI draft and the review history.

### 3.7 `template_field_evidence`

Field record, source document, page or section, short quotation, whether the quotation was found in the source, reviewer, decision. Only platform staff can read it.

## 4. Changes to existing tables

| Table | Change | Phase |
|---|---|---|
| `blueprint_source_documents` | Add policy id, authority id, web address, title, publisher, revision, publication and retrieval dates, file hash, page map. Make the request id optional so manual templates can cite documents. | 1 |
| `blueprint_draft_versions` | Lock fully once reviewed; lock content under review (N9) | 2 |
| `examination_versions` | Add template version id, official version id, template snapshot, setting sources, mock format, all optional | 3B |
| `examination_sections` | Add template domain key, optional | 3B |
| `examination_versions` lock | Cover all fields in N10 | 3A |

Not changed:

- `certifications.code` stays. It is the certification's short name; exam codes move to `certification_exams`.
- `official_blueprint_snapshot` keeps its name and its present meaning: the exam's own final content at publication. **It is not a snapshot of the official template**, despite the name. The new `template_snapshot` holds that.

## 5. Why not reuse an existing table

| Candidate | Reason |
|---|---|
| `blueprint_draft_versions` | Holds raw AI output as one JSON field, belongs to an AI request, and has no field states, dates or publishing step |
| `examination_versions` | Belongs to an Academy, requires question counts, marks and duration, and is linked to attempts and results |

## 6. Version states

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> in_review: submit
  in_review --> changes_requested: reviewer
  changes_requested --> draft: edit
  in_review --> rejected: reviewer
  in_review --> verified: reviewer
  verified --> changes_requested: publisher
  verified --> published: publisher
  published --> superseded: newer version takes effect
  published --> retired: exam withdrawn
  published --> suspended: legal or accuracy problem
  suspended --> published: reinstated
  suspended --> retired
```

- Content is editable only in `draft`. Submitting locks it. This avoids repeating N2.
- From `published` on, only status, end date, verification dates and next review date can change.
- Academy templates use a shorter path: `draft` → `published` → `superseded` or `retired`. No platform approval is needed. The Academy's exam still goes through its own review.

### Which version an Academy can choose

A version is selectable when it is `published`, today is within its effective dates, and its exam is not retired. This is calculated when asked, so a late background job cannot offer the wrong version.

Publishing a new version sets the previous version's end date in the same transaction, with the template row locked. Two published versions of one template therefore never overlap. If an authority offers an old and a new exam at the same time, they normally have different codes and so are separate `certification_exams` rows.

## 7. Snapshots

| Snapshot | Taken when | Contains | Can change |
|---|---|---|---|
| `template_snapshot` | The exam version is created from a template | Template and version ids, label, all values with their states, domains, topics, sections, source titles and links. No quotations. | Never |
| `setting_sources` | Same, updated while the exam is a draft | For each setting: official, platform suggestion or Academy | Locked at publication |
| `official_blueprint_snapshot` (existing) | Publication | The exam's final sections, questions and scoring rule | Locked at publication |

To move an exam to another template version, the Academy creates a new exam version. An existing one is never re-pointed.

For an adapted template, the exam stores both the Academy's version and the official version it came from.

## 8. Tenant isolation

| Data | Academy can read | Academy can write |
|---|---|---|
| Released official versions and their structure | Yes | No |
| Unreleased official versions, evidence, quotations, source files, reviews | No | No |
| Source policies and checks | No | No |
| Own templates | Yes | Yes |
| Another Academy's templates | No | No |

"Released" means published, superseded, retired or suspended. The last three can be read by an Academy but not selected for new exams.

- Row-level security is enabled **and forced** on every new table that holds or could hold Academy data.
- `app_user` has no write policy on official rows. A programming error therefore cannot change them.
- A trigger checks that "copied from" refers to a released official version or one of the Academy's own.
- An Academy id is always taken from the verified request context, never from the request body.

## 9. Rules enforced by the database

| Rule | Method |
|---|---|
| Published versions and their children cannot change or be deleted | Triggers; these also bind the administrator connection |
| `unknown`, `not_disclosed`, `not_applicable` have no value | Check in a trigger at submission |
| A verifier or publisher is not a contributor | Trigger on `template_reviews` |
| The publisher is not the verifier, if strict separation is approved (decision Q1) | Same trigger |
| `published` needs a verification and a publication decision for that version | Trigger on status change |
| Reviews and checks cannot be edited or deleted | Privileges and trigger, as for `audit_logs` |
| A used template version cannot be deleted | Restricting foreign key |

Everyone who creates, edits or runs AI extraction for a version is added to `template_version_contributors` in the same transaction.

## 10. Indexes

- Versions: template and number (unique); status and effective dates; next review date.
- Templates: academy and status; exam and kind.
- Field records: version and field path (unique).
- Exam versions: template version and official version, to find who must be notified.

Expected volume is small: hundreds of templates and thousands of field records. No partitioning or search engine is needed.

## 11. Migration approach

1. **Name new migrations after `20270101090000`** (N14). Otherwise a new database applies them in the wrong order.
2. **Only add** in Phases 1–3: new tables, optional columns, stronger triggers. Existing exam creation works unchanged with the new columns empty.
3. One migration per phase step, reviewed as SQL, including grants and security policies.
4. Test on a separate database first, never first on the shared one.
5. Take a backup before applying, and rehearse the restore.
6. To undo: turn the feature off and leave the added tables in place. Do not drop tables that hold data.

### Existing data

| Data | Plan |
|---|---|
| Certifications with a code (16) | Propose one exam row each. A person confirms it; nothing is created automatically as fact. |
| Certifications without a code (9) | No exam row until a person records the code |
| PMP version 2 | Archive after approval (decision Q4). Not carried into the template library. |
| CCNA, other AI drafts | Stay as history. Not converted. |
| Browser-stored exams and templates | Demonstration data. Not migrated. |
| Exams | None exist |

## 12. Differences from the earlier proposal

| Topic | Earlier | Now |
|---|---|---|
| Tables | 11 | 13, see section 3 |
| Published exam lock | Extend in the template phase | Extend in 3A, before Academies have data |
| Two valid versions at once | "Dates decide" | No overlap inside one template; separate exams cover the changeover |
| Question generation permission | Mentioned in the source assessment only | A separate field in the source policy |
