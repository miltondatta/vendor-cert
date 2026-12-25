# Milestone 12 Progress — Commerce, Payments and Financial Management

Status: **complete and approved** ("Approve M12", 2026-12-25). Not committed (per the brief's
execution rules — no automatic commit/merge/push; commit on explicit request only).

## Completed

- [x] Verified active branch is `backend`; `git log`/`git status` showed Milestone 11's work committed
      between sessions ("Eighth backend commit that covers Milestone-11", `10d5058`), clean tree —
      treated as explicit approval of Milestone 11.
- [x] Mandatory preliminary review (brief §2): `DATABASE_DESIGN.md` §8, `API_SPECIFICATION.md` §15–18,
      `BUSINESS_LOGIC.md` §9–10 read; M11's subscription engine and M09's `Enrollment` model confirmed
      as the real integration points; `.env` and project docs confirmed to name no finalized payment
      gateway — see `MILESTONE_12_REPORT.md` §1.1/§1.4.
- [x] RBAC: confirmed `mkt.*`/`fin.*`/`financial.*`/`corp.fin.*`/`corp.buy` already seeded in M03; added
      exactly one new permission, `candidate.purchase.manage` — `MILESTONE_12_REPORT.md` §1.2.
- [x] Schema: 17 new enums, 15 new models (`Product`, `Order`/`OrderLine`,
      `PaymentTransaction`/`PaymentAllocation`, `WebhookEvent`, `Coupon`/`CouponRedemption`,
      `CommissionRule`/`Commission`, `Refund`, `Payout`, `Invoice`, `LedgerEntry`,
      `ReconciliationRecord`), plus `EnrollmentSource.purchase` — `MILESTONE_12_REPORT.md` §1.3.
- [x] Two additive migrations applied (26 total); `npx prisma migrate status` confirms up to date. Full
      grants/RLS, including the genuinely novel two-seller-one-order shape — `MILESTONE_12_REPORT.md`
      §2/§1.11.
- [x] Provider-agnostic `PaymentProvider` interface + two non-live implementations (`manual`, `mock`
      sandbox with real HMAC-signed webhooks) — no real gateway credentials invented, none claimed as
      live — `MILESTONE_12_REPORT.md` §1.4.
- [x] `ProductsService`/catalog+admin controllers; `OrdersService` (server-side pricing, coupon atomic
      redemption, order-number generation); `PaymentsService` (manual confirm, webhook-driven confirm,
      idempotent status transitions); `WebhooksService` (signature-verified, unique-constraint-enforced
      idempotency) — `MILESTONE_12_REPORT.md` §1.5/§1.8.
- [x] `OrderFulfillmentService` — calls directly into M11's `SubscriptionsAdminService`/
      `EntitlementsService` for subscription-plan lines (never duplicated), and M09's
      `EnrollmentsService.enroll()` (extended with a new `source` parameter) for
      examination/attempt-credit lines — `MILESTONE_12_REPORT.md` §1.6.
- [x] `CommissionRulesService`/`CommissionService` (scope-priority resolution, frozen `basisSnapshot`,
      tiered-basis unresolved-not-guessed), `LedgerService` (the one authoritative, append-only balance
      source), `PayoutsService` (available-balance-aware request/approve/pay, concurrent-request-safe),
      `RefundsService` (refundable-balance validation, provider-side initiate, ledger reversal, the
      explicit non-automatic entitlement-action review step), `InvoicesService` (JSON-snapshot, no
      PDF), `ReconciliationService`, `FinancialReportsService` — `MILESTONE_12_REPORT.md` §1.7/§1.9.
- [x] Module wiring: new `src/modules/commerce/` and `src/modules/finance/` replacing the M02
      placeholders; a new leaf module `PaymentProvidersModule` extracted to resolve a genuine
      Commerce↔Finance import cycle (caught only by actually booting the app against live infra, not
      by `tsc`/build) — `MILESTONE_12_REPORT.md` §3.
- [x] New `commerce` BullMQ queue registered in both `queue.module.ts` and `queue-worker.module.ts`
      (order expiration + fulfillment jobs); `worker.ts`'s startup log updated to list it.
- [x] Full API surface: catalog, products admin (platform + academy), orders (candidate, corporate,
      platform), payments admin, webhooks (`@Public()`), coupons admin, commission rules, refunds,
      payouts (academy + platform), invoices (candidate, corporate, platform), financial reports
      (platform, academy, corporate) — `MILESTONE_12_REPORT.md` §4.
- [x] Full verification: `npx tsc --noEmit`, `npm run lint`, `npm run format:check`, `npm run build` —
      all clean. Both the API process and the worker process booted directly against real
      PostgreSQL/Redis with zero DI errors (this is what caught the module-cycle issue above).
      `npm run test` — **217 passed, 1 skipped** (up from 202/1): new
      `commerce-commission-ledger-payout.spec.ts` (4), `commerce-webhook-idempotency.spec.ts` (4),
      `commerce-tenant-isolation.spec.ts` (5), `commerce-checkout-and-fulfillment.spec.ts` (2).
      `npm run test:e2e` — **119 passed**, unchanged from the M11 baseline, confirming zero regression
      elsewhere in the application.
- [x] Three real issues found and fixed during this milestone's own test-writing/verification pass, all
      documented in `MILESTONE_12_REPORT.md` §6: a module-import cycle (fixed by extraction, not a
      workaround); a missing `WebhookEvent.paymentTransactionId` population (a real traceability
      improvement, also fixed a test-cleanup bug it had caused); a test's own wrong assumption about
      RLS catalog-browsability (test corrected, not the production code, which was already right).
      A transient, pre-existing, unrelated Redis-connectivity flake in `redis.spec.ts` was investigated
      and confirmed not a regression.
- [x] `docs/backend/MILESTONE_12_REPORT.md`, this file, `docs/backend/README.md`, and
      `backend/README.md` written/updated.

## Pending

- [x] User review and explicit approval — approved ("Approve M12", 2026-12-25).
- [ ] No full HTTP/RBAC e2e spec was written for the candidate examination-package purchase path
      specifically (the fulfillment logic itself is covered at the integration level) — a reasonable,
      explicitly scoped-out follow-up, see `MILESTONE_12_REPORT.md` §7.
- [ ] No real payment gateway, no PDF invoices, no scheduled reconciliation job, no buyer-initiated
      refund self-service route, no multi-currency payout aggregation, no dedicated attempt-credit
      ledger for `certification_prep_package`/`digital_service` products — all deliberate, documented
      deferrals, see `MILESTONE_12_REPORT.md` §7 for the complete list and rationale.
- [ ] A duplicate (functionally harmless) unique index on `webhook_events` from this migration's own
      hand-written SQL — a cosmetic future cleanup, not a correctness issue.

## Known limitations / deferred (by design, not oversight)

See `MILESTONE_12_REPORT.md` §7 for the full list and rationale: no live payment gateway (only
`manual`/`mock` sandbox providers — every payment test in this milestone is non-live), no PDF invoices,
unresolved (not guessed) tiered commission basis, no automated entitlement action on refund (always an
explicit, authorized review step), `certification_prep_package`/`digital_service` purchases recorded
as fulfilled with no automated downstream grant, no scheduled reconciliation job, no buyer-initiated
refund route, effectively single-currency payout aggregation, no dedicated e2e spec for the
examination-package purchase path.

## Git / infra status at time of writing

- Branch: `backend`. Nothing committed this session (per the brief's own rule — commit only on
  explicit request).
- New/changed files: `backend/prisma/schema.prisma`; two new migrations under
  `backend/prisma/migrations/20261225112146_commerce_payments_financial_management/` and
  `.../20261225112703_enrollment_source_purchase/`; the new `backend/src/modules/commerce/` module
  (products/orders/payments/webhooks/coupons services+controllers, order expiration/fulfillment
  services, payment-provider interface+registry+two providers+their own leaf module, DTOs, queue
  constants/processor) and `backend/src/modules/finance/` module (commission-rules/commission/ledger/
  refunds/payouts/invoices/reconciliation/financial-reports services+controllers, DTOs); edits to
  `backend/src/common/security/permissions.catalogue.ts`, `backend/src/common/security/roles.catalogue.ts`,
  `backend/src/main.ts` (`rawBody: true`), `backend/src/modules/candidates/candidates.module.ts` (export
  `EnrollmentsService`), `backend/src/modules/candidates/enrollments.service.ts` (`source` parameter),
  `backend/src/modules/subscriptions/subscriptions.module.ts` (export `SubscriptionsAdminService`),
  `backend/src/queue/queue.module.ts`, `backend/src/queue/queue-worker.module.ts`, `backend/src/worker.ts`;
  new test files `backend/test/integration/commerce-commission-ledger-payout.spec.ts`,
  `backend/test/integration/commerce-webhook-idempotency.spec.ts`,
  `backend/test/integration/commerce-tenant-isolation.spec.ts`,
  `backend/test/integration/commerce-checkout-and-fulfillment.spec.ts`.
- PostgreSQL (`localhost:5432`) and Redis (`192.168.1.143:6379`) confirmed reachable throughout, via
  both the standalone test suites and a direct boot of the compiled API and worker processes; no
  interruption encountered this session.

## EXACT RESUME INSTRUCTIONS

None required — the milestone is complete, approved, and the branch is in a clean, fully-verified
state. If a new session picks this up:

```
cd /d/vendor-cert/backend && git status   # confirm whether the user has committed M12 since
cd /d/vendor-cert/backend && export $(grep -E "^DATABASE_URL" ../.env | xargs) && npx prisma migrate status
cd /d/vendor-cert/backend && export $(grep -E "^APP_DATABASE_URL|^APP_ADMIN_DATABASE_URL|^DATABASE_URL|^KEYCLOAK_URL|^KEYCLOAK_REALM|^KEYCLOAK_CLIENT_ID|^REDIS_|^JWT_" ../.env | xargs) && npm run test && npm run test:e2e
```

All three should show the state recorded above (217 passed/1 skipped; 119 passed). Wait for the
user's brief before starting Milestone 13.
