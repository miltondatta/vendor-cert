# Certification templates: security and governance

Date: 2026-12-29. Design only. Decision numbers (Q…) refer to the list in `CERTIFICATION_TEMPLATE_MASTER_ASSESSMENT_REPORT.md`.

## 1. Existing security that stays

Every request passes four checks. This design adds rules inside them and no second permission system.

1. **Sign-in:** Keycloak token, checked by the backend.
2. **Organization:** the person is an active member of the Academy in the address.
3. **Permission:** the role grants the named permission.
4. **Data:** row-level security in PostgreSQL, plus rules in the service.

Which permissions a role has is defined in the backend's role catalogue. Today VCS's own records decide who holds which role, because `AUTHORIZATION_SOURCE` is not set. This design works the same way if Keycloak becomes the deciding source later. No Keycloak change is needed.

## 2. Roles and permissions

### 2.1 Permission changes

| Permission | Change |
|---|---|
| `certification.template.view` | **New**, platform scope: read drafts, evidence, source policies and AI proposals |
| `certification.template.create`, `.verify`, `.publish` | Exist but no endpoint uses them. Now enforced. |
| `examination.publish` | Exists but unused. Now used for publishing exams (Q8). |

One new permission is enough. Academy templates use `examination.view` and `exam.manage`, because they are part of preparing an exam.

### 2.2 Platform roles

| Role | View | Create | Verify | Publish | Source policies |
|---|---|---|---|---|---|
| Super Admin | Yes | Yes | Yes | Yes | Yes |
| Platform Admin | **Add** | **Add** (Q2) | No | No | Yes |
| Template Reviewer | **Add** | No | Yes | Yes | Read |

- Only a Super Admin can grant Template Reviewer. This remains.
- Holding a permission is not enough. The rules in section 4 apply per person and version, also to Super Admins.

### 2.3 Academy roles

| Action | Owner | Administrator | Manager | Examination Manager | Reviewer |
|---|---|---|---|---|---|
| Browse official templates | Yes | Yes | Yes | Yes | Yes |
| Create and adapt templates | Yes | Yes | Yes | Yes | No |
| Create an exam | Yes | Yes | Yes | **No today** (Q8) | No |
| Approve an exam | Yes | Yes | No | No | Yes |
| Publish an exam, today | Yes | Yes | No | No | Yes |
| Publish an exam, proposed | Yes | Yes | No | Yes | No |

Candidates and Corporates have no access to templates. A candidate sees the exam and its independence notice.

## 3. Official template workflow

```mermaid
sequenceDiagram
  participant A as Author
  participant S as Backend
  participant R as Reviewer
  participant P as Publisher
  A->>S: Create draft, enter values, attach evidence
  A->>S: Submit
  S->>S: Lock content, check completeness
  R->>S: Decide each field against its source
  alt Problem found
    R->>S: Request changes
    S-->>A: Draft can be edited again
  else All fields decided
    R->>S: Verify
    S->>S: Refuse if R worked on this version
    P->>S: Publish
    S->>S: Refuse if P worked on it (or verified it, Q1)
    S-->>S: Version locked, Academies notified
  end
```

**A reviewer does not correct values.** If a value is wrong, the reviewer requests changes. Anyone who edits a value becomes a contributor and can no longer verify or publish that version.

### What blocks publication

- A field still marked `needs_verification`, or not decided by the reviewer
- A `known` official value without accepted evidence
- Sources that contradict each other
- Numbers that do not agree: exact weights not totalling 100, ranges that cannot reach 100, scored plus unscored not equal to the total, section times longer than the exam
- Text that looks like exam questions or answers
- No domains
- A source whose policy does not permit the way the value was obtained
- A retired certification exam or an inactive authority

"Not disclosed" and "unknown" do **not** block publication if a reviewer confirmed them. They are shown to Academies as such.

## 4. Separation of duties

| Rule | Enforced in |
|---|---|
| A contributor cannot verify | Service and database |
| A contributor cannot publish | Service and database |
| The verifier cannot publish (strict option, Q1) | Service and database |
| Starting an AI extraction makes a person a contributor | Service |
| The requester of an AI result cannot approve it (Phase 0) | Service |
| Nobody can approve an exam or question version they wrote (Phase 0) | Service |
| AI and background jobs cannot verify or publish | No such route or job; a decision requires a signed-in person |

### Decision Q1: two or three people

The brief says that a reviewer verifies and "a different authorized person publishes". Its decision table says the publisher must be "other than the author". These allow two readings.

| Option | People needed | Effect |
|---|---|---|
| **Strict (recommended)** | 3: author, verifier, publisher | Satisfies both statements |
| Reduced | 2: author, and one person who verifies and publishes | Faster, but one mistake can reach all Academies. This was the earlier proposal. |

Only **one** person has a platform role today. Phases 0 and 1 can be built meanwhile, but no official template can be published until enough people are appointed. There will be no override that lets one person do all steps.

## 5. Tenant isolation

| Risk | Protection |
|---|---|
| An Academy reads another Academy's template | Forced row-level security; answers 404 |
| An Academy changes an official template | No write policy for Academy connections, no endpoint |
| An Academy sees unreleased drafts or evidence | Read policy limited to released versions; evidence is platform-only |
| Copying mixes ownership | The copy runs in the Academy's own context; a trigger checks the source version |
| A background job uses the unrestricted connection | It must select by the organization recorded in the job. N5 shows this was missed once. |
| Another Academy's usage becomes visible | Notification recipients are calculated on the server; Academies never see who else uses a template |

Every new table gets a test in which Academy A tries to read, change and refer to Academy B's data.

## 6. Audit

Decisions must be saved together with their audit entry, or not at all. New code uses `recordIn` inside the transaction and `recordingRefusal` for refused attempts. The existing AI approval changes to this in Phase 0 (N15).

| Recorded | Details |
|---|---|
| Create, edit, submit | Version, changed field names |
| Field decisions | Field, decision, evidence |
| Verify, request changes, reject, publish, suspend, reinstate, retire | Version, note, checklist |
| Refused attempts | Who, which rule |
| Source policy changes | Old and new values |
| Source upload and download | Document, declared origin |
| AI extraction | Model, prompt version, cost |
| Academy copy, exam from template | Official version used |

Not recorded: document contents, quotations, access tokens. Existing request logs already carry an identifier that connects them with audit entries.

## 7. Source governance

**No rule recorded means: a person enters the data, AI is off.** Public access to a page is not permission to scrape it, process it with AI or reuse it commercially.

### Position per authority

From the source assessment of 2026-12-29. This is not legal advice, and terms can change.

| Authority | Collection | AI extraction | AI question generation | Open point |
|---|---|---|---|---|
| PMI | Manual | Off | Off | Terms not readable automatically; a person must read them |
| AWS | Manual | Off; candidate for permission | Off | Does the documentation licence (CC BY-SA 4.0) cover exam guides, and what do its conditions require? |
| Cisco | Manual | Off | Off | "Internal use" wording may limit even manual use |
| Microsoft | Manual; official API for lists | Off | Off | Commercial use |
| ISACA | Manual | **Prohibited without permission** | Off | Also restricts derived works |
| CompTIA | Manual | **Prohibited without permission** | **Off; objected to in its terms** | Clause on storing derived information |
| EC-Council, ISC2, PeopleCert | Manual | Off | Off | **Terms not checked** |

**"Manual" reduces the risk but does not remove it.** Whether facts may be entered by hand and offered in a paid product is the most important open legal question (Q5).

### Rules for content

- Record facts and short titles. Link to the original instead of copying long descriptions.
- Never collect, import, generate from or ask for real exam questions, including remembered ones.
- Source documents are stored privately and never offered to Academies or candidates.
- Do not show an authority's logo without written permission.
- Every template and exam based on one states that it is independent and not endorsed by the authority.
- On a complaint, a template can be suspended at once. Its exams are listed so that Academies can be informed.

### Source labels

The person uploading states where a document comes from. The screen must stop labelling every file "official" (D5). A non-official source cannot support an official value.

## 8. Data protection

| Topic | Rule |
|---|---|
| Personal data in templates | Only the names of staff who worked on them; Academies do not see these |
| Files | Size limit; type checked by content and not only by name (today only the name is checked); processed only in the worker; downloaded through the backend with a permission check and a short-lived link |
| Virus scanning | Not present. Needed before Academies may upload source documents. Files uploaded by platform staff carry less risk. |
| Texts from documents | Treated as data. Instructions inside a document must never influence the AI or the application. |
| AI provider | Before Phase 4: contract without use for training, storage period, region |
| Addresses to be fetched | Only through the existing address guard, from a fixed list, re-checked after each redirect |
| Secrets | Backend environment only |
| Retention | Source files stay as long as a version that cites them exists |

## 9. Main threats

| Threat | Response |
|---|---|
| A Super Admin approves their own work | Per-person rule in service and database |
| Reuse of a colleague's draft to bypass the rule | All contributors count, not only the first author (the lesson from N1) |
| Content changed after review | Locked from submission |
| Two people decide at once | The status is part of the database condition; the second gets 409 |
| Hidden instructions in a document | Fixed output format, quotation checked in code, person decides, AI has no tools |
| Fake "official" document | Declared origin, web address, second person checks against the original |
| Exam questions disguised as topics | Automatic detection and reviewer check |
| Direct database access | Triggers bind the administrator connection too. The owner of the tables could still remove them, so access to that account stays restricted. |

## 10. Exceptions and withdrawal

- **Suspend:** immediate, reason required. One authorized person is enough, since withdrawing reduces risk. Reinstating needs a person other than the one who suspended.
- **Retire:** new exams blocked; existing exams, enrolments and results continue.
- **Correction of a published version:** always a new version.
- If a button is ever labelled "Force …", it uses the application's solid red style. None is planned.
