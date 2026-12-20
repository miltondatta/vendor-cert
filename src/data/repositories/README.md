# src/data/repositories/

Planned: in-browser read/write access to demo data, wrapping the demo store keys (products, entitlements, orders, assignments, exam profiles, listings). No API or database.

Not populated yet. Today the workspaces read and write demo data through `useKeep` (`src/app/unified/embed.tsx`) and `src/services/demoStore.ts`; the cross-module flows are in `src/services/bridge.ts`.
