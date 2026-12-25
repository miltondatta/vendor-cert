# Business Logic

The platform's mandatory business rules (brief §2), translated into enforceable backend logic. Each rule states what the frontend already simulates (if anything), what changes server-side, and where it is enforced. Companion: `DATABASE_DESIGN.md` for the tables named, `WORKFLOW_DESIGN.md` for the end-to-end flows these rules participate in, `MILESTONE_01_ARCHITECTURE_DECISIONS.md` for the six owner decisions this revision incorporates (§5, §9, §10, §12, §14 below are updated by them; §13's ambiguity list is updated to reflect what Decision 1 resolved).

## 1. Platform positioning (rule §2.1)

The platform is a **preparation/simulation** platform, not an official certifying body. Enforced as content, not code: every candidate-facing result/certificate screen must carry the "independent mock result — not an official exam" disclaimer the frontend already uses (`examRuntime.ts` comments, `MILESTONE_8_FINAL_INTEGRATION_REPORT.md` §6). The API's `examination_results` response includes an `isOfficial: false` field that the frontend is contractually required to render, not just a style choice.

## 2. Multi-industry support (rule §2.2) and taxonomy ownership (rules §2.3–4)

`industries` → `categories` → `subcategories` is a strict three-level tree (`DATABASE_DESIGN.md` §2). Only `taxonomy.manage` (Platform Admin) can write it; every other actor reads it. Academies, certifications and products reference a `(industry_id, category_id, subcategory_id)` triple validated for consistency (a category must belong to the chosen industry) at the API layer, not just the database — a dangling-but-valid-looking FK combination would otherwise pass.

## 3. Certification Authorities vs. Academies (rules §2.5–6)

Two tables, never merged (`certification_authorities` vs `academies`). An Authority (PMI, Cisco, AWS, …) cannot author question banks or exams — there is no FK from `questions`/`examinations` to `certification_authorities`, only an indirect reference through `certification_template_versions`. This is a structural guarantee, not a runtime check: the schema makes the confusion the frontend occasionally shows (marketplace "Vendor" = *technology vendor*, e.g. Cisco, vs. "Academy" = training provider) impossible to replicate server-side.

## 4. Template versioning and immutability (rules §2.7–9)

- Every `certification_templates` row has 1..n `certification_template_versions`.
- A version is editable while `status in ('draft','ai_research_completed','needs_review')`.
- **Publish is a state transition, not a general update:** `POST /templates/versions/:id/publish` (1) requires every `known`-state field to carry `verification = 'human_verified'` (closes the frontend's unenforced validation gap, `BACKEND_CODEBASE_AUDIT.md` §4), (2) sets the template's `published_version_id` to this version, (3) sets any prior published version's status to `superseded`, all in one transaction.
- **Immutability is enforced in the database**, not only the API (`DATABASE_DESIGN.md` §2 trigger) — a direct SQL update bypassing the API still fails. This is stricter than the frontend, where "published is read-only" is a UI convention only.
- An Academy consuming a template can only ever reference a **published** version id; the API never returns draft/unpublished versions to an academy-scoped caller (rule §2.11).

## 5. Academy use of templates vs. custom certifications (rules §2.10–12)

- **Standard path:** `examinations.certification_template_version_id` is set at creation and never changes. The exam's `official_blueprint_snapshot` (a frozen copy of the template's identity/parameters/domains/rules at creation time, per the frontend's `OfficialBlueprintSnapshot`) is what the Academy's wizard displays as read-only — so even if the template later gets a new published version, this exam is unaffected (matches the frontend's already-verified version-preservation behavior, `MILESTONE_8_FINAL_INTEGRATION_REPORT.md` §9 scenario A).
- **Custom path:** `certification_template_version_id` is null; `examinations.certification_id` instead points at an **academy-owned** row in the unified `certifications` table (`owner_type='academy'`, `DATABASE_DESIGN.md` §2.A — refined from the first pass's separate `certifications_custom` table into one normalized entity, per the owner's certification-model-normalization decision). Every endpoint, validation rule and the exam creation wizard work identically whether or not a template is attached — Custom Certification is not a degraded Standard path (rule §2.12, explicit "must remain fully functional"), and an Academy's write permission on this table is structurally confined to `owner_type='academy' AND academy_id=:own`, so it can never reach a platform-owned certification or its templates.
- **Gap to fix that the frontend never fixed:** `officialDeviations()` and section/duration/domain-weight checks must be **blocking** (HTTP 422) on submit for Standard exams, not advisory warnings as today. This is the single highest-priority business-logic fix carried over from the frontend audit (`MILESTONE_1_CODEBASE_AUDIT.md` §5.3, R11).

## 6. Question bank ownership (rules §2.13, §2.19)

`question_banks.academy_id` and `questions.academy_id` are non-null, immutable after creation (no "transfer question to another academy" endpoint exists). Every question-bank and question read/write query is scoped by the caller's `academy_id` at the repository layer (see `RBAC_DESIGN.md` §3), never only at the controller.

## 7. Academy data isolation (rule §2.14)

Enforced at three layers, deliberately redundant (security rule: "frontend-only permission checks are not sufficient"):
1. **Application layer:** every academy-scoped repository method requires an `academyId` parameter and refuses to run a query without one.
2. **Database layer:** Postgres Row-Level Security policies on every `academy_id`-bearing table, keyed to a session variable (`SET app.current_academy_id`) set once per request — a defense-in-depth measure in case an application-layer check is ever missed.
3. **Test layer:** an isolation test suite (`SECURITY_REQUIREMENTS.md` §tenant isolation) asserts that academy A's JWT can never read/write academy B's rows, for every tenant-scoped endpoint, run in CI.

## 8. Candidate–Academy relationship (rule §2.15)

A candidate (`users` with a candidate role) has no `academy_id` — `entitlements.candidate_id` can reference products from many different academies. This is already how the frontend's `Entitlement`/`Order` model works (one candidate, many academies' products); the backend keeps candidates global and tenant-agnostic by design.

## 9. Subscriptions and feature entitlements (rule §2.16, refined by Decision 4)

`subscriptions` (which plan, for which subscriber) and `feature_entitlements` (resolved flags/limits) are separate tables on purpose: a plan defines *defaults*, but admin-granted overrides (e.g. a grandfathered academy keeping a retired feature) must be possible without editing the plan itself. Every feature-gated endpoint checks `feature_entitlements` at request time, not the plan — so a downgrade takes effect immediately without a data migration.

**Refined (Decision 4):** this is now one shared engine for Academy and Corporate tenants (`subscriber_type`/`subscriber_id`), not two parallel tables — `DATABASE_DESIGN.md` §8. **Explicitly deferred, not decided here:** billing-cycle timing, proration on mid-cycle upgrade/downgrade, grace-period length on `past_due`, cancellation refund rules, tax treatment, and the payment gateway's final configuration. Any later document or code that invents a specific number or rule for these (e.g. "3-day grace period," "50% proration") before the finance milestone resolves them should be treated as an error, not a quiet convenience.

**Boundary with candidate purchases (Decision 4, restated):** a candidate's exam purchase (§10 below) is structurally unrelated to an Academy's or Corporate's platform subscription — different tables, different lifecycle, never merged into one "commerce" concept even though both eventually touch money.

## 10. Purchases and revenue tracking (rules §2.17)

The purchase chain is **one database transaction**: `orders` (`buyer_type='candidate'`) → `order_lines` → `entitlements` (one per paid line) → `payment_transactions` (one per academy-owned line, with an explicit `order_line_id`, using the currently active `commission_rules` row resolved by scope priority: Academy > Industry > Global). This reproduces the frontend's already-correct `purchaseForCandidate()` behavior (`BUSINESS_WORKFLOWS.md` Workflow 1) but with real database atomicity instead of a promise queue over `localStorage`.

**Corporate bulk purchase (Decision 1) is the same chain with one difference at the end:** `orders` (`buyer_type='corporate'`) → `order_lines` → `corporate_entitlement_units` (not `entitlements` directly — these sit unassigned until an HR/Training Manager assigns one to an employee, at which point exactly one `entitlements` row is created for that employee's `user_id`, per `DATABASE_DESIGN.md` §10's assignment mechanism). `payment_transactions` is generated identically either way — the Academy earns its commission-adjusted share the same way regardless of whether the buyer was an individual candidate or a corporate account purchasing in bulk.

**Idempotent payment confirmation (owner decision §2.C):** the payment gateway's webhook confirmation is checked against `processed_webhook_events` (`DATABASE_DESIGN.md` §8) before `orders.status`/`payment_transactions.status` is updated — a retried webhook delivery (normal gateway behavior, not an attack) must never double-credit an Academy's earnings or double-create entitlements.

**Duplicate-purchase guard:** before creating an order, the service checks for an existing non-expired entitlement with remaining attempts for each product line (frontend: `activeEntitlement()`); this check happens inside the same transaction with a `SELECT ... FOR UPDATE` to close the frontend's "serialized by a promise queue" approach, which doesn't survive multiple server processes.

**Commission resolution order:** `scope = 'Academy'` rules beat `'Industry'` which beats `'Global'`; within the same scope, highest `priority` wins; `status != 'active'` rules are ignored even if otherwise matching. This is a direct port of the frontend's commission-rule logic (`BACKEND_CODEBASE_AUDIT.md` §4), which is real business logic worth keeping as-is.

## 11. Auditability of examination records (rule §2.18)

`examination_attempts`, `candidate_responses`, `examination_results` are never updated after `submitted_at` is set (append `manual-review` scores as a separate column, never overwrite a response). `audit_logs` records every state-changing action across the platform (see `DATABASE_DESIGN.md` §9). This closes two frontend-documented gaps at once: "template actions aren't in Audit Logs" and "the complete result page... also when the exam is archived" (already correct in the frontend and preserved here by never deleting the chain).

## 12. Tenant identifier naming (rule §2.19, Decision 6)

`academy_id` is the column/field name everywhere in the database and API, including in endpoints whose frontend counterpart currently says `orgId`/`vendorId`. No table or endpoint response uses `vendorId` or `orgId` as a field name. The frontend's own identifiers are not discarded — they are preserved in `academy_legacy_identities` (`DATABASE_DESIGN.md` §1, Decision 2), which maps every `ORG-*`/`v-*`-style id to the one canonical `academy_id` it belongs to. The frontend itself is not modified by this decision; see `BACKEND_CODEBASE_AUDIT.md` §6.2 and `MILESTONE_01_ARCHITECTURE_DECISIONS.md` Decisions 2 and 6.

## 13. No contradiction of existing frontend workflows (rule §2.20)

Every business-logic rule above was checked against the matching frontend behavior documented in `BUSINESS_WORKFLOWS.md`/`MILESTONE_8_FINAL_INTEGRATION_REPORT.md` and found consistent, with two explicit exceptions, both existing **frontend gaps** being fixed rather than new behavior being invented:
- Standard-exam structural validation becomes blocking (§5 above).
- Scoring moves from the browser to the server with server time (already listed as a known frontend limitation, not a behavior change the backend is introducing against the frontend's intent).

## 14. Corporate identity and tenant isolation (Decision 1 — new)

A Corporate employee is, structurally, two things at once on one identity: a `corporate_employees` row (membership, department, role) and — the moment any `entitlements` row exists for them — a Candidate. The platform never creates a second `users` row for the same person to represent these two facts; `corporate_employees.user_id` is a required, unique-per-account FK into the same global `users` table every Academy member and standalone Candidate lives in (`DATABASE_DESIGN.md` §10). An exam attempt, response or result for that person is therefore indistinguishable in the execution tables (§7–§11 of `DATABASE_DESIGN.md`) from any other candidate's — the only trace of its Corporate origin is `entitlements.source = 'organization'` and `source_ref_id` pointing at the `corporate_assignments` row that created it.

**Isolation:** `corporate_id` carries exactly the same three-layer enforcement as `academy_id` — application-layer repository guard, Postgres RLS, and a mandatory CI isolation-test suite (`RBAC_DESIGN.md` §4/§6, `SECURITY_REQUIREMENTS.md` §23). This was an open question in the first pass of this document set; Decision 1 closes it: Corporate is not a "lighter" tenant model, it is the same guarantee under a different column name.

## Ambiguities flagged (not resolved — brief §2, "document the ambiguity instead of inventing a business rule")

1. Whether an Academy may hold **more than one** settlement currency simultaneously (frontend's `FinAcademy.settle: Cur` is singular; multi-currency academies are not modeled anywhere in the audited code).
2. Whether a candidate's entitlement, once an Academy's examination is later archived, should remain attemptable — the frontend preserves *results* for archived exams but `runtimeIssues()` suggests new attempts against an archived version are not currently possible; the business rule for this case is not stated in the brief.
3. Whether commission rules can be retroactively applied to transactions already recorded (today's model, both frontend and this design, treats `payment_transactions.commission` as frozen at transaction time — stated here as a design decision, not confirmed by the brief).
4. Subscription billing policy and AI Discovery provider selection — explicitly deferred by Decisions 4 and 5, not ambiguities to resolve now but decisions intentionally postponed to their own milestones.

**Resolved since the first pass:** whether Corporate should be a first-class, equally-isolated tenant — settled by Decision 1 (§14 above). No longer listed as an open ambiguity.
