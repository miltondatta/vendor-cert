# Milestone 01 — Architecture Decisions (Owner-Approved)

Recorded 2026-12-25. These six decisions are **final and binding** on every other document in `docs/backend/`. Where a decision changes something Milestone 01's first pass proposed, the earlier reasoning is kept in place in the other documents (not deleted) and marked superseded, so the audit trail of *why* the design changed stays readable.

## Decision 1 — Corporate Workspace is a first-class domain

Corporate is no longer conditional. It stands alongside Platform Administration, Academy and Candidate as a fourth business domain, with its own tenancy (`corporate_id`), its own RBAC scope, and a non-optional place in the milestone roadmap.

**Required capabilities (binding):** account registration/management, profile management, department management, employee management, corporate-specific RBAC, bulk examination purchase, entitlement management, assignment of entitlements to employees, corporate examination access, corporate reporting/analytics, corporate financial reporting, corporate team management.

**Identity implication:** a Corporate employee is a `users` row, exactly like an Academy member or a standalone Candidate — never a second, duplicate identity. The same person can hold a `corporate_employees` membership **and** a Candidate-scoped `user_roles` row simultaneously; their examination attempts, entitlements and results live under their one `user_id` regardless of which context assigned the entitlement. See `DATABASE_DESIGN.md` §10 and `BUSINESS_LOGIC.md` §14 for the enforcement detail.

**Tenant isolation:** `corporate_id` is a tenant-scoping column with exactly the same three-layer enforcement as `academy_id` (application guard, Postgres RLS, CI isolation test sweep) — not a lighter-weight approximation. See `RBAC_DESIGN.md` §3 and `SECURITY_REQUIREMENTS.md` §23.

**Roadmap implication:** Corporate identity/RBAC scaffolding moves into the identity milestone (M03); a dedicated Corporate milestone (M14, now **required**, not conditional) still covers accounts, departments, employees, bulk purchase and assignment. See `BACKEND_MILESTONE_PLAN.md`.

## Decision 2 — Academy identity consolidation, with legacy identity preserved

One canonical entity, `academies`, canonical identifier `academy_id` (Postgres) / `academyId` (TypeScript/API). This was already Milestone 01's recommendation (`BACKEND_CODEBASE_AUDIT.md` §6.3); the refinement is **how** the frontend's existing `ORG-*`, `v-*` and other identifiers are preserved rather than discarded.

**Mechanism:** a new `academy_legacy_identities` table (`DATABASE_DESIGN.md` §3) holds one row per legacy identifier, each pointing at the one canonical `academy_id` it was consolidated into. Nothing is renamed or dropped — every `ORG-2001`/`v-2001`-style id a frontend record carries today resolves, through this table, to the same canonical row. This is a **mapping table**, not a migration that rewrites frontend data (the frontend is not modified in this milestone, per the owner's rule).

**Scope boundary:** this decision governs the *backend's* schema and naming only. Whether the frontend's own internal `vendorId`/`orgId` fields are ever renamed to match is explicitly out of scope here (Decision 6, below) and remains a later, separate call.

## Decision 3 — Five platform-level system roles

Super Admin, Platform Admin, Template Reviewer, Platform Support, Finance Administrator — all five implemented from the start, not deferred. This confirms Milestone 01's recommendation (`RBAC_DESIGN.md` §1.1, originally framed as "recommended... rather than deferring"); the refinement adds the full permission-boundary, separation-of-duties, approval-restriction and audit detail the owner requires, detailed in the revised `RBAC_DESIGN.md` §1.1–1.2.

**Binding boundaries:**
- **Super Admin** — the only role that can manage other admins' role assignments and platform-wide governance settings; not for daily operational use.
- **Platform Admin** — day-to-day governance (academies, taxonomy, authorities, moderation, users) **excluding** template verification/publish and **excluding** financial-rule management.
- **Template Reviewer** — `certification.template.verify` + `certification.template.publish` only; explicitly **cannot** hold `certification.template.create` on the same account used to verify/publish its own drafts (enforced server-side, not a convention).
- **Platform Support** — read-heavy support operations; no financial or template-governance write permissions.
- **Finance Administrator** — `financial.*`, commission rules, payouts, subscription plans; **excluded** from academy-approval and content-moderation actions.

Corporate and Academy roles remain in their own scopes (`RBAC_DESIGN.md` §1.2–1.4) and are never assignable as platform roles or vice versa (enforced by the scope check constraint already specified in `RBAC_DESIGN.md` §2).

## Decision 4 — Subscription and billing: structure now, policy later

A shared subscription architecture serves both Academy and Corporate tenants without duplicating the engine: one `subscriptions` table keyed by `subscriber_type` (`academy`/`corporate`) + `subscriber_id`, one lifecycle (`trialing`/`active`/`past_due`/`cancelled`/`expired`), one feature-entitlement resolution path. See `DATABASE_DESIGN.md` §8.

**Explicitly deferred (not invented here):** billing-cycle rules, proration calculations, grace-period policy, cancellation/refund rules, detailed tax treatment, final payment-gateway configuration. These remain open decisions for the finance implementation milestone (`BACKEND_MILESTONE_PLAN.md` M11) and must not be guessed at in any other document.

**Boundary with candidate purchases:** a candidate buying a mock exam is a `orders`/`entitlements` transaction (Workflow F), structurally and tablewise separate from an Academy or Corporate subscribing to a platform plan (Workflow H). The two were already separate in Milestone 01's first pass and remain so — this decision confirms, not changes, that boundary.

## Decision 5 — AI Blueprint Discovery: scaffolding only

Confirms Milestone 01's original scope boundary (`BACKEND_CODEBASE_AUDIT.md` §6.5, `BACKEND_MILESTONE_PLAN.md` M04) and adds the detail the owner asked for: an explicit job lifecycle `pending → running → completed | failed | cancelled`, retry count + execution history (not just a single attempt), a `provider` abstraction interface with **no concrete provider selected and no credentials present anywhere in the design**, source-evidence storage, per-step research tracking, conflict tracking, and result-version association. See `DATABASE_DESIGN.md` §2 and `BACKEND_ARCHITECTURE.md` §14.

**Hard constraint, restated:** a discovery job can only ever produce a **draft** certification template version. No code path allows a job, regardless of provider or confidence, to set a version's status to `verified` or `published` — that transition always requires a human actor with `certification.template.verify`/`.publish` (Decision 3). This was implicit in Milestone 01's field-provenance model; it is now stated as a hard architectural constraint rather than an inference from the data model.

## Decision 6 — Academy naming convention, frontend untouched

`academyId` (TypeScript/API) / `academy_id` (Postgres) everywhere in the backend — unchanged from Milestone 01's original recommendation (`BACKEND_CODEBASE_AUDIT.md` §6.2, `BUSINESS_LOGIC.md` §12). The refinement adds an explicit mapping document: `BACKEND_CODEBASE_AUDIT.md` §6.2 note + `DATABASE_DESIGN.md` §3's `academy_legacy_identities` table together record the frontend-identifier ↔ backend-identifier mapping. Frontend integration (a later milestone) is expected to use an adapter over this mapping, not a field rename in the frontend codebase. No frontend file is touched by this decision.

## Deferred decisions carried forward (not resolved by this refinement)

1. Detailed subscription billing policy (Decision 4).
2. Final AI Discovery provider selection and credentials (Decision 5).
3. Whether/when the frontend's own `vendorId`/`orgId` naming is ever renamed to match the backend (Decision 6 scope boundary).
4. The smaller workflow ambiguities already logged in `BUSINESS_LOGIC.md` and `WORKFLOW_DESIGN.md` (academy-application resubmission path, multi-currency academies, archived-exam re-attempt policy) — unchanged by this refinement, still open.
