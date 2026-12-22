# VCS — Workspace Functionality Report (Milestone 7)

Per-module record of what was exercised in the M7 browser QA (dev server, Chromium-based built-in pane, 2026-12-21).
"Screens reached" counts distinct screens opened through navigation clicks and the reviewer **Jump to** list.
"Direct loads" are fresh document loads of those URLs (equivalent to typing the URL or refreshing).
The cross-workspace results are in `FINAL_QA_REPORT.md` §5.

| # | Module | Folder | Personas used | Screens reached | Direct loads | Runtime errors |
|---|---|---|---|---|---|---|
| 1 | Public Marketplace | `src/features/marketplace` | Visitor, Amara | 55 crawled (home, industries, categories, search, vendors, products, cart, checkout states) | 2 + crawl | 0 |
| 2 | Authentication & onboarding | `src/features/authentication` | Visitor, Amara | 21 (sign-in / up, registrations, two-step, workspaces, preferences, invitation, account states, vendor application, status) | 21 | 0 |
| 3 | Platform Admin | `src/features/admin` | Farida | 60 (dashboard, users, organizations, vendor verification, taxonomy, moderation, finance, commission, payouts, reports, settings) | 60 | 0 |
| 4 | Vendor Workspace | `src/features/vendor` | Oliver, Lucía, Daniel, Elena, Sophie, Tomasz, Amara (exam manager) | 62 (organization, team, roles, question bank, review, exams, products, listings, pricing, storefront, white-label, domains, finance, analytics, reports) | 43 | 0 |
| 5 | Candidate Workspace | `src/features/candidate` | Amara, Farah | 51 + 47 crawled (dashboard, explore, my exams, learning, results, performance, purchases, invoices, subscription, account, support) | 50 | 0 |
| 6 | Examination environment | `src/features/examination` | Amara, Farah | instructions, readiness, exam room, navigator, flag, submit summary, confirmation, evaluation stages, result | via workflows | 0 |
| 7 | Corporate Workspace | `src/features/corporate` | Pieter, Farah, Ravi, Sanne, Willem, Amara (registration) | 74 × 2 personas (dashboard, employees, departments, marketplace, cart, orders, invoices, assignments wizard, monitoring, reports, settings, onboarding) | 57 | 0 |

## Checks per module

| Check | Method | Result |
|---|---|---|
| Missing screens | Every Jump-to entry of every module selected | All rendered. Corporate onboarding steps 4 and 6 were blocked for Amara; fixed. |
| Broken imports | `npm run typecheck`, `npm run build` | None |
| Blank pages | Pages with less than 80 characters of `main` content flagged automatically on 233 direct loads | None (3 handled "Payout not found" scenario pages) |
| Runtime exceptions | `error` / `unhandledrejection` capture and console on every crawl, sweep and load | 0 |
| Broken navigation | Sidebar, tabs, breadcrumbs and row links clicked; back and forward | None found |
| Missing icons | 93 typed icon names; 126 seed icon references checked | 0 unknown |
| Inconsistent layout / mobile | 233 URLs at 375 × 812 (M6: 43 screens × 9 widths) | No horizontal overflow |
| Role-based access | Vendor 6 roles × 8 sections by URL; corporate roles on Employees; cross-workspace blocks | Match the seed permissions after the `qb.view` fix |

## Module notes

- **Marketplace:** unknown vendor and checkout-status URLs now show not-found pages. Unknown product or category IDs
  show the first sample record (approved behaviour). Only USD listings appear.
- **Authentication:** the vendor-application wizard validates each step (description ≥ 30 characters, at least one
  industry or category, registration document). The upload is simulated.
- **Admin:** vendor-application approval requires a reviewer, "under review" and a complete checklist. Moderation
  approval feeds the vendor listing.
- **Vendor:** question create → review → approve → used in exams; exam publish; listing publish (USD to the
  marketplace).
- **Candidate / Examination:** purchases add entitlements; the exam room needs an entitlement and shows no answer key;
  the readiness disclaimer is present. The M13 room is limited to profiled and Northwind products.
- **Corporate:** order → units → assignment → employee entitlement → attempt → monitoring. Amara's own-organization
  registration works; other personas return to Harbor Logistics.
