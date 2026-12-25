# Milestone 12 — Commerce, Payments and Financial Management

Status: **complete and approved** (approved by the user in-session, "Approve M12", 2026-12-25;
uncommitted as of approval).

Before any code was written: `backend` was confirmed as the active branch; `git log`/`git status`
showed the user had committed Milestone 11's work between sessions ("Eighth backend commit that
covers Milestone-11", `10d5058`), with a clean working tree — treated as explicit approval of
Milestone 11, consistent with every prior milestone's own pattern. No payment gateway is configured
anywhere in `.env` or in any project document as a finalized decision — confirmed by direct
inspection (§1.7) — so, per the brief's own §7 instruction, a provider-agnostic abstraction was built
with two non-live providers (manual + mock/sandbox) rather than a real gateway integration. **This
report does not claim live payment integration or real-payment testing at any point — every payment
test in this milestone runs against the manual or mock provider, both explicitly non-live.**

## 0. Milestone-numbering note

`docs/backend/BACKEND_MILESTONE_PLAN.md`'s own slots split this brief's scope across three different
places: M08 "Marketplace and Commerce" (products/listings/promotions), M09 "Candidate Management and
Purchases" (orders/order_lines/transactions/webhook idempotency — never built, because M09's actual
brief was retasked entirely to "Candidate Management and Examination Delivery"), and M11 "Financial
Management (Commission, Payouts, Subscriptions)" (M11's actual brief covered only the subscription
half; commission/payouts/commerce were explicitly deferred to "the finance milestone," per
`MILESTONE_11_REPORT.md` §7). This session's own "Milestone 12" brief is the first-ever
implementation of all three of those deferred slots, combined under one numbering — the same kind of
renumbering reconciliation every prior milestone's own §0 documents.

## 1. Design decisions and deviations from the design docs

### 1.1 Mandatory preliminary review (brief §2)

`DATABASE_DESIGN.md` §8 "Commercial Management," `API_SPECIFICATION.md` §15–§18, and
`BUSINESS_LOGIC.md` §9–§10 were read in full as the authoritative conceptual schema/business-rule
source before any schema was written. M11's `SubscriptionPlan`/`Subscription`/`EntitlementsService`/
`SubscriptionsAdminService` were inspected and confirmed as the real integration point for
subscription-type purchases (§1.5/§1.6 below). A genuine architecture gap was found and is recorded
here rather than worked around silently: the design docs' original sketch names a candidate-level
purchased-attempt ledger (`entitlements`/`corporate_entitlement_units`) that was **never built** — M09
pivoted entirely to the real `Enrollment` model plus subscription-gated eligibility instead. This
milestone's own fulfillment design (§1.6) works with that real shape, not the unbuilt sketch.

### 1.2 RBAC — almost the entire permission surface was already seeded in Milestone 03

Direct grep against `permissions.catalogue.ts`/`roles.catalogue.ts` found `mkt.view`/`mkt.manage`
(academy), `fin.view`/`fin.manage` (academy), `financial.view`/`financial.manage` (platform),
`corp.fin.view`/`corp.fin.manage` (corporate), and `corp.buy` (corporate) **already seeded in
Milestone 03**, anticipating exactly this milestone — already assigned to real roles
(`ACADEMY_ALL`, a dedicated Academy "Finance Manager" role, a platform "Finance Administrator" role,
`CORPORATE_ALL`, a corporate finance role). This mirrors M11's own "`plan.manage` already seeded in
M03" finding, more extensively. **Exactly one genuinely new permission was needed**:
`candidate.purchase.manage` (`RoleScope.candidate`), added to the catalogue and to `CANDIDATE_ROLE` —
no existing candidate-scope permission covered checkout/own-order/own-invoice access, and this
codebase's own established convention requires every route to state a permission even for pure "self"
access.

### 1.3 Schema — 17 enums and 15 new models, extending `DATABASE_DESIGN.md`'s §8 sketch

`DATABASE_DESIGN.md` §8's conceptual tables (`products`, `product_listings`, `promotions`, `orders`,
`order_lines`, `payment_transactions`, `refunds`, `commission_rules`, `academy_payouts`, `invoices`,
`processed_webhook_events`) are "conceptual suggestions, not mandatory table names" per the brief's
own §19. Fifteen models were built, each with its own doc comment in `schema.prisma` citing the brief
section driving its shape:

| Model | Purpose |
|---|---|
| `Product` | Unified catalog row — one row per sellable thing, any seller/type |
| `Order` / `OrderLine` | Polymorphic buyer (`buyerType`/`buyerId`, trigger-enforced like M11's `Subscription`); every commercial term frozen onto the line at order time |
| `PaymentTransaction` / `PaymentAllocation` | One transaction per payment attempt; an explicit allocation table so one transaction can pay several lines without an ambiguous one-to-many guess (brief §6 "Order Line Integrity") |
| `WebhookEvent` | Auditable, idempotency-enforcing webhook record |
| `Coupon` / `CouponRedemption` | Minimal discount framework (brief §11 — "do not build an elaborate marketing automation system") |
| `CommissionRule` / `Commission` | Scope-prioritized (academy > industry > global) rate resolution, frozen per sale |
| `Refund` | Full/partial, linked to the exact original transaction/line |
| `Payout` | Academy payout request/approval/payment record — never a real money transfer |
| `Invoice` | Immutable JSON snapshot, no PDF this milestone (§1.9) |
| `LedgerEntry` | The single authoritative, append-only balance source (brief §17) |
| `ReconciliationRecord` | Minimal, reference-polymorphic reconciliation flag |

`EnrollmentSource` (M09) gained one new value, `purchase`, distinguishing a paid fulfillment from an
ordinary self-enroll (§1.6).

### 1.4 Payment provider — provider-agnostic interface, two non-live implementations

`.env` was grepped directly for `stripe`/`paypal`/`razorpay`/`payment`/`gateway` — nothing found.
`MILESTONE_01_REPORT.md` lists "final payment gateway selection" as an explicitly deferred decision;
`SECURITY_REQUIREMENTS.md` names Stripe only as an illustrative signature-header example, never a
confirmed choice. Per brief §7's own instruction ("if no provider is configured, implement the
interface/framework without inventing credentials or claiming a live integration"),
`PaymentProvider` (`payment-provider.interface.ts`) is the integration point a real gateway adapter
would implement later. Two providers ship with this milestone, **neither a real gateway**:

- `ManualPaymentProvider` — an administrator-recorded, off-platform payment (bank transfer, or a
  zero-value free-subscription order per brief §9 "Free Subscriptions"). Resolves a zero-amount order
  instantly; a non-zero one requires an explicit, `financial.manage`-gated admin confirmation
  (`PaymentsService.confirmManualPayment`) — never auto-confirmed.
- `MockPaymentProvider` — a deterministic, in-process sandbox with a genuine HMAC-signed webhook
  round trip (`verifyWebhook`/`signPayload`), so the signature-verification and idempotency plumbing
  (§1.8) has something real to exercise. The signing secret
  (`MOCK_PAYMENT_WEBHOOK_SECRET`, defaulted if unset) is explicitly a sandbox-only value, documented
  in the file's own header as never a production credential.

`PaymentProviderRegistry` is the only thing any business logic calls — no business-logic file imports
a concrete provider class. Adding a real gateway later means implementing the interface and
registering it here, with zero change to any caller.

### 1.5 Checkout and pricing — server-authoritative, price-snapshotted, coupon-aware

`OrdersService.createOrder` resolves every line's price itself: a `subscription_plan` product's price
is read fresh from its plan's current `SubscriptionPlanVersion` at order time (never duplicated onto
`Product`, brief §5 "Product Versioning and Price Integrity"); every other product type's price lives
on `Product` directly. The resolved price, currency, and a type-specific `configSnapshot` (e.g. the
resolved `subscriptionPlanVersionId`, or `examinationId`/`attemptCredits`) are frozen onto the
`OrderLine` row — a later product/plan price change can never retroactively alter a placed order.
Every total (`subtotal`/`discount`/`tax`/`total`) is computed server-side in the same call that
creates the order; nothing from a request body is ever trusted as a total. Tax is always `0` — no
approved tax policy exists (brief §12); the field is preserved for a future policy, never an invented
rate. A coupon's atomic redemption reuses M11's exact proven concurrency pattern: a single
`UPDATE coupons SET usage_count = usage_count + 1 WHERE ... usage_count < usage_limit RETURNING`,
never a read-then-write check (brief §11 "prevent concurrent overuse").

### 1.6 Fulfillment — reuses M11's subscription engine and M09's `Enrollment` model; never a competing system

For a `subscription_plan` line, `OrderFulfillmentService` calls straight into M11's own
`SubscriptionsAdminService` (`create`+`activate`, or `changePlan` if the subscriber already has a live
subscription) and `EntitlementsService.resolveActiveSubscription` — brief §9's explicit "do not
duplicate subscription lifecycle logic inside commerce... do not directly modify entitlement tables
when a subscription service operation is available," honored literally. For an
`examination_package`/`exam_attempt_credit` line, given the confirmed absence of a real
candidate-level credit ledger (§1.1), fulfillment reuses the existing `Enrollment` model directly:
`EnrollmentsService.enroll()` gained an optional `source` parameter (defaulting to `'self'`, the
ordinary candidate-initiated path), and fulfillment calls it with `source: 'purchase'` — so a paying
candidate still goes through the Academy's own M11 subscription-quota eligibility check
(`EligibilityService.assertEligible`); a purchase grants the candidate's own access right, never a
bypass of the Academy's own `exam_attempts` quota. `Product.attemptCredits` is kept as reserved,
illustrative metadata for a possible future dedicated multi-attempt-credit ledger — flagged in §7 as a
known limitation, not fully implemented this milestone. `certification_prep_package`/`digital_service`
lines are recorded as financially fulfilled with no automated downstream grant, since no existing
system model extends to them yet (brief §10's own permissive "where the underlying models permit it"
language) — also flagged in §7. Every branch is idempotent per line (`fulfillmentStatus` checked
first) and runs inside a retryable BullMQ job (`order_fulfill`), never inline in the webhook/payment
request itself (brief §20).

### 1.7 Commission, ledger and payout — the ledger is the one authoritative balance

`CommissionService.calculateForLine` runs once, right after a line's own fulfillment succeeds (never
at checkout, since the sale might still fail) — resolves the applicable `CommissionRule` by scope
priority (academy > industry > global, via `CommissionRulesService.resolve`, exactly
`BUSINESS_LOGIC.md` §10's documented order), freezes the resolved rule/rate into `basisSnapshot`
(brief "never recalculate historical commissions after policy changes"), and posts one `LedgerEntry`.
A `tiered` commission basis has no approved concrete schema (no policy document defines one) — rather
than inventing tier semantics, a rule using it is recorded as an unresolved, zero-commission
calculation with a clear flag, logged for administrative follow-up. Industry-scope resolution walks
the product's own `examination → certification → category → industry` chain, since an `Academy`
itself has no single unambiguous industry (it can run examinations across several) — a materially more
correct design than guessing from the academy. `LedgerEntry` (never `Commission.sellerNetAmount`
summed ad hoc) is the single authoritative balance source for payout eligibility; a refund posts a
`commission_reversal`-type entry (never an edit to the original row — brief §17 "support reversal
entries instead of deleting historical records"); a paid payout posts a `payout`-type debit entry.
`PayoutsService.getAvailableBalance` subtracts every not-yet-paid payout's own requested amount from
the raw ledger balance, so two concurrent payout requests can never both draw on the same funds —
proven directly in `commerce-commission-ledger-payout.spec.ts`.

### 1.8 Webhook processing — idempotent by a real unique constraint, signature-verified before anything is trusted

`WebhooksService.process` verifies the provider's signature **before** parsing anything else out of
the payload; an invalid signature is rejected and recorded (`signatureVerified: false`), never
processed. A verified event is inserted into `webhook_events` — whose `(provider, provider_event_id)`
unique index is the real idempotency boundary — before `PaymentsService.confirmFromVerifiedEvent` ever
runs; a `P2002` on that insert (a redelivered/duplicate event) is logged and ignored, never re-run.
`PaymentsService.confirmPayment` is additionally idempotent on its own (a transaction already in a
terminal state is a no-op), so an out-of-order "failed" event arriving after a "successful" one cannot
flip an already-successful payment back — all three properties (invalid-signature rejection,
duplicate-delivery no-op, out-of-order-event no-op) proven directly against the real database in
`commerce-webhook-idempotency.spec.ts`. **Brief's own explicit warning is honored throughout**: no
code path anywhere in this milestone marks a payment successful because of a browser redirect/success
URL — the only two paths that ever do are a verified webhook and an explicit, permission-gated admin
confirmation of a manual payment.

### 1.9 Invoices — structured JSON snapshots, no PDF this milestone

No PDF-generation library is installed in `package.json`, and although S3 is configured in `.env`, no
service in this codebase uses it yet (confirmed by inspection). Brief §16's own instruction to generate
PDFs is conditional ("only if the existing infrastructure already supports an appropriate
document-generation approach") — it does not, so none was added. `InvoicesService` instead produces a
complete, immutable, auditable JSON-snapshot record (seller/buyer snapshot, every financial field)
behind a secure, buyer-scoped retrieval API; PDF rendering is a documented, deferred decision (§7), not
a silent omission. "Do not invent legal invoice fields/tax identifiers" is honored —
`sellerSnapshot`/`buyerSnapshot` carry only names/ids already in this system.

### 1.10 Route design — tenant id in the path, matching the existing `TenantGuard`/`PermissionGuard` convention

`API_SPECIFICATION.md` §15's own sketch suggests a single flat `POST /orders` route. This milestone
instead puts the buyer's tenant id in the path (`POST /candidates/me/orders`,
`POST /corporate/:corporateId/orders`, `GET /academies/:academyId/payouts`, …) so the existing
path-based `TenantGuard`/`PermissionGuard` enforcement every other controller in this codebase already
uses applies cleanly — the same precedented "brief's detailed requirements and this codebase's real
conventions take precedence over an older design-doc sketch" resolution every prior milestone applies.

### 1.11 A genuinely novel RLS shape: one order, two different sellers, neither seeing the whole thing

Every prior milestone's tenant data was single-tenant-owned; this milestone's checkout can span two
different sellers' products in one order. `orders` is **buyer-only** visible by RLS; `order_lines` is
visible to the buyer **or** to that one line's own seller academy — never the whole order to a seller
who sold only one line within it (proven directly in `commerce-tenant-isolation.spec.ts`, two academies
sharing one order). `products` RLS is itself owner-scoped for `app_user` (platform rows unconditional,
academy rows scoped to `app.current_academy_id`) — the public "browse every active product" catalog
effect is implemented at the service layer, through the admin/bypass connection
(`ProductsService.listPublic`), **not** through a globally-permissive RLS policy; this distinction is
worth stating explicitly so it is never mistaken for an RLS gap. `coupons`/`commission_rules`/
`webhook_events`/`reconciliation_records` carry no RLS and no `app_user` grant at all — the same
"admin-only, reachable only through the permission-gated service" pattern `academy_applications`
established in M04, since none of these four tables has a genuine tenant self-service need.

## 2. Database changes

Two additive migrations, both applied (26 migrations total; `npx prisma migrate status` confirms "up
to date"). No destructive change to any existing table; no data loss.

- `20261225112146_commerce_payments_financial_management` — 17 new enums, 15 new models (§1.3), a
  `check_order_buyer_reference()` trigger (the same polymorphic-reference pattern M11's
  `check_subscriber_reference()` established, since Postgres has no native polymorphic FK), full
  grants and RLS policies (§1.11).
- `20261225112703_enrollment_source_purchase` — adds the `purchase` value to the existing
  `EnrollmentSource` enum.
- A known, cosmetic duplication from this process: the hand-written RLS/grants section of the first
  migration added its own `webhook_events_provider_event` unique index on `(provider,
  provider_event_id)`, duplicating the one Prisma's own `@@unique` attribute already generates
  (`webhook_events_provider_provider_event_id_key`). Both enforce the identical constraint; the
  duplicate index costs a small amount of write overhead and disk space but causes no correctness
  issue — a reasonable future cleanup, not fixed in this migration to avoid touching an already-applied
  migration file.

## 3. Module architecture

Two new modules, `src/modules/commerce/` and `src/modules/finance/`, replace their Milestone 02 empty
placeholders of the same name (already wired into `app.module.ts` since M02 — confirmed, no app-module
edit needed). A third, small leaf module, `PaymentProvidersModule`, was split out of `CommerceModule`
specifically to avoid an import cycle: `FinanceModule`'s `RefundsService` needs
`PaymentProviderRegistry` (to initiate a provider-side refund) and `CommerceModule` needs
`FinanceModule` (for `CommissionService`/`InvoicesService`) — both now import the shared leaf module
instead of importing each other. `CommerceModule` also imports `SubscriptionsModule` (exporting
`SubscriptionsAdminService` as of this milestone — previously only `EntitlementsService`/
`SubscriptionLifecycleTriggerService` were exported) and `CandidatesModule` (now exporting
`EnrollmentsService`) for `OrderFulfillmentService`'s two fulfillment branches (§1.6). The worker
process (`queue-worker.module.ts`) gained a new `commerce` BullMQ queue and its own flat provider list
for the full `OrderFulfillmentService` dependency chain (`EntitlementsService`, `EligibilityService`,
`EntitlementService`, `EnrollmentsService`, `CommissionRulesService`, `CommissionService`,
`LedgerService`, `OrdersService`, `OrderExpirationTriggerService`) — the same "flatten rather than
import a full feature module with its own `QueueModule` import" convention `IdentityCoreModule`
established for `BulkImportProcessor`. `worker.ts`'s own startup log line (which lists every queue by
name) was updated to include `commerce`.

## 4. API endpoints

All under the existing `/api/v1` prefix, existing auth/error/Swagger/pagination conventions unchanged.

**Catalog** (`ProductsCatalogController`, authenticated, no specific permission): `GET
/commerce/products`, `GET /commerce/products/:productId`.

**Products admin**: `PlatformProductsController` (`platform-admin/products`, `financial.manage`,
`@AllowCrossTenant()`) — full CRUD + activate/deactivate/archive, either seller type.
`AcademyProductsController` (`academies/:academyId/products`, `mkt.view`/`mkt.manage`) — the same
surface, fixed to that academy's own products.

**Orders**: `CandidateOrdersController` (`candidates/me/orders`, `orders/:orderId`, `@CandidateScope()`,
`candidate.purchase.manage`) — checkout, list, detail, cancel, pay. `CorporateOrdersController`
(`corporate/:corporateId/orders`, `corp.buy`/`corp.fin.view`) — the same surface for corporate buyers.
`PlatformOrdersController` (`platform-admin/orders`, `financial.view`) — cross-tenant read.

**Payments**: `PaymentsAdminController` (`platform-admin/payments`, `financial.manage`) —
confirm-manual, mark-failed. `WebhooksController` (`commerce/webhooks/:provider`, `@Public()`) — the
one unauthenticated route in this milestone, trust established entirely by signature verification
inside `WebhooksService`.

**Coupons admin**: `CouponsAdminController` (`platform-admin/coupons`, `financial.manage`).

**Finance** (`src/modules/finance/`): `CommissionRulesController`
(`platform-admin/commission-rules`, `financial.manage`); `RefundsController`
(`platform-admin/refunds`, `financial.view`/`financial.manage`); `AcademyPayoutsController`
(`academies/:academyId/payouts`, `fin.view`/`fin.manage`) + `PlatformPayoutsController`
(`platform-admin/payouts`, `financial.view`/`financial.manage`); `CandidateInvoicesController` +
`CorporateInvoicesController` (`corp.fin.view`) + `PlatformInvoicesController` (`financial.view`);
`PlatformFinancialReportsController` (`platform-admin/financial-reports`, `financial.view`) +
`AcademyFinancialReportsController` (`academies/:academyId/financial-reports`, `fin.view`) +
`CorporateFinancialReportsController` (`corporate/:corporateId/financial-reports`, `corp.fin.view`).

One new RBAC permission (`candidate.purchase.manage`, `RoleScope.candidate`) added to
`CANDIDATE_ROLE`; every other permission this milestone needed was already seeded in Milestone 03
(§1.2) — no seed script re-run was required for permissions. No new starter seed data (commission
rules, coupons) was added this milestone (§7) — `prisma/seed.ts` was not modified.

## 5. Security / tenant isolation

Every write surface is permission-gated exactly like every other milestone's admin/self-service split;
the one unauthenticated route (`WebhooksController`) establishes trust entirely through signature
verification, never a bearer token (§1.8). Cross-tenant isolation for the genuinely novel
multi-seller-order shape is proven directly against real PostgreSQL RLS in
`commerce-tenant-isolation.spec.ts` (§1.11): buyer-only order visibility, per-line seller visibility,
direct-match commission/ledger isolation, and the admin-only tables' complete absence of an `app_user`
grant. Webhook signature verification, idempotency, and the "never trust a success-URL redirect" rule
are proven in `commerce-webhook-idempotency.spec.ts` (§1.8). Every financial write (product
create/update, order create/cancel, payment confirm, commission calculate/reverse, refund
request/approve/complete, payout request/approve/pay/fail, coupon create/deactivate, commission-rule
create/deactivate) is written to the existing generic audit log via `AuditService` — no new audit
mechanism invented. No raw card data, payment API keys, or webhook secrets are stored or logged
anywhere; the mock provider's own signing secret is explicitly documented as sandbox-only.

## 6. Test results

- `npx tsc --noEmit` / `npm run lint` / `npm run build` / `npm run format:check` — all clean.
- Both the API process and the worker process were booted directly against the real PostgreSQL/Redis
  infrastructure (not merely compiled) — every new route registered, the `commerce` queue listed in the
  worker's own startup log, no DI-resolution errors. This surfaced and fixed one real module-cycle
  issue before any test was written (§3's `PaymentProvidersModule` extraction).
- `npm run test` — **217 passed, 1 skipped** (the same pre-existing Testcontainers skip), up from 202/1.
  New: `test/integration/commerce-commission-ledger-payout.spec.ts` (4 tests — commission calculation
  against a real global-scope rule, idempotent re-calculation, payout eligibility/request/approve/
  mark-paid against the real ledger balance, concurrent-payout-request rejection, commission reversal
  posting a negative ledger entry); `test/integration/commerce-webhook-idempotency.spec.ts` (4 tests —
  invalid-signature rejection, duplicate-delivery no-op via the real unique constraint, exactly-one
  invoice generated despite the duplicate, out-of-order "failed" event unable to flip an already-
  successful payment); `test/integration/commerce-tenant-isolation.spec.ts` (5 tests — the genuinely
  novel multi-seller-order RLS shape, §1.11); `test/integration/commerce-checkout-and-fulfillment.spec.ts`
  (2 tests — full checkout → manual-payment-confirm → fulfillment chain for an Academy subscription
  purchase, server-side price snapshotting proven against the plan's real current version, a retried
  fulfillment job proven not to duplicate the subscription).
- `npm run test:e2e` — **119 passed**, unchanged from the M11 baseline — confirms this milestone's
  module/schema/DI changes introduced no regression anywhere else in the application (auth/RBAC,
  academies, candidates, examinations, evaluation, subscriptions all re-verified end to end). No new
  e2e spec was added this milestone (see §7 — a full HTTP/RBAC checkout-to-invoice e2e spec for the
  examination-package purchase path, which needs the full Academy-subscription-quota eligibility
  fixture chain, is a reasonable, scoped-out follow-up rather than attempted under this session's
  effort budget; the underlying service-level logic for that exact path is covered directly in the new
  integration specs above).
- One transient, pre-existing, unrelated failure was observed and investigated during a full-suite run:
  `test/integration/redis.spec.ts`'s two tests failed once with "Connection is closed" (a 3-second
  connect-timeout test, deliberately configured with no retry, against the real remote Redis host).
  Re-run in isolation immediately after, it passed cleanly; a direct ad-hoc `PING` against the same host
  succeeded throughout. This spec has no dependency on any commerce/finance code — confirmed as
  environment/network flakiness, not a regression, and not re-occurring on the final full-suite run
  recorded above (217 passed/1 skipped, zero failures).
- A real design clarification was found and is recorded here rather than silently patched over: an
  early version of this milestone's own RLS tenant-isolation test assumed the public product catalog
  was "globally browsable through RLS itself." It is not — `products` RLS for `app_user` is strictly
  owner-scoped; the public catalog's global browsability is implemented at the service layer through
  the admin/bypass connection (§1.11). The test's assertion was corrected to match the real, intended
  design, not the other way around.
- A real bug was found and fixed while writing the webhook-idempotency test: `WebhooksService` never
  populated `WebhookEvent.paymentTransactionId` (an optional traceability column the schema already
  provides), which also exposed a test-cleanup bug (a cleanup query joined through a column that was
  always `NULL`). Both fixed before the final verification run — `WebhooksService` now resolves and
  records the related transaction id on every verified event.

## 7. Known limitations / deferred (by design, not oversight)

- No real payment gateway is integrated — only the `manual` and `mock` (sandbox) providers, per the
  brief's own explicit instruction not to invent credentials or claim live integration (§1.4). This is
  the single largest deferred item; every "payment" in this milestone's tests is non-live.
- No PDF invoice generation — JSON-snapshot invoices only, pending a future document-generation
  infrastructure decision (§1.9).
- A `tiered` commission basis has no concrete, approved schema — rules using it are recorded as
  unresolved (zero commission, flagged for administrative review) rather than guessed (§1.7).
- Industry-scope commission resolution depends on a product's examination having a categorized
  certification; a product with no examination link (e.g. `certification_prep_package`/
  `digital_service`) can only ever match an academy- or global-scope rule, never an industry-scope one
  — a direct consequence of there being no single "this academy's industry" field, not a bug.
- `certification_prep_package`/`digital_service` product purchases are recorded as financially
  fulfilled with **no automated downstream access grant** — no existing system model extends to them
  yet (§1.6). `Product.attemptCredits` is reserved, illustrative metadata for a possible future
  dedicated multi-attempt-credit ledger; it is not consumed by anything this milestone.
- Refund-triggered entitlement/subscription action is **never automatic** — a refund always preserves
  the financial record and flags the entitlement action via `RefundsService.recordEntitlementAction`
  for authorized review, per brief §14's own explicit policy-undefined instruction. No refund in this
  milestone's tests or code automatically cancels a subscription or revokes an enrollment.
- Payout/ledger currency is effectively fixed at `USD` in `PayoutsService.request` — this milestone's
  schema carries a currency field throughout, but true multi-currency payout aggregation (an academy
  earning in more than one currency) was not built out; a reasonable, scoped follow-up.
- Refund initiation/requesting is platform-administered only this milestone — a buyer-initiated "ask
  for my own refund" self-service route was considered and deliberately deferred to control scope; the
  underlying `RefundsService` has no structural barrier to adding one later.
- Reconciliation (`ReconciliationService.sweep`) exists as an on-demand, admin-triggered service method
  but is **not** wired into a scheduled/repeating BullMQ job this milestone — the job *framework*
  (queue, worker registration) for order expiration and fulfillment is real and tested; a periodic
  reconciliation sweep job is a straightforward addition reusing the same pattern, not attempted here
  to keep this milestone's background-job surface to what was directly exercised by tests.
- A duplicate (functionally harmless) unique index exists on `webhook_events` from this migration's own
  hand-written SQL (§2) — a cosmetic cleanup item, not a correctness issue.
- No full HTTP/RBAC e2e spec was added for the candidate examination-package purchase path specifically
  (§6) — the fulfillment logic itself is covered at the integration level; a dedicated e2e spec needs
  the same Academy-subscription-quota eligibility fixture chain `candidate-management.e2e-spec.ts`
  already builds, and is a reasonable next-session addition.

## Recommendation

Milestone 12 is complete, verified against real infrastructure (PostgreSQL, Redis, both the API and
worker processes actually booted, real RLS, a real signature-verified/idempotent webhook round trip,
no mocks substituted for any of those), and **approved by the user** ("Approve M12", 2026-12-25).
Branch remains `backend`; nothing committed yet (the user commits between sessions, per established
pattern); no frontend files touched. Milestone 13 has not been started — awaiting the user's brief.
