# Milestone 11 Progress — Subscription and Entitlement Management

Status: **complete and approved** ("Approve M11", 2026-12-25). Not committed (per the brief's
execution rules — no automatic commit/merge/push; commit on explicit request only).

## Completed

- [x] Verified active branch is `backend`; `git log` showed the user had committed Milestone 10's
      work between sessions ("Seventh backend commit that covers Milestone-10", `f66f4bf`) — treated
      as explicit approval of Milestone 10.
- [x] Pre-implementation verification: PostgreSQL reachable (`localhost:5432`), Redis reachable
      (`192.168.1.143:6379`). Full `npm run test`/`npm run test:e2e` re-run before any new code was
      written: 172 passed/1 skipped, 108 passed — matched the M10 session-end baseline exactly.
- [x] Mandatory preliminary review (brief §2): `DATABASE_DESIGN.md` §8 and
      `MILESTONE_01_ARCHITECTURE_DECISIONS.md` Decision 4 read as the authoritative architecture;
      `TenantGuard`/`PermissionGuard`/`PermissionsService` confirmed already generic across
      `academyId`/`corporateId`; `src/modules/candidates/entitlement.service.ts` confirmed as the
      pre-wired Milestone 09 integration boundary. No RBAC/RLS plumbing gap found (unlike M09's own
      candidate-scope gap) — see `MILESTONE_11_REPORT.md` §1.1.
- [x] Schema: nine new models (`SubscriptionPlan`, `SubscriptionPlanVersion`,
      `PlanFeatureEntitlement`, `Subscription`, `SubscriptionHistory`, `SubscriptionPeriod`,
      `SubscriberEntitlementOverride`, `UsageCounter`, `UsageEvent`) and eight new enums — richer than
      `DATABASE_DESIGN.md`'s four-table sketch, by design (`MILESTONE_11_REPORT.md` §1.2).
- [x] One additive migration applied — `20261225100000_subscription_entitlement_management` (23
      migrations total; `prisma migrate status` confirms the database is up to date). A process
      mistake (`migrate resolve --applied` without actually running the SQL) was made and fixed
      before any application code was written against the new tables — see
      `MILESTONE_11_REPORT.md` §2.
- [x] `EntitlementsService` — the centralized resolution/consumption engine (override → plan →
      default-denial precedence; atomic `INSERT ... ON CONFLICT ... WHERE` quota consumption;
      idempotency-key-safe retries; structured `EntitlementDeniedException`) — proven with a real
      10-way concurrency race against a quota of 1 (exactly 1 succeeds).
- [x] `SubscriptionsAdminService` — the full lifecycle state machine (create/activate/convertTrial/
      renew/extend/changePlan/suspend/resume/cancel, plus the three idempotent background-job
      handlers) — one real bug (a missing terminal-state guard on `suspend()`) found and fixed while
      writing its own test suite, before the final verification run — see
      `MILESTONE_11_REPORT.md` §1.5.
- [x] Background jobs: `subscription-lifecycle` BullMQ queue registered in both `queue.module.ts` and
      `queue-worker.module.ts`; `SubscriptionLifecycleTriggerService` (API-process) and
      `SubscriptionLifecycleProcessor` (worker-only). One real bug (a colon character in a custom
      `jobId`, which BullMQ rejects outright) found and fixed via the e2e suite's own activation test
      — see `MILESTONE_11_REPORT.md` §1.6.
- [x] Plan catalog (public browsing + full admin CRUD/versioning/retire), subscription administration,
      entitlement override administration, and Academy/Corporate self-service read surfaces — six
      controllers total, all wired into the new `SubscriptionsModule` (replacing the Milestone 02
      empty placeholder of the same name, already imported by `app.module.ts`).
- [x] Two new RBAC permissions (`subscription.view`/`corp.subscription.view`) added to
      `ACADEMY_ALL`/`CORPORATE_ALL` — a deliberate, documented deviation from
      `API_SPECIFICATION.md` §17's own older, not-actually-implementable permission sketch
      (`MILESTONE_11_REPORT.md` §1.7). Seed script re-run against the live database: 70 permissions
      (up from 68) plus five starter subscription plans with their first versions and entitlement
      rows.
- [x] Real entitlement enforcement wired into two concrete, pre-existing integration points:
      `exam_attempts` (`candidates/entitlement.service.ts` → `ExaminationSessionsService.create()`)
      and `academy_staff_accounts` (`academies/membership.service.ts`'s `add`/`invite`/`remove`) —
      both deliberately fail-open for a subscriber with no subscription record at all, since no
      self-service checkout exists yet (brief §17 defers that to "M12") — see
      `MILESTONE_11_REPORT.md` §1.9.
- [x] Opportunistic fix, unrelated to this milestone's own scope but found while touching the worker
      bootstrap for queue registration: `worker.ts`'s startup log line had been stale since
      Milestone 02/04 ("listening on queues: demo, bulk-user-import"), never updated as later queues
      were added. Replaced with a list built from each queue's own constant.
- [x] Full verification: `npx tsc --noEmit`, `npm run lint`, `npm run format:check`, `npm run build`
      — all clean. `npm run test` 202 passed/1 skipped (up from 172/1): new
      `entitlements-engine.spec.ts` (10), `subscription-lifecycle.spec.ts` (12),
      `subscription-tenant-isolation.spec.ts` (8). `npm run test:e2e` 119 passed (up from 108): new
      `subscription-management.e2e-spec.ts` (11) — including the end-to-end proof that quota
      exhaustion really blocks a candidate's exam enrollment through the real HTTP/RBAC surface, not
      only in an isolated unit test.
- [x] Manual verification beyond the automated suites: BullMQ's own Redis-backed persistence of
      delayed jobs confirmed directly against the live Redis instance (the worker-restart-recovery
      property `ExaminationTimeoutProcessor` already relies on) — test-created leftover delayed jobs
      and database rows cleaned up afterward; `npx prisma migrate status` reconfirmed clean.
- [x] `docs/backend/MILESTONE_11_REPORT.md`, this file, `docs/backend/README.md`, and
      `backend/README.md` written/updated.

## Pending

- [x] User review and explicit approval — approved ("Approve M11", 2026-12-25).
- [ ] Nothing left incomplete within this milestone's declared scope (brief §3–§16 all implemented;
      §17's exclusions all honored — see `MILESTONE_11_REPORT.md` §7 for the deliberate, documented
      deferrals, none of which are oversights).
- [ ] The user's own externally-started worker process (`dist/src/worker.js`) was stopped with
      explicit approval during Milestone 10's session and was not restarted by this session (per the
      standing "stop only programs you started" instruction) — the user should restart it themselves
      before relying on any background job (including this milestone's new lifecycle queue) firing in
      a live environment.

## Known limitations / deferred (by design, not oversight)

See `MILESTONE_11_REPORT.md` §7 for the full list and rationale: no payment gateway/checkout/
invoices/commissions/payouts/refunds (all deferred to the user's own future "Milestone 12"),
`renew()`/trial-expiry are payment-independent administrative-only transitions, only two feature keys
have a real second application-code caller wired in (the rest remain a fully-resolvable reference
catalogue), no new Corporate employee/department CRUD, and no proration logic for mid-period plan
changes.

## Git / infra status at time of writing

- Branch: `backend`. Nothing committed this session (per the brief's own rule — commit only on
  explicit request).
- New/changed files: `backend/prisma/schema.prisma`; one new migration under
  `backend/prisma/migrations/20261225100000_subscription_entitlement_management/`; the new
  `backend/src/modules/subscriptions/` module (entitlements engine, plans/subscriptions/overrides
  admin services+controllers, public catalog controller, Academy/Corporate self-service
  controllers+service, lifecycle trigger service+processor+constants, DTOs, feature-keys catalogue,
  exception class); edits to `backend/src/queue/queue.module.ts`,
  `backend/src/queue/queue-worker.module.ts`, `backend/src/worker.ts`,
  `backend/src/modules/candidates/candidates.module.ts`,
  `backend/src/modules/candidates/entitlement.service.ts`,
  `backend/src/modules/candidates/examination-sessions.service.ts`,
  `backend/src/modules/academies/academies.module.ts`,
  `backend/src/modules/academies/membership.service.ts`,
  `backend/src/common/security/permissions.catalogue.ts`,
  `backend/src/common/security/roles.catalogue.ts`, `backend/prisma/seed.ts`; new test files
  `backend/test/integration/entitlements-engine.spec.ts`,
  `backend/test/integration/subscription-lifecycle.spec.ts`,
  `backend/test/integration/subscription-tenant-isolation.spec.ts`,
  `backend/test/e2e/subscription-management.e2e-spec.ts`; one updated existing test file
  (`backend/test/integration/academy-membership.spec.ts`, for `MembershipService`'s new constructor
  parameter).
- PostgreSQL (`localhost:5432`) and Redis (`192.168.1.143:6379`) confirmed reachable throughout; no
  interruption encountered this session.

## EXACT RESUME INSTRUCTIONS

None required — the milestone is complete and the branch is in a clean, fully-verified state.
If a new session picks this up before the user approves:

```
cd /d/vendor-cert/backend && git status   # confirm nothing else changed
cd /d/vendor-cert/backend && export $(grep -E "^DATABASE_URL" ../.env | xargs) && npx prisma migrate status
cd /d/vendor-cert/backend && export $(grep -E "^APP_DATABASE_URL|^APP_ADMIN_DATABASE_URL|^DATABASE_URL|^KEYCLOAK_URL|^KEYCLOAK_REALM|^KEYCLOAK_CLIENT_ID|^REDIS_|^JWT_" ../.env | xargs) && npm run test && npm run test:e2e
```

All three should show the state recorded above. Wait for the user's explicit approval before
starting Milestone 12.
