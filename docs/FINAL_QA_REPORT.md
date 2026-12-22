# VCS — Final Frontend QA Report (Milestone 7)

Date: 2026-12-21 · Application: `vendor-cert/` root (React 18, TypeScript 5, Vite 5) · Dev server: `npm run dev` → http://localhost:5173/

**Rule followed:** a feature is reported as working only if it was exercised in this QA run, in the browser
(built-in Chromium pane, dev server) or by a command whose output is quoted. Anything not exercised is labelled
*not tested*.

---

## 1. Summary

| Area | Result |
|---|---|
| Build: `npm install`, `npm run typecheck`, `npm run build`, `npm run dev` | **Pass**. One build warning (Vendor chunk 1,045 kB). 2 `npm audit` advisories in dev tooling (deferred, §8). |
| Routes: direct load, refresh, back and forward, dynamic IDs, invalid routes, access rules | **Pass after 3 fixes** (§3) |
| Workspaces: 7 modules, ≈ 290 screens reached, runtime errors | **Pass**: 0 runtime errors recorded across all crawls, sweeps and loads |
| Business workflows: all 6, executed in the UI | **Pass after 3 fixes**, with documented limitations (§5) |
| Data: seed, repositories, persistence, reset, relationships, duplicates | **Pass**: `validate:data` 32/32, `validate:workflows` 12/12, plus browser checks (§6) |
| Security and scope: no backend, API, database, real payment, real auth or secrets | **Pass** (§7) |
| Mobile: 375 px on 233 URLs; M6 scan of 43 screens × 9 widths | **Pass**: no horizontal overflow |

Defects found and fixed in M7: **7** (§9). Known limitations and incomplete items: §10. Deferred items: §11.

---

## 2. Build validation

| Step | Command | Result |
|---|---|---|
| Install | `npm install` | OK. Runtime dependencies are only `react` and `react-dom`. |
| Type-check | `npm run typecheck` (`tsc --noEmit`, strict) | 0 errors, re-run after all M7 fixes |
| Production build | `npm run build` | `✓ built in 5.09s`. Main chunks: `index` 145.6 kB (47.2 kB gzip), `App` 92.1 kB (31.7 kB gzip), CSS 106.6 kB (17.1 kB gzip). **Warning:** `VendorWorkspace` 1,045 kB (267.9 kB gzip) > 500 kB. |
| Dev server | `npm run dev` (via `.claude/launch.json` entry `vcs-app`) | Vite 5.4.21 ready on port 5173; landing page loads |
| Data suite | `npm run validate:data` | 32 passed, 0 failed |
| Workflow suite | `npm run validate:workflows` | 12 passed, 0 failed |
| Dependency audit | `npm audit` | 2 advisories (1 moderate esbuild ≤ 0.24.2, 1 critical vite ≤ 6.4.5). Both affect the **development server** only. The fix needs `npm audit fix --force` → Vite 8 (breaking). Not applied; see §11. |

---

## 3. Route validation

**Method.**
- In-page crawlers clicked navigation, tabs, first table rows, breadcrumbs and view or open buttons. Destructive actions (delete, approve, publish, pay, and so on) were excluded.
- A second pass selected every entry of each workspace's reviewer **Jump to** list, for 7 personas.
- Together these collected **233 distinct URLs**. Each one was then loaded as a **fresh document** in a same-origin frame (equivalent to a direct visit or a refresh), with a persona that may open it.

| Check | Result |
|---|---|
| Direct load / refresh of 233 URLs (candidate 50, admin 60, vendor 43, corporate 57, auth 21, marketplace 2 + crawl) | 230 rendered normally. No error screen, no unexpected block, no Not Found, no uncaught errors. 3 vendor payout URLs (`PO-2612-01F/D/R`) show the handled "Payout not found" page. These records exist only while a reviewer Jump-to scenario is applied (expected). |
| Crawl coverage (in-app navigation) | candidate 47 pages, public / auth 55, admin 14, vendor 10, corporate 3 by clicking. The Jump-to sweep then reached admin 60, vendor 62, candidate 51, corporate 74 (×2 personas) and public / auth 21 screens. |
| Back / forward | Candidate Dashboard → My Exams → Results, then 4× back and 4× forward: URL and page matched at every step. Admin back and forward across workspaces also matched. |
| Dynamic parameters, real IDs | e.g. `/candidate/exams/ENT-30533/start`, `/candidate/results/ATT-72104`, `/candidate/purchases/INV-S-2026-1201/invoice`, `/corporate/purchases/CO-ORD-7124`, `/vendor/finance/refund/RFD-00727`, `/marketplace/vendors/v-northwind`: all rendered. |
| Dynamic parameters, unknown IDs (27 probes) | Admin user / org / application / case, vendor question / exam / product / order, corporate employee / assignment / order / invoice, candidate result / product / invoice: each shows a handled "… not found" page. `/candidate/exams/NOPE` and `/start` show "Exam not available". `/candidate/examination/NOPE` shows "You don't have access to this exam". **Fixed in M7:** `/marketplace/vendors/NOPE` and `/marketplace/checkout/<bogus>` crashed into the error screen; they now show "Vendor not found" and "Order status not found". |
| Unknown IDs that fall back | `/marketplace/products/NOPE` shows the first sample product. `/marketplace/categories/NOPE` shows Information Technology. This fallback comes from the approved milestones (limitation §10). |
| Invalid paths | `/nope`, `/admin/nope/deeper`, `/marketplace/nope/x/y`, `/candidate/nope`, `/vendor/nope/x/y/z`: all show **Page not found**. |
| Access: signed-out visitor | `/admin`, `/vendor`, `/candidate`, `/corporate`: all show "Sign in to open the …". |
| Access: wrong workspace | candidate → admin (2 URLs), vendor owner → admin and corporate, corporate owner → admin settings and vendor, admin → candidate, employee → vendor finance: all show "<name> can't open the <workspace>". Platform Admin is never shown to other roles. |
| Access: role inside a workspace | Vendor: 6 roles × 8 sections = 48 direct-URL checks against the seed role permissions; all 40 with a seed role match (Lucía's custom role has no seed expectation). **Fixed in M7:** the question-bank read pages had no `qb.view` guard (§9-3). Corporate: Finance Manager and Employee get "Access restricted" on Employees; the Department Manager sees them. |
| `/design-system` | M1 reference pages render. |

---

## 4. Workspace validation (7 modules)

| Module | Screens reached | Runtime errors | Notes |
|---|---|---|---|
| Public Marketplace | home, industries, categories, search, vendor, product (16), cart, checkout states | 0 | 2 crash routes fixed (§9-4) |
| Authentication & onboarding | 21 auth screens (sign-in, sign-up, registrations, two-step, workspaces, preferences, invite, account states, vendor application and status) | 0 | |
| Platform Admin | 60 screens (dashboard, users, organizations, verification, taxonomy, moderation, finance ×5, settings ×6) | 0 | |
| Vendor Workspace | 62 screens (org, team, roles, questions, review, exams, products, listings, pricing, storefront, white-label, domains, finance, analytics, reports) | 0 | Read guard added (§9-3) |
| Candidate Workspace | 51 screens + 47 crawled pages | 0 | |
| Examination environment | instructions, readiness, exam room (180- and 65-question exams), submit summary, confirmation, submitted / evaluation, result | 0 | |
| Corporate Workspace | 74 screens (×2 personas: owner and employee) | 0 | Onboarding access fixed (§9-1, §9-2) |

- **Blank pages:** none. Every fresh load had page content; pages with less than 80 characters in `main` were flagged automatically, and none were found apart from the 3 payout scenarios above.
- **Icons:** the `Icon` component is typed to the 93 known names, so `tsc` rejects unknown names in code. All 126 icon references in the JSON seed data were checked against the set, and none are unknown. Unknown names would fall back to `info`.
- **Imports:** the type-check and production build resolve every import.
- **Layout and mobile:** all 233 URLs at 375 × 812 showed no horizontal overflow (`scrollWidth` ≤ viewport). M6 scanned 43 screens at 320–1920 px.
- **Console:** no runtime errors or React errors on fresh loads. One React warning ("Cannot update a component while rendering…") appeared only on loads that followed a hot module update (`App.tsx?t=…`). Two fresh loads of the same state did not reproduce it, so it is a development-mode artifact.

---

## 5. Business workflows (executed in the UI, clean seed)

| # | Workflow | Steps executed | Verified records and screens | Result |
|---|---|---|---|---|
| 1 | Marketplace purchase | Amara: product `p-ohs` → Add to cart → checkout (billing country required) → review → simulated provider "Paid" → confirmation | Order `ORD-C-700001`, entitlement `ENT-50001` (My Exams 5 → 6), transaction `TXN-2612-80001` in **Admin → Finance → Transactions** with detail. Second purchase showed `ORD-C-700002` on the confirmation (fix §9-5). Candidate-workspace checkout (`p-pdp`) produced `ORD-C-700003` / `ENT-50003`. | **Pass** |
| 1b | Duplicate prevention | Add the owned `p-ohs` to cart again | "Already in My Exams" notice; cart unchanged | **Pass** |
| 2 | Vendor product publishing | Oliver publishes approved listings PRD-NW-011 (GBP) and PRD-NW-004 (USD, after admin approval) | GBP listing published but **not** in the marketplace (USD-only rule). USD listing listed as `p-prd-nw-004` and found by public search. Event "published … listed in the public marketplace". | **Pass** |
| 3 | Question & exam lifecycle | Lucía creates an MCQ → Submit for review → Daniel completes the 9-item checklist → Approve. Oliver publishes exam EX-NW-05. | `Q-NW-1129`: In Review → Approved. The approved question is **Question 1** of Farah's newly bought Cloud Security exam. EX-NW-05: Approved → Published. | **Pass** |
| 4 | Corporate employee management | Pieter: cart (`p-aml` ×4 + `p-csa-mock`) → Place order → Assign exam wizard (5 steps) → Farah | Orders `CO-ORD-7165/7166` (14 units). Assignment `ASG-5218` → Farah's My Exams shows `ENT-36718` "Assigned by Harbor Logistics Group". Farah completes 65 questions → **Corporate → Monitoring** shows "Completed · 28% · Below pass mark". Event "ASG-5218 completed". | **Pass** (see limitation §10-4) |
| 5 | Examination & monitoring | Start `ENT-50003` → readiness → confirm → 180 questions → submission summary → confirm → evaluation → result | Attempt `ATT-73101`, result 25.6% against a 70% pass mark, readiness disclaimer present, Results list and Performance updated, no answer key visible in the exam room | **Pass** |
| 6a | Admin: vendor application | Amara: 5-step application (simulated upload) → status. Farida: assign reviewer → mark under review → 7-item checklist → approve | Approve is disabled until the checklist is complete (guard works). Admin shows Approved, the applicant sees Approved, and the new membership "QA Academy Test BV · Owner · Active". Event "applicant membership activated". | **Pass** (see §10-6) |
| 6b | Admin: product listing review | Farida approves moderation cases `MOD-L-PRD-NW-004-v1` and `-012-v1` | Case Resolved / Approved; the vendor listing shows Approved and can then be published (Workflow 2) | **Pass** |
| 6c | Admin: monitor transactions | Admin → Finance → Transactions | Demo transactions listed with candidate, product and order | **Pass** |

Corporate onboarding was also tested. Amara completes the 5-step organization registration (validation of website, industry and size works) and lands on her new organization's dashboard. Refresh keeps it. Pieter switching in afterwards sees Harbor Logistics (fixes §9-1, §9-2).

---

## 6. Data validation

| Check | Evidence | Result |
|---|---|---|
| JSON seed loading | Fresh state: 198 `vcs-demo:collections:v1:*` keys created on first launch (network shows each `src/data/seed/**.json` served by Vite). `validate:data` checks every manifest entry. | Pass |
| Repository operations | `validate:data`: CRUD, ids, documents, factory | Pass |
| Browser persistence | Changes made in the browser survived reloads in every workflow above (e.g. Amara's organization after refresh). M6 tested the v1 → v2 migration, a damaged store and a damaged collection. | Pass |
| Reset (all) | Toolbar → Reset demo data → All: saved state emptied, My Exams back to 5, persona kept, "Demo data reset" notice | Pass |
| Reset (one workspace) | M6 browser test (Public Marketplace) plus the scope dialog shown in M7 ("4 saved screen records") | Pass |
| Record relationships | `validate:workflows` "Consistency" checks. UI: order ↔ entitlement ↔ transaction, assignment ↔ entitlement ↔ attempt, case ↔ listing all linked by ID (§5). | Pass |
| Duplicate prevention | Marketplace re-purchase blocked (§5-1b). `validate:workflows` duplicate guard. Vendor-application reference not copied. | Pass |
| ID stability | Sequential demo IDs from `wf:seq` (`ORD-C-70000n`, `ENT-5000n`, `TXN-2612-8000n`) | Pass |

---

## 7. Security and scope

| Requirement | Evidence | Result |
|---|---|---|
| No backend, API or database | `grep` for `fetch(`, `XMLHttpRequest`, `axios`, `WebSocket`, `EventSource`, `sendBeacon` in `src` (excluding legacy): **none**. Runtime dependencies: `react`, `react-dom`. Browser resource hosts during the workflows: `localhost:5173` (81) and Google Fonts (`fonts.googleapis.com` 1, `fonts.gstatic.com` 4) only. | Pass |
| No real payment | Checkouts are labelled "Simulated checkout — no payment is processed", "Pay $44.00 (simulated)", "No money was charged", "Prototype — no real transaction has taken place". The provider step is a placeholder with prototype outcome buttons and no card fields. | Pass |
| No real authentication | Persona selector labelled "Prototype Persona – Simulated User". Sign-in pages are UI only. Access rules are enforced in the interface (stated in README). | Pass |
| No secrets or credentials | Secret-pattern scan (`sk_live`, `AKIA…`, private keys, passwords, long API keys): none. Gateway keys in Admin → Payment settings are masked placeholders (`pk_live_••••4f2a`). No `.env` files. | Pass |
| Publishing, verification, uploads | Labelled simulated ("Publishing is simulated", "No verification service was called", simulated document upload) | Pass |

---

## 8. Commands run (final state)

```
npm run typecheck          → 0 errors
npm run build              → ✓ built in 5.09s (chunk-size warning only)
npm run validate:data      → 32 passed, 0 failed
npm run validate:workflows → 12 passed, 0 failed
npm audit                  → 2 vulnerabilities (1 moderate, 1 critical), dev server only
```

---

## 9. Defects fixed in Milestone 7

| # | Defect (found in testing) | Fix | Retested |
|---|---|---|---|
| 1 | Corporate onboarding: after registering an organization (or using the "Pending verification" / "Dashboard – new organization" Jump-to steps), Amara was blocked with "can't open the Corporate Workspace". This was inherited from the approved prototype's access check. | `App.tsx`: Amara may open the corporate workspace while it holds her demo organization (`corp:orgMode` new / pending) | Registration → dashboard, refresh, Jump-to steps |
| 2 | After 1: another persona (Pieter) opening the corporate workspace saw Amara's registration form, because toolbar persona changes skip the milestone's `switchPersona` reset | `CorporateWorkspace.tsx`: restores Harbor Logistics when anyone other than Amara opens the workspace while it holds her registration, as `switchPersona` does | Pieter, Farah, fresh load as Pieter |
| 3 | Vendor question-bank read screens (dashboard, banks, list, details, analytics) opened by direct URL for roles without "View question bank" (e.g. Finance Manager) | `VendorWorkspace.tsx`: question routes wrapped in the existing `QGate need="view"` (approved `NoPermission` screen). Every seed role with any `qb.*` permission has `qb.view`. | 48-case role matrix |
| 4 | `/marketplace/vendors/<unknown>` and `/marketplace/checkout/<unknown>` crashed into the error screen | `PublicWorkspace.tsx` + `MarketNotFound` page in `market/pages.tsx` | Both URLs plus valid ones |
| 5 | Purchase confirmation always showed "ORD-SAMPLE-0001 · 18 Dec 2026, 14:32 UTC" instead of the order just created | `purchased` resolves to the demo order; `ConfirmationPanel` shows its ID and time (sample text kept when no order exists) | `ORD-C-700002` shown |
| 6 | Vendor "Publish listing" notice said "no purchases are possible", although published USD listings appear in the demo marketplace | `listings.tsx`: the notice states what happens for USD and for non-USD listings | GBP wording shown in UI. **USD wording not shown in UI** (no approved USD listing was left); same code path, type-checked. |
| 7 | (README) Known limitations did not state the finance-catalogue and examination-profile scope | README and this report updated | — |

---

## 10. Known limitations / incomplete (tested and observed)

1. **Platform transactions** are recorded only for products in the platform finance sample catalogue (`platform/finance/products6`). 7 of 15 paid marketplace products (`p-cma`, `p-aml`, `p-pdp`, `p-idp`, `p-hrp`, `p-amt`, `p-fsm`) create the order, entitlement and access but **no** platform transaction. Seen for `ORD-C-700003` and for the `p-aml` corporate line. *Incomplete:* needs finance sample records for those vendors and products.
2. **Milestone 13 exam room** runs for products with an exam profile: the 3 authored profiles plus Northwind products. Other vendors' products (e.g. `p-ohs`) show the approved Milestone 12 pre-exam hand-off ("This prototype stops at the hand-off").
3. Northwind products draw their questions from Northwind's approved question bank (cloud security), whatever the product's subject (e.g. Project Delivery).
4. **Simulated evaluation runs only while the "Exam submitted" page is open.** If the candidate leaves earlier, the attempt stays "pending" until they reopen that page. Corporate monitoring then shows "In progress" until it completes. Tested: leaving after about 5 s left `ASG-5218` in progress; reopening the page completed it and monitoring updated.
5. Some unknown IDs fall back to the first sample record (`/marketplace/products/<unknown>`, `/marketplace/categories/<unknown>`), as in the approved milestones.
6. The vendor application always uses the sample reference `VAP-SAMPLE-1042`, which is linked to the seeded admin application "Brightpath Learning". The details the applicant types appear on the applicant's status page and new membership, not in the Admin application.
7. The simulated persona is not part of the URL. Browser back to a page of another workspace after switching persona shows that persona's "can't open" screen.
8. Payout detail scenarios `PO-2612-01F/D/R` exist only while their Jump-to scenario is applied. Loaded directly, they show "Payout not found".
9. The Vendor workspace is one 1,045 kB chunk (268 kB gzip), downloaded on its first visit.
10. Access rules and permissions are enforced in the interface only (by design: no server).

## 11. Deferred

| Item | Reason |
|---|---|
| `npm audit` advisories (esbuild ≤ 0.24.2, vite ≤ 6.4.5) | Development-server issues; the fix requires Vite 8 (breaking). Upgrade in a separate change with a full regression run. |
| Split the Vendor workspace chunk by section | Performance work; no functional impact |
| 32 unused locals (mostly data-module constants) | Cleanup; no functional impact |
| Finance catalogue records for the 7 products in §10-1 | New sample data; needs product and vendor finance decisions |
| Run evaluation without the submitted page open (§10-4) | Changes the approved M13 evaluation sequence; needs a design decision |
| Real backend: authentication, payments, storage, API adapter | Out of scope by specification; the repository layer is prepared for an API adapter (`docs/DATA_ARCHITECTURE.md`) |

## 12. Not tested in M7

- Browsers other than the Chromium-based built-in pane (Firefox, Safari).
- Real touch devices. Mobile was checked by viewport emulation only.
- `npm run preview` (serving `dist/`). The build itself was verified.
- Every write action in every screen. The crawls deliberately excluded destructive actions; write paths were tested through the six workflows and the M6 tests.
- Screen-reader and keyboard-only walkthroughs (no accessibility audit was run in M7).
