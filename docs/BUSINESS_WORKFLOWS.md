# VCS — Business Workflows (Milestone 5)

This document describes how the six workspaces work together as one business. Everything is a **simulated frontend
operation**: no backend, no API, no database, no real payment, email or approval. All records live in the browser
(localStorage) and survive a refresh; **Toolbar → Reset demo data** returns everything to the sample state.

## 1. Architecture

```
               ┌──────────────── src/services/workflows ─────────────────┐
 Marketplace ─▶│ purchases.ts      order → entitlements → transactions   │─▶ Candidate (My Exams, Purchases)
 Candidate   ─▶│ transactions.ts   platform ledger (commission, fees)    │─▶ Admin finance · Academy finance
 Corporate   ─▶│ corporate.ts      corporate orders → transactions       │
               │ examProfiles.ts   every entitlement can start an exam   │─▶ Examination environment
               │ reviews.ts        applications + listings ⇄ Admin       │─▶ Admin verification / moderation
               │ ids.ts · events.ts · keepRepository.ts                  │
               └──────────────────────────────────────────────────────────┘
                        ▲ src/services/bridge.ts — sync steps run before a workspace opens
```

**One copy of each business entity.** Workspaces never keep their own copies:

| Entity | Single source | Read/written by |
|---|---|---|
| Candidate orders, entitlements | DemoStore `cand:<cid>:orders`, `cand:<cid>:ents` (via `keepRepository`) | Marketplace checkout, Candidate checkout, Candidate workspace, Corporate sync |
| Platform transactions | repository collection `platform/finance/txns` + the shared in-memory `TXNS` | Purchases, corporate checkout, Admin finance, Academy finance |
| Marketplace / finance catalogue | `PRODUCTS`, `PRODUCTS6` (shared module arrays) | Academy publish sync, marketplace, finance |
| Academy products, exams, questions | DemoStore `ven:*` | Academy workspace, listing review sync, exam profiles |
| Applications, orgs, moderation cases, commission rules | DemoStore `adm:*` | Admin workspace, review sync, transactions (rules) |
| Corporate assignments, units, orders | DemoStore `corp:*` | Corporate workspace, Farah's candidate sync |

`keepRepository(key, seed)` returns **one cached repository instance per key** over the same DemoStore value that the
workspace's `useKeep` hook reads, so the workflow services and the screens share the records.

**Stable record IDs** (`ids.ts`). Counters are saved in DemoStore `wf:seq`, so ids never repeat after a refresh and
never collide with sample ids:

| Record | Format | Example |
|---|---|---|
| Candidate order | `ORD-C-7nnnnn` | `ORD-C-700001` |
| Entitlement | `ENT-5nnnn` | `ENT-50001` |
| Invoice | `INV-C-2026-9nnnn` | `INV-C-2026-90001` |
| Payment reference (simulated) | `PAY-SIM-5nnn` | `PAY-SIM-5001` |
| Transaction / finance order | `TXN-2612-8nnnn` / `ORD-2612-8nnnn` | `TXN-2612-80001` |
| Moderation case for a listing | `MOD-L-<productId>-v<version>` | `MOD-L-PRD-1009-v1` |

**Transaction history.** Every workflow step is appended to `wf:events` (`workflowEvents()`, newest first, last 500),
in addition to each workspace's own activity logs.

**Notifications.** Sync steps return notices that the app shows as toasts when the receiving workspace opens
(e.g. "New Academy application", "Listing approved", "Already in My Exams").

## 2. Workflows

### Workflow 1 — Marketplace purchase
Public Marketplace → product → **Add to cart** → simulated checkout → confirmation →
`recordCandidatePurchase` → `purchaseForCandidate(cid, lines, {origin: 'marketplace'})`:
1. lines the candidate already has **active** access to are skipped (see §3);
2. order created (`ORD-C-…`, invoice, simulated payment reference; free products: status *Free*, no transaction);
3. one entitlement per product (`ENT-…`, access days, attempts and exam version from the product);
4. one platform transaction per paid line (customer type *Candidate*, method *Card*, commission from the current
   Admin commission rules) → visible in **Admin → Finance → Transactions** and the Academy's **Finance**;
5. exam profile attached → **Candidate → My Exams → Start** works → submit → result → performance (approved M13 flow).

The Candidate workspace's own checkout (**Explore exams → product → Buy**) uses the same function
(`origin: 'candidate'`), so both checkouts produce identical records.

### Workflow 2 — Academy product publishing
Academy → **Products → New product** (details, certification, pricing, linked exam) → **Submit for review** →
review (Workflow 6) → **Approved** → **Publish** → `syncAcademyListings` adds it to the public marketplace (`p-<productId>`)
and to the finance catalogue → candidates can buy it; the sale is credited to the Academy.
Rules kept: USD-priced listings only (no invented currency conversion); unpublishing/archiving removes it from the
marketplace while buyers keep their entitlements.

### Workflow 3 — Question and examination lifecycle
Unchanged approved Academy rules (M8–M9): **Questions → Create → Submit for review → Approve** (reviewer ≠ author) →
**Examinations → add approved questions → Publish** → link the exam to a product → publish the product (Workflow 2).
Integration: for Northwind products, the exam a candidate takes is built from Northwind's **approved** questions,
newest first (`examProfiles.ts`), so a question approved during the demo appears in the candidate's exam.

### Workflow 4 — Corporate employee management
Corporate Owner → organization profile → departments → **Employees → Add** → roles → **Marketplace → cart → Place order**
→ entitlement units → **Assignments → Assign** → Farah (employee) sees the exam in **Candidate → My Exams** →
completes it → **Corporate → Monitoring** updates. New in M5: each corporate order line is also a platform transaction
(customer type *Corporate*; card orders *Successful*, invoice orders *Pending* until paid), and the order keeps the
transaction id as its payment reference.

### Workflow 5 — Examination monitoring
Start exam → attempt created on the entitlement → answers submitted → automatic evaluation → result →
**Candidate → Results / Performance** updated → (organization-assigned exams) `syncCorporateFromAttempts` updates the
assignment and unit status before the Corporate workspace opens, and logs an `assignment-result` event.

### Workflow 6 — Platform administration
- **Academy application:** public **Register your Academy** → submit (reference `VAP-SAMPLE-1042`; the admin sample data already
  contains this application, so the two are the same record, linked by reference, and no copy is made) →
  for any other reference `syncApplicationsToAdmin` creates the applicant
  organization (*Pending*, verification *In review*) and the application (*Pending review*) → **Admin → Academies** →
  review → **Approve** → `syncApplicantFromAdmin` activates the applicant's Academy membership (*Active / Owner*) and
  notifies them. *Rejected* / *More information required* are shown to the applicant as notices.
- **Product review:** a listing **Submitted** in the Academy workspace becomes a *Product Listing* case in
  **Admin → Moderation** → moderator approves / requests changes / rejects → the Academy's listing status, reviewer,
  feedback and timeline update when the Academy workspace opens. The Academy-side "Simulate the VCS review outcome"
  prototype control is kept; using it closes the matching admin case.
- **Monitor transactions:** Admin finance lists every purchase made in the demo next to the sample ledger.
- **Manage users and organizations:** unchanged (M14–M15); new applicant organizations appear in **Organizations**.

## 3. Integrity rules

| Rule | How it is enforced |
|---|---|
| No duplicate entitlement / purchase | `activeEntitlement()` — a product with a non-expired entitlement that still has attempts (purchased **or** organization-assigned) is not sold again. Enforced in the purchase service (both checkouts), and earlier in the marketplace **Add to cart** (`owned` embed hook). Expired or used-up access can be bought again. |
| No double submission | purchases are serialised in a promise queue; two confirmations of the same cart produce one order. |
| Idempotent sync | applications, orgs, moderation cases and published listings are keyed by stable ids and created once; notices are emitted once (`wf:notified:*`). |
| Referential consistency | entitlements → marketplace product + order; transactions → finance product + Academy + commission rule; cases → Academy; applications → org. |
| Roles and access | unchanged: workspace access by persona; Academies see only their organization's finance; Platform Admin is not reachable by other roles; Start Exam requires an entitlement. |
| Finance coverage | transactions are recorded for products in the finance sample catalogue (Academies with a finance profile, plus products published in the demo). Products of other sample Academies (e.g. Harbor, Lumen) still create orders and entitlements but no platform transaction — the sample data has no commission/settlement profile for them, and none is invented. |
| Simulation honesty | wording stays "simulated"; no payment, refund, payout, email or DNS is claimed. |

## 4. Workflow validation report

Static validation done in this milestone (by Claude, without running the app):

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` (strict) | **0 errors** |
| New code uses no `any` | yes |
| Backend / API / database dependencies added | none |
| MagicPath sources, `src/data/legacy`, git history | untouched |

Automated workflow suite — **`npm run validate:workflows`** (`src/data/validation/validateWorkflows.ts`, runs in Node
with in-memory storage; browser data is not touched). Run in Milestone 6: **12 passed, 0 failed** (the Academy-application check was corrected there: the sample application
already exists in the admin data, so the check now expects one linked record, and a second check covers a new reference).

| Area | Check |
|---|---|
| W1 Purchase | checkout creates order, entitlement, transaction (saved in the collection) and exam profile; earnings reconcile |
| W1 Purchase | buying the same product again is refused; no records added |
| W1 Purchase | two concurrent confirmations create one order |
| W1 Purchase | id counters advance |
| W2 Publishing | a published Academy listing reaches the marketplace and finance catalogue and can be bought; the sale is credited to the Academy |
| W4 Corporate | a corporate order becomes a *Corporate* platform transaction |
| W6 Admin | Academy application: submitted → one admin application (linked by reference) → approved → membership active |
| W6 Admin | a new application reference is added to the admin queue with its organization |
| W6 Admin | product listing: submitted → moderation case → approved → Academy listing *Approved* |
| Consistency | every transaction product is in the finance catalogue; every entitlement points to a product; workflow history has every event kind |

Manual walk-through (browser, after `npm run dev`):
1. **W1** — Marketplace as Amara: add *Cloud Security Associate – 3 Practice Exams Bundle* → checkout → confirm → toast *Added to My Exams*. Add it again
   → *Already in My Exams*. Candidate → My Exams → Start → submit → Results. Admin → Finance → Transactions: the newest
   row is the sale (`TXN-2612-8…`). Refresh: everything is still there.
2. **W2/W6** — Academy (Northwind) → Products → submit a draft listing → Admin → Moderation: *New product listing* case →
   Approve → Academy → toast *Listing approved* → Publish → Marketplace lists it → buy it as Amara → Academy Finance shows the sale.
3. **W6** — Public → Register your Academy → submit → Admin → Academies: the application → Approve → Public account: membership active.
4. **W4/W5** — Journey 3 (Corporate): place an order → Admin finance shows a *Corporate* transaction; assign Farah →
   Farah takes the exam → Corporate Monitoring shows the result.
5. **Reset demo data** → sample state restored; new ids start again from `…0001`.

### Milestone 7: browser run of all six workflows

All six workflows were executed in the UI on clean sample data in M7. Records, screens and results are in
`docs/FINAL_QA_REPORT.md` §5. Findings that change this document:

- **W1:** a platform transaction is written only for products in `platform/finance/products6`. `p-cma`, `p-aml`,
  `p-pdp`, `p-idp`, `p-hrp`, `p-amt` and `p-fsm` create order, entitlement and access without one (e.g. `ORD-C-700003`).
  The confirmation page now shows the order just created (`ORD-C-70000n`), not the sample reference.
- **W5:** the exam room runs for products with an exam profile (Northwind products plus `p-cma`, `p-idp`, `p-aml`).
  Others show the M12 hand-off. Evaluation finishes only while the submitted page is open; corporate monitoring
  updates once it finishes.
- **W6:** approving an Academy application requires a reviewer, *Mark as under review*, and the full 7-item checklist.
  Approve stays disabled until then (verified). The applicant then sees Approved and an active Owner membership.
- **W2:** non-USD listings are published but stay out of the marketplace; the publish notice now says so.

## 5. Files

- `src/services/workflows/` — `keepRepository.ts`, `ids.ts`, `events.ts`, `transactions.ts`, `purchases.ts`,
  `examProfiles.ts`, `corporate.ts`, `reviews.ts`, `index.ts`
- `src/services/bridge.ts` — sync steps (purchases delegated to the workflow service; `syncReviews`; catalogue sync)
- `src/app/App.tsx` — runs `syncReviews` before a workspace opens and shows its notices; async purchase toasts; `owned` hook
- `src/features/marketplace/PublicWorkspace.tsx` — Add-to-cart duplicate guard
- `src/features/candidate/portal/home.tsx` — candidate checkout uses `purchaseForCandidate`
- `src/features/corporate/portal/commerce.tsx` — corporate orders record platform transactions
- `src/data/repositories/baseRepository.ts` — `place()` hook (newest-first collections)
- `src/data/validation/validateWorkflows.ts`, `scripts/validate-workflows.mjs`, `npm run validate:workflows`
- `src/data/domain/*.ts` — formatting only: top-level statements the M3 conversion had joined on one line are split (no code change)
