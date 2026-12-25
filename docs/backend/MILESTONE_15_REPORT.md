# Milestone 15 — Notifications, Analytics, External Integrations and Final System Hardening

Status: **complete, pending the user's explicit review and approval**. Branch
`backend`; nothing committed this session, per the project's established
pattern (the user commits between sessions). No Milestone 16 has been
started or invented, per this brief's own Final Stop Condition.

## 0. Session continuity note

Work on this milestone spanned an infrastructure interruption (Docker
Desktop closed, the `192.168.1.143` dev host briefly unreachable mid-way
through Part B's verification) and a session-context compaction partway
through Part C. Both are handled per the brief's own protocols: the
interruption was documented in `MILESTONE_15_PROGRESS.md` and work paused
until the user confirmed infra was back up; the compaction preserved full
context via that same progress file, and work resumed exactly where it had
stopped (finishing Part C's event-wiring into
`employee-assignments.service.ts`) without re-doing or skipping anything.
See `MILESTONE_15_PROGRESS.md` for the full blow-by-blow if useful; it is
not reproduced here.

## 1. Part A — Notifications

A centralized `NotificationsModule` (`src/modules/notifications/`):
provider abstraction (`NotificationProviderRegistry` → in-app, real SMTP via
`nodemailer`), versioned templates (`NotificationTemplate`/
`NotificationTemplateVersion`), per-user `NotificationPreference`,
`NotificationsService.send()` as the single call site every other module
now uses, async delivery via a new `notifications` BullMQ queue with real
exponential-backoff retry (`NotificationsProcessor`).

Two new migrations (`20261226090000_notification_event_status_values`,
`20261226090100_notification_infrastructure`), applied live. Milestone 13's
placeholder `corporate/notification-events.{service,controller}.ts` was
retired entirely — `corporate-employees.service.ts`/
`employee-assignments.service.ts` now call the real
`NotificationsService.send()`. `AcademiesAdminService.decide()`/
`.setAcademyStatus()` were wired for `academy.approved`/`.rejected`/
`.suspended`/`.terminated`.

Tests: `test/unit/notification-template-renderer.spec.ts` (6),
`test/integration/notifications.spec.ts` (7, a real SMTP round trip, plus
proving the retry-vs-terminal logic via a hand-built flaky provider rather
than weakening any real check).

**Regression found and fixed**: `test/e2e/platform-admin.e2e-spec.ts` and
`test/e2e/academies.e2e-spec.ts` both failed in cleanup with a
`notification_events_recipient_user_id_fkey` violation, because their
academy-approval flows now create real `notification_events` rows and their
cleanup deleted `users` via the `app_admin` connection, which has no
`DELETE` grant on `notification_events` (append-only by design). Fixed by
adding a schema-owner connection and deleting `notification_events` through
it, first, in both files' cleanup — the same pattern already established
for `test/integration/platform-admin-academies.spec.ts` earlier in the
session, and reused again for Part C's own new append-only tables (see §3).

## 2. Part B — Analytics

A new `AnalyticsModule` (`src/modules/analytics/`): platform (`analytics.view`),
academy (`an.view`), candidate (self-service, no permission), and corporate
(`corp.analytics`) overview endpoints, each read-only, each routed through
the same `AdminPrismaService`/`TenantContextService` pattern every other
module uses — no new data-access pattern was invented.

**Real RLS gap found and fixed**: `examination_attempts`/
`examination_results`/`enrollments` previously granted `SELECT` only to the
row's own candidate or the owning academy — a corporate buyer had no RLS
path at all to its own employees' exam outcomes. Fixed via two new,
narrowly-scoped, additive `SELECT` policies reachable only through that
corporate's own `employee_training_assignments` row, in migrations
`20261226100000_analytics_corporate_exam_visibility` and
`20261226100100_analytics_corporate_enrollment_visibility`. Proven by
`test/integration/analytics.spec.ts` (5), including the specific case that
a second, uninvolved corporate sees zero rows for the first corporate's
results.

## 3. Part C — External Integrations (outbound webhooks)

A new `IntegrationsModule` (`src/modules/integrations/`):
`WebhookSubscriptionsService` (full CRUD per scope — academy/corporate/
platform — secret generated server-side, shown in full only on creation,
redacted everywhere else to `...<last 4 chars>`), `WebhooksDispatchService`
(matches active subscriptions by exact event-type membership, including a
platform-wide catch-all; creates a `WebhookDelivery` row per match;
enqueues one job per delivery), `WebhooksProcessor` (real delivery, HMAC-
SHA256-signed `${timestamp}.${body}` plus a unique delivery id, rethrow-
unless-last-attempt retry).

A hand-written SSRF guard (`src/common/security/ssrf-guard.ts`) resolves
the target hostname itself, rejects any private/loopback/link-local/CGNAT/
documentation/multicast address for both IPv4 and IPv6 (including
IPv4-mapped IPv6), and pins the actual TCP connection to the exact
validated address via a custom `lookup` passed to Node's `http`/`https`
request options — closing the DNS-rebinding window a naive "check then
reconnect" approach would leave open. An SSRF rejection is terminal
immediately, never retried, since no retry makes a bad URL safe.

New migration `20261226110000_webhook_integrations`: `WebhookSubscription`/
`WebhookDelivery` tables, a `CHECK` constraint tying `ownerType` to exactly
one of academy/corporate/neither, RLS (a platform-owned row, both ids null,
is reachable only via `AdminPrismaService`'s BYPASSRLS, the same precedent
every other platform-only table uses). Applied live; confirmed 12 new
routes mapped and the `webhooks` queue registered on a live boot.

Event dispatch was wired into the same 4 real business-event call sites
Part A already wired for notifications (academy approve/reject/suspend/
terminate, corporate employee invite/training assignment) — demonstrating
genuine adoption, not a standalone demo.

Tests: `test/unit/ssrf-guard.spec.ts` (31, fully offline), `test/unit/
webhook-signing.spec.ts` (4), `test/integration/webhooks.spec.ts` (6).

## 4. Part D — Final System Hardening

**Production build-path bug, found and fixed.** `tsconfig.build.json` still
compiled `prisma/**/*.ts`/`scripts/**/*.ts` alongside `src/**/*.ts` (both
run only via `ts-node` directly, never from `dist/`), pushing `tsc`'s
inferred `rootDir` to the project root and producing `dist/src/main.js`/
`dist/src/worker.js` instead of the flat paths `package.json`'s
`start:prod`/`worker:prod` and the `Dockerfile`'s `CMD` lines expect. Fixed
by excluding both directories from the build config — verified with
`rm -rf dist && npm run build` producing the correct flat paths, then
smoke-booting both `dist/main.js` and `dist/worker.js` against the real
dev database/Redis. The worker boot surfaced a **second, real bug** this
same fix exposed: `QueueWorkerModule` registers `CorporateEmployeesService`
as a bare provider (not via `CorporateModule`), and Part C's new
`WebhooksDispatchService` constructor dependency on it was missing from
that provider list — a genuine `Nest can't resolve dependencies` boot
failure, fixed by adding it.

**A real Prometheus-format `/api/v1/metrics` endpoint**, built with
`prom-client` (default Node.js process/event-loop metrics only — no
business counters were invented, since none were named in the brief).
Found and fixed a real bug while building it: the platform's global
`ResponseInterceptor` would have wrapped the response in the standard
`{success, data, meta}` JSON envelope, unreadable by a real Prometheus
scraper; the handler now uses `@Res()` non-passthrough to write the raw
exposition-format body directly for this one route only — confirmed live
via `curl` that `/metrics` returns raw text and `/ready` is unaffected.

**A real test-suite reliability issue, found and fixed with genuine
hardening changes, not test-only workarounds.** `npm run test`/`npm run
test:e2e` intermittently failed under this machine's default (16-way)
parallelism — a different, unrelated, pre-existing file failed each repeat
run, every one passing individually, ruling out a logic regression.
Root-caused to Prisma's interactive-transaction defaults (5000ms timeout,
2000ms `maxWait`) being exceeded under real connection-pool contention
(confirmed via an exact log line and direct latency measurement). Fixed by
(1) raising `transactionOptions` to `{timeout: 10000, maxWait: 5000}` on
all three Prisma client wrappers — real production headroom, not a test
hack — and (2) capping `vitest.config.ts`/`vitest.e2e.config.ts`'s
`poolOptions.forks.maxForks` at 2, matched to GitHub Actions' own 2-core
runners. Stable across 4 consecutive full `npm run test` and 2 consecutive
full `npm run test:e2e` runs afterward.

**A new cross-module "golden path" e2e journey test** added to
`test/e2e/platform-admin.e2e-spec.ts`: a platform integrator registers a
webhook subscription, then the existing academy suspend/terminate HTTP
lifecycle (Milestone 04) is replayed, proving Part C's dispatch pipeline
really observes a pre-existing business event fired by completely
different, pre-Milestone-15 code — not just the integration test that
constructs `WebhooksDispatchService` directly. Building it surfaced a
correct, pre-existing design detail worth documenting rather than a bug:
an academy registered directly by a Platform Admin (no self-service
application, no bootstrapped owner) never fires the `approve`-path
notification/webhook, since both dispatch call sites are already correctly
gated on there being an applicant/owner to notify.

**The dedicated RBAC-guard 403 test flagged as missing in this milestone's
own progress notes was written**: `test/e2e/platform-admin.e2e-spec.ts`
now asserts a Candidate-only token is rejected with 403 on
`platform-admin/analytics/overview` and `platform-admin/webhook-subscriptions`
(the two newest platform-scope permissions), and
`test/e2e/academies.e2e-spec.ts` asserts an Academy Manager (who holds
`an.view` but not `webhook.manage`) is rejected with 403 on the academy's
own `webhook-subscriptions` route — the same `PermissionGuard` code path
every other permission in the system is already enforced by, now proven
for Milestone 15's own additions too.

**RLS/RBAC audit, `npm audit` triage, rate-limiting/audit-logging spot
review, CI/CD review, DB integrity review, and the final security
assessment** — all documented in full in
`FINAL_TESTING_AND_QUALITY_REPORT.md` and `FINAL_DATABASE_DOCUMENTATION.md`
rather than duplicated here. Headline findings: 76 of 103 tables have real,
enforced RLS, with the remaining 27 either inert-RLS platform-only tables
or two scoped, approval-pending recommendations (extending RLS to
`users`/`academies`/`corporate_accounts`); all 43 `npm audit` findings
trace to dev-tooling-only packages or require an explicitly-approved
NestJS major-version bump, with zero reachable in production today.

**Proposed, not implemented**: `BACKUP_AND_DISASTER_RECOVERY.md` — RPO/RTO
targets and a backup strategy, proposed for the user's approval per the
brief's own instruction never to invent an agreed value.

## 5. Part E — Final Documentation

Six capstone documents, all new this milestone:
`FINAL_BACKEND_ARCHITECTURE.md`, `FINAL_DATABASE_DOCUMENTATION.md`,
`FINAL_API_DOCUMENTATION.md`, `PRODUCTION_DEPLOYMENT_GUIDE.md`,
`FINAL_TESTING_AND_QUALITY_REPORT.md`, `FINAL_BACKEND_COMPLETION_REPORT.md`
(the 15-milestone matrix). Each states plainly where it supersedes or
merely complements the original pre-implementation design docs
(`BACKEND_ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `API_SPECIFICATION.md`),
which are kept as a historical record, not deleted or silently
contradicted.

## 6. Final verification

- `npx tsc --noEmit`, `npx eslint --max-warnings=0`, `npx prettier --check`,
  `npm run build` — all clean.
- `npm run test` — **324 passed / 1 skipped (325)**.
- `npm run test:e2e` — **121 passed / 0 failed (121)**.
- Live API boot: every Part A/B/C/D route and queue confirmed mapped, no
  errors. Live worker boot: every queue including `webhooks` confirmed
  listening, no errors (after the `QueueWorkerModule` fix in §4).
- `curl` against the live API confirmed `/api/v1/metrics` returns raw
  Prometheus text and `/api/v1/ready` is unaffected.

## 7. Acceptance criteria and stop condition

The brief's 27 Final Acceptance Criteria are addressed in full in
`FINAL_BACKEND_COMPLETION_REPORT.md` §3, grouped by Part rather than
reproduced item-by-item here. Per the brief's own Final Stop Condition:
this milestone is complete and fully verified; Milestone 16 has not been
started or invented; work stops here and awaits the user's explicit review
and approval.
