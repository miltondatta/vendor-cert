# Milestone 01 Report — Existing Codebase Audit, Backend Architecture, and Owner-Decision Refinement

Status: **complete**, read-only (no application source changed), uncommitted pending user review. This report supersedes the first-pass version: it covers both the original audit/architecture work and the subsequent refinement pass that incorporated the owner's six binding decisions. The original pass's findings are preserved throughout this document set, not deleted — this report states what changed and why, rather than presenting the refined state as if it had always been the plan.

## 1. Owner decisions incorporated

All six decisions from the refinement brief were incorporated into the documentation (full text, implications and deferred items: `MILESTONE_01_ARCHITECTURE_DECISIONS.md`):

1. **Corporate Workspace is a required, first-class business domain**, equal in tenant-isolation rigor to Academy — not optional, not conditional. A Corporate employee uses Candidate functionality on the same `users` identity, never a duplicate account.
2. **Academy identity consolidation**: one canonical `academies` table with `academy_id`; every legacy frontend identifier (`ORG-*`, `v-*`, and others) is preserved via a new `academy_legacy_identities` mapping table, not discarded or migrated away. The frontend is not modified.
3. **Five platform-level RBAC roles** (Super Admin, Platform Admin, Template Reviewer, Platform Support, Finance Administrator), each with a full permission boundary, separation-of-duties rule and audit requirement, all enforced server-side.
4. **Subscription architecture designed now; billing policy deferred.** One shared engine serves Academy and Corporate subscribers; proration, grace periods, cancellation refunds and tax treatment are explicitly left to a later commercial milestone.
5. **AI Blueprint Discovery scaffolded, not implemented.** Job lifecycle, retry/attempt history, provider interface and audit trail are designed; no real AI provider is selected, no credential is referenced, and a job can never auto-publish or auto-verify a template — only produce a draft for human review.
6. **`academyId`/`academy_id` naming convention**, with the frontend's own `vendorId`/`orgId` fields left untouched; the mapping between them is documented, not implemented as a frontend change.

## 2. Architectural changes made

- **Module boundary added:** a `corporate` module (accounts, departments, employees, entitlement units, assignments, campaigns), sharing its RBAC and subscription plumbing with the `identity` and new `subscriptions` modules rather than duplicating either (`BACKEND_ARCHITECTURE.md` §1).
- **AI provider abstraction formalized** as its own architecture section: a `DiscoveryProvider` interface with one concrete, non-production implementation (`SimulatedDiscoveryProvider`); real-provider selection is out of scope for this milestone (`BACKEND_ARCHITECTURE.md` §14).
- **Tenant-context enforcement detail added at the architecture level**, not just the database level: every background-job handler opens its own transaction and sets tenant context via `SET LOCAL`, since a worker process serves many tenants over its lifetime and has no safe "current tenant" to assume (`BACKEND_ARCHITECTURE.md` §7, `DATABASE_DESIGN.md` §11).
- **Multi-context authorization** is now an explicit, named mechanism (not an implicit consequence of the schema): a caller's JWT lists every tenant context they hold; the server resolves which one applies to a request from the tenant id in the URL path, never from a client-asserted header or body field (`RBAC_DESIGN.md` §3, `API_SPECIFICATION.md` §1/§3).
- **API surface grew from 20 to 21 modules**: the new §21 Corporate Management section, plus an active-context resolution endpoint (`/me/contexts`) added to §3.

## 3. Database relationships corrected

- **Certification model normalized (owner decision §2.A):** the first pass's two separate tables (`certifications` for platform-global, `certifications_custom` for Academy-owned) are merged into one `certifications` table discriminated by `owner_type` (`platform`/`academy`). A trigger prevents a `certification_templates` row from ever referencing an academy-owned certification, so "Academies must not modify global definitions" and "Custom Certification must not require a global template" are both structural guarantees rather than conventions (`DATABASE_DESIGN.md` §2.A).
- **Examination relationships made explicit end-to-end:** `examinations.certification_id` is now always required (never conditionally null), documenting the full Academy → Academy Certification → Examination → Examination Version → Examination Section → Examination Question → Question Version chain, with Standard and Custom examinations sharing one execution model (`DATABASE_DESIGN.md` §2.B, §4, §6).
- **Financial integrity tightened:** `payment_transactions` now carries a required `order_line_id`; `orders` gained a polymorphic `buyer_type`/`buyer_id` (candidate or corporate); a new `processed_webhook_events` table makes payment-webhook processing idempotent against gateway retries (owner decision §2.C), documented alongside the explicit trade-off that this buyer relationship is trigger-enforced, not FK-enforced, because Postgres has no native "FK to one of two tables" (`DATABASE_DESIGN.md` §8).
- **Multi-tenant isolation detailed at the connection level (owner decision §2.D):** a new §11 specifies transaction-scoped `SET LOCAL` (never session-level `SET`) for `app.current_academy_id`/`app.current_corporate_id`, explicitly stating that Prisma does not automatically provide tenant isolation and that a connection-pool-reused connection must never retain a prior request's tenant context; a separate `BYPASSRLS` `app_admin` role is defined for legitimate cross-tenant platform reporting (`DATABASE_DESIGN.md` §11).
- **Examination/question immutability pinning chain made explicit:** once a question version is referenced by a published exam, both it and the exam version become immutable by trigger; candidate responses and results always reference the exact versions presented, so historical results stay reproducible after a template or exam is later superseded (`DATABASE_DESIGN.md` §2.E, `BUSINESS_LOGIC.md` §4/§11).
- **Corporate database model completed:** `corporate_accounts`, `corporate_departments`, `corporate_employees` (required, unique FK to `users` — no duplicate identity), `corporate_entitlement_units`, `corporate_assignments` (creates exactly one `entitlements` row on confirmation, traceable via `entitlements.source_ref_id`), `corporate_campaigns`, `corporate_analytics` (`DATABASE_DESIGN.md` §10).
- **Shared subscription/feature-entitlement model:** `subscriptions`/`subscription_history`/`feature_entitlements` now use `subscriber_type`/`subscriber_id` so Academy and Corporate share one engine instead of two parallel schemas (`DATABASE_DESIGN.md` §8).

(Exact total table count is intentionally not restated as a single number here — the certification-model merge removes a table while the legacy-identity, discovery-retry, webhook-idempotency, shared-subscription and Corporate tables add several; `DATABASE_DESIGN.md` and `DATABASE_ERD.md` are the authoritative current list rather than a count that would go stale the next time either document changes.)

## 4. Corporate capabilities included

Per Decision 1, the following are now documented as required, non-optional backend capabilities, matching the frontend's already-built Corporate workspace:

- Account registration/management, profile, department management, employee management (`corporate_departments`, `corporate_employees`).
- Corporate-specific RBAC: nine roles, fourteen permissions, scoped separately from Academy and Platform roles (`RBAC_DESIGN.md` §1.4).
- Bulk exam purchases (`orders.buyer_type='corporate'`), entitlement-unit management (`corporate_entitlement_units`), assignment to employees (`corporate_assignments`), and — critically — corporate exam access that reuses the ordinary Candidate execution path with **no duplicate user identity**: a confirmed assignment creates exactly one `entitlements` row against the employee's existing `users.id`.
- Corporate reporting, analytics and financial reporting (`corporate_analytics`, `/corporate/:id/analytics`, `/corporate/:id/reports/:reportId`, `/corporate/:id/finance`).
- Team management, and a dedicated bulk-purchase→assignment→candidate-attempt workflow (Workflow I, `WORKFLOW_DESIGN.md`).
- Tenant isolation for `corporate_id` enforced with the same three-layer rigor as `academy_id` — application guard, Postgres RLS, and a mandatory CI isolation-test suite with an equal, not reduced, test count (`SECURITY_REQUIREMENTS.md` §23).
- Corporate is scheduled in the roadmap as a required milestone (M14) with its RBAC/identity foundation pulled forward into M03, not left as an unscoped or conditional afterthought (`BACKEND_MILESTONE_PLAN.md`).

## 5. Commercial and AI decisions remaining deferred (by design, not by omission)

These are intentionally **not** decided in this milestone, per Decisions 4 and 5 — designing them now would mean inventing policy the owner explicitly withheld:

- Billing-cycle timing and proration rules for subscription upgrades/downgrades.
- Grace-period length and behavior for a `past_due` subscription before features are revoked.
- Cancellation refund rules and detailed tax treatment.
- Final payment gateway selection/configuration for recurring subscription billing.
- Selection of a real AI Blueprint Discovery provider, its cost controls, and its citation/evidence requirements beyond what the scaffolded `discovery_jobs`/`discovery_job_attempts` tables already capture.

Each of these is called out at its relevant point in `BUSINESS_LOGIC.md` §9, `WORKFLOW_DESIGN.md` Workflow H, `API_SPECIFICATION.md` §17, and `BACKEND_MILESTONE_PLAN.md` M11, so a later implementer cannot mistake "architecture designed" for "policy decided."

## 6. Documents updated

All 12 original files were reviewed; the following were substantively revised in this refinement pass (full rewrite or multi-section edits): `DATABASE_DESIGN.md`, `DATABASE_ERD.md`, `RBAC_DESIGN.md`, `API_SPECIFICATION.md`, `BUSINESS_LOGIC.md`, `WORKFLOW_DESIGN.md`, `SECURITY_REQUIREMENTS.md`, `FRONTEND_BACKEND_MAPPING.md`, `BACKEND_ARCHITECTURE.md`, `BACKEND_MILESTONE_PLAN.md`, `README.md`, and this report. `BACKEND_CODEBASE_AUDIT.md` was left as the preserved original audit evidence, with short status-update annotations added next to the two findings the owner's decisions have since resolved (Corporate scope, §3 item 3 and §6 item 1) — the original finding text itself was not rewritten or deleted. One new file was created: `MILESTONE_01_ARCHITECTURE_DECISIONS.md`, recording all six decisions verbatim with their implications and deferred items.

## 7. Open questions remaining

Three of the original milestone's open questions are **resolved** by the owner's decisions and are no longer open: Corporate scope (Decision 1), the `academyId` naming convention (Decision 6), and Platform Admin role separation (Decision 3). The following remain genuinely open, carried forward because the brief asks that ambiguities be documented rather than invented away:

1. **Academy-registration resubmission path:** whether a rejected applicant may resubmit under the same `academy_id`/application or must start a new one (`WORKFLOW_DESIGN.md` Workflow A).
2. **Multi-currency academies:** whether an Academy may hold more than one settlement currency simultaneously — not modeled anywhere in the audited frontend (`BUSINESS_LOGIC.md` ambiguity 1).
3. **Archived-exam re-attempt policy:** whether a candidate's entitlement remains attemptable once the Academy's examination is later archived (`BUSINESS_LOGIC.md` ambiguity 2).
4. **Retroactive commission application:** whether commission rules can ever be applied to already-recorded transactions — currently treated as frozen at transaction time, a design choice rather than a confirmed rule (`BUSINESS_LOGIC.md` ambiguity 3).
5. **Discovery job retry tuning:** `max_attempts` and the backoff interval between retries are left as configuration, with no frontend precedent or brief guidance for a specific count or delay (`WORKFLOW_DESIGN.md` Workflow J).

None of these five block Milestone 02/03 — they are either cosmetic workflow edge cases or values naturally set when the relevant milestone is implemented, not foundational schema/RBAC questions.

## 8. Readiness for final approval

**Ready.** Every item in the refinement brief's acceptance criteria (§10) and document-consistency checklist (§8) has been addressed: all six decisions are incorporated and traceable to specific document sections; the database refinements (§2.A–F of the brief) are each documented with their reasoning; Corporate is represented consistently across `DATABASE_DESIGN.md`, `DATABASE_ERD.md`, `RBAC_DESIGN.md`, `API_SPECIFICATION.md`, `WORKFLOW_DESIGN.md`, `SECURITY_REQUIREMENTS.md` and `FRONTEND_BACKEND_MAPPING.md` with no remaining "pending"/"conditional" language; Standard/Custom certification handling is consistent end-to-end; every financial transaction traces to an order line; subscription and AI deferrals are stated explicitly and consistently rather than quietly decided in one document and left vague in another; and the roadmap reflects all six decisions, including the Corporate RBAC-seeded-in-M03 dependency this revision introduced.

## 9. Readiness for Milestone 02

**Yes — Milestone 02 (Backend Foundation and Environment Setup) can safely begin once the user approves this refinement.** Nothing in Milestone 02's scope (NestJS scaffold, Docker Compose, CI, empty Prisma schema/migration tooling) depends on any of the five remaining open questions in §7 above. This report, and this milestone, stop here: no Milestone 02 implementation work, frontend change, package installation, migration, or commit has been performed as part of this refinement, consistent with the brief's strict execution rules.

## Documentation inventory

All 12 required files plus this report, the new decisions record, and the index, under `docs/backend/`:

`BACKEND_CODEBASE_AUDIT.md` · `BACKEND_ARCHITECTURE.md` · `DATABASE_DESIGN.md` · `DATABASE_ERD.md` · `API_SPECIFICATION.md` · `BUSINESS_LOGIC.md` · `RBAC_DESIGN.md` · `WORKFLOW_DESIGN.md` · `FRONTEND_BACKEND_MAPPING.md` · `SECURITY_REQUIREMENTS.md` · `BACKEND_MILESTONE_PLAN.md` · `MILESTONE_01_ARCHITECTURE_DECISIONS.md` · `MILESTONE_01_REPORT.md` (this file) · `README.md`.

## Git branch and working tree status

Branch `backend` throughout both the original pass and this refinement; the working tree remains clean except for new/modified files under `docs/backend/` — no file under `src/`, `magicpath/`, `public/`, `scripts/`, or the pre-existing `docs/` was changed, no package was installed, and nothing was committed by this work.

## Final acceptance checklist

| Requirement | Status |
|---|---|
| Repository comprehensively audited | Done (original pass) |
| Frontend modules inventoried | Done (original pass) |
| Mock data / simulated functionality identified | Done (original pass) |
| Backend architecture proposed and justified | Done, refined with AI provider abstraction and tenant-context worker detail |
| Database design documented | Done, refined per owner decisions §2.A–F |
| ERD created | Done, refined to match |
| API specifications documented | Done, refined with Corporate section and active-context pattern |
| RBAC architecture documented | Done, refined with five platform roles and multi-context resolution |
| Multi-tenancy strategy defined | Done, refined with connection-pooling hazard mitigation |
| Business workflows documented | Done, refined with Corporate and AI-discovery workflows |
| Frontend-to-backend mapping complete | Done, Corporate reclassified from pending to required |
| Security requirements documented | Done, refined with connection-pool and webhook-idempotency detail |
| All 15 backend milestones reviewed and planned | Done, Corporate (M14) made non-conditional |
| All six owner decisions incorporated | Done — see §1 above |
| Original audit findings preserved | Confirmed — no finding deleted, only annotated where resolved |
| No existing source code changed | Confirmed |
| No backend functionality implemented | Confirmed |
| No Milestone 02 work performed | Confirmed |

## Recommendation

**Milestone 01 (including this refinement) is ready for final approval, and Milestone 02 can safely begin once that approval is given.** No blocking open question remains; the five items in §7 are normal implementation-time decisions, not architectural blockers.
