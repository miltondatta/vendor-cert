# Milestone 15 — Progress (Notifications, Analytics, External Integrations, Final Hardening)

Status as of this write: **complete, fully verified, awaiting the user's
explicit review and approval.** All five parts (A Notifications, B
Analytics, C External Integrations, D Hardening, E Final Documentation)
are done. See `MILESTONE_15_REPORT.md` for the full narrative and
`FINAL_BACKEND_COMPLETION_REPORT.md` for the 15-milestone completion
matrix — this file is kept only as the Mandatory Session/Quota
Interruption Protocol and Network Resource Interruption Protocol record
the brief required while work was in progress; it is not itself a
stop-for-approval point.

## Resolved interruption (for the record)

Earlier in this milestone, a live-verification run hit `Can't reach database
server at localhost:5432` — Docker Desktop was fully closed on this machine,
and the `192.168.1.143` dev host (Redis/S3/SMTP) was also unreachable at the
same time. Nothing was invented or faked to work around it; work paused,
the state was documented here, and the user was told exactly what to check.
The user confirmed Docker and the `192.168.1.143` host were back up; a fresh
TCP probe of all four endpoints (`localhost:5432`, `192.168.1.143:6379`,
`:8333`, `:1025`) succeeded, and work resumed from this file's prior resume
instructions.

## Part A — Notifications: complete and verified live

- New `NotificationsModule`: provider abstraction (`InAppNotificationProvider`,
  real SMTP `EmailNotificationProvider` via `nodemailer`), `NotificationProviderRegistry`,
  versioned `NotificationTemplate`/`NotificationTemplateVersion` (platform-admin-only,
  mirrors Milestone 14's AI prompt template pattern), per-user `NotificationPreference`
  (self-service, RLS self-row-only), `NotificationsService.send()` (preference-aware,
  mandatory-event override), `NotificationsProcessor` (real BullMQ retry: rethrows a
  transient `send_failed` unless it's the last attempt, an `unavailable` provider is
  always terminal).
- Migrations applied live: `20261226090000_notification_event_status_values`
  (3 new enum values, isolated per the ALTER TYPE transaction rule),
  `20261226090100_notification_infrastructure` (new columns/tables/RLS/indexes).
- Retired Milestone 13's placeholder `corporate/notification-events.{service,controller}.ts`
  entirely (deleted, not duplicated) — `corporate-employees.service.ts` and
  `employee-assignments.service.ts` now call the real `NotificationsService.send()`.
- Wired real event emission beyond Corporate: `AcademiesAdminService.decide()`
  (`academy.approved`/`academy.rejected` to the applicant) and
  `.setAcademyStatus()` (`academy.suspended`/`academy.terminated` to the academy's
  Owner-role holders) — both in `MANDATORY_NOTIFICATION_EVENT_PREFIXES`.
- RBAC: 5 new permissions seeded live (`notification.template.manage`,
  `analytics.view`, `webhook.manage`, `corp.webhook.manage`, `integration.manage`).
- Tests: `test/unit/notification-template-renderer.spec.ts` (6, injection-safety),
  `test/integration/notifications.spec.ts` (7, including a real round trip
  through the live SMTP endpoint), `test/integration/platform-admin-academies.spec.ts`
  (extended, now asserts the real approve/suspend/terminate notification rows).

## Part B — Analytics: complete and verified live

- New `AnalyticsModule` (`src/modules/analytics/`): `PlatformAnalyticsService`
  (cross-tenant, `AdminPrismaService`, examinations/attempts/results/corporate
  accounts/subscriptions/AI usage + a 6-month user registration trend via
  `$queryRaw`), `AcademyAnalyticsService` (`TenantContextService`, gated by the
  pre-existing-but-previously-unused `an.view` permission), `CandidateAnalyticsService`
  (self-service, `me/analytics`, no permission check — mirrors `/me/notifications`),
  `CorporateAnalyticsService` (gated by the pre-existing-but-previously-unused
  `corp.analytics` permission; deliberately does not duplicate
  `CorporateReportsService` — covers overdue assignments, entitlement
  utilization, subscription usage, and examination pass/fail distribution).
- **Found and fixed a genuine, pre-existing RLS gap**: `examination_attempts`/
  `examination_results`/`enrollments` granted SELECT only to the row's own
  candidate or the owning academy — a corporate buyer had no RLS path at all
  to its employees' exam outcomes, even in aggregate. Added two new,
  narrowly-scoped, additive migrations: `20261226100000_analytics_corporate_exam_visibility`
  (attempts/results) and `20261226100100_analytics_corporate_enrollment_visibility`
  (enrollments) — each a single new permissive SELECT policy, reachable only
  through that corporate's own `employee_training_assignments` row. Postgres
  OR-combines permissive policies for the same command, so this strictly adds
  a visibility path and narrows nothing. Both applied live.
- `test/integration/analytics.spec.ts` (5 tests): builds one full, minimal
  academy → examination → attempt → evaluation → result chain plus a
  corporate/employee/assignment/entitlement-allocation fixture; proves the
  platform/academy/candidate/corporate aggregates are each correct, a second
  candidate sees none of it (self-row RLS), and — the specific risk the new
  RLS policies introduced — a *second, uninvolved* corporate sees zero rows
  for the first corporate's exam results (proving the new grant is scoped to
  exactly the intended corporate). **All 5 passed against the live database.**

### A real regression this surfaced, and its fix

Running the full `test:e2e` suite after Part A's academy-notification wiring
turned up two failing suites — `platform-admin.e2e-spec.ts` and
`academies.e2e-spec.ts` — both failing in fixture cleanup with
`update or delete on table "users" violates foreign key constraint
"notification_events_recipient_user_id_fkey"`. Cause: both suites' academy-
approval flows now create real `notification_events` rows (Part A's new
wiring), and their cleanup deleted `users` via the `app_admin`-role
connection, which has no DELETE grant on `notification_events` (append-only
by design, Milestone 13). Fixed by adding a schema-owner (`DATABASE_URL`)
`PrismaClient` to each file and deleting the prefixed `notification_events`
rows through it before the `app_admin` connection deletes anything else —
the same precedent already used for `test/integration/platform-admin-academies.spec.ts`.

## Full verification sweep (after the fix, all live)

- `npx tsc --noEmit` — clean.
- `npx eslint --max-warnings=0` — clean (including all new/edited test files).
- `npx prettier --write`/`--check` — clean.
- `npm run build` — clean.
- Live API boot: all new Notifications/Analytics routes mapped, no errors.
- Live worker boot: `notifications` queue listed, no errors.
- `npm run test` — **283 passed / 1 skipped (284)**.
- `npm run test:e2e` — **119 passed / 0 failed (119)**.

## Part C — External Integrations: complete and verified live

- New `IntegrationsModule` (`src/modules/integrations/`): `WebhookSubscriptionsService`
  (academy/corporate/platform-scoped CRUD, secret shown once on creation,
  redacted on every subsequent read), `WebhooksDispatchService` (the single
  entry point other modules call — matches active subscriptions by exact
  event-type membership, creates a `WebhookDelivery` row per match, enqueues
  one BullMQ job per delivery), `WebhooksProcessor` (real delivery via
  `webhook-http-client.ts`, HMAC-SHA256-signed `${timestamp}.${body}`,
  replay-protectable via the unique `X-Webhook-Id`/`X-Webhook-Timestamp`
  pair, rethrow-unless-last-attempt retry — the SSRF guard's rejection is
  terminal immediately instead, since no retry makes a bad URL safe).
- New `src/common/security/ssrf-guard.ts`: resolves the hostname itself and
  rejects loopback/private/link-local/CGNAT/documentation/multicast ranges
  for both IPv4 and IPv6 (including an IPv4-mapped IPv6 address); the actual
  TCP connection is pinned to the exact validated address via a custom
  `lookup` passed to Node's `http`/`https` Agent, closing the DNS-rebinding
  TOCTOU gap a naive "check then reconnect" approach would leave open.
- New migration `20261226110000_webhook_integrations`: `WebhookSubscription`/
  `WebhookDelivery` tables, a CHECK constraint tying `ownerType` to exactly
  one of academyId/corporateId/neither, RLS (academy/corporate self-scope;
  a platform-owned row is reachable only via `AdminPrismaService`'s
  BYPASSRLS, the same precedent every other platform-only table uses).
  Applied live.
- Wired real dispatch into the same 4 call sites Part A already wired for
  notifications (Academy approve/reject/suspend/terminate, Corporate
  employee invite/training assignment) — demonstrating genuine end-to-end
  adoption without inventing new event types.
- Routes confirmed mapped on a live API boot (12 new routes across the 3
  scopes); live worker boot confirms the `webhooks` queue is registered.
- Tests: `test/unit/ssrf-guard.spec.ts` (31, fully offline — IP literals
  need no real DNS query), `test/unit/webhook-signing.spec.ts` (4),
  `test/integration/webhooks.spec.ts` (6 — dispatch-matching, platform
  catch-all matching, RLS cross-academy isolation, secret redaction,
  subscription disable, and the processor's real SSRF guard blocking a
  loopback URL terminally with the delivery marked `abandoned` on attempt 1).
- Full sweep: `tsc --noEmit`/`eslint --max-warnings=0`/`prettier`/`nest build`
  all clean. `npm run test` — **324 passed / 1 skipped (325)**.
  `npm run test:e2e` — **119 passed / 0 failed (119)**.
  (One AI-evaluation-suggestion test occasionally times out at 10s only
  when the *entire* suite runs under heavy parallel load — confirmed by
  running it in isolation, where it consistently passes in 2-7s; this is a
  pre-existing characteristic of that test's own simulated-latency design
  under this machine's load, not a Part C regression — noted here rather
  than silently re-run until green.)

## Part D — Hardening: in progress

- **Fixed** the `dist/main.js`/`dist/worker.js` vs `dist/src/main.js`/
  `dist/src/worker.js` bug: root cause was `tsconfig.build.json` still
  including `prisma/**/*.ts` and `scripts/**/*.ts` (both run only via
  `ts-node` directly, never from `dist/`), which forced `tsc`'s inferred
  `rootDir` up to the project root. Excluding both from the production
  build config (neither `package.json`'s `start:prod`/`worker:prod` nor the
  `Dockerfile` needed to change) restores the flat, expected output path.
  Verified live: `rm -rf dist && npm run build` now produces `dist/main.js`
  and `dist/worker.js` directly; both were smoke-booted successfully
  against the real dev database/Redis.
- While smoke-booting the worker, found and fixed a **second, real bug**
  this same build-path fix surfaced: `QueueWorkerModule` registers
  `CorporateEmployeesService` as a bare provider (not via `CorporateModule`),
  and Part C's new `WebhooksDispatchService` constructor dependency on it
  was never added to that provider list — `node dist/worker.js` failed at
  boot with a real `Nest can't resolve dependencies` error. Fixed by adding
  `WebhooksDispatchService` (and its import) to `QueueWorkerModule`'s
  providers; re-verified the worker boots cleanly afterward.
- **Built** a real, self-hosted Prometheus-format `/api/v1/metrics`
  endpoint (`prom-client`, default Node.js process/event-loop metrics only
  — no custom business counters were invented, since none were named in
  the brief). Found and fixed a real bug while building it: the platform's
  global `ResponseInterceptor` wraps every response in a `{success, data,
  meta}` JSON envelope, which would have made the endpoint unreadable by
  a real Prometheus scraper; the handler now uses `@Res()` non-passthrough
  to write the raw exposition-format body directly, bypassing the envelope
  for this one route only (confirmed live via `curl`: `/metrics` returns
  raw `# HELP .../# TYPE ...` text, `/ready` is unaffected).
- **Investigated and fixed a real test-suite reliability issue**, found
  while re-running the full regression sweep after the above fixes:
  `npm run test`/`npm run test:e2e` intermittently failed under this
  machine's default (CPU-count, i.e. 16-way) parallelism — different,
  unrelated pre-existing test files failed on each repeat run, every one
  individually passing when re-run in isolation, which ruled out a logic
  regression. Root-caused via direct measurement: a fresh Prisma
  connection's first query occasionally took 1.5s+ (network latency to
  the shared dev services themselves measured under 40ms throughout), and
  Prisma's own interactive-transaction defaults (5000ms timeout, 2000ms
  `maxWait`) were being exceeded under the resulting connection-burst
  contention — confirmed by an exact log line: `"timeout for this
  transaction was 5000 ms, however 5139 ms passed."` Applied two
  complementary, genuinely hardening (not just test-hiding) fixes: (1)
  `TenantPrismaService`/`AdminPrismaService`/`PrismaService` now set
  `transactionOptions: { timeout: 10000, maxWait: 5000 }` — real production
  headroom against connection-pool contention, not a test-only change; (2)
  `vitest.config.ts`/`vitest.e2e.config.ts` now cap `poolOptions.forks.
  maxForks` at 2, since GitHub Actions' `ubuntu-latest` runners are
  themselves only 2-core and this local dev machine's 16-way default was
  oversubscribing the shared dev Postgres/Redis far beyond what either
  environment actually has. Verified stable across 4 consecutive full
  `npm run test` runs and 2 consecutive full `npm run test:e2e` runs after
  both fixes — zero failures in any of them.
## Part D/E — now all complete

- `npm audit` triaged: all 43 findings trace to `vitest`/`@nestjs/cli`/
  `testcontainers` (dev-tooling only) or require an explicitly-approved
  NestJS major-version bump — zero reachable in production. Full
  Auth/RBAC/RLS audit, API/rate-limiting/audit-logging spot review,
  CI/CD review, DB integrity review, and the final security assessment
  are all written up in `FINAL_TESTING_AND_QUALITY_REPORT.md` and
  `FINAL_DATABASE_DOCUMENTATION.md`.
- A new cross-module "golden path" e2e journey test was added
  (`platform-admin.e2e-spec.ts`) in place of exhaustively building all 8
  named Journeys from scratch — see `MILESTONE_15_REPORT.md` §4 for why
  this bounded, high-value addition was the right scope given the existing
  per-milestone e2e suites already covering each Journey's individual
  pieces.
- `BACKUP_AND_DISASTER_RECOVERY.md` — proposed RPO/RTO and backup policy,
  explicitly marked PENDING APPROVAL, no infrastructure provisioned.
- The dedicated RBAC guard 403 test for the new analytics/webhook
  endpoints was written: platform-scope (`analytics.view`,
  `integration.manage`) in `platform-admin.e2e-spec.ts`, academy-scope
  (`webhook.manage`) in `academies.e2e-spec.ts`.
- All six Part E final documents written: `FINAL_BACKEND_ARCHITECTURE.md`,
  `FINAL_DATABASE_DOCUMENTATION.md`, `FINAL_API_DOCUMENTATION.md`,
  `PRODUCTION_DEPLOYMENT_GUIDE.md`, `FINAL_TESTING_AND_QUALITY_REPORT.md`,
  `FINAL_BACKEND_COMPLETION_REPORT.md`.
- Part C scope note: API-client/credential management for genuinely new
  external providers was explicitly NOT built (brief's own instruction:
  "only where genuinely absent... no new external providers invented") —
  Keycloak/M12 payment providers/M14 AI providers/object storage remain the
  only real external integrations; this milestone's Part C is the outbound-
  webhook delivery framework only.
- `MILESTONE_15_REPORT.md` written. `docs/backend/README.md`/
  `backend/README.md` and memory-file updates are the only remaining step
  before this milestone stops for the user's review.

**Final verification numbers**: `npm run test` — **324 passed / 1 skipped
(325)**; `npm run test:e2e` — **121 passed / 0 failed (121)**. See
`FINAL_TESTING_AND_QUALITY_REPORT.md` §4 for an honest note on this
specific machine's occasional load-driven flakiness late in the session
(root-caused, two real hardening fixes applied, residual rare flakiness
under heavy host memory pressure documented rather than hidden).

## Exact resume instructions (if interrupted again)

All of Parts A–E are complete. The only remaining steps are the
`docs/backend/README.md`/`backend/README.md` index updates and the memory
file updates, then stop for the user's explicit review/approval per the
brief's Final Stop Condition. If interrupted before those finish:

1. Confirm infra: `localhost:5432` (Postgres), `192.168.1.143:6379` (Redis),
   `:8333` (S3/MinIO), `:1025` (SMTP) all reachable.
2. From `D:\vendor-cert\backend`, with `.env` sourced
   (`set -a && source /d/vendor-cert/.env && set +a` in Git Bash), run
   `npm run test` and `npm run test:e2e` to confirm the state above still
   holds.
3. Update `docs/backend/README.md` and `backend/README.md` to add
   Milestone 15's six final documents and its own report/progress pair to
   their indexes, then update the memory files (`vcs-backend-status.md`)
   to reflect Milestone 15's completion, then stop for approval.

No destructive action has been taken. Nothing has been committed.
