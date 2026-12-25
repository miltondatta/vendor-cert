# Backend Milestone Plan

No prior backend roadmap existed to review (the brief's §12 references one; none was found in `docs/` or elsewhere in the repository — only the 15 **frontend** milestones in `DEVELOPMENT_PROGRESS.md`). This is a fresh 15-milestone plan, M01–M15, built from the findings in `BACKEND_CODEBASE_AUDIT.md`, scoped not to omit any discovered module, and not combining unrelated concerns into one milestone.

**Revision note (2026-12-25, Decision 1):** M14 (Corporate Module) is no longer conditional — Corporate is a required, first-class domain. M03's scope is widened to seed Corporate's RBAC roles alongside Academy's and Platform's, since Corporate identity/authorization is foundational, not an add-on bolted onto M14 alone. M09 and M11 are updated for the polymorphic `orders`/`subscriptions` model (Decision 4). The dependency diagram adds an M03→M14 edge.

## M01 — Existing Codebase Audit and Backend Architecture *(this milestone — complete)*

- **Objective:** Understand what exists, decide the architecture, document everything needed before writing a line of backend code.
- **Scope:** Documentation only, `docs/backend/`.
- **Dependencies:** None.
- **Deliverables:** The 12 documents in this folder + this plan + `MILESTONE_01_REPORT.md`.
- **Acceptance criteria:** All satisfied — see `MILESTONE_01_REPORT.md` §final checklist.

## M02 — Backend Foundation and Environment Setup

- **Objective:** A running, empty, deployable NestJS service with the database connected and CI green — nothing business-specific yet.
- **Scope:** New service (separate from the frontend repo or a sibling folder, per `BACKEND_ARCHITECTURE.md`); no frontend change.
- **Dependencies:** M01 (architecture decisions).
- **Technical tasks:** Scaffold NestJS project; configure TypeScript, ESLint, Prisma; set up Docker Compose (Postgres + Redis) for local dev; configure environment/secrets loading; set up CI (lint, typecheck, test, build) and a staging deploy pipeline; health-check endpoint; OpenAPI doc scaffold.
- **Database changes:** Initial empty Prisma schema + migration tooling verified (one throwaway table, dropped before M03).
- **API development:** `GET /healthz` only.
- **Frontend integration:** None.
- **Testing requirements:** CI pipeline itself is the deliverable; a smoke test hits `/healthz`.
- **Acceptance criteria:** `docker compose up` brings up API+DB+Redis; CI passes on an empty PR; a migration can be created and applied in CI.

## M03 — Identity, Authentication and RBAC Core

- **Objective:** Real accounts, sessions, and the permission-checking machinery every later milestone depends on.
- **Scope:** `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_sessions` (`DATABASE_DESIGN.md` §1).
- **Dependencies:** M02.
- **Technical tasks:** Password hashing (argon2id), JWT issuance/refresh/rotation, MFA (TOTP), AuthN/AuthZ/Tenant guards (`RBAC_DESIGN.md` §4), seed the platform + academy + **corporate** + candidate role/permission catalogue (Decision 1: Corporate's 9 roles/14 permissions are seeded here, alongside Academy's and the five platform roles — not deferred to M14), multi-context resolution (`/me/contexts`, `RBAC_DESIGN.md` §3).
- **Database changes:** §1 tables, full; `role`/`permission` seed rows cover all four scopes (platform/academy/corporate/candidate).
- **API development:** `API_SPECIFICATION.md` §1 (Authentication), §2 (User Management), §3 (RBAC).
- **Frontend integration:** None yet (frontend still runs on its own persona picker); this milestone is API-only, verified via Supertest + a Postman/Bruno collection.
- **Testing requirements:** Unit tests for guards; integration tests for login/refresh/MFA; the tenant-isolation test harness scaffold from `SECURITY_REQUIREMENTS.md` §23 (no tenant data yet to isolate, but the harness is built here for reuse).
- **Acceptance criteria:** A user can register, log in, refresh, and be rejected by a permission-gated test endpoint without the right role.

## M04 — Platform Governance (Taxonomy, Authorities, Certification Templates)

- **Objective:** The platform-curated catalogue Academies will later build on: industries/categories/subcategories, certification authorities, certifications, and versioned/immutable certification templates.
- **Scope:** `DATABASE_DESIGN.md` §2 in full (the unified, `owner_type`-discriminated `certifications` table), including the immutability trigger and AI-discovery job scaffold (job records + `DiscoveryProvider` interface + `SimulatedDiscoveryProvider` only — real AI integration is **deferred by Decision 5**, not an open question, to its own future milestone).
- **Dependencies:** M03 (RBAC — `taxonomy.manage`, `authority.manage`, `certification.template.*`).
- **Technical tasks:** Field-provenance model (`BlueprintField<T>` → `jsonb` columns) per `DATABASE_DESIGN.md`; publish/supersede transaction; immutability trigger; discovery-job queue scaffold (BullMQ) with a stub adapter that always returns "not implemented" (mirrors the frontend's own `RemoteBlueprintResearchAdapter` honesty).
- **API development:** §5, §6, §7.
- **Frontend integration:** None (frontend's blueprint screens stay on seed data until a later integration milestone).
- **Testing requirements:** Immutability trigger test (direct SQL update rejected); publish supersession test; field-verification-required-before-publish test.
- **Acceptance criteria:** A template version can be drafted, verified field-by-field, published, and a direct database UPDATE against a published version fails.

## M05 — Academy Management and Onboarding

- **Objective:** Academy registration → verification → approval → active tenant, plus org profile/team/custom-roles.
- **Scope:** `DATABASE_DESIGN.md` §3; Workflow A in full.
- **Dependencies:** M03, M04 (industry/category references).
- **Technical tasks:** Application + document upload (S3 pre-signed URLs) + checklist-gated approval; academy-scoped custom roles built on the M03 permission catalogue; subscription/feature-entitlement tables created (plan assignment logic deferred to M11).
- **Database changes:** §3 tables.
- **API development:** §4.
- **Frontend integration:** **First real integration point** — wire the Academy registration form and the Admin verification queue to the real API behind a feature flag, side-by-side with the mock data, so the walkthrough in `PROTOTYPE_DEMO_GUIDE.md` can be re-run against real data.
- **Testing requirements:** Full Workflow A path; tenant-isolation tests now have real data (two academies) to run against — activate the §23 harness for real.
- **Acceptance criteria:** An application submitted through the real API can be approved by an admin account and the applicant's membership becomes active, matching the frontend journey J4 step-for-step.

## M06 — Question Bank and Question Management

- **Objective:** Academy-owned question banks and the full question review/versioning lifecycle.
- **Scope:** `DATABASE_DESIGN.md` §5.
- **Dependencies:** M05 (academy tenancy).
- **Technical tasks:** Versioned content storage (`jsonb` per question type + normalized `question_options` for MCQ/MSQ); reviewer ≠ author enforcement; real usage tracking (closes the frontend's seed-only gap); import pipeline (CSV/XLSX parsing, validation, row-level error reporting matching the frontend's `ImportRow` shape).
- **API development:** §9, §10.
- **Frontend integration:** Question Management screens switched to the real API.
- **Testing requirements:** Self-review rejection test; version-pinning test (editing an approved question doesn't retroactively change an already-attached exam question); import error-reporting test.
- **Acceptance criteria:** The frontend's Question Management workspace runs entirely against the real API with no behavior regression versus its current `localStorage` version (checked against `MILESTONE_6_ACADEMY_QUESTION_INTEGRATION.md`'s acceptance scenarios).

## M07 — Examination Management (Creation, Configuration, Versioning)

- **Objective:** Standard and Custom exam creation, domain/question attachment, validation, publish — including the **blocking** structural-deviation fix (`BUSINESS_LOGIC.md` §5).
- **Scope:** `DATABASE_DESIGN.md` §4, §6.
- **Dependencies:** M04 (templates), M06 (questions).
- **Technical tasks:** Official-blueprint-snapshot freezing; domain attachment/mapping logic (ported from `domainAttachment.ts`); randomized-pool pinning at publish; **blocking** validation replacing the frontend's warning-only checks.
- **API development:** §8, §11.
- **Frontend integration:** Examination Management workspace (both creation paths) switched to the real API.
- **Testing requirements:** Port the frontend's own acceptance scenarios from `MILESTONE_5_ACADEMY_STANDARD_EXAM_CREATION.md`/`MILESTONE_7_CUSTOM_CERTIFICATION_REGRESSION.md`; new test specifically for the now-blocking structural validation (a Standard exam with an altered duration must be rejected at submit, not just warned).
- **Acceptance criteria:** Every scenario the frontend audit lists under §5.3/§5.4 as a "gap" now fails fast instead of silently succeeding.

## M08 — Marketplace and Commerce

- **Objective:** Public catalogue reads and the Academy-side product/listing/promotion lifecycle.
- **Scope:** `DATABASE_DESIGN.md` §8 (`products`, `product_listings`, `promotions`); read-only catalogue endpoints.
- **Dependencies:** M05 (academy), M07 (examination versions to reference).
- **Technical tasks:** Listing review workflow (moderation case creation hooks into M12, built here as a stub event until M12 lands); USD-only pricing rule retained unless the user asks to extend it.
- **API development:** §8 (listing portions), marketplace read GETs noted in §15's table footnote.
- **Frontend integration:** Marketplace + Academy commerce screens.
- **Testing requirements:** Publish → marketplace-visible test; non-USD listing stays out of the public marketplace (frontend-documented rule, carried forward).
- **Acceptance criteria:** A published, USD-priced listing is purchasable from the public marketplace; a non-USD one is not shown there.

## M09 — Candidate Management and Purchases

- **Objective:** The purchase chain (Workflow F) and the candidate-facing portal.
- **Scope:** `DATABASE_DESIGN.md` §7 (entitlements only, attempts deferred to M10), §8 (orders/transactions, including the `buyer_type`/`buyer_id` polymorphic buyer and `processed_webhook_events` idempotency table — Corporate's `buyer_type='corporate'` path is wired here even though assignment-to-employee is built in M14, so the schema/trigger isn't retrofitted later).
- **Dependencies:** M08 (products to buy), M03 (candidate accounts).
- **Technical tasks:** Atomic purchase transaction with duplicate-entitlement guard (`BUSINESS_LOGIC.md` §10); commission-rule resolution (rules themselves land fully in M11, a minimal version — flat platform fee — is stubbed here so the transaction shape is right); candidate portal reads (My Exams, Purchases, study planner, wishlist); webhook idempotency check against `processed_webhook_events` built here since it's shared by every later payment path.
- **API development:** §12, §15.
- **Frontend integration:** Candidate portal + marketplace checkout.
- **Testing requirements:** Duplicate-purchase rejection under concurrent requests (`SELECT ... FOR UPDATE` test); order→entitlement→transaction chain integrity test.
- **Acceptance criteria:** Journey 1 (candidate purchase) runs end-to-end against the real API.

## M10 — Examination Execution and Evaluation Engine

- **Objective:** The highest-integrity module: issuing an attempt, collecting answers, scoring server-side, producing an auditable result.
- **Scope:** `DATABASE_DESIGN.md` §7 (attempts/responses/results in full).
- **Dependencies:** M07 (exam versions to deliver), M09 (entitlements).
- **Technical tasks:** Server-authoritative timer; answer-key withholding until permitted; auto-grading per question type (MCQ/MSQ/TF/FIB exact, essay/short queued for manual review); domain/section score aggregation; concurrency guard against double-attempt.
- **API development:** §13, §14.
- **Frontend integration:** Examination engine screens (start/room/finish/results).
- **Testing requirements:** This milestone gets the most security-focused test suite in the plan: timer tampering, answer-key leak, double-submit, manual-review grading path, full result reproducibility after the exam is later archived.
- **Acceptance criteria:** A full attempt (start → answer → submit → result) matches the frontend's existing scoring behavior for every evaluation method the engine already supports (`runtimeIssues()` unsupported methods remain explicitly unsupported, not silently wrong).

## M11 — Financial Management (Commission, Payouts, Subscriptions)

- **Objective:** The full commission-rule engine, payout lifecycle, and (new, no frontend precedent) subscription billing.
- **Scope:** `DATABASE_DESIGN.md` §8 remainder (`commission_rules`, `academy_payouts`, `subscription_plans`, `subscriptions`, `subscription_history`, `feature_entitlements` — the shared engine covers both Academy and Corporate subscribers, Decision 4), replacing M09's stub fee with the real engine.
- **Dependencies:** M09 (transactions to apply commission to).
- **Technical tasks:** Rule-scope resolution (Academy > Industry > Global, priority-ordered); payout review workflow; subscription payment integration (payment gateway for recurring billing — new integration, not in the frontend); feature-entitlement recomputation on plan change for both subscriber types. **Explicitly out of scope here too:** billing-cycle proration, grace-period policy, cancellation refund rules — still deferred per Decision 4, not finalized just because this is "the finance milestone."
- **API development:** §17, §18.
- **Frontend integration:** Platform Finance + Academy Finance screens.
- **Testing requirements:** Commission resolution-order tests across all three scopes; payout state-machine tests; Workflow H end-to-end.
- **Acceptance criteria:** Journey 5 (Academy finance) runs end-to-end; a plan downgrade immediately changes a gated endpoint's behavior.

## M12 — Platform Operations (Verification, Moderation, Admin Console)

- **Objective:** Complete the Platform Admin console: content moderation, taxonomy management UI backing, user/org administration, template-reviewer role separation.
- **Scope:** `DATABASE_DESIGN.md` §9 (`moderation_cases`, `content_reports`); wires the M08 listing-review stub to real moderation cases.
- **Dependencies:** M04, M08.
- **Technical tasks:** Moderation case lifecycle; taxonomy CRUD UI backing (already modeled in M04, exposed fully here); Template Reviewer role activation (`RBAC_DESIGN.md` §1.1) — the first real test of submitter/approver separation.
- **API development:** §4 (remaining admin endpoints), §5, §20 (notifications tie-in).
- **Frontend integration:** Platform Operations screens.
- **Testing requirements:** Template publish rejected when actor === last verifier, once Template Reviewer role is assigned; moderation case → listing status sync test (Workflow B/Workflow 6 equivalence).
- **Acceptance criteria:** Journey 4 (platform administration) runs end-to-end against the real API.

## M13 — Analytics, Reporting and Notifications

- **Objective:** Materialized analytics, readiness scoring, and the notification system.
- **Scope:** `DATABASE_DESIGN.md` §9 remainder (`readiness_reports`, `candidate_performance`, `academy_analytics`, `notifications`).
- **Dependencies:** M10 (results to aggregate), M11 (financial data to aggregate).
- **Technical tasks:** Async rollup jobs (BullMQ scheduled); readiness-score formula ported from the frontend; notification fan-out (email + in-app) for every event already identified across Workflows A–H.
- **API development:** §19, §20.
- **Frontend integration:** Candidate performance/readiness screens, Academy/Admin analytics dashboards, notification center.
- **Testing requirements:** Rollup freshness test (stale-data window bounded); notification delivery test per workflow event type.
- **Acceptance criteria:** Every notification the frontend's `BUSINESS_WORKFLOWS.md` §1 table lists as a toast has a real, persisted equivalent.

## M14 — Corporate Module *(required — Decision 1, not conditional)*

- **Objective:** Bring the fully-built frontend Corporate workspace onto real data: accounts, departments, employees (no duplicate identity — every employee is a `users` row, per Decision 1), bulk purchase, entitlement-unit assignment, campaigns, reporting. Corporate's RBAC roles and identity model are **already seeded in M03**; this milestone is the account/department/employee/commerce functionality built on top of that foundation.
- **Scope:** `DATABASE_DESIGN.md` §10 in full (`corporate_accounts`, `corporate_departments`, `corporate_employees`, `corporate_entitlement_units`, `corporate_assignments`, `corporate_campaigns`, `corporate_analytics`).
- **Dependencies:** M03 (Corporate RBAC/identity foundation), M09 (entitlement model and the `buyer_type='corporate'` order path it plugs assignments into), M11 (shared subscription engine, for Corporate's own subscription).
- **Technical tasks:** Corporate tenancy parallel to Academy tenancy (same three-layer isolation, `SECURITY_REQUIREMENTS.md` §2/§23); bulk-purchase→unit→assignment chain (Workflow I); department/employee management with no-duplicate-identity enforcement at the service layer; campaign tracking; corporate analytics rollups.
- **API development:** §21 (`/corporate/*`).
- **Frontend integration:** Corporate portal.
- **Testing requirements:** Journey 3 (corporate assignment) end-to-end; corporate-to-corporate tenant isolation tests (identical rigor and test count to the Academy suite, not a reduced matrix); a specific test that assigning a unit to an employee who is already a Candidate elsewhere does not create a second `users` row.
- **Acceptance criteria:** Journey 3 passes against the real API; a corporate employee's exam attempt is indistinguishable in the execution tables from any other candidate's except for `entitlements.source`.

## M15 — Security Hardening, Performance and Production Cutover

- **Objective:** Everything in `SECURITY_REQUIREMENTS.md` verified end-to-end, full frontend cutover from `localStorage`/seed data to the real API, `src/data/legacy` and the mock persistence layer retired.
- **Scope:** Cross-cutting — no new tables.
- **Dependencies:** All prior milestones.
- **Technical tasks:** Full tenant-isolation test sweep across every endpoint; load testing against realistic volumes (the frontend's own 1,496-transaction seed is a useful floor, not a ceiling); penetration test / dependency audit; remove the frontend's persona-picker auth and wire real login; remove `BrowserPersistenceAdapter` in favor of the HTTP-backed `Repository<T>` implementation (`BACKEND_ARCHITECTURE.md` §4).
- **API development:** None new; hardening of existing.
- **Frontend integration:** Full cutover — this is the milestone where `src/data/legacy`, the seed-JSON persistence path, and the demo-persona auth are finally retired, mirrored by the plan already stated in `DATA_ARCHITECTURE.md` §7 ("moving the screens' writes from `useKeep` to repositories... is the recommended next data milestone").
- **Testing requirements:** Full regression against every browser scenario already catalogued in `MILESTONE_8_FINAL_INTEGRATION_REPORT.md` §12, now run against the real backend instead of `localStorage`.
- **Acceptance criteria:** All five demo journeys (`journeys.ts`) pass against production-configured infrastructure with no mock data path remaining reachable.

## Critical dependency summary

```mermaid
flowchart LR
    M01 --> M02 --> M03 --> M04 --> M05 --> M06 --> M07 --> M08 --> M09 --> M10 --> M11 --> M12 --> M13 --> M14 --> M15
    M04 -.->|templates referenced by| M07
    M06 -.->|questions referenced by| M07
    M07 -.->|exam versions referenced by| M08
    M08 -.->|products referenced by| M09
    M09 -.->|entitlements referenced by| M10
    M09 -.->|transactions referenced by| M11
    M03 -.->|corporate RBAC/identity seeded for| M14
    M11 -.->|shared subscription engine used by| M14
```

No milestones were combined beyond what the audit's own module boundaries suggest, and no discovered module was silently dropped. **Corporate (M14) is required, not conditional** (Decision 1) — its identity and RBAC foundation is pulled forward into M03 specifically so the roadmap doesn't treat it as a bolt-on; the module-level build-out stays in M14 because it has its own substantial scope (departments, employees, assignments, campaigns) that doesn't belong in the identity milestone.
