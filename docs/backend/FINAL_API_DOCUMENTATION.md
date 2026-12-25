# Final API Documentation (as built, Milestones 01–15)

As-built counterpart to `API_SPECIFICATION.md` (the pre-implementation
design). The real, generated Swagger/OpenAPI document is always the
authoritative per-field reference — it is served at the API's own
`/api/docs` (or wherever `SwaggerModule.setup` is mounted in `main.ts`) from
the live `@ApiTags`/`@ApiOperation`/DTO decorators, so it can never drift
from the actual request/response shape the way a hand-written spec can.
This document is the map of *what exists and where*, not a field-by-field
reference.

## 1. Conventions, unchanged since Milestone 02

- Base path `/api/v1` on every route.
- Every success response is wrapped by the global `ResponseInterceptor`:
  `{ success: true, data: <payload>, meta: { requestId, timestamp } }`.
  The one exception is `GET /api/v1/metrics` (Milestone 15), which returns
  a raw Prometheus-format text body instead, by design.
- Every error response goes through `AllExceptionsFilter`: a consistent
  shape, sanitized to a generic message for any unexpected (non-`HttpException`)
  error, with the real error logged server-side only.
- Pagination: `?page=&pageSize=` on every list endpoint, via the shared
  `PaginationQueryDto`/`paginate()` helper — never a bespoke shape per
  module.
- Authorization: `Authorization: Bearer <JWT>` on every route except those
  explicitly marked `@Public()` (health, metrics, auth callback routes).
- A denied permission or tenant-ownership check returns 403 and never
  reveals whether the underlying resource exists (`RBAC_DESIGN.md`'s "hide
  existence" rule) — confirmed by dedicated tests at nearly every module
  boundary.

## 2. Route surface by scope (462 route handlers across 71 controllers)

**Platform-admin** (`/api/v1/platform-admin/...`, `@AllowCrossTenant` +
`@RequirePermission`): academies (lifecycle: register/approve/reject/
request-information/activate/suspend/terminate/history), users (incl. bulk
import), corporate accounts, certifications, certification authorities,
question banks/questions, products, orders, invoices, payments, refunds,
payouts, commission rules, coupons, subscription plans, subscriptions,
entitlement overrides, financial reports, audit logs, dashboard overview,
notification templates, AI prompt templates/usage/blueprint-discovery,
**analytics** (Milestone 15 Part B), **webhook-subscriptions** (Milestone
15 Part C).

**Academy-scoped** (`/api/v1/academies/:academyId/...`, `TenantGuard` +
per-route `@RequirePermission`): profile/settings/workspace/onboarding,
members/staff/roles, candidates, certifications/certification-associations,
question banks/questions/question-imports, examinations (incl. blueprints →
sections → questions), products, payouts, financial-reports, AI
(blueprint-discovery/analysis/question-generation/quality-review/
evaluation-suggestions), audit-logs, subscription, **analytics**,
**webhook-subscriptions**.

**Corporate-scoped** (`/api/v1/corporate/:corporateId/...`, same guard
pattern): profile, departments, employees (incl. roles, bulk import),
campaigns, assignments, entitlement-allocations, orders, invoices, reports/
financial-reports, subscription, **analytics**, **webhook-subscriptions**.

**Candidate/self-service** (`/api/v1/me/...`, `/api/v1/candidates/me/...`,
`/api/v1/sessions/:sessionId/...`): profile, academies, examinations/
sessions/answers/submit, results, **notifications**/notification-preferences,
**analytics**.

**Cross-cutting, no scope prefix**: `/api/v1/auth`, `/api/v1/health`,
`/api/v1/ready`, `/api/v1/metrics` (Milestone 15), `/api/v1/certifications`,
`/api/v1/certification-authorities`, `/api/v1/subscription-plans`,
`/api/v1/commerce/products`, `/api/v1/commerce/webhooks` (Milestone 12's
**inbound** payment-provider webhook receiver — unrelated to, and not to be
confused with, Milestone 15's **outbound** webhook-subscriptions/
webhook-deliveries framework above, despite the similar name).

## 3. Milestone 15's new surface in detail

- `GET/POST /api/v1/{platform-admin,academies/:academyId,corporate/:corporateId}/webhook-subscriptions`,
  `PATCH .../:subscriptionId` (enable/disable), `GET .../:subscriptionId/deliveries`
  (most recent 100). The signing secret is returned in full only from the
  `POST` response; every other read redacts it to `...<last 4 chars>`.
- `GET /api/v1/{platform-admin,academies/:academyId}/analytics/overview`,
  `GET /api/v1/corporate/:corporateId/analytics/overview`,
  `GET /api/v1/me/analytics/overview` — read-only, no mutation routes.
- `GET/PATCH /api/v1/me/notification-preferences`,
  `GET /api/v1/me/notifications`, `GET/PATCH /api/v1/platform-admin/notification-templates`.
- `GET /api/v1/metrics` — Prometheus exposition format, `@Public()`, same
  caveat as everywhere else in this document set: no topology exists in
  this repository to restrict it to an internal network at the proxy/
  firewall layer — that is a deployment-time decision, not a code change.

## 4. Known, accepted inconsistency

`commerce/webhooks` (inbound, Milestone 12) and the new
`*/webhook-subscriptions` (outbound, Milestone 15) share the word "webhook"
but are unrelated systems serving opposite directions of data flow. No
rename was done — Milestone 12's route is live, documented, and tested;
renaming it was out of this milestone's scope and would be a breaking API
change requiring its own approval. Flagged here so nobody confuses the two
while reading the route table.
