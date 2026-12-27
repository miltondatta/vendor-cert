# src/data/seed/

The demonstration datasets as JSON (Milestone 3): one file per collection, grouped by business domain. `index.ts` is the manifest (keys, TypeScript shapes, record/document kind, seed version).

Do not import these files from screens. The app reads them through `src/services/dataInitialization.ts` (`dataset()`, `repositories()`), which saves them in the browser on first launch. See `docs/DATA_ARCHITECTURE.md`.
