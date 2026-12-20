# VCS — Migration Checklist

Tick items as they are completed and verified. Mapping details: [`MIGRATION_MAPPING.md`](MIGRATION_MAPPING.md).

## Milestone 1 — Architecture restructuring (this milestone)

- [x] Source audit — `docs/SOURCE_CODE_AUDIT.md`
- [x] Migration mapping — `docs/MIGRATION_MAPPING.md`
- [x] Root structure: `src/{app,components,layouts,features/*,data/{seed,repositories},services,hooks,types,utils,styles}`, `public/assets`, `docs`
- [x] Root `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html` (Vite 5, React 18, TypeScript, Tailwind v4; dev server on 5173)
- [x] Theme and tokens copied to `src/styles/index.css`
- [x] Existing prototype still runnable (`npm run prototype:setup`, `npm run prototype:dev`)
- [x] `magicpath/` sources, git history and rollback snapshot untouched
- [ ] **User verification:** `npm install` and `npm run dev` open the skeleton at http://localhost:5173/ (superseded by Milestone 2)

## Per-module migration (repeat for each module)

For each module (marketplace, authentication, admin, vendor/*, candidate, examination, corporate):

- [ ] Files copied to the mapped target; originals kept
- [ ] Imports rewritten to `@/…`; no imports into `magicpath/`
- [ ] Seed constants moved to `src/data/seed/`; types to `types.ts` / `src/types/`
- [ ] Route URLs and route types unchanged
- [ ] `useKeep` keys and namespaces unchanged
- [ ] No visual change (compare with `npm run prototype:dev` and `magicpath/screens/`)
- [ ] `npm run typecheck` passes
- [ ] Module registered in `src/app/App.tsx`
- [ ] Module row in `docs/DEVELOPMENT_PROGRESS.md` updated

## Module status

| Module | Source | Status |
|---|---|---|
| Styles / tokens | `shared/index.css` | Migrated (M2), type-checked; awaiting user test |
| UI components, icons | `shared/vcs/ui.tsx`, `icons.tsx` | Migrated (M2), type-checked; awaiting user test |
| Layouts / shells | `shared/vcs/shell.tsx` + module shells | Migrated (M2), type-checked; awaiting user test |
| Hooks, demo store, utils | `shared/vcs/embed.tsx`, `app/app/store.ts`, date/format helpers | useKeep and demo store migrated (M2); helpers not yet consolidated into `utils/` |
| Seed data and types | all `data.ts`, `identity.ts`, `personas.ts` | Moved whole to `data/seed/` (M2); split into seed/types/helpers pending |
| Marketplace | `m2/market`, `m3/pub` | Migrated (M2), type-checked; awaiting user test |
| Authentication | `m3/auth` | Migrated (M2), type-checked; awaiting user test |
| Platform Admin | `m4/admin`, `m5/ops`, `m6/fin`, `m6/adm` | Migrated (M2), type-checked; awaiting user test |
| Vendor | `m7/vp`, `m8/qm`, `m9/em`, `m10/mk`, `m11/fa`, `m11/ven` | Migrated (M2), type-checked; awaiting user test |
| Candidate | `m12/cp`, `m13/cand` | Migrated (M2), type-checked; awaiting user test |
| Examination | `m13/ex` | Migrated (M2), type-checked; awaiting user test |
| Corporate | `m14/co`, `m14/corp` | Migrated (M2), type-checked; awaiting user test |
| Unified app (router, personas, bridge, toolbar, journeys, screens) | `pages/app/app` | Migrated (M2), type-checked; awaiting user test |

## Milestone 2 — unified application migration

- [x] All 111 prototype files relocated into `src/`, imports rewritten to `@/` (`scripts/migrate-magicpath.py`)
- [x] `npm run typecheck` — 0 errors
- [x] M1 design-system pages reachable at `/design-system`
- [ ] **User verification** (see `docs/MIGRATION_REPORT.md` §9)
- [ ] Later refactor: split seed files into seed/types/utils, populate `hooks/`, `types/`, `utils/`, `data/repositories/` (see report §7)

## Final parity check (before retiring the prototype tooling)

- [ ] All ~111 route patterns resolve with the same screens
- [ ] 20 personas: same workspaces, navigation and access refusals
- [ ] Five demo journeys complete end to end
- [ ] Reset demo data, back/forward, refresh and direct links
- [ ] Responsive at 320, 375, 390, 430, 768, 1024, 1280, 1440, 1920 px
- [ ] No network requests besides fonts; no backend/API/database dependencies
- [ ] Separate approval before removing anything from `magicpath/`
