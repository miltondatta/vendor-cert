# Backend Milestone 01 — Codebase Audit

**Date:** 2026-12-24 · **Branch:** `backend` (clean working tree at `ec7d2e3`) · **Scope:** read-only analysis of the existing frontend prototype. No application source was changed.

This document is the backend-focused companion to the frontend-era audits already in `docs/` (`MILESTONE_1_CODEBASE_AUDIT.md`, `DATA_ARCHITECTURE.md`, `BUSINESS_WORKFLOWS.md`, `CERTIFICATION_BLUEPRINT_ARCHITECTURE.md`, `MILESTONE_8_FINAL_INTEGRATION_REPORT.md`). Those documents are the primary source for everything below; this file does not repeat their detail, it re-reads them with the question "what does a server need to do this for real."

## 1. Summary

1. **Everything today is a browser-only simulation.** React 18 + TypeScript 5.9 (strict) + Vite 5 + Tailwind 4. Runtime dependencies are `react`/`react-dom` only — no HTTP client, no auth library, no ORM. There is no server, API or database anywhere in the tree.
2. **The data layer was already designed for a future backend.** `src/data/repositories/` defines `Repository<T>` / `DocumentRepository<T>` / `PersistenceAdapter` / `SeedSource` interfaces that the screens consume indirectly; today they're backed by `localStorage`, but the interface boundary is exactly where a REST/GraphQL client would plug in (see `BACKEND_ARCHITECTURE.md` §4).
3. **Four tenant-facing roles exist, not three.** The business brief names Platform Admin, Academy and Candidate. The codebase also has a fully built **Corporate** workspace (bulk purchase, departments, employee assignment, monitoring) — `src/features/corporate/`, 11 files, its own route table, its own journey (`journeys.ts` J3). This is a discovered module; see §6 and `OPEN QUESTIONS` in `MILESTONE_01_REPORT.md`. **Resolved since this audit was written:** Decision 1 (`MILESTONE_01_ARCHITECTURE_DECISIONS.md`) makes Corporate a required, first-class tenant type, equal in isolation rigor to Academy — this finding is preserved as the original discovery, not restated as still open.
4. **"Academy" is a display-layer rename over an internal "vendor" model.** Folder `src/features/vendor/`, type files `vendorIdentity.ts`/`vendorCommerce.ts`/`vendorExaminations.ts`/`vendorFinance.ts`/`vendorQuestions.ts`, and most identifiers still say `vendorId`/`orgId`. Routes, `WsId` and on-screen text already say "academy" (`src/data/migrations/academyTerminology.ts` normalizes saved data and old links). Business rule §2.19 ("use `academyId` consistently") is a **naming decision for the new backend**, not a rename of the frontend; see `BACKEND_ARCHITECTURE.md` §7.
5. **One real-world Academy is split across up to three disconnected records** today: an admin `Org` (`src/types/admin.ts`), a vendor `OrgProfile` (`src/types/vendorIdentity.ts`), and a marketplace `Academy` (`src/types/marketplace.ts`) plus a finance `FinAcademy` (`src/types/platformFinance.ts`) — under two id schemes (`ORG-*`, `v-*`). `MILESTONE_1_CODEBASE_AUDIT.md` R7 already flags this; the backend database collapses these into one `academies` table (see `DATABASE_DESIGN.md` §3).
6. **The certification-template (Blueprint) domain is the most backend-ready part of the codebase.** Its field-level provenance model (`BlueprintField<T>`: state/evidence/origin/verification) in `src/types/certifications.ts` is already a reasonable shape for a real database and for the "Published versions are immutable" business rule (§2.9).
7. **Platform Admin has no role/permission model.** Every admin persona can do everything (approve, verify, publish, manage finance). Academies, by contrast, already simulate a real RBAC system: 32 permissions in 7 categories, 8 system roles plus custom roles (`src/types/vendorIdentity.ts`). The backend RBAC design (`RBAC_DESIGN.md`) must invent the platform-level roles the brief calls for; it can mostly reuse the Academy-level model as-is.
8. **No authentication exists.** Sign-in is a persona picker (`src/app/toolbar.tsx`, `src/data/seed/platform/personas/`). There are no passwords, tokens, sessions or MFA — `MemberStatus`/`mfa: boolean` fields are display-only flags with no enforcement.

### How this audit was done

Read, not run: `package.json`, `vite.config.ts`, `tsconfig.json`, `src/app/{router,journeys}.ts`, all 15 files under `src/types/` (1,320 lines, read in full), the module lists under `src/features/*` and `src/data/domain/*`, and the six frontend-era docs named above. No `npm run dev`, build or test was executed in this milestone (consistent with §14.6–14.11 of the brief: no source change, no installs).

## 2. Technology stack (current)

| Layer | Technology | Notes |
|---|---|---|
| Framework | React 18.3, TypeScript 5.9 (strict) | No React Router — a hand-written History-API router (`src/app/router.ts`) |
| Build | Vite 5.4, `@vitejs/plugin-react` | `npm run build` = `tsc --noEmit && vite build` |
| Styling | Tailwind CSS 4 (`@tailwindcss/vite`), `tailwindcss-animate` | Design tokens in `src/styles/index.css`; ~40 shared components in `src/components/ui` |
| State | React context per workspace; `useKeep(key, init)` persists slices to `localStorage` | No Redux/Zustand/Query library |
| "Persistence" | `localStorage`, two layers: seed collections (`vcs-demo:collections:v1:*`) and screen state (`vcs-prototype:data:v2`) | See `DATA_ARCHITECTURE.md` |
| Data access | `src/data/repositories/*` — `Repository<T>`, `DocumentRepository<T>`, `BrowserPersistenceAdapter`, `JsonSeedRepository` | Designed to be swapped for a server-backed implementation without touching callers |
| Validation | `src/data/validation/*` run via `npm run validate:data` / `validate:workflows` (Node scripts, no browser) | No runtime schema library (no Zod/Yup) anywhere |
| Testing | None (no Jest/Vitest/Playwright). "Tests" are hand-written Node scripts asserting over in-memory repositories | A real test framework is a backend-milestone decision, not a carry-over |
| Dependencies | `react`, `react-dom` only (runtime) | No `axios`/`fetch` wrapper, no `jwt`, no `zod`, no ORM |

## 3. Module inventory

One row per screen-facing module, with its real implementation status. "Backend-ready" means the frontend's own data shape is already close to a server resource; "mock only" means the behaviour is entirely simulated in-browser with no equivalent business logic to port beyond the UI rule itself.

| # | Module | Workspace(s) | Roles | Screens (approx.) | Status | Backend services implied |
|---|---|---|---|---|---|---|
| 1 | Marketplace (catalogue, search, cart, checkout) | Public | Candidate (anonymous + signed-in), Corporate | 9 | Mock-only commerce; read model is backend-ready (`Product`, `Cert`, `TaxNode`) | Catalogue read API, cart/checkout, search/filter |
| 2 | Authentication (sign-in, sign-up, registration, MFA, sessions) | Public/Auth | All | 13 routes | **Entirely simulated** — persona picker, no real credential check | Auth service (§ below), session/MFA, academy & candidate registration |
| 3 | Academy Organization (profile, team, roles, settings) | Academy | Academy roles | 6 | RBAC model backend-ready (32 perms / 8 roles); verification workflow mocked | Org profile, team/invite, role & permission management |
| 4 | Question Management (banks, questions, import, review, analytics) | Academy | Academy roles | 7 | Workflow (Draft→Review→Approved→Published, versioned) fully modeled; storage is seed+localStorage | Question bank CRUD, review workflow, versioning, import/export, usage tracking |
| 5 | Examination Management (Standard + Custom creation, wizard, review, publish, versions) | Academy | Academy roles | 12+ (7-step wizard) | Richest module; official-structure locking is a known **frontend gap** (not yet enforced even in the UI) | Exam CRUD, domain/question attachment, validation engine, review/publish, versioning |
| 6 | Commerce & Finance (products, listings, storefront, white-label, earnings, payouts) | Academy | Academy roles | 14 | Mock-only; USD-only, no real payment gateway | Product listing, pricing/promos, storefront/white-label, earnings ledger, payout requests |
| 7 | Platform Operations (academy verification, taxonomy, moderation, orgs, users) | Admin | Platform Admin (undifferentiated) | 10 | Workflow modeled (checklist-gated approval); no role separation | Academy application review, taxonomy CRUD, content moderation, user/org admin |
| 8 | Platform Finance (commission, payouts, reports, plans) | Admin | Platform Admin | 8 | Commission-rule engine is real business logic worth porting as-is | Commission rule engine, payout approval, subscription plan management, reporting |
| 9 | Certification Templates ("Blueprints": authorities, certifications, templates, versions, AI discovery) | Admin | Platform Admin | 6 | Field-provenance + immutable-publish model is backend-ready; AI research is **fully simulated** (`SimulatedBlueprintResearchAdapter`), live adapter always throws | Authority/certification/template CRUD, versioning + immutability, verification workflow, real AI research integration (future) |
| 10 | Candidate Portal (explore, purchases, exams, study planner, performance, readiness) | Candidate | Candidate | 20+ | Purchase/entitlement/attempt model backend-ready; readiness scoring is a simple formula, portable | Catalogue browse, purchase/entitlement, study planner, performance analytics, readiness scoring |
| 11 | Examination Engine (start, room, finish, results) | Candidate | Candidate | 4 + delivery adapter | `examRuntime.ts` already separates "exam config" from "what the engine can deliver" (`runtimeIssues()`) — a good model for a scoring service, but scoring/timing must move server-side for integrity | Exam session issuance, answer submission, auto-grading, result storage |
| 12 | Corporate Portal (employees, departments, roles, marketplace, assignments, campaigns, monitoring, reports) | Corporate | Corporate roles | 20 | **Discovered, not in the brief's checklist; now required by Decision 1.** Fully modeled bulk-purchase/assignment workflow with its own 9-role permission model (`src/types/corporate.ts`) | Employee/department CRUD, bulk entitlement purchase, assignment & campaign management, corporate reporting — scope now confirmed (§6 note, Decision 1) |

## 4. Mock-data vs. real-logic findings (per module)

The brief warns not to assume a screen's backend already exists. The table below separates **real business rules** (logic worth re-implementing server-side) from **pure UI simulation** (no server equivalent needed beyond "don't do this").

| Area | Real business logic found (reuse the rule) | Pure simulation (no logic to port) |
|---|---|---|
| Question lifecycle | Draft→Review→Changes Requested→Approved→Published→Rejected/Archived; reviewer ≠ author; version pinning on exam attachment | — |
| Exam lifecycle | Draft→In Review→Changes Requested/Approved→Published/Scheduled→Archived; `officialDeviations()` comparison; domain weight validation | Official-structure lock is **not actually enforced** — `validate()` only warns (frontend gap, carries into backend scope as a must-fix) |
| Certification templates | Field-level provenance/evidence model; immutability once Published; version supersession | AI research (`SimulatedBlueprintResearchAdapter` replays canned JSON for 2 certifications only) |
| Commission/finance | Rule scoping (Global/Industry/Academy), tiered rates, priority ordering, payout state machine | Payment capture, bank transfer, chargebacks — all simulated strings, no gateway |
| Purchases | No-duplicate-entitlement check, idempotent sync, order→entitlement→transaction chain | Checkout "payment" (`PAY-SIM-*` references), tax calculation (flat/noted, not computed) |
| Academy verification | Checklist-gated approval (7 items), info-request/response loop | — |
| Exam delivery | Section/domain scoring, partial credit, MSQ grading modes | Timing/breaks/negative marking not implemented in the engine even as UI (noted gap, not just mock) |
| RBAC (Academy only) | 32 permissions, 7 categories, role assignment, custom roles | Enforcement is client-side only (`useOrg().can()`) — no server check exists anywhere |

## 5. Routing and screen surface

`src/app/router.ts` defines 5 route tables (`market`, `auth`, `admin`, `academy`, `candidate`, `corporate`) via a custom `encode`/`decode` pair — no server routes exist. Route counts (leaf patterns, not counting `:id` variants): Marketplace 11, Auth 13, Admin ~40 (many via the `ext()`/`page()` helpers), Academy ~20, Candidate ~35, Corporate ~30. This gives a rough proxy for API surface size: **roughly 150 distinct screen/record addresses**, most needing at least a `GET` and several needing `POST`/`PATCH`/`DELETE` — consistent with the ~20-module, 100+-endpoint API surface designed in `API_SPECIFICATION.md`.

## 6. Open questions raised by the audit (not resolved here)

**Status update (refinement pass, 2026-12-25):** item 1 below is resolved by owner Decision 1 (Corporate is required and in scope) — kept here as the original audit finding, not deleted, per the instruction to preserve audit evidence; see `MILESTONE_01_ARCHITECTURE_DECISIONS.md` for the resolution and `MILESTONE_01_REPORT.md` for the current open-question list.

1. **Is the Corporate workspace in scope for the backend program?** It is fully built on the frontend (11 files, its own 9-permission RBAC, its own route table and demo journey) but is outside the brief's three named user categories. Recommendation in `BACKEND_MILESTONE_PLAN.md` treats it as a fourth tenant type (`corporateId`) parallel to `academyId`, gated behind its own milestone, pending user confirmation.
2. **Should `vendorId`-named frontend fields be renamed to `academyId` when the frontend is later wired to the new API**, or should the backend expose `academyId` and let a thin adapter map it to the existing frontend shapes? Recommendation: backend uses `academyId` everywhere per business rule §2.19; frontend integration milestones decide the adapter vs. rename question later (out of scope for M01).
3. **Which of the three/four Academy-shaped records (`Org`, `OrgProfile`, marketplace `Academy`, `FinAcademy`) is authoritative** once they become one `academies` table? Recommendation in `DATABASE_DESIGN.md` §3 merges them; admin, academy-portal and marketplace views become read projections of one row.
4. **Platform Admin role separation** — the brief's suggested roles (Super Admin, Platform Support, Finance Administrator) have no frontend precedent at all (single undifferentiated admin persona today). `RBAC_DESIGN.md` proposes a role set; it is a recommendation, not a reverse-engineered fact.
5. **AI Blueprint Discovery** — the brief lists "future AI integration" as an architecture requirement. The frontend's simulated adapter interface (`BlueprintResearchAdapter`) is a reasonable contract to keep, but a real implementation (provider, cost controls, citation requirements) needs a business decision before it is built.

## 7. Files read for this audit

`package.json`, `vite.config.ts`, `src/app/router.ts`, `src/app/journeys.ts`, all 15 `src/types/*.ts` modules, `src/data/migrations/academyTerminology.ts`, directory listings of `src/features/*`, `src/data/domain/*`, `src/data/seed/*`, and these existing docs in full: `MILESTONE_1_CODEBASE_AUDIT.md`, `DATA_ARCHITECTURE.md`, `CERTIFICATION_BLUEPRINT_ARCHITECTURE.md`, `BUSINESS_WORKFLOWS.md`, `DEVELOPMENT_PROGRESS.md`, `MILESTONE_8_FINAL_INTEGRATION_REPORT.md`, `MIGRATION_MAPPING.md`.
