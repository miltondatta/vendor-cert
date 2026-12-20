# vendor-cert

Vendor Certification Simulator (VCS) — frontend-only. The repository holds two things while the code is being restructured:

| | Where | Command | URL |
|---|---|---|---|
| **VCS application** (React + TypeScript + Vite, conventional structure — the migrated prototype) | `src/`, `index.html`, root `package.json` | `npm run dev` | http://localhost:5173/ |
| **Original MagicPath prototype** (reference for comparison) | `magicpath/` | `npm run prototype:dev` | http://localhost:5199/ |

Milestone 2 migrated the unified prototype (all seven areas, routing, personas, toolbar, journeys) into `src/` without design changes; `magicpath/` is kept unchanged for comparison. The personas, journeys, toolbar and limitations described below apply to both. See `docs/MIGRATION_REPORT.md`. See `docs/SOURCE_CODE_AUDIT.md`, `docs/MIGRATION_MAPPING.md`, `docs/MIGRATION_CHECKLIST.md` and `docs/DEVELOPMENT_PROGRESS.md`.

> **Frontend only.** There is no backend, API, database, real authentication, payment, email, SMS, file storage, DNS/SSL or report service. All data is demonstration data held in the browser (memory + `localStorage`). Nothing is sent, charged or stored on a server.

### Prerequisites

- Node.js 18 or later (with npm)
- Git for Windows / Git Bash, only for the prototype (used to assemble it from its sources)

## VCS application

From the repository root (for example `D:\vendor-cert`):

```powershell
npm install
```

```powershell
npm run dev
```

Then open **http://localhost:5173/**. Other scripts: `npm run build` (type-check and production build into `dist/`), `npm run preview`, `npm run typecheck`, `npm run validate:data` (demo-data validation suite).

The M1 design-system reference pages are at http://localhost:5173/design-system.

Source layout: `src/app` (root, router, toolbar, screens, journeys), `src/components`, `src/layouts`, `src/features/{marketplace,authentication,admin,vendor,candidate,examination,corporate}`, `src/data/{seed (JSON), domain, repositories, legacy, validation}`, `src/services`, `src/hooks`, `src/types`, `src/utils`, `src/styles` (theme tokens), `public/assets`.

## VCS Interactive Prototype

One navigable prototype integrating the 15 approved MagicPath design milestones: the public marketplace, sign-in and onboarding, Platform Admin, the Vendor, Candidate and Corporate workspaces, and the examination environment.

### Install (first time)

From the repository root:

```powershell
npm run prototype:setup
```

This installs the prototype's dependencies and assembles the milestone sources in `magicpath/pages` and `magicpath/shared` into `magicpath/_preview/src` (generated, not tracked in git).

### Run

```powershell
npm run prototype:start
```

This opens **http://localhost:5199/**, the prototype landing page. `npm run prototype:dev` does the same without opening a browser. Press `Ctrl+C` to stop. There is no backend command.

Any page can be opened directly, refreshed or bookmarked, for example `http://localhost:5199/marketplace`, `/vendor/dashboard`, `/candidate/exams` or `/corporate/assignments`. Back and forward work. Unknown addresses show a Not Found page.

The individual milestone builds are still available for comparison at `http://localhost:5199/?b=m14` (or `p01`–`p08`, `m2`–`m14`).

If port 5199 is already in use, stop the other server first (the port is fixed so bookmarked links keep working).

### Reviewer toolbar

The dark strip above the application belongs to the prototype, not the product:

- **Prototype Persona – Simulated User:** choose who you are. This is not authentication. Switching persona changes the workspace, navigation, profile, organization, accessible pages and available actions.
- **Workspace:** switch between the workspaces the current person belongs to. The account menu inside each workspace offers the same switch.
- **Demo Journeys:** guided walkthroughs. The second row shows the current step, with Back, Open step, Next and End.
- **Screen tools:** the current module's "Jump to" screen list and sample-data controls, for reviewers only.
- **Reset demo data:** returns every workspace to the original sample data (the page reloads; the selected persona is kept).
- **Hide / Show tools:** collapses the toolbar to one line. On phones the controls fold behind "Tools".

### Personas

| Persona | Person | Workspaces |
|---|---|---|
| Public Visitor | not signed in | Public marketplace |
| Platform Administrator | Farida Rahman | Platform Admin |
| Vendor Owner | Oliver Whitfield, Northwind | Vendor |
| Vendor Exam Manager | Amara Okafor, Northwind | Vendor + Candidate (one account, two memberships) |
| Vendor Question Author | Lucía Romero | Vendor |
| Vendor Reviewer | Daniel Mensah | Vendor |
| Vendor Finance Manager | Elena Petrova | Vendor |
| Candidate | Amara Okafor | Candidate (+ Vendor) |
| Corporate Owner | Pieter de Vries, Harbor Logistics | Corporate |
| Corporate Admin | Ravi Menon, Harbor Logistics | Corporate |
| Corporate Employee | Farah Siddiqui, Harbor Logistics | Corporate (employee view) + Candidate |

"More personas" in the selector adds a new candidate (Farah's own view), the vendor admin and analyst, and the corporate training, finance, HR, department, analyst and read-only roles. Platform Admin is never offered to vendor, candidate or corporate users.

### Demo journeys

1. **Candidate buys and takes an exam:** marketplace search → product → cart → simulated checkout → order and entitlement → My Exams → start → submit → automatic evaluation → result → readiness report.
2. **Vendor creates and publishes an exam:** write a question → reviewer approves → exam manager builds and publishes an exam → product → listing published. Published USD-priced products appear in the public marketplace.
3. **Corporate assigns an exam to an employee:** buy licences → assign to Farah → Farah sees it in her Candidate workspace and takes it → the assignment and monitoring show her attempt.
4. **Platform Admin oversight:** vendor application review, moderation case, users, organizations, finance.
5. **Vendor finance:** earnings → payout request (simulated) → payout history.

### Data and reset

Changes persist across page reloads in `localStorage`. The sample datasets are saved on first launch under `vcs-demo:collections:v1:*`, screen state under `vcs-prototype:data:v1` and the reviewer session under `vcs-prototype:meta:v1`. Use **Reset demo data** in the toolbar to return to the original sample data; the page reloads and the selected persona is kept. See `docs/DATA_ARCHITECTURE.md`. Clearing site data for `localhost:5199` does the same and also resets the persona.

### Known limitations

- Everything is simulated. Payments, refunds, payouts, invitations, emails, file uploads, DNS/SSL, report delivery and sign-in all run in the browser only. Permissions are not enforced by a server.
- The public marketplace lists USD prices only. Vendor products priced in GBP or EUR stay in the Vendor Portal; no exchange rate is invented.
- Vendor product ids (`PRD-NW-001`) and marketplace ids (`p-csa-mock`) are separate demonstration datasets. Products published during a session get a marketplace id `p-prd-…`.
- Exams other than the three authored M13 profiles and Northwind products use sample placeholder questions for unauthored question numbers.
- Some secondary records (for example some detail ids typed by hand into the address bar) fall back to the first sample record, as in the original milestones.

### Rebuilding from source

Milestone sources live in `magicpath/pages` and `magicpath/shared`. The unified app is `magicpath/pages/app`. After editing them, run `npm run prototype:sync` from the repository root and reload the browser. The generated folders `magicpath/build/` and `magicpath/_preview/src/` are git-ignored.
