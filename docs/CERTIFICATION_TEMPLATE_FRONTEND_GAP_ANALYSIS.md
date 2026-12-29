# Certification templates: frontend gap analysis

Date: 2026-12-29. Read from code; no screen was run or changed.

## 1. Main point

The admin catalogue screens use the real API. **Everything in the Academy's exam area still uses browser storage**, and no file under `src/features/vendor` calls the examination, question or certification API. Connecting that area is a larger task than adding template screens, and template use by Academies depends on it.

## 2. Super Admin screens

| Needed | Exists today | Gap | Work |
|---|---|---|---|
| Authority registry | `blueprints/authorities.tsx`, real API | Source rules; logo permission | Extend |
| Certification catalogue | `blueprints/catalogue.tsx`, real API | Exams per certification, dates, retirement; level as a list; taxonomy management | Extend |
| Official blueprint library | `blueprints/templates.tsx` shows AI requests under the name "Examination Templates" | Real templates: manual entry, all fields, versions | New; reuse layout |
| AI discovery dashboard | `blueprints/discovery.tsx`, real API | Source choice within the authority's rules, live provider state | Extend |
| Discovery job history | API has job and usage records | No screen for runs, errors or cost | New |
| Draft review | Domains read-only; approve or reject whole version | Edit, decide each field, side by side with the source | New |
| Source verification | Upload only | Document details, quoted passage, page, conflicts | New |
| Approval workflow | Submit, approve, reject, archive | Checklist of what blocks publishing; separate publisher | Extend |
| Version management | Version list | Compare versions, supersede, effective dates | New |
| Retired certifications | Archive action | Retirement dates, affected Academies and exams | New |

## 3. Academy screens

| Needed | Exists today | Gap | Work |
|---|---|---|---|
| Browse official templates | `standardCreate.tsx`, `standard.tsx` | Uses an empty browser catalogue | Reconnect to API |
| Select certification | Authority → certification → version steps | Same | Reconnect |
| View blueprint details | Yes, with states and sources | Same | Reconnect |
| Create mock from blueprint | Full, short and by-domain formats | Creates a browser exam | Reconnect to `from-template` |
| Customise | Yes, with "official" and "Academy" marks | Same | Reconnect |
| Save custom template | **No** | | New |
| Manage own templates | **No.** "Exam templates" is a fixed starter list (`home.tsx:384`). | | New |
| Exam wizard | Yes | Browser only. Offers eight evaluation methods; the backend has two. | Reconnect; hide what the backend cannot do |
| Question banks and questions | Yes | Browser only | Must be connected first |

### Wizard options the backend cannot store

Section-weighted, scaled, rubric, readiness and hybrid evaluation; domain thresholds; navigation modes; access code; session timeout; waiting period between attempts; per-attempt question draws. The backend draws pool questions once, when the exam is published, so every candidate gets the same set.

These must be hidden, or built in the backend. They must not appear to work when they do not.

## 4. Defects in current admin screens (read, not reproduced)

| # | Defect | Location | Priority |
|---|---|---|---|
| FE-01 | Detail page likely fails on newly generated results, because the worker's data shape differs | `templates.tsx:22-30, 102-117, 230-232` | High, before any AI use |
| FE-02 | Uploaded files are always marked official | `templates.tsx:172` | High |
| FE-03 | Version count always 0 in the list | `templates.tsx` | Low |
| FE-04 | Authority may show as "—" | `templates.tsx:157` | Low |
| FE-05 | No retry after failure or rejection | `templates.tsx` | Medium |
| FE-06 | Approval is easy to trigger by accident and shows no checklist. This has happened once already, with PMP. | `templates.tsx` | High |

## 5. Reuse

| Part | Plan |
|---|---|
| `src/types/certifications.ts` | Basis for the API contract |
| `src/services/blueprints/validation.ts`, `workflow.ts`, `editing.ts` | Move the rules to the backend; keep light checks in the browser |
| `src/services/examCreation/createExamFromBlueprint.ts` | Move to the backend; keep the preview calculation |
| `src/services/examCreation/demoPublication.ts`, simulated research adapter | Do not carry into real screens |
| `standardCreate.tsx`, `standard.tsx`, `domains.tsx` | Keep the design, replace the data source |
| `admin/blueprints/kit.tsx`, shared admin components | Reuse |

## 6. Design notes

- Use one word per concept: "Official template", "My templates", "AI proposals". Rename the current "Examination Templates" page when real templates arrive.
- Show state in words: "Not published by the authority", never an empty box or 0.
- Mark every value: Official, Platform suggestion, or Set by Academy.
- Put the source passage next to the value being checked.
- Publishing needs a checklist and a typed confirmation.
- Tell Academies about newer versions with a choice to create a new exam version. Never change their exam for them.

## 7. Proposed structure

```mermaid
flowchart TD
  subgraph Admin[Super Admin: Certification Management]
    A1[Authorities and source rules]
    A2[Certifications and exams]
    A3[Official templates]
    A4[AI proposals and job history]
    A5[Review queue]
  end
  subgraph Academy[Academy: Examinations]
    B1[Official templates]
    B2[My templates]
    B3[Create exam]
    B4[Exams]
  end
  A1 --> A2 --> A3
  A4 --> A5 --> A3
  A3 -->|published only| B1
  B1 --> B3
  B1 -->|adapt| B2 --> B3 --> B4
```
