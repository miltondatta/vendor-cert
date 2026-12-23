# vendor-cert — Vendor Certification Simulator (VCS)

A frontend-only, fully navigable demonstration of the Vendor Certification Simulator: a marketplace where Academies publish
certification practice exams, candidates buy and take them, organizations assign them to employees, and VCS administers
the platform. It is built from the 15 approved MagicPath design milestones and runs as one React application from this
folder.

> **Frontend only.** There is no backend, API, database, real authentication, payment, email, SMS, file storage,
> DNS/SSL or report service. All data is demonstration data held in this browser (`localStorage`). Nothing is sent,
> charged or stored on a server, and the interface says so where it matters ("simulated").

## Technology stack

| | |
|---|---|
| UI | React 18, TypeScript 5 (strict) |
| Build / dev server | Vite 5 |
| Styling | Tailwind CSS 4 with the MagicPath design tokens (`src/styles/index.css`) |
| Routing | small History-API router (`src/app/router.ts`), no dependency |
| Data | JSON seed files + repository layer over browser storage (`src/data`) |
| Runtime dependencies | `react`, `react-dom` only |

## Installation

Prerequisite: Node.js 18 or later (with npm). From the repository root (for example `D:\vendor-cert`):

```powershell
npm install
```

## Development commands

```powershell
npm run dev
```

Opens on **http://localhost:5173/** (landing page with personas and demo journeys).

| Command | What it does |
|---|---|
| `npm run dev` | development server on port 5173 |
| `npm run typecheck` | TypeScript check (strict) |
| `npm run build` | type-check and production build into `dist/` |
| `npm run preview` | serve the production build |
| `npm run validate:data` | demo-data suite: JSON seeds, ids, relationships, CRUD, persistence, recovery, reset |
| `npm run validate:workflows` | business-workflow suite: purchases, duplicate guards, publishing, corporate sales, admin reviews |

Any page can be opened directly, refreshed or bookmarked (for example `/marketplace`, `/academy/questions`,
`/candidate/exams`, `/corporate/assignments`); back and forward work; unknown addresses show a Not Found page.
Old `/vendor/…` addresses still open and change to `/academy/…`.
The M1 design-system reference pages are at `/design-system`.

## Application modules

| Module | Folder | Main screens |
|---|---|---|
| Public Marketplace | `src/features/marketplace` | home, industries and categories, search, product, Academy, cart, simulated checkout |
| Authentication & onboarding | `src/features/authentication` | sign-in, sign-up, registration, two-step, workspaces, preferences, Academy application |
| Platform Admin | `src/features/admin` | dashboard, users, organizations, Academy verification, taxonomy, moderation, finance, settings |
| Academy Workspace | `src/features/vendor` | organization, team, roles, question bank and review, examinations, products, listings, pricing, storefront, white-label, domains, finance, analytics |
| Candidate Workspace | `src/features/candidate` | dashboard, explore, My Exams, learning, study planner, results, performance, readiness, purchases, profile |
| Examination environment | `src/features/examination` | instructions, exam room, resume, submission, automatic evaluation |
| Corporate Workspace | `src/features/corporate` | employees, departments, roles, marketplace and purchases, entitlements, assignments, campaigns, monitoring, analytics, reports, finance |

The single entry point is `index.html` → `src/main.tsx` → `src/app/App.tsx`. Each workspace is loaded on first use.
Cross-workspace business workflows live in `src/services/workflows` (see `docs/BUSINESS_WORKFLOWS.md`).

## Demo personas

Choose a persona on the landing page or in the dark **reviewer toolbar** above the app. This is a simulated user, not
authentication.

| Persona | Person | Workspaces |
|---|---|---|
| Public Visitor | not signed in | Public Marketplace |
| Platform Administrator | Farida Rahman | Platform Admin |
| Academy Owner | Oliver Whitfield, Northwind | Academy |
| Academy Exam Manager | Amara Okafor, Northwind | Academy + Candidate |
| Academy Question Author | Lucía Romero | Academy |
| Academy Reviewer | Daniel Mensah | Academy |
| Academy Finance Manager | Elena Petrova | Academy |
| Candidate | Amara Okafor | Candidate (+ Academy) |
| Corporate Owner | Pieter de Vries, Harbor Logistics | Corporate |
| Corporate Admin | Ravi Menon, Harbor Logistics | Corporate |
| Corporate Employee | Farah Siddiqui, Harbor Logistics | Corporate (employee view) + Candidate |

"More personas" adds further Academy and corporate roles. Platform Admin is never offered to Academy, candidate or
corporate users. **Demo Journeys** in the toolbar walk through the main workflows step by step.

## Demo-data architecture

- **Initial data:** 198 JSON collections in `src/data/seed/<domain>/` (manifest `src/data/seed/index.ts`, types in `src/types`).
- **Access:** repositories (`src/data/repositories`) with `getAll / getById / create / update / delete`, created by one
  factory and shared by all workspaces. Replacing the browser adapter with an API adapter is the planned path to a
  real backend.
- **Runtime changes:** saved in `localStorage`, versioned —
  `vcs-demo:collections:v1:*` (collections, schema 4), `vcs-prototype:data:v2` (workspace data, schema 3) and
  `vcs-prototype:meta:v1` (selected persona and toolbar). Older formats, including data saved with the
  former Vendor names, are upgraded automatically; damaged data is
  repaired from the seed and reported.

Details: `docs/DATA_ARCHITECTURE.md`.

## Reset instructions

- **Toolbar → Reset demo data → All demonstration data:** every workspace returns to the original JSON seed data; the
  page reloads and the selected persona is kept.
- **Toolbar → Reset demo data → Only the current workspace:** clears that workspace's saved changes; transaction
  history, record ids and other workspaces are kept (not offered when it would leave broken links).
- If the app cannot start, its error screen offers **Clear saved demo data and reload**. Clearing this site's data in
  the browser has the same effect and also resets the persona.

## Known limitations

- Everything is simulated: payments, refunds, payouts, invitations, emails, uploads, DNS/SSL, report delivery and
  sign-in run in the browser only. Permissions are enforced in the interface, not by a server.
- The public marketplace shows USD prices only; Academy products priced in GBP or EUR stay in the Academy workspace (no
  exchange rate is invented).
- Platform transactions are recorded only for products in the platform finance sample catalogue. 7 of the 15 paid
  marketplace products (`p-cma`, `p-aml`, `p-pdp`, `p-idp`, `p-hrp`, `p-amt`, `p-fsm`) create the order, entitlement
  and access, but no platform transaction.
- The full exam room runs for products with an exam profile (Northwind products and three profiled sample exams);
  other Academies' products stop at the approved pre-exam hand-off screen. Northwind exams draw from Northwind's
  approved (cloud-security) question bank.
- The simulated evaluation completes only while the "Exam submitted" page is open; reopening that page finishes it.
- The simulated persona is not part of the URL: going back to another workspace's page after switching persona
  shows that persona's "can't open" screen.
- The Academy application uses the sample reference `VAP-SAMPLE-1042`, which is linked to the seeded admin
  application.
- Some detail pages opened with an unknown id typed into the address bar show the first sample record, as in the
  approved milestones (see `docs/FINAL_QA_REPORT.md`).
- The Academy workspace is downloaded as one 1 MB chunk (268 kB gzipped) on its first visit.
- `npm audit` reports advisories for the Vite/esbuild **development server**; the fix needs a major Vite upgrade
  (see `docs/FINAL_QA_REPORT.md`). The production build is not affected.

## Documentation

`docs/SOURCE_CODE_AUDIT.md`, `docs/MIGRATION_MAPPING.md`, `docs/DATA_ARCHITECTURE.md`, `docs/BUSINESS_WORKFLOWS.md`,
`docs/WORKSPACE_FUNCTIONALITY_REPORT.md`, `docs/FRONTEND_REFINEMENT_REPORT.md`, `docs/FINAL_QA_REPORT.md`,
`docs/DEVELOPMENT_PROGRESS.md`.

## Original MagicPath prototype (reference)

The original milestone sources are kept unchanged in `magicpath/` for comparison:

```powershell
npm run prototype:setup
```

```powershell
npm run prototype:start
```

It runs on http://localhost:5199/ (needs Git Bash to assemble the sources). It is not needed to run the application.
