# Business Workflow Design

Each workflow below is the backend's version of a flow the frontend already simulates end-to-end (cross-referenced to `docs/BUSINESS_WORKFLOWS.md`'s six workflows and `journeys.ts`'s five demo journeys) or, where noted, a flow the brief requires that has no frontend equivalent yet.

**Revision note (2026-12-25):** adds Workflow I (Corporate bulk purchase and assignment, Decision 1 — previously folded informally into Workflow F) and Workflow J (AI Discovery job lifecycle with retry, Decision 5 detail). Workflow H is updated for the shared subscription model (Decision 4).

## Workflow A — Academy Registration and Approval

Frontend precedent: `BUSINESS_WORKFLOWS.md` Workflow 6 (admin side), journey J4.

```mermaid
flowchart TD
    A[Applicant submits academy-registration form] --> B[Create academy: status=pending + academy_application: status=pending_review]
    B --> C[Upload verification documents to S3]
    C --> D[Platform Admin reviewer assigned]
    D --> E{7-item checklist complete?}
    E -- No --> F[Request more information] --> G[Applicant responds] --> E
    E -- Yes --> H{Decision}
    H -- Approve --> I[academy.status=active, application.status=approved, owner membership activated, notify applicant]
    H -- Reject --> J[application.status=rejected, notify applicant with reason]
```
Ambiguity: the brief does not state whether a rejected applicant may resubmit under the same `academy_id`/application, or must create a new application. Frontend precedent (`AppStatus` enum) allows no resubmission path. **Open question** — flagged, not resolved.

## Workflow B — Certification Template Management

Frontend precedent: `CERTIFICATION_BLUEPRINT_ARCHITECTURE.md`, `MILESTONE_3_DATA_MODEL.md`/`MILESTONE_4_ADMIN_TEMPLATE_MANAGEMENT.md`.

```mermaid
flowchart TD
    A[Platform Admin creates certification + template shell] --> B[Draft version: identity/parameters/rules fields]
    B --> C{AI Blueprint Discovery?}
    C -- Yes --> D[Launch discovery job - see Workflow J for its full lifecycle] --> E[Fields land as state=needs-verification, origin=ai-extraction]
    C -- No --> F[Admin enters fields manually, origin=admin-entry]
    E --> G
    F --> G[Human verifies every known-state field against its cited evidence]
    G --> H{All known fields human-verified\nand every known value has non-rejected evidence?}
    H -- No --> G
    H -- Yes --> I[Submit for review] --> J{Approve?}
    J -- No --> G
    J -- Yes --> K[Publish: version.status=published,\nsupersede prior published version,\ntemplate.published_version_id updated]
    K --> L[Version becomes immutable - DB trigger enforced]
```

## Workflow C — Academy Certification Creation (Standard + Custom)

Frontend precedent: `EXAM_CREATION_INTEGRATION.md`, `BLUEPRINT_QUESTION_ATTACHMENT.md`.

```mermaid
flowchart TD
    A[Academy starts Create Examination] --> B{Path}
    B -- Standard --> C[Browse published templates] --> D[Select template version] --> E[Freeze official_blueprint_snapshot] --> F[Choose mock format: full / short / domain-based] --> G[Draft exam created, structure read-only]
    B -- Custom --> H[Manual wizard: sections, type, rules, evaluation - no template reference] --> G2[Draft exam created, fully editable]
    G --> I[Attach own approved questions per domain, manual or randomized pool]
    G2 --> I2[Attach own approved questions per section, manual or randomized pool]
    I --> J[Validate: blocking on structural deviation for Standard]
    I2 --> J2[Validate: standard checklist, no official-structure concept]
    J --> K[Submit for review]
    J2 --> K
    K --> L{Reviewer ≠ author, approve?}
    L -- Changes requested --> I
    L -- Approved --> M[Publish: version immutable, pool pinned]
```

## Workflow D — Question Bank Management

Frontend precedent: `MILESTONE_6_ACADEMY_QUESTION_INTEGRATION.md`.

```mermaid
flowchart TD
    A[Academy creates Question Bank] --> B[Author creates Question: Draft]
    B --> C[Submit for review]
    C --> D{Reviewer ≠ author approves?}
    D -- Changes requested --> B
    D -- Rejected --> E[Archived or revised]
    D -- Approved --> F[Published - version is now attachable]
    F --> G[Later edit creates a new Draft version;\nprior Published version stays live\nuntil the new one is approved]
    G --> C
```

## Workflow E — Mock Examination Creation

(Detailed configuration sub-flow of Workflow C; separated here because the brief lists it separately.)

```mermaid
flowchart TD
    A[Select certification + template or custom basis] --> B[Configure: sections, duration, navigation rules]
    B --> C[Associate questions: manual selection or randomized pool per section/domain]
    C --> D[Configure evaluation: method, pass rules, domain weights]
    D --> E[Configure availability: immediate or scheduled, access window, eligibility]
    E --> F[Preview: coverage %, missing requirements, deviation warnings]
    F --> G{Validation passes - blocking}
    G -- No --> B
    G -- Yes --> H[Publish: pool pinned, version immutable, product can now reference this version]
```

## Workflow F — Candidate Purchase

Frontend precedent: `BUSINESS_WORKFLOWS.md` Workflow 1, journey J1.

```mermaid
flowchart TD
    A[Browse marketplace] --> B[Add product to cart]
    B --> C[Checkout] --> D{Existing active entitlement for this product?}
    D -- Yes --> E[Reject: already owned, no duplicate purchase]
    D -- No --> F[Payment provider charge]
    F --> G{Payment succeeded?}
    G -- No --> H[order.status=failed, no entitlement created]
    G -- Yes --> I[Transaction: one DB transaction -\norder, order_lines, entitlement,\npayment_transaction with resolved commission rule]
    I --> J[Notify candidate + academy]
    J --> K[Candidate can start an attempt]
```

## Workflow G — Candidate Examination

Frontend precedent: `STANDARD_EXAM_RUNTIME_REPORT.md`, journey J1.

```mermaid
flowchart TD
    A[Start attempt] --> B{Entitlement has attempts remaining\nand is within access window?}
    B -- No --> C[Reject]
    B -- Yes --> D[Server issues attempt: pinned examination_version_id,\nserver-side timer starts]
    D --> E[Candidate answers; PUT /responses per question, autosaved]
    E --> F{Submit or time expires}
    F --> G[Lock attempt: submitted_at set, no further writes]
    G --> H[Server-side evaluation: auto-grade objective items,\nqueue manual-review for essay/short-answer]
    H --> I[examination_results created]
    I --> J[Candidate views result + domain breakdown]
    J --> K[candidate_performance / readiness_reports recomputed async]
```

## Workflow H — Subscription and Revenue

Frontend precedent: `BUSINESS_WORKFLOWS.md` §1 architecture table (Academy finance), journey J5. **No full frontend precedent for the subscription half** — the frontend's `Plan` concept exists as seed data (`PlansSeed`) but no screen manages an academy or corporate account actually subscribing to one; this half of the workflow is designed from the brief alone, refined by Decision 4's shared-engine requirement.

```mermaid
flowchart TD
    A[Academy or Corporate account selects a subscription plan] --> B[Payment provider charge for plan fee]
    B --> C{Succeeded?}
    C -- No --> D[Subscription stays on previous plan / free tier]
    C -- Yes --> E[subscriptions row created/updated - subscriber_type academy or corporate, same engine]
    E --> E2[subscription_history row appended - status transition logged]
    E2 --> F[feature_entitlements recomputed from new plan + existing overrides, same subscriber_type/subscriber_id]
    F --> G[Feature-gated endpoints immediately reflect new limits]
    G --> H[Ongoing: candidate purchases and corporate bulk purchases generate payment_transactions\nand commission as in Workflow F / Workflow I - unaffected by subscription status]
    H --> I[Academy requests payout against accumulated earnings]
    I --> J{Admin reviews}
    J -- Approved --> K[Payout processed, academy_payouts.status=completed]
    J -- Rejected/On hold --> L[Status recorded with reason, academy notified]
```

**Explicitly deferred (Decision 4), not shown as decided in this diagram:** what "Succeeded?" actually charges on a mid-cycle upgrade (proration), how long a `past_due` subscription keeps `feature_entitlements` before downgrading them (grace period), and what a cancellation refunds. The flow above only commits to the *shape* (one shared state machine, feature flags recomputed on every transition) not the *policy numbers*.

## Workflow I — Corporate Bulk Purchase and Assignment *(new — Decision 1, required)*

Frontend precedent: `BUSINESS_WORKFLOWS.md` Workflow 4 (corporate), journey J3.

```mermaid
flowchart TD
    A[Corporate Owner/HR adds employees - each links to an existing or new users row, never a duplicate identity] --> B[Browse marketplace, add product to cart]
    B --> C[Checkout: order.buyer_type=corporate]
    C --> D[One payment_transaction per academy-owned line, same commission engine as Workflow F]
    D --> E[corporate_entitlement_units created, status=available, one per purchased unit]
    E --> F[Training Manager assigns a unit to an employee]
    F --> G[corporate_assignments row created, unit.status=assigned]
    G --> H[Exactly one entitlements row created:\ncandidate_id = employee.user_id, source=organization, source_ref_id=assignment.id]
    H --> I[Employee's Candidate view now shows this entitlement -\nno different from a personally purchased one]
    I --> J[Employee starts attempt - Workflow G, unchanged from here]
    J --> K[Result flows back: corporate_assignments.status updated,\nresulting_entitlement_id already linked, corporate_analytics recomputed async]
```

## Workflow J — AI Blueprint Discovery Job Lifecycle *(new — Decision 5 detail)*

Frontend precedent: `CERTIFICATION_BLUEPRINT_ARCHITECTURE.md`'s discovery-job model (`BlueprintDiscoveryJob`), extended with the retry/execution-history detail the owner requires. **No real provider is implemented by this workflow — see the hard constraint at the end.**

```mermaid
flowchart TD
    A[Platform Admin launches a discovery job for a certification] --> B[discovery_jobs: status=pending, attempt_count=0]
    B --> C[discovery_job_attempts row created: attempt_number=1] --> D[status=running]
    D --> E{Provider run completes?}
    E -- Failed, attempt_count < max_attempts --> F[discovery_job_attempts.outcome=failed, error_summary recorded] --> G[attempt_count += 1] --> C
    E -- Failed, attempt_count = max_attempts --> H[discovery_jobs.status=failed - no further retry]
    E -- Cancelled by admin --> I[discovery_jobs.status=cancelled]
    E -- Succeeded --> J[discovery_job_attempts.outcome=completed, steps_snapshot recorded]
    J --> K[discovery_jobs.status=completed]
    K --> L[Draft certification_template_version created from findings,\nresult_version_id set, conflicts/sources recorded]
    L --> M[Human review takes over - Workflow B from the verification step onward]
```

**Hard constraint (Decision 5), restated:** no path in this diagram reaches `verified` or `published` — step L always produces a `draft`-status version. A Template Reviewer (`RBAC_DESIGN.md` §1.1) must act on it through Workflow B for it to ever become official.

## Open questions surfaced by workflow design

1. **Workflow A:** resubmission path after rejection (see above). Still open — Decision 1–6 do not address it.
2. **Workflow H:** billing-cycle proration, downgrade timing, and grace-period length are unspecified by the brief and explicitly deferred by Decision 4, not merely undemonstrated in the frontend. Flagged for the finance implementation milestone (`BACKEND_MILESTONE_PLAN.md` M11).
3. **Workflow C/E:** what happens to a **published** exam version when its underlying template later gets superseded by a new published version — the frontend's answer (nothing; the exam keeps its frozen snapshot) is adopted here, but the brief does not explicitly confirm this is the desired lifetime behavior for years-old exams on long-superseded templates.
4. **Workflow J:** `max_attempts` and the backoff interval between retries are left as a configuration value, not fixed here — no frontend precedent and no brief guidance exists for a specific retry count or delay.

**Resolved since the first pass:** whether Corporate's purchase/assignment flow is in scope at all — settled by Decision 1 (Workflow I above, no longer an open question).
