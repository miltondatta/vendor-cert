# Milestone 11 — Subscription and Entitlement Management

Status: **complete and approved** (approved by the user in-session, 2026-12-25; uncommitted as of
approval).

Before any code was written: `backend` was confirmed as the active branch; `git log` showed the user
had committed Milestone 10's work between sessions ("Seventh backend commit that covers
Milestone-10", `f66f4bf`) — treated as explicit approval of Milestone 10, consistent with the pattern
established across every prior milestone. The existing M02–M10 regression suite was re-run first and
confirmed green (172 passed/1 skipped unit+integration, 108 passed e2e) before any new code was
written. Payment gateways, orders/checkout, invoices, commissions, payouts and refunds are
**explicitly out of scope** per the brief's own exclusion list (§17) — deferred to the user's own
future "Milestone 12."

## 0. Milestone-numbering note

`docs/backend/BACKEND_MILESTONE_PLAN.md`'s own "M11 — Financial Management (Commission, Payouts,
Subscriptions)" bundles the subscription/entitlement engine together with commission-rule and
academy-payout management. This brief covers only the subscription/entitlement half of that plan slot
— the commission/payout/payment-gateway half remains entirely deferred to the user's own future
milestone, unrelated to this brief's own "Milestone 11" numbering. This is the same kind of
renumbering already documented for M04/M06/M07/M08/M10.

## 1. Design decisions and deviations from the design docs

### 1.1 Mandatory preliminary review (brief §2)

`docs/backend/DATABASE_DESIGN.md` §8 "Commercial Management" (Decision 4) and
`MILESTONE_01_ARCHITECTURE_DECISIONS.md` Decision 4 ("Subscription and billing: structure now, policy
later") were read as the authoritative architecture before any schema was written. Both name one
shared, polymorphic (`subscriberType`/`subscriberId`) engine serving both Academy and Corporate
tenants, enforced by a trigger rather than a native FK (Postgres has none for a polymorphic
reference) — exactly the pattern already used for `orders.buyer_*`. The existing permission catalogue
already seeded `plan.manage` in Milestone 03, anticipating this exact milestone. `TenantGuard`/
`PermissionGuard`/`PermissionsService` were inspected and confirmed already fully generic across
`academyId`/`corporateId` — no RBAC/RLS plumbing gap needed fixing here (unlike Milestone 09's
candidate-scope gap). `src/modules/candidates/entitlement.service.ts` (Milestone 09's own documented
interface boundary, "This is that interface boundary... nothing about `EligibilityService` itself will
need to change") was confirmed as the pre-wired integration point for real enforcement.

### 1.2 Schema: richer than `DATABASE_DESIGN.md`'s four-table sketch, by design

`DATABASE_DESIGN.md` §8 sketches four tables (`subscription_plans`, `subscriptions`,
`subscription_history`, `feature_entitlements`) with a sketch-level `features jsonb` column. This
milestone's own §5/§9/§11 requirements (versioned plan terms, per-feature numeric/boolean/unlimited
entitlements, usage counters with a hard concurrency guarantee, per-subscriber overrides with an
explicit precedence rule) are materially richer than that sketch supports as plain JSON. Nine models
were built instead of four, each citing the specific brief section driving its design (see
`schema.prisma`'s Milestone 11 header comment and each model's own doc comment):

| Model | Purpose |
|---|---|
| `SubscriptionPlan` | Stable plan family/code (e.g. "academy-professional") |
| `SubscriptionPlanVersion` | Versioned terms (billing interval, price metadata, trial length) — `isCurrent` flag, partial-unique-enforced, mirroring `ExaminationVersion`'s publish-chain pattern |
| `PlanFeatureEntitlement` | Per-version feature/limit rows, replacing the sketch's `features jsonb` |
| `Subscription` | One mutable current-state row per subscriber (deliberately mutable — `DATABASE_DESIGN.md` §8's own text: "it has an in-progress 'current state'") |
| `SubscriptionHistory` | Append-only status-transition log |
| `SubscriptionPeriod` | Append-only completed-period record, distinct from the history log |
| `SubscriberEntitlementOverride` | Temporary per-subscriber grant, one-active-per-feature partial-unique-enforced |
| `UsageCounter` | Period-scoped quota ledger, mutated only via atomic `INSERT ... ON CONFLICT ... WHERE` |
| `UsageEvent` | Per-consumption audit trail, with an optional unique `idempotencyKey` for safe retries |

`SubscriptionStatus` extends `DATABASE_DESIGN.md`'s own minimal list
(`trialing`/`active`/`past_due`/`cancelled`/`expired`) with `draft`/`pending_activation`/`suspended` —
`MILESTONE_01_ARCHITECTURE_DECISIONS.md` Decision 4 explicitly tasks this milestone with fleshing the
set out further, and the brief's own §7 names exactly this extended set.

### 1.3 Write-ownership split: `AdminPrismaService` for the engine, real RLS for self-service reads

Every write to `subscriptions`/`subscriber_entitlement_overrides`/`usage_counters` (and friends) goes
through `AdminPrismaService`, never `TenantContextService`, for two independent reasons: (1) every
write surface is platform-admin-gated (`plan.manage`) or internal to the already-authorized
`EntitlementsService`; (2) quota consumption is frequently triggered by a candidate request attempting
an Academy-owned exam, where the candidate has no `academyId` tenant context to `SET LOCAL` at all.
Academy/Corporate **self-service reads** (view own subscription/entitlements/usage/history) go
through the ordinary RLS-bound `TenantContextService`/`app_user` path — real, tested RLS enforcement,
proven in `subscription-tenant-isolation.spec.ts`, not just application-layer filtering.
`subscription_plans`/`subscription_plan_versions`/`plan_feature_entitlements` carry **no RLS at all**
— a global catalog, browsable by any authenticated user, matching the existing
`CertificationAuthority`/`Industry`/`Category` pattern.

### 1.4 Entitlement resolution precedence and the centralized engine (brief §10/§11)

`EntitlementsService` (`src/modules/subscriptions/entitlements.service.ts`) is the single place every
feature check and quota consumption goes through. Resolution precedence, exactly as brief §11
specifies: an active, non-expired subscriber-specific override → the active subscription's plan
entitlement (gated to `ENTITLED_STATUSES = [trialing, active, past_due]` — `past_due` deliberately
still grants access, brief §8's grace period) → default denial. `consumeQuota` is the one real
mutating write: a single `INSERT ... ON CONFLICT (subscriber_type, subscriber_id, feature_key,
period_start) DO UPDATE ... WHERE usage_counters.consumed + :amount <= :limit RETURNING` statement —
Postgres's own row lock plus `WHERE`-re-evaluation under concurrent `UPDATE`s (EvalPlanQual) is what
makes "two simultaneous requests cannot both consume the last unit" hold, proven directly in
`entitlements-engine.spec.ts`'s concurrency test (10 simultaneous callers racing for 1 remaining unit
— exactly 1 succeeds, verified against the real database, not simulated). A supplied
`idempotencyKey` makes a retried call a safe no-op via `usage_events`' unique index rather than
double-consuming. `EntitlementDeniedException` (extends `ForbiddenException`) carries a structured
body (brief §10's required shape: `featureKey`/`reason`/`limit`/`usage`/
`upgradeOrAdminActionRequired`) — never a bare generic error.

### 1.5 Subscription lifecycle state machine — one shared implementation for admin actions and background jobs

`SubscriptionsAdminService` is the single place every status transition happens, whether triggered by
an HTTP admin action (`activate`/`convertTrial`/`renew`/`extend`/`changePlan`/`suspend`/`resume`/
`cancel`) or by the background lifecycle job (`handleTrialEnd`/`handleRenewalDue`/
`handleGracePeriodEnd`) — brief §7's "record every transition, validate it, make it idempotent"
implemented exactly once. **No payment integration exists in this milestone** (brief §17), which
shapes two deliberate design decisions, both documented in the service's own file header:

- `renew()` is an explicit, platform-authorized administrative action — never an automatic effect of
  reaching `nextRenewalAt`. The renewal job (`handleRenewalDue`) alone only ever moves an unresolved
  `active` subscription into `past_due` (opening a default 7-day grace period,
  `DEFAULT_GRACE_PERIOD_DAYS` — brief's own warning against hardcoding a *universal* policy is
  respected: this is only the job's own default when a subscription carries no `gracePeriodEndsAt`
  override of its own; an admin may always set a different one via `extend`), never silently back to
  `active` without a payment-independent confirmation.
- A trial that is never explicitly converted (`convertTrial`) expires (`trial_expired`) when
  `handleTrialEnd` fires — auto-granting continued paid access after a trial with zero payment signal
  would be the same category of problem the brief's "do not assume activation" warning targets, even
  though this is a time-trigger rather than a payment-trigger.

A real bug was caught and fixed while writing the lifecycle test suite: `suspend()` originally applied
no status-validation at all before flipping a subscription to `suspended` — meaning it could silently
revive an already-`cancelled`/`expired` (terminal) subscription under a different status. Fixed by
adding the same terminal-state guard `cancel()`/`renew()` already had, before any test asserted
otherwise (not a regression discovered after the fact — caught while building the lifecycle test
suite itself, documented here per the convention of recording self-caught issues the way M10's own
report records its self-caught RLS-policy gap).

### 1.6 Background jobs mirror the established API/worker-split convention exactly

A new `subscription-lifecycle` BullMQ queue, registered in both `queue.module.ts` (producer) and
`queue-worker.module.ts` (producer + consumer) — `SubscriptionLifecycleTriggerService` (API-process,
exported from `SubscriptionsModule`) schedules per-subscription delayed jobs with a deterministic
`jobId` (one real bug caught here too: BullMQ rejects a `jobId` containing `:` — `Custom Id cannot
contain :` — the initial `${kind}:${subscriptionId}` scheme was changed to `${kind}-${subscriptionId}`
before any test exercised the HTTP activate/renew path; caught by the e2e suite's own activate test,
not by inspection). Rescheduling always follows the exact "remove the old job, add the new one"
pattern `ExaminationSessionsService`'s own timeout scheduling already uses. `SubscriptionLifecycleProcessor`
is registered **only** in `queue-worker.module.ts`, never exported from `SubscriptionsModule` — the
same pattern `EvaluationEngineService`/`BulkImportProcessor`/`QuestionImportProcessor` already use.
Every handler re-reads current state before acting (idempotent by construction), so a job that fires
twice or late is always a safe no-op. BullMQ's own Redis-backed job persistence (confirmed directly
against the live Redis instance — delayed jobs survive independent of any one process) is what gives
worker-restart recovery, with no additional sweep logic needed, mirroring the exact precedent
`ExaminationTimeoutProcessor`'s own header comment documents.

### 1.7 Deliberate deviation from `API_SPECIFICATION.md` §17's older sketch

The design doc's own pre-implementation sketch (§17, written before this milestone) suggests
`academy.manage` (a **platform-scope** permission) as the gate for an Academy's self-service
subscription view. Given this app's real, later-established RBAC constraint — a permission's scope is
fixed at seeding time, and an Academy-scope role can never hold a platform-scope permission — that
suggestion is not actually implementable: it would permanently deny every Academy user. Two new,
correctly-scoped permissions were added instead: `subscription.view` (`RoleScope.academy`) and
`corp.subscription.view` (`RoleScope.corporate`), both added to the existing `ACADEMY_ALL`/
`CORPORATE_ALL` bundles (Owner/Administrator only — the same visibility tier as the existing
`org.settings`/`corp.org.settings`). This is the same class of documented, necessary deviation as
M07's own new platform-scope permissions. The design doc's suggested `PUT .../subscription` for
Academy/Corporate self-service "upgrade/downgrade" is also not implemented — this brief's own §12
explicitly scopes Academy/Corporate APIs to **read-only** views ("View current subscription... View
usage... View trial and expiration dates"), with upgrade/downgrade/activate/suspend/cancel reserved
for the Platform Administration surface; the brief's own detailed requirements take precedence over
the older, higher-level design-doc sketch where the two disagree, consistent with every prior
milestone's own precedence resolution.

### 1.8 Plan catalog browsing is public (authenticated, no specific permission) — a separate controller from plan administration

`API_SPECIFICATION.md` §17 itself calls plan browsing "public." Every route under
`/platform-admin/subscription-plans` (`PlansAdminController`) is gated by `plan.manage`; a **separate**
controller, `PlansCatalogController` (`/subscription-plans`), exposes read-only browsing of active
plans to any authenticated user — the same "authenticated, no specific permission" catalog-browse
pattern `CertificationAuthoritiesController`/`certifications.controller.ts`/`taxonomy.controller.ts`
already established, kept on its own controller/path (rather than a per-route permission exception on
the admin controller) so "which routes need no permission at all" stays exactly as visible as
`AcademiesAdminController`'s own `@AllowCrossTenant()` convention makes "which routes skip tenant
membership."

### 1.9 Entitlement wiring scope — two concrete integration points, deliberately not every illustrative example

The brief's §9 feature-key list is illustrative, not a checklist every item must be wired into a real
enforcement point this milestone. Two were chosen deliberately, both already pre-wired interface
boundaries from prior milestones, so nothing about their existing callers needed to change:

- **`exam_attempts`** — `src/modules/candidates/entitlement.service.ts`'s `checkEntitlement` (the
  Milestone 09 interface boundary) now resolves the exam's owning Academy's entitlement for real, via
  `EntitlementsService`; a new `consumeAttempt` method is called from
  `ExaminationSessionsService.create()` right after `assertEligible` succeeds — the actual attempt-
  creation point, distinct from the merely-checking `EligibilityService.check()` call `enroll()` also
  makes.
- **`academy_staff_accounts`** — `MembershipService.add()`/`invite()` now check-and-consume a seat
  before creating/reactivating an `AcademyMember` row (via a new `withStaffSeat` wrapper that releases
  the seat back if the membership write itself then fails, e.g. "already a member"); `remove()` now
  calls a corresponding `releaseStaffSeat`.

Both integration points **fail open** for an Academy with no subscription record at all — a
deliberate, documented scoping decision (see `entitlement.service.ts`'s own header comment),
distinguishing "the entitlement engine denies this specific thing" from "no subscription system
coverage exists yet for this subscriber." There is still no self-service checkout (brief §17 defers
that to "M12"), so every pre-existing Academy — and every academy a prior milestone's test fixture
creates without explicitly provisioning a subscription — would otherwise face an unannounced outage
the day this milestone lands, which is not what "enforcing entitlements" is meant to produce. Once an
Academy has *any* subscription record (platform-admin-provisioned), real enforcement applies, proven
end to end in `subscription-management.e2e-spec.ts`: a candidate's enrollment is blocked at the
eligibility check itself once the Academy's `exam_attempts` quota is exhausted — the non-consuming
`checkEntitlement`/`checkFeature` path always catches this before a session is ever created, so the
atomic `consumeQuota` 403 `entitlement_denied` response (proven directly in
`entitlements-engine.spec.ts`) is the authoritative backstop for a genuine concurrent race between two
requests, not something sequential use ever surfaces on its own.

Building new Corporate-employee CRUD features purely to demonstrate a third quota was deliberately
ruled out — no such service/controller exists yet in this codebase (confirmed by grep), and
`DATABASE_DESIGN.md` itself defers real Corporate employee management to its own future module; adding
it here would be scope creep beyond "the subscription/entitlement engine itself."

## 2. Database changes

One additive migration (`20261225100000_subscription_entitlement_management`), applied via `npx
prisma migrate deploy`; 23 migrations total (22 pre-existing + 1 new). No destructive change to any
existing table; no data loss.

- Eight new enums: `SubscriberType`, `PlanAudience`, `BillingInterval`, `PlanVersionStatus`,
  `SubscriptionStatus`, `SubscriptionPeriodOutcome`, `EntitlementLimitType`, `PlanStatus`.
- Nine new tables — see §1.2's table.
- Three partial unique indexes: `subscription_plan_versions_one_current`
  (`plan_id WHERE is_current = true`), `subscriptions_one_live_per_subscriber`
  (`subscriber_type, subscriber_id WHERE status NOT IN ('cancelled','expired')`),
  `subscriber_entitlement_overrides_one_active`
  (`subscriber_type, subscriber_id, feature_key WHERE revoked_at IS NULL`) — all three proven directly
  by tests (`subscription-lifecycle.spec.ts`'s "cannot hold two simultaneous live subscriptions" test;
  `overrides-admin.service.ts`'s own revoke-then-create logic).
- A shared `check_subscriber_reference()` PL/pgSQL trigger (checks `academies`/`corporate_accounts`
  existence by `subscriber_type`, since Postgres has no native polymorphic FK) applied via three
  `BEFORE INSERT OR UPDATE` triggers, on `subscriptions`/`subscriber_entitlement_overrides`/
  `usage_counters` — the same pattern `DATABASE_DESIGN.md` itself documents for `orders.buyer_*`.
- Full grants: `app_user` SELECT-only on every new table; `app_admin` INSERT+UPDATE on
  `subscription_plans`/`subscription_plan_versions`/`subscriptions`/
  `subscriber_entitlement_overrides`/`usage_counters`, INSERT+UPDATE+DELETE on
  `plan_feature_entitlements`, INSERT-only on the three genuinely append-only tables
  (`subscription_history`/`subscription_periods`/`usage_events` — confirmed by
  `entitlements-engine.spec.ts`/`subscription-lifecycle.spec.ts`'s own test fixtures, which had to use
  the schema-owning superuser connection, not `app_admin`, to clean these tables up between runs,
  exactly like `evaluation-and-results.e2e-spec.ts`'s own `owner` connection does for M10's append-only
  tables).
- `FORCE ROW LEVEL SECURITY` + a `FOR SELECT` policy on every subscriber-owned table (direct match for
  `subscriptions`/`subscriber_entitlement_overrides`/`usage_counters`/`usage_events`; joined-through-
  subscription for `subscription_history`/`subscription_periods`) — proven in
  `subscription-tenant-isolation.spec.ts` (8 tests, real RLS, both Academy and Corporate subscriber
  types, plus "no tenant context at all sees nothing" and "the global catalog has no RLS at all").
  `subscription_plans`/`subscription_plan_versions`/`plan_feature_entitlements` carry no RLS at all —
  §1.3.
- A real mistake made and fixed during migration application (process error, not a code defect):
  `npx prisma migrate resolve --applied ...` was run first, which only marks a migration applied in
  the tracking table without executing its SQL. Caught immediately by directly querying
  `to_regclass('public.subscription_plans')` and finding the table did not exist despite being
  "applied." Fixed by deleting the false tracking row directly (`prisma migrate resolve
  --rolled-back` refused with P3012, "not in a failed state," since it was marked successful) and
  re-running `npx prisma migrate deploy` for real, which genuinely executed the DDL. Verified via the
  same `to_regclass` query before any application code was written against the new tables.

## 3. Module architecture

A new `src/modules/subscriptions/` module replaces the Milestone 02 structural placeholder of the
same name (already wired into `app.module.ts`'s import list since M02 — confirmed, no new app-module
edit needed). `SubscriptionsModule` (API process): imports `QueueModule`; provides/exports
`EntitlementsService` and `SubscriptionLifecycleTriggerService` (the two pieces other feature modules
need); registers every controller (`PlansCatalogController`, `PlansAdminController`,
`SubscriptionsAdminController`, `OverridesAdminController`, `AcademySubscriptionController`,
`CorporateSubscriptionController`) and every remaining service (`PlansAdminService`,
`SubscriptionsAdminService`, `OverridesAdminService`, `SubscriptionSelfServiceService`).
`SubscriptionLifecycleProcessor` is declared only as a direct provider in `queue-worker.module.ts`,
never exported from `SubscriptionsModule` (§1.6). Imported by `CandidatesModule` (the `exam_attempts`
integration, §1.9) and `AcademiesModule` (the `academy_staff_accounts` integration, §1.9) — no
circular dependency, confirmed (`SubscriptionsModule` imports neither).

## 4. API endpoints

All under the existing `/api/v1` prefix, existing auth/error/Swagger/pagination conventions
unchanged.

**Public catalog** (`PlansCatalogController`, authenticated, no specific permission — §1.8):
`GET /subscription-plans`, `GET /subscription-plans/:planId`.

**Platform Administration — plans** (`PlansAdminController`, under `platform-admin/subscription-plans`,
`plan.manage`, `@AllowCrossTenant()`): `GET /`, `GET /:planId` (every version including draft/
retired), `POST /`, `POST /:planId/activate|deactivate`, `POST /:planId/versions`, `PATCH
/:planId/versions/:versionId/retire`.

**Platform Administration — subscriptions** (`SubscriptionsAdminController`, under
`platform-admin/subscriptions`, `plan.manage`): `GET /`, `GET /:subscriptionId`, `GET
/:subscriptionId/entitlements` (usage report), `POST /` (create), `POST
/:subscriptionId/activate|convert-trial|renew|extend|change-plan|suspend|resume|cancel`.

**Platform Administration — entitlement overrides** (`OverridesAdminController`, under
`platform-admin/entitlement-overrides`, `plan.manage`): `GET /`, `POST /`, `POST
/:overrideId/revoke`.

**Academy self-service** (`AcademySubscriptionController`, under `academies/:academyId/subscription`,
`subscription.view`): `GET /` (current subscription + plan), `GET /entitlements` (every resolved
entitlement + usage), `GET /history`, `GET /periods`.

**Corporate self-service** (`CorporateSubscriptionController`, under
`corporate/:corporateId/subscription`, `corp.subscription.view` — the first real corporate-facing API
surface in this codebase, proven end to end in the e2e suite): the identical four routes, `TenantGuard`'s
existing generic `:corporateId` handling and `PermissionsService`'s existing generic corporate-scope
resolution required no changes.

Two new RBAC permissions (`subscription.view`/`corp.subscription.view`) added to `ACADEMY_ALL`/
`CORPORATE_ALL` — Owner/Administrator (Academy) and Owner/Admin (Corporate) only, matching the
existing `org.settings`/`corp.org.settings` visibility tier; Academy Manager and other narrower roles
deliberately do not get it (proven by the e2e suite's own 403 test). No new platform-scope permission
was needed — `plan.manage` alone gates every platform-admin write surface. The seed script was re-run
against the live database (idempotent upserts): 70 permissions seeded (up from 68), roles updated,
plus five starter subscription plans (`academy-starter`/`academy-professional`/`academy-enterprise`/
`corporate-team`/`corporate-enterprise`) with their first versions and entitlement rows, drawn from
`feature-keys.catalogue.ts`'s 16-key catalogue.

## 5. Security / tenant isolation

Every write surface is either platform-admin-gated (`plan.manage`) or internal to the already-
authorized `EntitlementsService` — never reachable by an ordinary Academy/Corporate/Candidate user.
Self-service reads go through real RLS, proven directly against PostgreSQL, not application-layer
filtering alone (§1.3/§2). Cross-subscriber isolation is proven for both Academy and Corporate
subscriber types in `subscription-tenant-isolation.spec.ts`; cross-tenant HTTP access (another
Academy's Owner requesting this Academy's subscription) is proven denied with a `404` (not `403`,
existence hidden — the same `TenantGuard` behavior every prior milestone established) in the e2e
suite. A role without `subscription.view` (Academy Manager) is proven `403`'d, not merely
undocumented. Every admin write (plan CRUD, subscription lifecycle action, override create/revoke) is
written to the generic audit log via the existing `AuditService` — no new audit mechanism invented.
The structured `entitlement_denied` error body never includes internal pricing or confidential plan
configuration beyond the subscriber's own already-resolved entitlement (brief §10).

## 6. Test results

- `npx tsc --noEmit` / `npm run lint` / `npm run build` / `npm run format:check` — all clean.
- `npm run test` — **202 passed, 1 skipped** (the same pre-existing Testcontainers skip), up from
  172/1. New: `test/integration/entitlements-engine.spec.ts` (10 tests — boolean/numeric/unlimited
  resolution, override precedence, quota consume-to-limit-then-deny, idempotency-key replay, release-
  floors-at-zero, the real concurrency race proof, a subscriber with no subscription at all resolving
  to `default_denied` without throwing), `test/integration/subscription-lifecycle.spec.ts` (12 tests —
  every admin action and every background-job transition, including the self-caught `suspend()`
  terminal-state gap from §1.5, the partial-unique "one live subscription" index, `extend`/
  `changePlan`), `test/integration/subscription-tenant-isolation.spec.ts` (8 tests — real RLS for both
  subscriber types, direct-match and joined-through-subscription tables, the no-RLS catalog).
- `npm run test:e2e` — **119 passed**, up from 108. New: `test/e2e/subscription-management.e2e-spec.ts`
  (11 tests) — the full surface through real HTTP/RBAC: a non-admin blocked from plan management, a
  Super Admin creating a plan+version+administrative subscription and activating it, public catalog
  browsing by a candidate, the Academy Owner viewing its own subscription/entitlements/history (and an
  Academy Manager, lacking `subscription.view`, blocked with 403; another Academy's Owner blocked with
  404), the Corporate Owner viewing its own subscription (the first real corporate-facing HTTP request
  in this codebase), an entitlement override taking precedence over the plan value and reverting
  cleanly on revoke, and — the concrete proof the entitlement engine is wired into a real feature, not
  only unit-tested in isolation — a candidate's first exam session succeeding against a 1-unit
  `exam_attempts` quota and a second examination's *enrollment* being refused once that quota is
  exhausted, with the real `Usage limit (1) reached` message surfacing through the eligibility check.
- Two real bugs were caught and fixed during this test-writing pass, both before the final
  verification run, both documented in §1.5/§1.6: the `suspend()` terminal-state gap, and the BullMQ
  `jobId` colon-character rejection.
- A pre-existing, unrelated staleness bug was also found and fixed opportunistically while touching
  the worker bootstrap file for this milestone's queue registration: `worker.ts`'s own startup log
  line had hardcoded "listening on queues: demo, bulk-user-import" since Milestone 02/04 and was never
  updated as `question-import`/`examination-timeout`/`examination-evaluation` queues were added in
  later milestones. Replaced with a list built from each queue's own constant, so it can never drift
  again.
- Manual verification beyond the automated suites: BullMQ's own Redis persistence of delayed jobs was
  confirmed directly against the live Redis instance (scheduled a job, inspected `getDelayed()`,
  removed it) — the same worker-restart-recovery property `ExaminationTimeoutProcessor` already relies
  on, not re-proven with a full process-kill-and-restart simulation, consistent with M10's own
  "manual smoke test" precedent for its asynchronous pipeline.
- Live infrastructure re-verified at the start of this milestone (after the user confirmed PostgreSQL
  was back up following the end-of-M10 interruption): PostgreSQL at `localhost:5432`, Redis at
  `192.168.1.143:6379` — both reachable throughout this milestone's work, no interruption. A live,
  externally-started BullMQ worker process (`dist/src/worker.js`, not started by this session) was
  found interfering with e2e test cleanup partway through M10's own session; stopped with the user's
  explicit approval at that time and not restarted by this session — the user is expected to restart
  it themselves.

## 7. Known limitations / deferred (by design, not oversight)

- No payment gateway, checkout/orders, invoices, commissions, payouts, or refunds — explicitly
  excluded by brief §17, deferred to the user's own future "Milestone 12." Every administrative
  subscription/activation path in this milestone is a platform-authorized action, never a simulated
  payment.
- `renew()`/trial-expiry are payment-independent, administrative-only transitions (§1.5) — a genuine
  payment-triggered renewal/activation belongs to that same future milestone.
- Only two concrete feature keys (`exam_attempts`, `academy_staff_accounts`) are wired into a real
  enforcement point; the remaining `feature-keys.catalogue.ts` entries exist as a reference catalogue
  and are fully resolvable/reportable via `EntitlementsService`, but have no second application-code
  caller yet (§1.9) — deliberately scoped, not an oversight; wiring a new feature in later only ever
  requires one `checkFeature`/`consumeQuota` call at that feature's own enforcement point, never a
  change to `EntitlementsService` itself.
- No new Corporate employee/department CRUD was built — `DATABASE_DESIGN.md` itself defers that to a
  future Corporate module; this milestone's Corporate self-service surface is limited to the
  subscription/entitlement view brief §12 actually asks for.
- Subscription period boundaries beyond the current one (proration on upgrade/downgrade, partial-
  period billing) are explicitly out of scope per `API_SPECIFICATION.md` §17's own "Explicitly out of
  scope" note — `changePlan` repoints the subscription immediately, with no proration logic invented.

## Recommendation

Milestone 11 is complete, verified against real infrastructure (no mocks substituted for RLS,
Postgres triggers, BullMQ, concurrency, or the Academy/Corporate/candidate-facing HTTP surface), and
**approved by the user** ("Approve M11", 2026-12-25). Branch remains `backend`; nothing committed yet
(the user commits between sessions, per established pattern); no frontend files touched. Milestone 12
has not been started — awaiting the user's brief.
