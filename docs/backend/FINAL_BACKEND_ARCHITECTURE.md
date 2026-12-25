# Final Backend Architecture (as built, Milestones 01–15)

This is the as-built counterpart to `BACKEND_ARCHITECTURE.md` (the pre-implementation
design doc) — what the system actually is after 15 milestones, not what was
originally proposed. Where the two differ, this document is the authority;
`BACKEND_ARCHITECTURE.md` is kept only as a historical record of the original
reasoning. See `FINAL_BACKEND_COMPLETION_REPORT.md` for the milestone-by-milestone
history and `MILESTONE_01_REPORT.md`–`MILESTONE_15_REPORT.md` for day-one detail
on any one piece.

## 1. Shape

A single NestJS 10 modular monolith, exactly as originally designed (§1 of the
design doc) — no module was ever extracted into a separate service. 382
TypeScript source files, ~36,000 lines, organized as one NestJS module per
feature area under `src/modules/`:

`identity` (auth/users/roles), `academies`, `candidates`, `questions`,
`examinations`, `evaluation`, `commerce`, `finance`, `subscriptions`,
`corporate`, `platform-governance`, `platform-administration`, `ai`,
`notifications` (M15 Part A), `analytics` (M15 Part B), `integrations` (M15
Part C, outbound webhooks). Cross-cutting concerns live outside `modules/`:
`src/auth` (guard chain), `src/common` (security, interceptors, filters,
rate-limiting, health/metrics, pagination, DTOs), `src/prisma` (the three
Prisma client wrappers below), `src/queue` (BullMQ wiring for both the API
and worker processes).

## 2. Two deployable entrypoints, one codebase

- `src/main.ts` → `dist/main.js` — the HTTP API (NestJS `AppModule`).
- `src/worker.ts` → `dist/worker.js` — a separate Node process that boots a
  minimal Nest application context around `QueueWorkerModule` only, running
  every BullMQ `Processor` in the system (bulk/question/employee import,
  examination timeout, evaluation, subscription lifecycle, commerce,
  AI blueprint/question-generation/quality-review/evaluation-suggestion,
  notifications, webhooks). The API process only *enqueues* jobs; it never
  runs a processor itself, so a slow/failing job can't block a request
  thread. Both share the same compiled `dist/` output — `tsconfig.build.json`
  excludes `scripts/`/`prisma/` precisely so `tsc`'s inferred `rootDir`
  stays `src/`, keeping these two paths stable (Milestone 15 Part D fixed a
  regression where they had drifted to `dist/src/main.js`/`dist/src/worker.js`).

## 3. Request lifecycle (API process)

For every request, in this order:

1. **`pino-http`** — structured request logging, a `req.id` correlation id.
2. **`helmet`** — security headers (CSP, HSTS, etc. — see `main.ts`).
3. **`ThrottlerGuard`** (global `APP_GUARD`, Milestone 03) — Redis-backed, so
   the limit is shared across every API process, not per-process. A single
   generous default (100 req/60s) applies everywhere; sensitive routes
   tighten it per-route with `@Throttle(...)`.
4. **`AuthGuard`** — verifies the JWT (via JWKS, Keycloak in real deployments,
   a locally-generated key pair in tests — see `test/support/test-jwt.ts`),
   resolves the caller to a real `User` row (JIT-provisioning on first sight),
   attaches `AuthenticatedUser` to the request. `@Public()` routes skip this.
5. **`TenantGuard`** — resolves `academyId`/`corporateId` from the request
   path, confirms the caller actually belongs to that tenant (unless
   `@AllowCrossTenant()`, reserved for platform-admin routes), and is the
   gate that decides which GUC (`app.current_academy_id`/
   `app.current_corporate_id`) the request's own service layer will later
   set via `TenantContextService.withTenantContext`.
6. **`PermissionGuard`** (`@RequirePermission(...)`) — checks the caller's
   resolved role(s) *for that tenant* against the required permission
   string. Denials return 403 and (per `RBAC_DESIGN.md`'s "hide existence"
   rule) never leak whether the underlying resource exists.
7. Controller → service → one of the three Prisma clients below.
8. **`ResponseInterceptor`** — wraps every success in `{success, data, meta}`
   (`meta.requestId`/`meta.timestamp`). The one deliberate exception is
   `GET /api/v1/metrics` (Milestone 15 Part D), which uses `@Res()`
   non-passthrough to write a raw Prometheus-format body, since that
   envelope would make it unreadable by a real scraper.
9. **`AllExceptionsFilter`** — the single place that turns any thrown error
   into a response, sanitizing unexpected (non-`HttpException`) errors to a
   generic message in the client-facing body while logging the real stack
   server-side.

## 4. Tenant isolation: RLS is the real boundary, not just app code

Three separate Prisma client wrappers, intentionally never interchangeable:

- **`PrismaService`** — connects as the schema-owning Postgres role. Used
  only for infrastructure (health checks, migrations, seeding, a few
  explicitly cross-cutting reads). Never used for tenant data.
- **`TenantPrismaService`** (`app_user` role, `NOBYPASSRLS`) — the ordinary
  runtime connection. Every tenant-scoped read/write goes through
  `TenantContextService.withTenantContext({userId, academyId?, corporateId?}, fn)`,
  which opens one transaction, issues `SET LOCAL app.current_academy_id = ...`
  (and/or `app.current_corporate_id`) as its first statement, then runs the
  caller's queries inside that same transaction — `SET LOCAL` so the GUC
  never leaks onto a pooled connection's next, differently-scoped request.
  The table's own Postgres RLS policy (`academy_id = current_setting(...)`)
  is the actual enforcement; application code could have a bug and RLS still
  holds.
- **`AdminPrismaService`** (`app_admin` role, `BYPASSRLS`) — reserved for
  genuinely platform-wide or system-triggered operations that are already
  gated by an application-level permission check: platform-admin reads
  across every tenant, audit-log writes, notification/webhook dispatch
  (which must succeed regardless of the *triggering* request's own tenant
  context).

Of 103 model-backed tables, 76 have `ENABLE`+`FORCE ROW LEVEL SECURITY` with
real policies (verified by grep across every migration as part of Milestone
15 Part D's hardening pass). The other 27 fall into two groups, both
intentional, not oversights:

- **Platform-only / pre-tenant / global-reference tables** — academies
  *before* they have an owner (`academy_applications` and its documents/
  events), plan/coupon/commission-rule/notification-template/AI-prompt-
  template catalogues, `categories`/`industries` (public reference data),
  `permissions`/`role_permissions` (the RBAC catalogue itself), bulk-import
  job/row tracking, reconciliation records, `webhook_events` (Milestone 12's
  *inbound* payment-webhook log — not to be confused with Milestone 15
  Part C's *outbound* `webhook_deliveries`), `user_sessions`. All reached
  exclusively via `AdminPrismaService`, so RLS would be redundant — BYPASSRLS
  ignores it regardless.
- **`users` and `academies`/`corporate_accounts` themselves** — see
  `FINAL_TESTING_AND_QUALITY_REPORT.md` §"RLS/RBAC audit" for the full
  reasoning and the explicit, flagged-for-approval recommendation to extend
  RLS onto the two tenant-root tables as defense-in-depth.

## 5. Notifications, analytics and webhooks (Milestone 15)

- **Notifications** (`NotificationsModule`): a provider-abstraction
  (`NotificationProviderRegistry` → in-app, real SMTP via `nodemailer`),
  versioned templates (`NotificationTemplate`/`NotificationTemplateVersion`),
  per-user preferences, `NotificationsService.send()` as the single call
  site every other module uses, delivered asynchronously via the
  `notifications` BullMQ queue with real exponential-backoff retry.
- **Analytics** (`AnalyticsModule`): four read-only overview endpoints
  (platform/academy/candidate/corporate), each scoped through the same
  three-client pattern as every other module — no new data-access pattern
  was invented for this milestone.
- **Webhooks** (`IntegrationsModule`): outbound delivery only. A business
  event anywhere in the system calls `WebhooksDispatchService.dispatch()`,
  which matches active `WebhookSubscription` rows by exact event-type
  membership (academy-scoped, corporate-scoped, and platform-wide
  catch-all subscriptions all considered), creates one `WebhookDelivery`
  row per match, and enqueues one job on the `webhooks` queue.
  `WebhooksProcessor` signs the payload (`HMAC-SHA256("${timestamp}.${body}")`,
  Stripe-style), and delivers it through Node's own `http`/`https` modules
  with a hand-written SSRF guard (`src/common/security/ssrf-guard.ts`) that
  resolves the hostname itself, rejects any private/loopback/link-local/
  CGNAT/documentation/multicast address (IPv4 and IPv6, including
  IPv4-mapped IPv6), and pins the actual TCP connection to the exact
  validated address — closing the DNS-rebinding window a "check then
  reconnect" approach would leave open. An SSRF rejection is terminal on
  the very first attempt; every other failure retries with exponential
  backoff up to `MAX_WEBHOOK_ATTEMPTS`.

## 6. Observability

- **Logging**: `pino`/`nestjs-pino` everywhere, structured, with a
  correlation id per request.
- **Health**: `GET /api/v1/health` (liveness — process up, no dependency
  checks, never fails during a dependency outage) and `GET /api/v1/ready`
  (readiness — real PostgreSQL + Redis checks via `@nestjs/terminus`).
- **Metrics** (Milestone 15 Part D): `GET /api/v1/metrics`, a real
  Prometheus-format scrape endpoint (`prom-client`, default Node.js
  process/event-loop metrics). No custom business counters were added —
  none were named in the brief, and the registry is there for a future
  milestone to extend without touching the endpoint itself.
- **Audit**: `AuditService.record(...)` is called from 69 of the 79 files
  that import it, covering every state-changing action this audit pass
  spot-checked (role assignment, platform-admin decisions, webhook
  subscription CRUD, corporate/academy lifecycle transitions).

## 7. Infrastructure the system actually depends on

PostgreSQL 16, Redis (BullMQ + the rate-limiter's shared storage), an
S3-compatible object store (pre-signed URLs only, never proxied bytes
through the API), SMTP (real `nodemailer` delivery), and Keycloak as the
JWT issuer (tests substitute a locally-generated key pair — see
`MILESTONE_03_REPORT.md` §1.2/§5 — so no e2e test needs a reachable
Keycloak). Nothing in Milestone 15 introduced a new piece of
infrastructure beyond what Milestones 02–14 already established.
