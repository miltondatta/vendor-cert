# VCS — Migration Report (Milestone 2)

Date: 2026-12-20. The unified VCS Interactive Prototype (`magicpath/pages/app/app/App.tsx` and everything it mounts) now lives in the root application under `src/` and runs with `npm run dev` on http://localhost:5173/.

Status: **migrated and type-checked; not run or browser-tested by Claude** (at the user's request). User verification is pending.

## 1. How the migration was done

- **Verbatim relocation.** `scripts/migrate-magicpath.py` copied all 111 source files of the unified prototype into `src/` and changed only their import specifiers. No component, style, text, route, data value or business rule was edited by the script.
- **Import resolution.** MagicPath sources import each other relative to the assembled build (`../vcs/ui`, `./data`, `import('./data').TaxNode`). The script resolved every specifier against that layout and rewrote it to the `@/` alias (`@/components/ui`, `@/data/seed/marketplace`). Result: no relative imports and no imports into `magicpath/`.
- **`magicpath/` untouched.** The prototype still runs with `npm run prototype:dev` (port 5199) for side-by-side comparison. The script is a one-off: hand edits made afterwards in `src/` (listed in §6) would be overwritten if it were re-run.

## 2. Resulting structure

```
src/
  main.tsx                         entry: unified app, or the design-system reference at /design-system/*
  styles/index.css                 theme tokens + Tailwind (copied in Milestone 1)
  app/
    App.tsx                        VcsPrototype — router, personas, access, workspace mounting, toasts
    router.ts                      URL tables, decode/encode, navigate, useLocationKey
    toolbar.tsx                    reviewer toolbar (persona, workspace, journeys, screen tools, reset)
    screens.tsx                    Landing, NotFound, NoAccess, ScreenBoundary
    journeys.ts                    five demo journeys
    unified/embed.tsx              useKeep, KeepCtx, Embed, UnifiedCtx, useUnified, unifyMenu
    reference/                     M1 design-system pages p01–p08 + index
  components/
    ui/index.tsx                   design-system primitives (Button, Field, inputs, Table helpers, Modal, Drawer, Tabs, Stepper, Breadcrumb, Toasts…)
    icons/index.tsx                Icon + icon set
  layouts/AppShell.tsx             Sidebar, TopBar, ProfileMenu, OrgSwitcher, NotificationsButton, HelpMenu, AppShell, MobileShell, BrandMark
  features/
    marketplace/   PublicWorkspace.tsx, market/{components,pages}.tsx
    authentication/ kit, entry, account, vendor
    admin/         AdminWorkspace.tsx, core/ (M4), operations/ (M5), finance/ (M6)
    vendor/        VendorWorkspace.tsx, organization/ (M7), questions/ (M8), examinations/ (M9), commerce/ (M10), finance/ (M11)
    candidate/     CandidateWorkspace.tsx, portal/ (M12)
    examination/   engine, start, room, questions, finish (M13)
    corporate/     CorporateWorkspace.tsx, portal/ (M14)
  data/seed/       15 seed files (all former data.ts + identity.ts + personas.ts)
  services/        demoStore.ts, bridge.ts
```

## 3. File mapping (source → target)

| Source (`magicpath/`) | Target (`src/`) |
|---|---|
| `shared/vcs/ui.tsx` | `components/ui/index.tsx` |
| `shared/vcs/icons.tsx` | `components/icons/index.tsx` |
| `shared/vcs/shell.tsx` | `layouts/AppShell.tsx` |
| `shared/vcs/embed.tsx` | `app/unified/embed.tsx` |
| `pages/app/app/{App,router,toolbar,screens,journeys}` | `app/…` |
| `pages/app/app/personas.ts` | `data/seed/personas.ts` |
| `pages/app/app/store.ts`, `bridge.ts` | `services/demoStore.ts`, `services/bridge.ts` |
| `pages/m2/market/{components,pages}` | `features/marketplace/market/` |
| `pages/m3/pub/host.tsx` | `features/marketplace/PublicWorkspace.tsx` |
| `pages/m3/auth/{kit,entry,account,vendor}` | `features/authentication/` |
| `pages/m4/admin/*` | `features/admin/core/` |
| `pages/m5/ops/*` | `features/admin/operations/` |
| `pages/m6/fin/*` | `features/admin/finance/` |
| `pages/m6/adm/host.tsx` | `features/admin/AdminWorkspace.tsx` |
| `pages/m7/vp/*` | `features/vendor/organization/` |
| `pages/m8/qm/*` | `features/vendor/questions/` |
| `pages/m9/em/*` | `features/vendor/examinations/` |
| `pages/m10/mk/*` | `features/vendor/commerce/` |
| `pages/m11/fa/*` | `features/vendor/finance/` |
| `pages/m11/ven/host.tsx` | `features/vendor/VendorWorkspace.tsx` |
| `pages/m12/cp/*` | `features/candidate/portal/` |
| `pages/m13/cand/host.tsx` | `features/candidate/CandidateWorkspace.tsx` |
| `pages/m13/ex/*` | `features/examination/` |
| `pages/m14/co/*` | `features/corporate/portal/` |
| `pages/m14/corp/host.tsx` | `features/corporate/CorporateWorkspace.tsx` |
| `market/data`, `auth/identity`, `admin/data`, `ops/data`, `fin/data`, `vp/data`, `qm/data`, `em/data`, `mk/data`, `fa/data`, `cp/data`, `ex/data`, `co/data` | `data/seed/{marketplace, authentication, admin, adminOperations, platformFinance, vendorIdentity, vendorQuestions, vendorExaminations, vendorCommerce, vendorFinance, candidate, examProfiles, corporate}.ts` |
| `pages/p01`–`p08/GeneratedComponent.tsx` | `app/reference/p01`–`p08.tsx` |

**Not migrated (superseded):** the standalone milestone entry points `pages/m2, m4, m5, m7, m8, m9, m10, m12 /GeneratedComponent.tsx`. Every screen they rendered is rendered by the later cumulative workspace hosts above. They stay in `magicpath/` and remain viewable with `npm run prototype:dev` at `?b=<milestone>`.

## 4. Requirement coverage

| Requirement | How it is met |
|---|---|
| **A. Application shell** — router, URL routing, history, workspace navigation, personas, access-denied, Not Found, reviewer toolbar, demo journeys | `app/App.tsx`, `app/router.ts`, `app/toolbar.tsx`, `app/screens.tsx`, `app/journeys.ts`, `data/seed/personas.ts`, moved unchanged |
| **B. Shared components** — buttons, forms, inputs, tables, dialogs, drawers, tabs, stepper, toasts, sidebar, top navigation, breadcrumb, profile menu, organization switcher, icons | One implementation each, in `components/ui`, `components/icons`, `layouts/AppShell`. Every module imports these; no second copy exists in `src/` |
| **C. Workspaces** | Seven areas under `features/`, with their pages, kits (module layouts and helpers), types and business logic unchanged |
| **D. Routing** | Route tables and route objects unchanged (≈111 patterns). Vite serves `index.html` for any path, so direct URLs and refresh work as in the prototype |
| **E. UI preservation** | Same component files, same `index.css` theme/tokens, same Tailwind v4 and plugin versions |
| **F. Frontend only** | Dependencies: react, react-dom (runtime); vite, plugin-react, tailwindcss, @tailwindcss/vite, tailwindcss-animate, typescript, @types/* (dev). No network calls in `src/` |

### Duplicate component names

Names such as `PageHead`, `Panel`, `Kpi`, `useLoading`, `DashboardPage`, `ProductDetails`, `Settings` exist in more than one feature. They are **different module-specific components** (different props and layouts per approved design), each in its own module file and imported by path, so there is no name clash. They were not merged, to avoid visual changes.

## 5. Build validation

| Check | Result |
|---|---|
| Import resolution | All specifiers resolved; 0 relative imports, 0 imports into `magicpath/` |
| TypeScript (`npm run typecheck`, strict) | **0 errors**, 114 files checked |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `npm audit` (dev) | 1 moderate advisory: esbuild ≤ 0.24.2 in Vite 5 (dev server only). Fix requires Vite 8, a major upgrade, deferred per "avoid unnecessary upgrades" |
| Backend / network code | none (`fetch`, XHR, WebSocket, axios: 0 occurrences) |
| Browser run, route walk, workspaces, responsive | **Not done by Claude** — user verification |

## 6. Changes beyond import rewrites

| File | Change | Why |
|---|---|---|
| `src/main.tsx` | Mounts `VcsPrototype`; `/design-system/*` mounts the reference pages | New entry point |
| `src/app/reference/index.tsx` | New: index + page switch for p01–p08 | Keeps the approved M1 design-system screens accessible |
| `src/app/screens.tsx` | Landing footer gains a "Design system reference" link | Way to reach the reference pages |
| `tsconfig.json` | `allowUmdGlobalAccess: true` (as in `magicpath/_tc`), `isolatedModules` removed | Same compiler settings the prototype was checked with |
| `src/*/README.md` | Folder notes updated | Documentation |

## 7. Differences from the Milestone 1 mapping

- `shared/vcs/embed.tsx` moved as one file to `app/unified/embed.tsx` instead of being split into `hooks/`, `types/` and `app/unified/`.
- `data.ts` files moved whole to `data/seed/`: helpers and types stay in the same file as the seed constants for now.
- Module shells (AdminShell, VendorShell, CandidateShell, CorpShell) stay in their feature `kit.tsx`; they are built on the shared `layouts/AppShell`.
- `src/hooks`, `src/types`, `src/utils`, `src/data/repositories` are not populated yet (see their README).

These keep every file byte-identical apart from imports. Splitting them is a refactor, recommended for a later milestone with before/after checks.

## 8. Known behaviour notes for testing

- Demo data and persona are stored in `localStorage` **per origin**: data saved on `localhost:5199` (prototype) is not visible on `localhost:5173` (new app). The new app starts with fresh sample data.
- Everything else (personas, journeys, cross-module flows, reset, USD-only marketplace, simulated providers) behaves as described in `README.md`.

## 9. Suggested user test list

1. `npm install`, `npm run dev`, open http://localhost:5173/ — landing page with toolbar.
2. Persona cards → each workspace; account menu workspace switch; sign out.
3. Direct URLs + refresh: `/marketplace/products/p-csa-mock`, `/admin/users/USR-10002`, `/vendor/questions`, `/candidate/exams`, `/corporate/assignments`, `/auth/sign-in`, `/nope` (Not Found), `/admin/dashboard` as a vendor (access denied).
4. Back/forward between pages.
5. Demo Journeys 1–5 from the toolbar; Reset demo data.
6. `/design-system` and the eight reference pages.
7. Compare any screen with `npm run prototype:dev` (port 5199).
