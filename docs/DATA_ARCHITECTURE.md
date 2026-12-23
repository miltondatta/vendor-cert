# VCS — Demo Data Architecture (Milestone 3)

Date: 2026-12-20. Status: **implemented and type-checked (0 errors); conversion verified value-for-value. Not run in the browser and the validation suite not run by Claude** (at the user's request).

There is no backend, API or database. All demonstration data is JSON shipped with the app and saved in the browser.

## 1. Overview

```
src/data/seed/**/*.json          198 JSON collections (the original sample data)
src/data/seed/index.ts           manifest: keys, TypeScript shape per key, record/document kind, seed version
src/types/*.ts                   domain types (moved from the data files) + one shape type per collection
src/data/repositories/           Repository<T> interfaces, base repository, JSON seed repository,
                                 browser persistence adapter, memory adapter, seed source, repository factory
src/services/dataInitialization.ts   first-launch seeding, later-launch loading, dataset(), repositories(), reset
src/data/domain/*.ts             the data modules the screens import (helpers, derived views, re-exported types);
                                 their datasets come from dataset('<key>'), not from literals
src/data/legacy/*.ts             the original TypeScript datasets, unchanged, kept until validation passes
src/data/validation/             validation suite (npm run validate:data)
```

Load order at start-up (`src/main.tsx`):

1. `initializeDemoData()` loads each collection from browser storage, or from its JSON seed when it has never been saved, and saves it.
2. Only then is the application (`@/app/App`) imported. The data modules read their collections with `dataset('<key>')` while they load, so every screen sees the saved data.
3. `/design-system/*` does not need demo data and renders immediately.

## 2. JSON seed datasets

Folder = business domain, file = collection. A `*` marks a **record collection**: an array of objects with a unique string `id`, usable with `Repository<T>`. Every other file is a **document**: lookup tables, settings, chart series, persona-keyed maps, drafts. Each collection's `source` in the manifest names the original constant (for example `platformFinance.TXNS`).

| Folder | Collections |
|---|---|
| `platform/personas` | people\*, roles, ws-label, ws-icon |
| `platform/identity` | personas\*, sessions\*, me, memberships, invites, countries, timezones, professions, objectives, empty-draft, sample-draft, org-types, org-sizes, content-langs |
| `platform/admin` | users\*, orgs\*, activity\*, admin, mon, user-notes, org-notes, reg-series, org-growth, platform, user-dist, org-status-dist, roles, countries, industries |
| `platform/operations` | apps\*, cases\*, reports\*, tax\*, tax-history\*, mod-history\*, extra-users\*, extra-orgs\*, reviewers, checklist, all-done, none, verify-series, kind-label, kind-plural, kinds, ind-code, report-cats, mod-series |
| `platform/finance` | txns\* (748), payouts\* (113), refunds\*, adjustments\*, rules\*, plans\*, audit\*, admin-sessions\*, products6\*, fin-vendors, curs, report-rate, months, scope-rank, first, last, countries, corps, fails, refund-reasons, in-flight |
| `marketplace` | products\*, vendors\*, certs\*, taxonomy\*, all-langs |
| `vendor/organization` | orgs\*, members\*, global-users\*, system-roles\*, perms\*, invites\*, activity\*, role-history\*, cats\*, personas\*, custom-roles, platform-only, verifications, future-metrics |
| `vendor/questions` | questions\* (52, with options, correct answers and explanations), banks\*, imports\*, qactivity\*, qtypes\*, exams\*, vcs-fields\*, qstatuses, authors, reviewers, names, terms, gen-status, rev, duplicates, import-file, source-columns, auto-map, import-rows, templates |
| `vendor/examinations` | exams\*, eact\*, exam-types\*, eval-methods\*, estatuses, names, rules, eval, scoring, avail, attempts, access, pool |
| `vendor/commerce` | products\*, promos\*, domains\*, domain-events\*, mact\*, lchecks\*, prod-types\*, presets\*, fonts\*, wl-features\*, disclosures\*, currencies, lstatuses, pstatuses, covers, faq, eligibility, sf-kinds, platform-brand, legal, p-trend |
| `vendor/finance` | destinations, curs, prd, grans, presets, illustration, region, exam-perf |
| `candidate` | plans\*, sessions-sec\*, entitlements, orders, subscription, sub-invoices, sessions, goal, cert-goals, wishlist, notif-prefs, tickets, questions, reviews, recent, farah, cover, version, eval, review, refund-note, logins, faq |
| `examination` | profiles\*, nav-text |
| `corporate` | members\*, depts\*, croles\*, orders\*, campaigns\*, acts\*, audit\*, sessions\*, reports\*, org-types, org-sizes, corp-industries, perm-label, known-accounts, notif-settings, csv-headers, csv-rows, months |

There are 71 record collections and 127 documents: about 1.1 MB minified (`txns` alone is 520 KB), or 1.9 MB as formatted files.

The collection names follow the original constants, so each one can be traced to its source. The proposed `users.json` / `orders.json` per domain was not used, because the existing modules split entities differently. For example, users live in `platform/admin/users`, `platform/operations/extra-users` and `vendor/organization/global-users`, which are separate datasets in the approved milestones. Merging them would change the data.

### How the JSON was produced

`scripts/migrate-demo-data.mjs` was run once and now refuses to run again. It worked as follows:

- **Evaluated the original modules.** The JSON therefore holds the exact final records, including those the modules built with helpers at load time: the question bank and its review trails, exam versions, finance transactions and payouts. Builder code whose only purpose was producing those records (85 private constants and functions) was removed, because its output is now in the JSON.
- **Kept views as code.** A constant derived from another dataset (18 of them, e.g. `PAYOUTS_ALL`, `ORG0`, `STOREFRONT0`) is still computed from the loaded data, so relationships cannot drift.
- **Removed load-time mutations** of migrated data (`CATS` availability, `DESTINATIONS`), because their result is already in the JSON.
- **Continued two counters** from their post-load values (`vendorQuestions.seed = 924046848`, `vendorExaminations.rv = 45`). Ids generated at runtime therefore continue exactly as before and do not collide with seed ids.
- **Normalised JSON differences:**
  - Object properties whose value was `undefined` (1,764) are absent in JSON, which reads the same for `x.prop`.
  - 18 places where two datasets shared one object in memory became separate copies. No code mutates these objects in place (checked), so behaviour is unchanged.
- **Checked the result.** The converted modules were evaluated against the JSON and every exported value was compared with the original module: **0 differences**. Ids, relationships, dates, amounts, questions and answers, roles and permissions, personas and organizations are unchanged.

## 3. Types

- `src/types/<module>.ts` holds the domain types moved out of each data file (`Product`, `Question`, `AdminUser`, `Payout`, …), plus a `…Seed` type per collection.
- **Annotated collections:** the `…Seed` type copies the original annotation (e.g. `ProductsSeed = Product[]`).
- **Unannotated collections:** the `…Seed` type is the type TypeScript inferred from the original literal, so every consumer keeps the type it had.
- **One type stays put:** `vendorFinance.Fig`, which is defined with `typeof`, remains in its data module.
- **Imports are unchanged:** each data module re-exports its types (`export type * from '@/types/<module>'`), so existing imports such as `import { type Product } from '@/data/domain/marketplace'` still work.
- **The manifest** maps every key to its type: `SeedCollections['marketplace/products']` is `Product[]`. `dataset()` and the repository factory are typed from it. A compile-time check, `RECORD_KEYS_ARE_ENTITIES`, proves that every record collection is an array of `{ id: string }`.
- **No `any`** is used in the data layer. Casts appear only where untyped JSON enters: the seed loader, the storage adapter and `dataset()`. Each is commented.

## 4. Repository layer (`src/data/repositories`)

| File | Role |
|---|---|
| `types.ts` | `Repository<T>` (getAll, getById, create, update, delete — all async), `DocumentRepository<T>` (get, set, reset), `PersistenceAdapter`, `SeedSource`, `RepositoryError` |
| `baseRepository.ts` | `BaseRepository<T>`: shared CRUD logic. Writes run one after another; results are copies, never live references. Duplicate id → `duplicate-id`; unknown id on update → `not-found`; delete of an unknown id → `false` |
| `jsonSeedRepository.ts` | `JsonSeedRepository<T>`: reads the JSON seed; changes stay in memory and are never saved |
| `browserPersistenceAdapter.ts` | `BrowserPersistenceAdapter` (localStorage, keys `vcs-demo:collections:v1:<collection>`); `MemoryPersistenceAdapter` (fallback when storage is blocked, and for validation) |
| `persistentRepository.ts` | `PersistentRepository<T>` / `PersistentDocumentRepository<T>`: saved data, seeded from JSON the first time |
| `jsonSeedSource.ts` | `ViteJsonSeedSource`: loads `src/data/seed/**/*.json` on demand (one chunk per file) |
| `repositoryFactory.ts` | `createRepositoryFactory({ seed, adapter, mode })` → `records(key)`, `document(key)`; instances are cached. `mode: 'seed-only'` gives repositories that never save |

Usage:

```ts
import { repositories } from '@/services/dataInitialization';
const depts = repositories().records('corporate/depts');   // Repository<Dept>
await depts.update('D-FIN', { name: 'Finance' });
const prefs = repositories().document('corporate/notif-settings');
```

### Future database compatibility

Callers depend only on `Repository<T>`, `DocumentRepository<T>` and `RepositoryFactory`. To move to a server later:
- implement those interfaces over the API (or replace `PersistenceAdapter` / `SeedSource`);
- return that implementation from the factory.

No database or API dependency exists today.

## 5. Initialization and persistence (`src/services/dataInitialization.ts`)

| Situation | What happens |
|---|---|
| First launch (nothing saved) | Every collection is read from its JSON seed and saved. A meta record is saved too: `__meta` with the seed version and creation time |
| Later launches | Saved collections are loaded as they are. **The seed never overwrites saved data.** Only a missing collection (new in a later version, or removed by the browser) is seeded |
| Storage blocked or full | The memory adapter is used, or the collection is kept in memory for this launch and listed in `dataStatus().unsaved` |
| Seed files changed later | Saved data is kept. `dataStatus().savedSeedVersion` differs from `seedVersion`, and **Reset demo data** loads the new seed |

API:
- `initializeDemoData()`
- `dataset(key)`: a collection as loaded at launch; used by the data modules.
- `repositories()`: async CRUD.
- `dataStatus()`
- `resetDemoData()`

Browser storage keys:
- `vcs-demo:collections:v1:*`: the collections (new in this milestone).
- `vcs-prototype:data:v1`: screen state saved by the workspaces (unchanged).
- `vcs-prototype:meta:v1`: the reviewer session (persona, toolbar, journey; unchanged).

Since the Academy terminology migration, screen state uses schema 3; collections use schema 4 since the template data
model (see `docs/MILESTONE_3_DATA_MODEL.md`) and schema 5 since the illustrative samples
(see `docs/MILESTONE_4_ADMIN_TEMPLATE_MANAGEMENT.md`). Data saved with the former Vendor
names is upgraded when read; see `docs/MILESTONE_2_TERMINOLOGY_MIGRATION.md`. Dataset keys keep their `vendor/…` names.

## 6. Reset demo data

The toolbar's **Reset demo data** (confirmation dialog unchanged) now calls `resetDemoData()`:

1. It removes every saved collection, which restores the seed personas, organizations, users, products, settings documents and all other collections.
2. It clears all saved screen state (`vcs-prototype:data:v1`), which restores workspace settings, drafts, carts and edits.
3. It seeds every collection again.
4. It reloads the page, so every module starts from the seed. The "Demo data reset" toast appears after the reload.

The reviewer session is kept on purpose, so the reviewer stays on the same page: who is being simulated, toolbar state and journey progress (`vcs-prototype:meta:v1`). Choosing another persona or signing out works as before.

## 7. How the application consumes data

- **Pages and screens** import data modules (`@/data/domain/*`). No page imports a JSON file or the seed folder: the data modules obtain every dataset from the data layer, `dataset()`, filled by the initialization service through the persistence adapter.
- **Edits made in the screens** are saved exactly as before, through `useKeep` and the demo store (`vcs-prototype:data:v1`). The cross-module flows (`src/services/bridge.ts`) also work as before.
- **Not done yet:**
  - The screens do not yet write through `Repository<T>`.
  - The data modules read their collections synchronously, once per launch, so a collection changed through a repository shows in the screens after the next reload (or after Reset).

  Moving the screens' writes from `useKeep` to repositories, screen by screen, is the recommended next data milestone. It changes component code, so each screen needs a before/after check against the approved designs.

## 8. Validation

Run `npm run validate:data`. It runs `src/data/validation/validateDemoData.ts` in Node with an in-memory adapter and does not touch browser data. It checks:

| Area | Check |
|---|---|
| JSON | every manifest key has a file, no stray files, every file parses |
| Original data | every collection equals the original TypeScript dataset in `src/data/legacy` |
| Records | unique string ids in every record collection |
| Relationships | 18 links: products → Academies and certifications; vendor members → organizations and users; questions → banks; exams → organizations; corporate members → departments; department managers → members; corporate orders and campaigns → products; campaigns → departments; payouts → finance vendors; transactions → finance products; exam profiles, candidate entitlements and order lines → products; admin memberships → organizations; persona entry points → people |
| CRUD | create / getById / update / delete, duplicate and unknown ids, copies not live references; document get / set / reset |
| Persistence | changes survive the next launch and are not overwritten; a missing collection is seeded without touching others |
| Reset | every collection equals the seed afterwards |
| Data modules | every export of every converted module equals the original module's export; candidate and marketplace share one product list |

In-browser checks are listed in `docs/DEVELOPMENT_PROGRESS.md`. They cover refresh persistence, Reset, and that all workspaces show the same data.

`src/data/legacy/` (the original datasets) is kept until validation passes and the app has been checked in the browser. Remove it only after approval. `magicpath/` keeps the MagicPath originals regardless.

## Milestone 7 status

M7 verified, in the browser: JSON seed loading (198 collections), persistence across reloads, *Reset demo data* (all), linked IDs across order, entitlement, transaction, assignment and attempt, and duplicate-purchase prevention. `validate:data` 32/32 and `validate:workflows` 12/12. No data-layer code changed in M7. Gap found: 7 marketplace products have no finance-catalogue record (`FINAL_QA_REPORT.md` §10-1).
