# VCS — Frontend Refinement Report (Milestone 6)

Scope: persistence, reset and recovery, UI consistency, responsive behaviour, error handling and performance of the
frontend-only prototype. No backend, API or database was added. The MagicPath visual identity is unchanged: every
fix uses the existing design-system tokens and components.

Verification date: 2026-12-21. Tools used: TypeScript (strict), production build, `npm run validate:data`,
`npm run validate:workflows`, and an automated layout scan in the browser on the dev server (`npm run dev`).

## 1. Summary

| Area | Result |
|---|---|
| Type-check (`tsc --noEmit`, strict) | 0 errors |
| `npm run validate:data` | 32 passed, 0 failed |
| `npm run validate:workflows` | 12 passed, 0 failed |
| Responsive scan: 43 screens × 9 widths | 0 overflow, 0 cut-off controls, 0 error screens (after fixes, §5) |
| Initial JavaScript (app shell) | 2.4 MB → 92 kB app chunk + 146 kB runtime; workspaces load on first visit |
| Unused imports removed | 143 (no behaviour change) |

## 2. Browser persistence (versioned)

| Store | Key | Version handling |
|---|---|---|
| Screen and workflow data (all workspaces) | `vcs-prototype:data:v2` | Envelope `{schema: 2, seedVersion, savedAt, data}`. The Milestone 1–5 format (`…:data:v1`, bare object) is migrated automatically on first load, then removed. |
| Data collections (198 JSON seeds) | `vcs-demo:collections:v1:<key>` + `__meta` | `__meta.schema` = 2 (Milestone 3 data, which had no schema field, is upgraded in place). |
| Prototype session (persona, toolbar, journey) | `vcs-prototype:meta:v1` | Validated field by field; an unknown persona or role falls back to the public visitor. |

Verified behaviour:

| Requirement | How it holds | Verified by |
|---|---|---|
| Created and edited records survive refresh | every workspace writes through DemoStore (debounced 250 ms, flushed on `pagehide`) or the repositories | validate:data "Persistence", browser check (cart item kept across reload and migration) |
| Deleted records stay deleted | deletes are saved like edits; seeds never overwrite saved collections | validate:data CRUD + persistence checks |
| Orders and entitlements consistent | one shared purchase path, serialised writes, duplicate guard (Milestone 5) | validate:workflows W1 checks |
| Exam attempts kept | attempts are stored on the entitlement (`cand:<id>:ents`) | validate:workflows; persistence of `cand:*` keys |
| Navigation preserves data | workspaces read from the shared store on mount; nothing is held only in component state | layout scan visits all workspaces in one session |
| Persona switching does not corrupt data | only persona-scoped view keys (`ven:orgId`, `ven:account`, `ven:dataMode`, `corp:dataMode`) are cleared on a switch; business data is shared | code review of `App.become` |

## 3. Reset and recovery

**Reset dialog** (toolbar → Reset demo data, always confirmed, "This can’t be undone"):
- **All demonstration data**: restores every seed collection and clears all saved screen data, including ids and history.
- **Only the current workspace**: removes that workspace's saved screen data only (`pub:`, `adm:`, `ven:`, `corp:`, or the
  current candidate's `cand:<id>:`). It always keeps the platform transaction history, the id counters and workflow
  history (so ids are never reused), and other workspaces' data. Linked records are rebuilt on the next visit
  (for example, a pending vendor application or a submitted listing reappears in Platform Admin).
  - **Not offered when unsafe:** a Vendor workspace reset is disabled when products published in the demo have already
    been bought, because the orders, access and transactions would point to a product that no longer exists. The
    dialog gives the reason and points to the full reset.
- After either reset the page reloads and a toast confirms which scope was reset.

**Recovery** (`src/services/demoStore.ts`, `src/services/dataInitialization.ts`, banner in `src/app/screens.tsx`):

| Situation | What happens |
|---|---|
| Damaged screen data (unreadable JSON) | The damaged copy is kept in `vcs-prototype:data:backup`, the workspaces start from the sample data, and a banner explains what happened and offers a reset. |
| Damaged or wrong-shaped collection (e.g. an object where a list is expected) | That collection alone is restored from its seed; others are kept; reported in the banner. |
| Saved by a newer prototype version | Screen data is set aside (backup) and collections are re-seeded; reported. |
| Saved from a different seed version | Data is kept; the banner suggests a reset if screens look inconsistent. |
| Missing seed dataset in the build | Startup stops with a clear message naming the missing files, plus **Try again** and **Clear saved demo data and reload**. |
| Storage full or blocked | Saving falls back to memory for the session; a warning toast appears once; startup uses in-memory storage when storage is blocked. |

Browser-verified: migration from v1 kept a cart item; a corrupted screen store and a corrupted `corporate/depts`
collection produced the banner, a backup, and a restored collection; a Public Marketplace workspace reset cleared the cart and
showed the scoped toast.

## 4. Error handling

| Case | Implementation |
|---|---|
| Form validation errors | Existing milestone forms (M2–M15) keep their approved inline validation; unchanged. |
| Empty states | Existing `EmptyState` component and "empty data" modes on every list (approved milestones); unchanged. |
| Loading states | App start ("Loading demo data…"); new **workspace loading** indicator while a workspace's code loads; existing per-screen skeletons. |
| Error messages | Screen error boundary now distinguishes **a workspace that failed to download** (Reload, data kept) from **a screen error** (Reload, Prototype home, Reset demo data…). Errors are logged to the console. |
| Confirmation dialogs | Reset (both scopes); existing destructive-action confirmations in the milestones. |
| Success notifications | Toasts for purchases, resets, review decisions (Milestone 5) and workspace resets. |
| Not Found | `/<unknown>` → Not Found screen (verified in the scan). |
| Access Denied | A persona without membership → No Access screen with personas that have access (verified: candidate → `/admin/dashboard`). |
| Storage errors | See §3. |

## 5. Responsive validation

**Method.** An in-browser script switched persona through the toolbar, visited each screen and measured:
(a) any scroll container wider than its visible area (excluding intended table scrollers and tab strips);
(b) any button, link, field, badge or heading that extends outside its card; (c) any error screen.

**Screens (43):** landing, marketplace home, products, cart, vendors, sign-in, register, Not Found;
Admin dashboard, vendors, organizations, users, moderation, taxonomy, finance, transactions, settings;
Vendor dashboard, questions, examinations, products, listings, finance, team, storefront, analytics;
Candidate dashboard, my exams, explore, results, purchases, performance, profile, plus Access Denied;
Corporate dashboard, employees, departments, assignments, monitoring, marketplace, entitlements, finance, reports.

**Widths:** 320, 375, 390, 430 (mobile) · 768, 1024 (tablet) · 1280, 1440, 1920 (desktop).

| Width | First run | After fixes |
|---|---|---|
| 320 / 375 / 390 / 430 | clean (tab strips scroll horizontally by design) | clean |
| 768 | clean | clean |
| 1024 | candidate dashboard: recommended cards 121 px wide, button outside the card; marketplace cards: Add to cart button 16 px outside, type badge 2 px outside | clean |
| 1280 | admin dashboard: KPI sparkline pushed the page 2 px wide | clean |
| 1440 / 1920 | clean | clean |

**Fixes** (layout only, same tokens):
- Candidate dashboard "Recommended for you": cards wrap by available width (`auto-fill, minmax(190px, 1fr)`) instead of a fixed 3 columns.
- Marketplace and vendor storefront product cards: price/actions row and badge row wrap on narrow cards.
- KPI card (design-system `KpiCard`): value column can shrink; sparkline shrinks down to 40 px.
- Line chart: hover hit-areas are kept inside the chart, so the last point no longer widens the page.

## 6. UI consistency review

Static audit of all screens' class names:
- **Colours:** no Tailwind palette colours outside the design tokens; one literal colour (`#6A4CE2`) is a chart series colour in vendor evaluation.
- **Typography:** sizes follow the M1 scale (12/13/14 px body, 15–36 px headings); 9–10 px only inside avatar initials and notification counters.
- **Buttons, fields, dialogs, tables, badges, navigation:** built from the shared `components/ui` set (Button, IconButton, Field, Modal, Drawer, Badge, Tabs, Pagination, EmptyState) and the per-workspace shells; no parallel implementations found.
- **Focus:** shared `focusRing` on interactive elements; the remaining elements keep the browser focus outline (tokenised colour).
- New Milestone 6 UI (reset dialog, recovery banner, loading indicator, error screen) uses only existing components and tokens.

## 7. Performance

| Item | Change |
|---|---|
| Code splitting | The five workspaces load on demand (`React.lazy` + `Suspense`); the design-system reference and the data layer are separate chunks. App chunk 2.4 MB → 92 kB. |
| Decoupling | Cross-workspace rules moved out of UI modules (`features/corporate/sync.ts`, `features/marketplace/market/pricing.ts`), so the sync code no longer pulls whole workspaces into the startup bundle. |
| Duplicate data loading | Seeds are loaded only for collections missing from storage (first launch or repair); later launches read storage only. |
| Re-rendering | Workspaces remount only on workspace or persona change; sync steps are memoised per workspace; DemoStore writes are debounced. |
| Large tables | Transactions (≈4,800 rows), commission and payouts are paginated and filtered with `useMemo` (verified). |
| Dependencies | Runtime dependencies are only `react` and `react-dom`; nothing added. |
| Unused code | 143 unused imports removed. Remaining unused local constants (mostly data-module helpers left by the Milestone 3 conversion, e.g. `FIRST`, `LAST` in platform finance) are listed by `tsc --noUnusedLocals` (32) and left for a later clean-up, because their seed collections are part of the validated data set. |
| Static assets | No images or fonts are bundled; fonts load from Google Fonts with `display=swap`. |

**Open item:** the Vendor workspace is still one 1.0 MB chunk (268 kB gzipped), loaded on first visit to the Vendor
workspace. Splitting it by section (questions, examinations, commerce, finance) needs loading states inside the
vendor shell; recommended as a follow-up.

## 8. Files changed

- `src/services/demoStore.ts` — versioned envelope, migration, backup, storage issues, save-error events, flush
- `src/services/dataInitialization.ts` — collections schema, damaged/wrong-shape repair, newer-version handling, missing-dataset error
- `src/data/repositories/browserPersistenceAdapter.ts` — records damaged entries
- `src/services/dataRecovery.ts` (new) — workspace reset plans and safety rules
- `src/app/App.tsx` — lazy workspaces, reset scopes, recovery banner, save-error toast, persona validation
- `src/app/toolbar.tsx` — reset scope choice in the confirmation dialog
- `src/app/screens.tsx` — `RecoveryBanner`, `WorkspaceLoading`, improved `ScreenBoundary`
- `src/main.tsx` — lazy design-system reference and data layer; startup error actions
- `src/features/corporate/sync.ts`, `src/features/marketplace/market/pricing.ts` (new, moved code)
- Layout fixes: `features/candidate/portal/home.tsx`, `features/marketplace/market/components.tsx`,
  `features/vendor/commerce/kit.tsx`, `components/ui/index.tsx` (KpiCard), `features/admin/core/charts.tsx`
- Validation: `validateDemoData.ts` (+2 recovery checks; original-data check now handles private constants),
  `validateWorkflows.ts` (vendor-application check corrected; new-reference check added)
- `.claude/launch.json` — `vcs-app` entry for the root dev server
- Unused-import clean-up (143 imports)

## Milestone 7 follow-up

The final QA run (`docs/FINAL_QA_REPORT.md`) found and fixed 6 interface defects on top of this milestone:
- corporate onboarding access and the persona reset (`App.tsx`, `CorporateWorkspace.tsx`);
- not-found pages for an unknown marketplace vendor or checkout status;
- the real order reference on the purchase confirmation;
- the `qb.view` guard on vendor question-bank screens;
- the listing-publish notice wording.

Responsive re-check: 233 URLs at 375 px, no horizontal overflow.
