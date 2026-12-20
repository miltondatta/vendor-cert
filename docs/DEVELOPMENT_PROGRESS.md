# VCS — Development Progress

Resume point for the frontend restructuring. Update at the end of every work session and before any usage/context limit.

## Current milestone

**Milestone 3 — JSON-Based Demo Data and Repository Architecture:** deliverables complete (2026-12-20).
- Type-check: 0 errors.
- Conversion check (converted modules vs the originals, every exported value): 0 differences.
- **Not done by Claude** (user request): running the app in the browser and running `npm run validate:data`. User verification is pending.

Details: `docs/DATA_ARCHITECTURE.md`.

Milestones 1 (structure) and 2 (unified app migration) are complete and committed.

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
