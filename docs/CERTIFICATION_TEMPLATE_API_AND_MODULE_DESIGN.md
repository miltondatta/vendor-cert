# Certification templates: API and module design

Date: 2026-12-29. Design only. No endpoint was implemented.

## 1. Modules

One new module is justified. Everything else extends a module that exists.

| Module | Status | Responsibility for this work |
|---|---|---|
| `platform-governance` | Extend | Authorities, certifications, **exams per certification**, **source policies**, taxonomy management |
| `certification-templates` | **New** | All three template types, versions, evidence, review, publishing, Academy copies |
| `examinations` | Extend | Create an exam from a template, keep the snapshot, missing scoring settings, corrected review rules |
| `ai` | Extend | Correct the current defects; later, live extraction |
| `questions` | Extend | Self-approval fix; later, domain mapping |
| `notifications` | Extend | New event types and message templates |
| `audit`, `identity`, `subscriptions` | Use as they are | Audit, roles, plan features |

A separate template module is justified because template lifecycle and ownership belong neither to governance (platform only) nor to examinations (Academy only). A separate service is not: it would need the same database, permissions and transactions.

### Internal structure of `certification-templates`

| Service | Responsibility |
|---|---|
| Official template service | Create, edit drafts, new version, compare |
| Workflow service | Submit, decide fields, verify, publish, suspend, retire. The only place that changes status. |
| Validation | Pure rules, moved from `src/services/blueprints/validation.ts` |
| Academy template service | Custom templates and adapted copies |
| Template catalogue service | What Academies may browse and select |

Creating the exam itself stays in `examinations`, so there is one way to write an exam. Calculation rules move there from `src/services/examCreation/createExamFromBlueprint.ts`.

```mermaid
flowchart LR
  gov[platform-governance] --> tpl[certification-templates]
  ai[ai] -->|"accepted proposal"| tpl
  tpl -->|"released version"| exam[examinations]
  q[questions] --> exam
  tpl --> n[notifications]
  tpl --> aud[audit]
  exam --> aud
```

`certification-templates` never imports `examinations`. This avoids a circular dependency.

## 2. Conventions

Existing conventions apply: prefix `/api/v1`, the `{ success, data | error }` envelope, validated request classes, Swagger annotations, `@RequirePermission`, `@SensitiveWrite()` on decisions.

| Situation | Answer |
|---|---|
| Not signed in / not permitted | 401 / 403 |
| Not found, **or belongs to another Academy** | 404 |
| Wrong state, or changed by someone else meanwhile | 409 |
| Invalid content | 400 with a list of fields |
| Author tries to verify or publish | 403, recorded in the audit log |

- Edits send the `revision` they were based on.
- A status change includes the expected current status in its database condition, so a double click or two reviewers cannot both succeed.
- Lists are paged.

## 3. Platform endpoints

### 3.1 Governance (Phase 1)

| Endpoint | Permission |
|---|---|
| `GET /platform-admin/certifications/:id/exams` | `certification.manage` or `certification.template.view` |
| `POST`, `PATCH …/exams/:examId` | `certification.manage` |
| `POST …/exams/:examId/retire` | `certification.manage` |
| `GET /platform-admin/certification-authorities/:id/source-policies` | `authority.manage` or `certification.template.view` |
| `POST`, `PATCH …/source-policies/:policyId` | `authority.manage` |
| `POST`, `PATCH /platform-admin/taxonomy/…` | `taxonomy.manage` |

### 3.2 Official templates (Phase 2)

Base path: `/platform-admin/certification-templates`

| Endpoint | Permission | Purpose |
|---|---|---|
| `GET /`, `GET /:id`, `GET /:id/versions/:vid` | `certification.template.view` | Browse, including drafts |
| `GET /:id/compare?from=&to=` | `certification.template.view` | Differences between versions |
| `POST /` | `certification.template.create` | Template with a first draft |
| `POST /:id/versions` | `certification.template.create` | New draft from the previous version |
| `PATCH /:id/versions/:vid` | `certification.template.create` | Edit values and structure |
| `PUT …/:vid/fields/:path/evidence` | `certification.template.create` | Attach evidence |
| `POST …/:vid/source-documents` | `certification.template.create` | Upload a document with its origin |
| `POST …/:vid/submit` | `certification.template.create` | Lock and send to review |
| `GET …/:vid/blockers` | `certification.template.view` | What prevents the next step |
| `POST …/:vid/field-decisions` | `certification.template.verify` | Confirm, reject or settle a conflict |
| `POST …/:vid/verify`, `/request-changes`, `/reject` | `certification.template.verify` | Review result |
| `POST …/:vid/publish` | `certification.template.publish` | Release to Academies |
| `POST …/:vid/suspend`, `/reinstate`, `/retire` | `certification.template.publish` | Withdraw or restore |

A publisher who finds a problem in a verified version uses `POST …/:vid/return` (`certification.template.publish`), which leads to `changes_requested`.

### 3.3 AI (Phases 0 and 4)

| Endpoint | Change |
|---|---|
| `POST /platform-admin/ai/blueprint-discovery/:id/regenerate` | New in Phase 0; Academies already have it |
| `GET /platform-admin/ai/blueprint-discovery/**` | Also open to `certification.template.view` |
| `POST …/versions/:vid/review` | Phase 0: requires `certification.template.verify`; the requester is refused |
| `POST …/versions/:vid/create-draft` | Phase 4: turns a proposal into a template draft (`certification.template.create`) |

From Phase 4, "approve" on an AI result is replaced by "create draft". There is then one approval, on the template, and no AI route leads to publication.

## 4. Academy endpoints (Phase 3B)

Base path: `/academies/:academyId/exam-templates`

| Endpoint | Permission |
|---|---|
| `GET /official`, `GET /official/:versionId` | `examination.view` |
| `GET /`, `GET /:id`, `GET /:id/versions/:vid` | `examination.view` |
| `POST /` (custom template) | `exam.manage` |
| `POST /from-official/:versionId` (adapted copy) | `exam.manage` |
| `POST /from-examination/:examinationId` | `exam.manage` |
| `PATCH /:id/versions/:vid`, `POST /:id/versions`, `POST …/publish`, `POST /:id/archive` | `exam.manage` |
| `GET /:id/update-check`, `POST /:id/dismiss-update` | `examination.view` / `exam.manage` |
| `POST /academies/:academyId/examinations/from-template` | `examination.create` **and** `exam.manage` |

- Browsing uses `examination.view`, not `certification.view` as proposed earlier. Examination Managers hold the first but not the second.
- `POST /academies/:academyId/examinations` keeps working without a template, with its present request and response.
- An Academy never calls a platform template endpoint.

## 5. Examination changes (Phase 3A)

| Change | Closes |
|---|---|
| Set scoring method, domain weights, negative marking, availability, enrolment deadline and section pass mark | BE-08 |
| Clone copies all settings and creates new pools without the resolved questions | BE-09, N3 |
| Pool-drawn questions keep a domain | N4 |
| Review and publishing compare the *version's* author | N1 (Phase 0) |
| Editing only in `draft` or `changes_requested`; unpublish leads to a new version, not to reopening | N2 |
| New exam requires an active certification and authority | BE-10 (Phase 1) |
| Publishing uses `examination.publish` | BE-17, decision Q8 |
| Domain-weighted scoring requires a pass mark in percent | N17 |

## 6. Main requests and responses

Shown as concepts, not as final contracts.

**A field in a template response**

```json
{ "value": null, "state": "not_disclosed", "origin": "official_source",
  "verification": "verified", "verifiedOn": "2027-01-20" }
```

For Academies, `verifiedBy`, confidence, notes and quotations are left out. They see source title, link and date.

**Template version for an Academy**

Identity, status, whether it can be selected and why not, effective dates, values as above, domains with topics, sections, sources, change summary, and the independence notice.

**Create an exam from a template**

| Request | Notes |
|---|---|
| template version id | Official or own Academy version |
| name, code | |
| mock format | `full`, `short` or `domain` |
| included domains, question count, duration | For the short and domain formats |
| values for undisclosed fields | Required where an exam needs a value the authority does not disclose, such as the pass mark |

The answer is an exam draft with sections, a planned number of questions per domain, the source of each setting, and a list of what the Academy still has to provide. Questions are never created.

The server reads the template itself and ignores any template values sent by the browser.

**Undisclosed values.** An exam needs total questions, marks, duration and a pass mark. If the template does not know one, the Academy must enter it and it is recorded as an Academy setting. The server may offer a suggestion but never calls it official.

**Publish**

Request: confirmation of the checklist, effective from, note. The answer contains the new status and the number of Academies to be notified. If something blocks publication: 409 with all reasons at once.

## 7. Background jobs

All run in the existing worker on the existing Redis.

| Job | Phase | Rule |
|---|---|---|
| AI extraction | 0, 4 | Failures are thrown so that the queue retries. Running twice must not create two versions. Usage quota is returned only after the last attempt. |
| Template notifications | 3B | Uses the existing record-then-deliver pattern |
| Mark replaced versions as superseded | 2 | Daily; selection does not depend on it |
| Review reminders | 5 | Daily |
| Permitted source checks | 5 | Only where the source policy allows it |

## 8. Notifications

| Event | Recipients |
|---|---|
| `certification_template.submitted` | People who can verify, except contributors |
| `certification_template.verified` | People who can publish, except contributors |
| `certification_template.changes_requested` | Contributors |
| `certification_template.published` (newer version) | Academies with an exam or adapted template based on an older version |
| `certification_template.retired`, `.suspended` | Same; suspension should be mandatory and not possible to switch off |

Within an Academy, holders of `exam.manage` receive the message.

## 9. Integration dependencies

| System | Use | Change |
|---|---|---|
| PostgreSQL | All records | New tables and policies |
| Keycloak | Sign-in | None |
| Redis / BullMQ | Jobs | New job names only |
| SeaweedFS | Source documents, private | New key prefix. The storage service moves out of the AI module so that templates do not depend on AI. |
| Mail server | Notifications | None |
| AI provider | Phase 4 only | To be chosen; key in the backend environment only |
| Microsoft catalogue API | Phase 5, optional | Subject to its terms |

## 10. Compatibility

- Phase 0 and 3A correct behaviour that some callers could rely on, such as editing an approved exam. No real exam exists and no screen uses these routes, so the change is safe now.
- The database column names do not change.
- The prototype's hyphenated states (`not-disclosed`) become underscored in the API. The restored AI drafts keep the old spelling; one mapping function handles both.
