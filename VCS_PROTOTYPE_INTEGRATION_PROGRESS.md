# VCS Interactive Prototype — Integration Progress

Goal: integrate the 15 approved MagicPath milestones into ONE navigable, responsive, frontend-only React prototype.
Scope: no backend, no APIs, no database, no real auth, payments, email, storage or DNS. All data is demonstration data in browser state.

Rollback snapshot of the pre-integration sources: `magicpath/_snapshots/pre-integration-2026-12-19.tgz` (pages/, shared/, preview entry).

## Phase status
| Phase | Status |
|---|---|
| 1 Audit | DONE 2026-12-19 |
| 2 Unified shell + routing | DONE 2026-12-19 |
| 3 Public + authentication | DONE 2026-12-19 |
| 4 Platform Admin | DONE 2026-12-19 |
| 5 Vendor workspace | DONE 2026-12-19 |
| 6 Candidate workspace | DONE 2026-12-19 |
| 7 Corporate workspace | DONE 2026-12-19 |
| 8 Shared state | DONE 2026-12-19 |
| 9 Demo journeys | DONE 2026-12-19 |
| 10 QA + delivery | DONE 2026-12-19 (awaiting user review) |

## Phase 1 — Audit findings (verified against source, 2026-12-19)

### 1. Existing structure
- `magicpath/shared/` — `index.css` (Tailwind v4 tokens, Teal & Emerald theme) and `vcs/{ui,shell,icons}.tsx` (the M1 design system: Button, Field, Table, Dialog, Drawer, Tabs, Stepper, Toast, Sidebar, TopBar, AppShell, MobileShell, ProfileMenu, OrgSwitcher, NotificationsButton, HelpMenu…).
- `magicpath/pages/<milestone>/GeneratedComponent.tsx` — one entry per milestone; module code lives in sub-folders (market, auth, admin, ops, fin, vp, qm, em, mk, fa, cp, ex, co). `INCLUDE` files pull earlier milestones' folders into a build.
- `magicpath/assemble.sh` copies shared + page + INCLUDEs into `build/<b>/src/components/generated/`. `_preview/` is a Vite 5 + React 18 + Tailwind 4 app that serves any build at `localhost:5199/?b=<build>` (default m14). `_tc/` type-checks every build. No router library is installed.

### 2. Milestone modules — milestones are cumulative
| Host (latest milestone) | Contains | Personas |
|---|---|---|
| M3 `pages/m3` | M2 marketplace (8 pages) + M3 auth/onboarding (17 routes) | auth scenarios (multi, candidate, vendor1, corporate1, admin) |
| M6 `pages/m6` | M4 core + M5 operations + M6 finance & settings | Platform Admin (with simulated "vendor" denied view) |
| M11 `pages/m11` | M7 foundation + M8 questions + M9 exams + M10 marketplace/white-label + M11 finance/analytics | Oliver (Owner), Sophie (Admin), Elena (Finance), Tomasz (Analyst), Amara (Exam Manager), Daniel (Question Reviewer), Lucía (Content Lead) |
| M13 `pages/m13` | M12 candidate portal + M13 exam environment | Amara (candidate), Farah (new candidate) |
| M14 `pages/m14` | Corporate portal + Farah's candidate workspace (subset of M12/M13) | Pieter (Owner), Ravi (Admin), Marloes (HR), Lotte (Training), Sanne (Finance), Willem (Dept Mgr), Emma (Analyst), Hendrik (Read-only), Farah (Employee), Amara (no membership) |
| M1 `p01–p08` | design-system reference pages (static, published) | — |
| M15 | QA/responsive fixes applied in place across all of the above | — |

### 3. Shared components
All portals already build on `shared/vcs` (Sidebar, Breadcrumb, Menu, NotificationsButton, HelpMenu, Avatar, Table, Dialog, Toast…). Each portal wraps them in its own shell: `AdminShell` (admin/kit), `VendorShell` (vp/kit), `CandidateShell` (cp/kit), `CorpShell` (co/kit), `MarketHeader/MarketFooter` + `AccountShell` (market, auth).

### 4. Prototype functionality today
- Navigation: each host keeps a typed route object in React state (`AnyRoute`, `AdminRoute`, `VRoute`, `CRoute`, `KRoute`) and passes `route/go` through a context; no URLs, no browser history.
- Each host has its own dark "prototype bar" with Jump-to list, persona select, data-state select and Reset.
- Data: module `data.ts` seed files; one shared marketplace catalogue (`market/data` PRODUCTS `p-*`) is reused by M12/M13/M14; one identity table (`vp/data` GLOBAL_USERS, `USR-*`) by M7–M14.
- Simulated workflows already working inside hosts: marketplace cart + simulated checkout, sign-up/sign-in/MFA/org selection, admin CRUD + vendor approval + moderation + payouts, question authoring + review, exam wizard + review + publish, products/listings/storefront/white-label, vendor payouts, candidate purchase/My Exams/exam room/results/readiness, corporate employees/purchases/entitlements/assignments/campaigns/monitoring/reports.

### 5. Integration gaps
- Five separate apps, each with its own top bar; no single entry, no URL routing, no back/forward/refresh.
- Personas are host-local; switching workspace across hosts is only described (e.g. M12 "switch to vendor" screen, M3 handoff page).
- State is lost when leaving a host. Cross-module links are simulated within one host only (M14 owns a copy of Farah's candidate workspace).
- Public checkout (M2/M3) does not create candidate entitlements; vendor-published products (`PRD-*`) are not in the public catalogue (`p-*`).

### 6. Potential code conflicts
- Every host exports `GeneratedComponent` from a file of the same name → hosts must move into uniquely named folders to coexist in one build.
- Hosts use `h-screen` roots and their own bars → need an embedded mode.
- Two candidate implementations (M13 full, M14 subset for Farah) → unify on the M13 host.
- `magicpath/` is listed in the repository `.gitignore`, so prototype sources are not under git today (decision left to the user).

### 7. Integration strategy (chosen)
1. Move each latest host's body (M3, M6, M11, M13, M14) unchanged into a module folder (`pub/`, `adm/`, `ven/`, `cand/`, `corp/`); the milestone `GeneratedComponent.tsx` becomes a one-line re-export, so every milestone build keeps working exactly as approved.
2. Add an optional `embed` prop to each host: route and persona controlled by the unified app, reviewer tools rendered into the unified toolbar, `h-screen` replaced by flex layout, own bar hidden. Without `embed` nothing changes.
3. Host state uses `useKeep` (drop-in for `useState`) backed by a prototype store (memory + localStorage) so data survives workspace switches and refresh; standalone milestones behave like plain `useState`.
4. New `pages/app/` module: history-API router (no new dependency), URL codecs per workspace, unified persona/membership model, reviewer toolbar, landing page, Not Found, access-denied screen, Demo Journeys, cross-module bridge (public purchase → candidate entitlements; corporate assignment ⇄ Farah's candidate attempts; vendor-published product → marketplace).
5. Portal shells get the unified workspace switcher and sign-out through a shared `UnifiedCtx` (no new shell).
6. `_preview` default entry becomes the unified app; `?b=<build>` still serves any milestone build.

## Files created / modified
Created
- `magicpath/shared/vcs/embed.tsx` — useKeep, KeepCtx, Embed types, UnifiedCtx, unifyMenu.
- `magicpath/pages/app/GeneratedComponent.tsx`, `pages/app/INCLUDE`.
- `magicpath/pages/app/app/{App.tsx, router.ts, personas.ts, store.ts, bridge.ts, journeys.ts, toolbar.tsx, screens.tsx}`.
- Host modules (moved bodies of the latest milestone entries): `pages/m3/pub/host.tsx`, `pages/m6/adm/host.tsx`, `pages/m11/ven/host.tsx`, `pages/m13/cand/host.tsx`, `pages/m14/corp/host.tsx`.
- `README.md` prototype section; this file; `magicpath/_snapshots/pre-integration-2026-12-19.tgz`.

Modified
- `pages/m3|m6|m11|m13|m14/GeneratedComponent.tsx` — one-line re-exports of the hosts (milestone builds unchanged).
- Hosts: optional `embed` prop (controlled route/persona, toolbar portal, flex root), `useState` → `useKeep` for business state.
- `pages/m2/market/components.tsx` (optional `confirmed` callback), `pages/m2/market/pages.tsx` (confirmation calls it).
- `pages/m14/corp/host.tsx` — exported `orgEnts`, `assignmentsFromAttempts`, `unitsFromAttempts`; `openCandidate` hand-off.
- `pages/m13/ex/data.ts` — Profile id type widened to allow per-entitlement profiles.
- Shells `pages/m4/admin/kit.tsx`, `pages/m7/vp/kit.tsx`, `pages/m12/cp/kit.tsx`, `pages/m14/co/kit.tsx` — account menu via `unifyMenu`, unified sign-out.
- `magicpath/_preview/sync-all.sh` (adds `app`, default entry = unified app), `magicpath/_preview/package.json` (`start` script).

## Test results (2026-12-19)
- TypeScript: `tsc` over all 22 builds — 0 errors. No `any` in the new code.
- Runtime: 137 route × persona checks — 0 console errors, 0 crashes; all flags were the intended access-denied and Not Found checks.
- Fixed during QA: `/auth/account-state` crashed (missing `kind`; default added); screen error boundary added; Northwind exam profile reused the CMA profile id (unique id now); vendor menu "Log out" duplicated the unified sign-out (filtered).
- Journey 1 verified end to end (purchase → ENT → My Exams → start → submit → evaluation → result). Journey 2 publish → marketplace verified (USD product appears in search and product page). Journey 3 verified both ways (Farah attempt → ASG-5114 Completed in corporate). Journeys 4–5 URLs verified by the route check.
- Back/forward, refresh/direct links, active sidebar item, persona persistence and Reset demo data verified.
- Responsive: 20 key screens × 320, 375, 390, 430, 768, 1024, 1280, 1440, 1920 px — no page-level horizontal overflow; toolbar collapses on mobile.
- Network: only localhost module requests; source has no fetch/XHR/WebSocket calls.

## Unresolved issues
- `magicpath/` is git-ignored by the repository's `.gitignore`, so the prototype sources are not under version control (decision left to the user).
- MagicPath canvas publish of M3–M15 still pending API quota reset (2026-12-25).
- Marketplace is USD-only; GBP/EUR vendor listings are not shown publicly (by design, no invented conversion).

## Last completed task
Phases 2–10: unified app, embedded hosts, shared state bridges, toolbar and journeys, QA, README.

## Next exact task
User review of the unified prototype at http://localhost:5199/.

## Resume commands
```
cd D:/vendor-cert/magicpath
./assemble.sh app && (cd _tc && npx tsc -p tsconfig.json | grep -c "error TS")
./_preview/sync-all.sh          # then preview "vcs-preview" → http://localhost:5199/
```
