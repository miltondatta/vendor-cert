# VCS — Development Progress

Resume point for the frontend restructuring. Update at the end of every work session and before any usage/context limit.

## Current milestone

**Milestone 2 — Unified Frontend Application Migration:** deliverables complete (2026-12-20), type-check 0 errors. **Not run or browser-tested by Claude** (user request); user verification pending. Details: `docs/MIGRATION_REPORT.md`.

Milestone 1 (architecture restructuring) is complete; its skeleton screen was replaced by the migrated application.

## Last completed task

- Ran `scripts/migrate-magicpath.py`: 111 files from `magicpath/` (shared design system, unified app, all module folders, workspace hosts, seed data, M1 design-system pages) copied into `src/`, imports rewritten to `@/`.
- `src/main.tsx` mounts `VcsPrototype`; `/design-system/*` mounts the M1 reference pages (`src/app/reference/`); landing footer links to it.
- `tsconfig.json`: `allowUmdGlobalAccess` added, `isolatedModules` removed (prototype's compiler settings).
- `npm install` at the root (creates `node_modules/`, `package-lock.json`); `npm run typecheck`: 0 errors, 114 files.
- Docs: `MIGRATION_REPORT.md` (new), `MIGRATION_CHECKLIST.md`, `README.md`, folder READMEs updated.

## Pending tasks

1. User verification — test list in `docs/MIGRATION_REPORT.md` §9.
2. Fix anything the user's test finds (edit files in `src/` directly; do **not** re-run the migration script, it would overwrite post-migration edits such as `src/app/screens.tsx`).
3. Later milestone (not started): refactor towards the mapped structure — split `data/seed/*.ts` into seed / types / helpers, populate `hooks/`, `types/`, `utils/`, `data/repositories/`, move module shells to `layouts/` — each with before/after comparison against `npm run prototype:dev`.
4. After a full parity check and approval: decide on retiring `magicpath/` tooling (never delete without approval).

## Changed files (Milestone 2)

| Path | Change |
|---|---|
| `src/app/**`, `src/components/**`, `src/layouts/AppShell.tsx`, `src/features/**`, `src/data/seed/**`, `src/services/**` | Migrated sources (created) |
| `src/main.tsx` | Mounts the unified app / design-system reference |
| `src/app/reference/index.tsx` | Created |
| `src/app/screens.tsx` | Landing footer link to `/design-system` |
| `src/*/README.md` | Updated |
| `tsconfig.json` | Compiler options aligned with the prototype |
| `package-lock.json` | Created by `npm install` |
| `scripts/migrate-magicpath.py` | Created (one-off migration script) |
| `docs/MIGRATION_REPORT.md` | Created |
| `docs/MIGRATION_CHECKLIST.md`, `docs/DEVELOPMENT_PROGRESS.md`, `README.md` | Updated |

Preserved untouched: all of `magicpath/`, git history, rollback snapshot.

## Next action

Wait for the user's test of `npm run dev` (http://localhost:5173/). Nothing is committed yet: Milestone 1 and Milestone 2 changes are both uncommitted on `dev`.
