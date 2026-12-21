# VCS — Migration Mapping

Milestone 1, Phase 3. Maps every source module in `magicpath/` to its place in the new root application (`src/`).
Companion documents: [`SOURCE_CODE_AUDIT.md`](SOURCE_CODE_AUDIT.md), [`MIGRATION_CHECKLIST.md`](MIGRATION_CHECKLIST.md).

## Rules for every migration step

1. **Move, don't rewrite.** Copy files verbatim; the only allowed edits are import paths, file splits along the lines below, and type extraction. No restyling, no renamed business terms, no removed features.
2. **Imports use the `@/` alias** (`@/components/ui`, `@/features/vendor/questions/kit`) instead of assembly-relative paths (`../vcs/ui`, `../qm/kit`).
3. **Keep behaviour keys stable:** route URLs and route-object shapes, `useKeep` store keys and namespaces (`pub`, `adm`, `ven`, `cand:<id>`, `corp`), `localStorage` keys (`vcs-prototype:data:v1`, `vcs-prototype:meta:v1`), persona keys, ids in seed data.
4. **Originals stay** in `magicpath/` until the migrated module is verified against the prototype (`npm run prototype:dev`, port 5199). Removal of originals is a separate, approved step.
5. **No backend, API or database dependencies.** `services/` and `data/repositories/` remain in-browser.

## Target structure

```
vendor-cert/
  index.html  package.json  tsconfig.json  vite.config.ts
  public/assets/
  src/
    main.tsx
    app/            App root, router, providers, reviewer toolbar, landing/system screens, demo journeys
    components/     shared design-system components (ui/, icons/)
    layouts/        application shells (AppShell, Sidebar, TopBar, workspace shells)
    features/
      marketplace/  authentication/  admin/  vendor/  candidate/  examination/  corporate/
    data/
      seed/         demonstration datasets (constants only)
      repositories/ read/write access to demo data (wraps the demo store)
    services/       demo store, cross-module bridge, simulated providers
    hooks/          shared hooks (useKeep, useUnified, useLocationKey…)
    types/          shared domain types (route types, entities)
    utils/          shared formatting/date/number helpers
    styles/         Tailwind entry and theme tokens
  docs/
  magicpath/        original MagicPath sources — preserved, untouched
```

## 1. Design system and styles

| Source | Target | Notes |
|---|---|---|
| `magicpath/shared/index.css` | `src/styles/index.css` | **Done in M1** (copied; adds `@source not` for `magicpath/`). Theme tokens, fonts, RTL, skeleton keyframes unchanged |
| `magicpath/shared/vcs/ui.tsx` | `src/components/ui/index.tsx` | Keep as one file first; split per component later only if useful |
| `magicpath/shared/vcs/icons.tsx` | `src/components/icons/index.tsx` | |
| `magicpath/shared/vcs/shell.tsx` | `src/layouts/AppShell.tsx` (BrandMark, Sidebar, TopBar, ProfileMenu, OrgSwitcher, NotificationsButton, HelpMenu, AppShell, MobileShell, useShellState, findNav) | Sample `PORTALS/ORGS/USER` → `src/data/seed/shell.ts` |
| `magicpath/shared/vcs/embed.tsx` | `src/hooks/useKeep.ts` (`useKeep`, `KeepCtx`, `KeepStore`), `src/app/unified/UnifiedContext.tsx` (`UnifiedCtx`, `useUnified`, `unifyMenu`), `src/types/embed.ts` (`Embed`) | |

## 2. Unified application (`magicpath/pages/app`)

| Source | Target | Notes |
|---|---|---|
| `pages/app/GeneratedComponent.tsx` | replaced by `src/main.tsx` → `src/app/App.tsx` | |
| `app/app/App.tsx` (`VcsPrototype`) | `src/app/App.tsx` | Replaces the M1 skeleton placeholder |
| `app/app/router.ts` | `src/app/router/router.ts` | Route tables unchanged; `useLocationKey` → `src/hooks/` |
| `app/app/personas.ts` | `src/data/seed/personas.ts` (PEOPLE, ROLES) + `src/types/persona.ts` | |
| `app/app/store.ts` | `src/services/demoStore.ts` | |
| `app/app/bridge.ts` | `src/services/bridge/` (purchases, examProfiles, corporateSync, vendorListings) | Global mutations become repository calls (risk R2) |
| `app/app/journeys.ts` | `src/app/journeys/journeys.ts` | |
| `app/app/toolbar.tsx` | `src/app/toolbar/Toolbar.tsx` | |
| `app/app/screens.tsx` | `src/app/screens/` (Landing, NotFound, NoAccess, ScreenBoundary) | |

## 3. Feature modules

Each module's `data.ts` is split three ways: **seed constants → `src/data/seed/<area>/`**, **types → `src/features/<area>/types.ts` (or `src/types/` if shared)**, **helpers → stay in the feature (`<feature>/lib/`) or go to `src/utils/` when generic** (dates, money, numbers).

### 3.1 Marketplace — `src/features/marketplace/`

| Source | Target |
|---|---|
| `m2/market/components.tsx` | `features/marketplace/components/` (MarketHeader, MarketFooter, ProductCard, FilterSidebar, PricingPanel…), `quoteFor` → `features/marketplace/lib/pricing.ts` |
| `m2/market/pages.tsx` | `features/marketplace/pages/` (HomePage, IndustriesPage, CategoryPage, SearchPage, VendorsPage, VendorPage, ProductPage, CartPage, ConfirmationPage) |
| `m2/market/data.ts` | `data/seed/marketplace.ts` (TAXONOMY, VENDORS, CERTS, PRODUCTS) + `features/marketplace/lib/catalog.ts` (findPath, productOf, certOf…) |
| `m3/pub/host.tsx` | `features/marketplace/PublicWorkspace.tsx` (hosts marketplace + authentication routes) |
| `m2/GeneratedComponent.tsx` | not migrated (superseded milestone host) |

### 3.2 Authentication — `src/features/authentication/`

| Source | Target |
|---|---|
| `m3/auth/kit.tsx` | `features/authentication/kit.tsx` (AuthLayout, PasswordField, CodeInput…; route types → `types.ts`) |
| `m3/auth/entry.tsx` | `features/authentication/pages/entry.tsx` |
| `m3/auth/account.tsx` | `features/authentication/pages/account.tsx` |
| `m3/auth/vendor.tsx` | `features/authentication/pages/vendorApplication.tsx` |
| `m3/auth/identity.ts` | `data/seed/authentication.ts` + `features/authentication/lib/identity.ts` (maskEmail) |
| `m3/GeneratedComponent.tsx` | not migrated (re-export) |

### 3.3 Platform Admin — `src/features/admin/`

| Source | Target |
|---|---|
| `m4/admin/*` (kit, dashboard, users, orgs, charts, data) | `features/admin/core/` (AdminShell → `layouts/AdminShell.tsx`), seed → `data/seed/admin.ts`, charts → `components/charts/` (shared SVG charts) |
| `m5/ops/*` (kit, verify, taxonomy, moderation, data) | `features/admin/operations/`, seed → `data/seed/adminOperations.ts` |
| `m6/fin/*` (kit, finance, commission, payouts, reports, settings, data) | `features/admin/finance/` and `features/admin/settings/`, seed → `data/seed/platformFinance.ts` (used by vendor modules too) |
| `m6/adm/host.tsx` | `features/admin/AdminWorkspace.tsx` |
| `m4, m5 /GeneratedComponent.tsx` | not migrated (superseded) |

### 3.4 Vendor — `src/features/vendor/`

| Source | Target |
|---|---|
| `m7/vp/*` | `features/vendor/organization/` (dashboard, org, team, roles, settings); VendorShell → `layouts/VendorShell.tsx`; GLOBAL_USERS, ORGS0, MEMBERS0, PERMS → `data/seed/identity.ts` (shared identity table) |
| `m8/qm/*` | `features/vendor/questions/`, seed → `data/seed/questions.ts` |
| `m9/em/*` | `features/vendor/examinations/`, seed → `data/seed/examinations.ts` (READINESS_DISCLAIMER stays verbatim) |
| `m10/mk/*` | `features/vendor/commerce/` (products, pricing, listings, storefront, whitelabel, domains), seed → `data/seed/vendorProducts.ts` |
| `m11/fa/*` | `features/vendor/finance/` (finance, earnings, payouts, analytics, reports), seed → `data/seed/vendorFinance.ts` |
| `m11/ven/host.tsx` | `features/vendor/VendorWorkspace.tsx` |
| `m7–m10 /GeneratedComponent.tsx` | not migrated (superseded) |

### 3.5 Candidate — `src/features/candidate/`

| Source | Target |
|---|---|
| `m12/cp/kit.tsx` | `features/candidate/kit.tsx`; CandidateShell → `layouts/CandidateShell.tsx` |
| `m12/cp/{home,exams,learning,results,billing,account}.tsx` | `features/candidate/pages/` |
| `m12/cp/data.ts` | `data/seed/candidate.ts` (CANDIDATES, ENTITLEMENTS0, ORDERS0, PLANS…) + `features/candidate/lib/` (versionOf, scoreOf, band…) |
| `m13/cand/host.tsx` | `features/candidate/CandidateWorkspace.tsx` |
| `m12/GeneratedComponent.tsx` | not migrated (superseded) |

### 3.6 Examination — `src/features/examination/`

| Source | Target |
|---|---|
| `m13/ex/engine.tsx` | `features/examination/engine.tsx` (session, timer, autosave, scoring) |
| `m13/ex/{start,room,questions,finish}.tsx` | `features/examination/pages/` and `components/` |
| `m13/ex/data.ts` | `data/seed/examProfiles.ts` (PROFILES) + `features/examination/lib/` (questionsOf, creditOf, timer helpers) |

### 3.7 Corporate — `src/features/corporate/`

| Source | Target |
|---|---|
| `m14/co/kit.tsx` | `features/corporate/kit.tsx`; CorpShell → `layouts/CorporateShell.tsx` |
| `m14/co/{home,people,commerce,assign,insight,settings}.tsx` | `features/corporate/pages/` |
| `m14/co/calc.ts` | `features/corporate/lib/calc.ts` |
| `m14/co/data.ts` | `data/seed/corporate.ts` + `features/corporate/lib/inventory.ts` (buildInventory) |
| `m14/corp/host.tsx` | `features/corporate/CorporateWorkspace.tsx`; `orgEnts`, `assignmentsFromAttempts`, `unitsFromAttempts` → `services/bridge/corporateSync.ts` |

## 4. Shared types, utils, hooks, repositories

| Concern | Target | Content |
|---|---|---|
| Route types | `src/types/routes.ts` | `AnyRoute`, `AdminRoute`, `VRoute`, `CRoute`, `KRoute` (re-exported by features) |
| Entity types | `src/types/` | Product, Entitlement, Order, Question, Exam, Assignment… (extracted from `data.ts`) |
| Dates/format | `src/utils/date.ts`, `src/utils/money.ts`, `src/utils/number.ts` | One `TODAY`/`NOW` demo clock; `fmtD`, `addDays`, `daysBetween`, `r2`, `pct` — consolidated **only** where semantics are identical (risk R9) |
| Shared hooks | `src/hooks/` | `useKeep`, `useUnified`, `useLocationKey`, `useLoading` (identical copies only) |
| Repositories | `src/data/repositories/` | Thin wrappers around `demoStore` keys: products, entitlements, orders, assignments, examProfiles, listings |

## 5. Not migrated (kept in `magicpath/` as reference)

| Item | Reason |
|---|---|
| `pages/p01`–`p08` | M1 design-system showcase pages; reference only |
| Superseded milestone entries `m2, m4, m5, m7, m8, m9, m10, m12 /GeneratedComponent.tsx` | Replaced by the workspace hosts; still reachable via the prototype `?b=` builds |
| `assemble.sh`, `_preview/`, `_tc/`, `build/` | MagicPath build tooling; replaced by the root Vite/TypeScript setup |
| `_preview/audit.js`, `harness.js`, `sync.sh` | QA/legacy tooling |
| `screens/` | Design evidence; may later move to `docs/design-reference/` |
| `_snapshots/` | Rollback snapshot (git-ignored), keep |

## 6. Suggested migration order (next milestones)

1. **Foundation:** styles (done) → `components/ui`, `components/icons`, `layouts/AppShell` → `hooks/useKeep`, `services/demoStore`, `utils`.
2. **Seed data and types:** move all `data.ts` seeds and types; no UI yet.
3. **Marketplace + authentication** (smallest host, M2–M3).
4. **Admin** (M4–M6), **Vendor** (M7–M11), **Candidate + Examination** (M12–M13), **Corporate** (M14).
5. **Unified app:** router, personas, bridge, toolbar, journeys → replace the skeleton `App.tsx`.
6. **Parity check** against the prototype, then a separate approval to retire `magicpath/` tooling.

## Milestone 7 status

Every migrated screen was reached in the M7 QA run: 233 URLs loaded directly and all Jump-to screens swept for 7 personas, with 0 runtime errors. `magicpath/` remains as the unchanged reference. See `docs/FINAL_QA_REPORT.md` §3–4.
