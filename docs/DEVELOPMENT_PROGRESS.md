# VCS — Development Progress

Resume point for the frontend restructuring. Update at the end of every work session and before any usage/context limit.

## Current milestone

**Milestone 7: Final Frontend QA and Delivery.** QA complete (2026-12-21), **uncommitted**. Milestones 5 and 6 are
also still uncommitted.
- Results: `docs/FINAL_QA_REPORT.md` (completed / incomplete / deferred) and `docs/WORKSPACE_FUNCTIONALITY_REPORT.md`.
- Final state:
  - type-check 0 errors;
  - `npm run build` OK (Vendor chunk warning);
  - `validate:data` 32/32;
  - `validate:workflows` 12/12;
  - 233 URLs load directly;
  - all 6 workflows run in the UI.
- M7 code fixes:
  - `src/app/App.tsx`: corporate onboarding access and the confirmation order reference;
  - `src/features/corporate/CorporateWorkspace.tsx`: restores Harbor for other personas;
  - `src/features/marketplace/PublicWorkspace.tsx` and `market/pages.tsx`: not-found pages for unknown vendor and checkout status; order on the confirmation page;
  - `market/components.tsx`: confirmation shows the real order reference;
  - `src/features/vendor/VendorWorkspace.tsx`: question bank needs `qb.view`;
  - `src/features/vendor/commerce/listings.tsx`: publish notice wording.
- M7 docs: README rewritten; `FINAL_QA_REPORT.md` and `WORKSPACE_FUNCTIONALITY_REPORT.md` created; M7 notes added to the other docs.
- Next action: user review → "Approve M7?" → commit M5–M7 only when the user asks.
- Open follow-ups (see QA report §11):
  - finance catalogue entries for 7 products;
  - evaluation that completes without the submitted page open;
  - Vite 8 upgrade (npm audit);
  - splitting the Vendor chunk.

**Milestone 6 — Frontend Persistence, UI Refinement and Error Handling:** deliverables complete (2026-12-21), uncommitted
(Milestone 5 is also still uncommitted).
- Type-check 0 errors · `validate:data` 32/32 · `validate:workflows` 12/12 · responsive scan 43 screens × 9 widths clean.
- Details: `docs/FRONTEND_REFINEMENT_REPORT.md`.
- Open item: split the Vendor workspace chunk (1.0 MB) by section; remove remaining unused data-module constants.

**Milestone 5 — Cross-Workspace Integration and Business Workflows:** complete; details in `docs/BUSINESS_WORKFLOWS.md`.

Milestones 1–3 are complete and committed (f9ebb54, 1d66b4c — the latter's message says "MILESTONE 4"; it contains Milestone 3).

### Milestone 5 — last completed task
- `src/services/workflows/`: shared repositories over DemoStore (`keepRepository`), stable ids (`wf:seq`), workflow history
  (`wf:events`), purchases with duplicate guard and serialised writes, platform transactions, corporate sales, exam
  profiles, vendor-application and listing-review sync with Platform Admin.
- Wired into `bridge.ts`, `App.tsx`, `PublicWorkspace.tsx` (Add-to-cart guard), candidate checkout (`portal/home.tsx`),
  corporate checkout (`portal/commerce.tsx`).
- `npm run validate:workflows` (`scripts/validate-workflows.mjs`, `src/data/validation/validateWorkflows.ts`).
- `src/data/domain/*.ts`: joined top-level statements split onto their own lines (formatting only).

### Milestone 5 — user verification (pending)
1. Done in Milestone 6: both suites pass (12/12, 32/32).
2. Manual walk-through in `docs/BUSINESS_WORKFLOWS.md` §4.

## Milestone 3 record

## Last completed task

- `scripts/migrate-demo-data.mjs` (one-off; refuses to run again) converted the 14 data modules:
  - 198 JSON collections in `src/data/seed/<domain>/`, with the manifest `src/data/seed/index.ts`;
  - types in `src/types/`;
  - data modules in `src/data/domain/` (datasets read with `dataset()`);
  - originals kept in `src/data/legacy/`;
  - 83 files' imports rewritten from `@/data/seed/*` to `@/data/domain/*`.
- `src/data/repositories/`:
  - `Repository<T>`, `DocumentRepository<T>`, `PersistenceAdapter`, `SeedSource`;
  - `BaseRepository`, `JsonSeedRepository`, `PersistentRepository`, `PersistentDocumentRepository`;
  - `BrowserPersistenceAdapter`, `MemoryPersistenceAdapter`, `ViteJsonSeedSource`, `createRepositoryFactory`.
- `src/services/dataInitialization.ts`: `initializeDemoData`, `dataset`, `repositories`, `dataStatus`, `resetDemoData`.
- `src/main.tsx`: initializes demo data, then imports the app; shows loading and error states.
- `src/app/App.tsx`: Reset demo data calls `resetDemoData()`, reloads, then shows the toast.
- `src/data/validation/validateDemoData.ts` + `scripts/validate-demo-data.mjs` + `npm run validate:data`.
- Docs: `DATA_ARCHITECTURE.md` (new), folder READMEs, root `README.md`.

## User verification (pending)

1. `npm run validate:data`: every line should read PASS.
2. `npm run dev`, then open http://localhost:5173/. First launch shows "Loading demo data…" briefly, then the landing page. DevTools → Application → Local Storage should hold `vcs-demo:collections:v1:*` keys.
3. Walk each workspace (marketplace, admin, vendor, candidate, examination, corporate): same screens and sample data as before.
4. Make a change (e.g. vendor question edit, corporate department), refresh: the change is still there.
5. Toolbar → Reset demo data → the page reloads with the "Demo data reset" toast and the original data; the selected persona is kept.
6. Cross-workspace: buy a product as a candidate, then check it in the vendor and corporate views as in the journeys; demo journeys 1–5.

## Pending tasks

1. User verification (above). Fix anything found by editing `src/` directly; do not re-run the migration scripts.
2. After approval: delete `src/data/legacy/` and the legacy part of the validation suite.
3. Recommended next data milestone: move the screens' writes from `useKeep`/demo store to `repositories()` screen by screen, with before/after checks (see `DATA_ARCHITECTURE.md` §7).
4. Earlier plan items still open: populate `hooks/` and `utils/`; move the module shells to `layouts/`.

## Changed files (Milestone 3)

| Path | Change |
|---|---|
| `src/data/seed/**/*.json`, `src/data/seed/index.ts` | Created (198 collections, manifest) |
| `src/data/seed/*.ts` (14) | Removed: moved to `src/data/domain/` (converted) and `src/data/legacy/` (original) |
| `src/data/domain/*.ts` | Created (converted data modules) |
| `src/data/legacy/*.ts` | Created (original datasets, for validation) |
| `src/types/*.ts` | Created (14 type modules) |
| `src/data/repositories/*.ts` | Created |
| `src/data/validation/validateDemoData.ts` | Created |
| `src/services/dataInitialization.ts` | Created |
| `src/main.tsx`, `src/app/App.tsx` | Initialization before app load; reset flow |
| 83 files under `src/app`, `src/features`, `src/services` | Import path `@/data/seed/*` → `@/data/domain/*` only |
| `scripts/migrate-demo-data.mjs`, `scripts/validate-demo-data.mjs` | Created |
| `package.json` | `validate:data` script |
| `README.md`, folder READMEs, `docs/DATA_ARCHITECTURE.md`, this file | Updated / created |

Preserved untouched: all of `magicpath/`, git history, rollback snapshot.

## Next action

Wait for the user's test results. Nothing from Milestone 3 is committed yet.
