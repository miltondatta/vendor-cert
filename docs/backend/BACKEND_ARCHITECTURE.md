# Backend Architecture

Companion: `BACKEND_CODEBASE_AUDIT.md` (findings this design responds to), `DATABASE_DESIGN.md`, `API_SPECIFICATION.md`, `MILESTONE_01_ARCHITECTURE_DECISIONS.md` (Decisions 1 and 5, reflected in §1 and new §14 below).

## 1. Overall shape: modular monolith

**Recommendation: a single deployable service, internally organized into modules that mirror the audited feature areas, not microservices.**

| Criterion | Modular monolith | Microservices | Why monolith wins here |
|---|---|---|---|
| Team size | One backend team starting from zero | Needs per-service ownership | No team split exists yet |
| Transaction integrity | Purchase → entitlement → transaction → commission must be one ACID unit (business rule §2.17–18) | Needs sagas/outbox | A monolith gets this for free with one DB transaction |
| Tenant isolation | Enforced in one query layer, testable in one place | Must be re-proven per service | Simpler to audit (security rule §8) |
| Operational cost | One deploy, one on-call rotation | N deploys, service mesh, distributed tracing | Team of unknown size; avoid premature ops burden |
| Future extraction | Modules with clean boundaries (own tables, own service class) can be split later if one module (e.g. Examination Delivery, for scale) genuinely needs it | — | Keep the option without paying for it now |

Internal module boundaries (one NestJS/Express "module" each, own folder, own Prisma schema section, no cross-module raw SQL): `identity`, `platform-governance` (industries/taxonomy/authorities/templates/discovery-jobs), `academies` (org, team, RBAC), `questions`, `examinations`, `candidates`, `commerce` (purchases/entitlements), `finance` (commission/payouts), `subscriptions` (shared Academy/Corporate engine, Decision 4), `corporate` (**required, Decision 1** — accounts, departments, employees, entitlement units, assignments, campaigns; shares its RBAC and subscription plumbing with the `identity` and `subscriptions` modules rather than duplicating either), `notifications`, `audit`.

## 2. Framework

**Recommendation: Node.js + TypeScript + NestJS.**

| Option | For | Against |
|---|---|---|
| **NestJS (chosen)** | Opinionated module system that matches the boundary above 1:1; built-in DI, guards (maps directly to RBAC), interceptors (maps to audit logging), first-class OpenAPI generation | Heavier than Express for a small team |
| Express + a hand-rolled module convention | Lighter, more control | Reinvents what Nest gives free; the team would hand-build guards/interceptors/DI that bugs could hide in |
| Fastify | Faster raw throughput | Same reinvention problem as Express; speed is not the current bottleneck |
| Django / Python | Batteries-included, great admin screens | Would strand the existing TypeScript domain types (`src/types/*.ts`) — rewriting them in Python duplicates the whole type-audit |

TypeScript end-to-end also means the `Repository<T>` / entity-type contracts already defined on the frontend (`src/data/repositories/types.ts`, `src/types/*.ts`) can be the starting vocabulary for backend DTOs — not shared code, but shared *shape*, which keeps the frontend integration milestones honest.

## 3. Database

**Recommendation: PostgreSQL 16, accessed through Prisma ORM.**

| Option | For | Against |
|---|---|---|
| **PostgreSQL (chosen)** | Relational integrity for financial data (business rule §2.17–18), native JSONB for the variable-shaped fields the audit found everywhere (`Config`, `BlueprintField<T>`, `Content` per question type), row-level security usable as a second tenant-isolation layer, mature partitioning for exam-attempt history at scale | — |
| MongoDB | Natural fit for the many document-shaped seed collections (127 of 198 are documents, not records) | Weak multi-table transactions for the purchase→commission chain; the platform's own financial-integrity rule argues against it |
| MySQL | Also relational | Weaker JSON/partial-index support than Postgres for the blueprint provenance model |

**Prisma** over TypeORM/Drizzle/Knex: generates types that compose naturally with NestJS DTOs, has first-class migration tooling (needed for template-version immutability and schema evolution across 12+ domains), and its schema file is a good human-readable second draft of `DATABASE_DESIGN.md`. Drizzle is a reasonable alternative if the team prefers SQL-shaped queries; not chosen because Prisma's migration story is more mature today.

JSONB columns are used **only** where the audit found genuinely variable shape per row (question `content` varies by `QType`; exam `Config.evaluation`/`rules`; blueprint `BlueprintField<T>` envelopes) — never as a substitute for real columns on frequently-queried or financially significant fields.

## 4. API style and the repository boundary

**REST, `/api/v1`, resource-oriented**, not GraphQL: the audited frontend is built around per-screen reads of a handful of fixed shapes (not ad-hoc client-composed queries), so GraphQL's main benefit — flexible client-driven shape — isn't needed, and REST keeps the OpenAPI/versioning/caching story simpler for a first backend.

The frontend's existing `Repository<T>` / `DocumentRepository<T>` interfaces (`src/data/repositories/types.ts`) were built, per `DATA_ARCHITECTURE.md` §4, so that "callers depend only on `Repository<T>`... to move to a server later, implement those interfaces over the API." **This is the intended seam.** The backend API's resource shapes should be designed so that a thin HTTP-backed implementation of `Repository<T>`/`PersistenceAdapter` can replace `BrowserPersistenceAdapter` without the screens changing — this is a frontend-integration-milestone concern, but the API spec in this document set is written with that constraint in mind (predictable CRUD shapes per resource, consistent id fields).

## 5. Authentication and authorization

- **Authentication:** JWT access tokens (short-lived, 15 min) + rotating refresh tokens (httpOnly cookie), issued by the `identity` module. Password hashing with `argon2id`. MFA (TOTP) as an optional second factor per the existing `mfa: boolean` field the frontend already models on `AdminUser`/`Member` — today unenforced, becomes real.
- **Authorization:** NestJS Guards evaluate a permission string (e.g. `question.create`, `academy.approve`) against the caller's resolved role(s) **for the tenant resolved from the request path** (a caller may hold roles in several tenants at once — `RBAC_DESIGN.md` §3), **and** a tenant guard checks `academyId`/`corporateId` ownership on every record-scoped route. See `RBAC_DESIGN.md` for the full permission catalogue and enforcement pattern.
- Session/device records (`UserSessions`) are real rows, not the frontend's display-only `SessionsSeed` list, so "sign out everywhere" and audit trails work.

## 6. File storage

**Recommendation: S3-compatible object storage** (AWS S3, or MinIO self-hosted for on-prem/dev), accessed through pre-signed URLs — never proxying file bytes through the API process. Needed for: academy verification documents (`AppDoc`), question media/images (`Item.image`), storefront branding assets (logo/favicon/banner), exported reports. Virus scanning (ClamAV or a managed equivalent) on upload before a document is marked available to reviewers.

## 7. Background processing

**Recommendation: BullMQ on Redis.** Needed for: AI Blueprint Discovery research jobs (already modeled as async jobs with steps in `BlueprintDiscoveryJob`), payout batch processing, scheduled exam publication (`Availability.mode === 'scheduled'`), notification fan-out, commission recalculation on rule changes, scheduled report generation. A queue (not cron-only) because discovery jobs and payouts both have the "pending → running → done/failed, with retries" shape already present in the frontend's own types.

Every job handler that touches a tenant-scoped table opens its own Prisma transaction and sets `app.current_academy_id`/`app.current_corporate_id` via `SET LOCAL` at the start of that transaction, exactly as an API request does — a worker process handles jobs for many different tenants over its lifetime, so there is no process-level "current tenant" to rely on (`DATABASE_DESIGN.md` §11.4, `SECURITY_REQUIREMENTS.md` §2/§22).

## 8. Caching

**Redis**, same instance class as the queue (separate logical DB/namespace): session/refresh-token denylist, rate-limiting counters, read-through cache for the certification template catalogue and taxonomy (both admin-curated, read-heavy, rarely written — exactly §6's "industry taxonomy" and "certification templates" from the business rules), exam-session hot state during an active attempt (to avoid a DB round-trip per answer autosave, with periodic flush to Postgres for durability).

## 9. Logging, monitoring, audit

- **Structured logs:** `pino`, JSON lines, correlation id per request (propagated from an `X-Request-Id` header or generated).
- **Audit log:** a first-class Postgres table (`audit_logs`), not a log line — because business rule §2.18 requires examination/evaluation records to be auditable and the brief's security section requires "complete and unchangeable" audit logs including template actions (a gap the frontend audit found: template actions today are only in version history, not Audit Logs). Every write to a tenant-scoped or financially significant table goes through a service-layer audit hook, not ad-hoc calls scattered in controllers.
- **Monitoring:** OpenTelemetry traces + Prometheus metrics; Sentry (or equivalent) for error aggregation. Dashboards: request latency per module, exam-attempt submission latency (time-sensitive), queue depth, DB connection pool saturation.

## 10. API documentation

**OpenAPI 3.1**, generated from NestJS decorators (`@nestjs/swagger`), published at `/api/v1/docs`. `API_SPECIFICATION.md` is the human-curated version of the same contract; the two must not drift — any manual edit to one needs the other updated in the same change.

## 11. Testing framework

**Vitest** for unit/integration tests (faster than Jest, ESM-native, and the frontend's `validate:data`/`validate:workflows` scripts already establish a "pure function + assertion" testing culture that Vitest fits directly). **Supertest** for HTTP-level API tests against an in-memory/test-container Postgres. **Testcontainers** to spin up real Postgres/Redis in CI rather than mocking the database — tenant-isolation bugs are exactly the kind of thing an ORM mock would hide.

## 12. Deployment architecture

- **Containerized** (Docker), one image for the API process, deployed behind a load balancer; horizontally scalable because sessions live in Redis/JWT, not in-process memory.
- **Separate worker process** for the BullMQ queue consumers (same codebase, different entrypoint) so a spike in discovery-job or payout processing doesn't starve API request handling.
- **Managed Postgres** (RDS or equivalent) with automated backups and point-in-time recovery (business rule: backup and recovery, §11).
- **Environments:** dev → staging → production, with migrations gated by CI (Prisma `migrate deploy`, never `db push` outside local dev).
- **Frontend stays a static build** served from a CDN; it talks to the API over HTTPS. No change to the Vite/React stack is implied by any of this — the audit found nothing in the frontend that needs a different frontend architecture, only a real backend behind the existing `Repository<T>` seam.

## 13. Why not change the frontend stack

The brief asks whether the existing frontend stack should be retained. Nothing in the audit argues for a change: Vite/React/TypeScript/Tailwind is a standard, well-supported stack, the app already separates data access behind repository interfaces, and a rewrite would re-introduce exactly the kind of terminology/parity risk the Academy-terminology migration (`MILESTONE_2_TERMINOLOGY_MIGRATION.md`) had to manage once already. Retained as-is; this milestone's output is additive (a new `backend/` or sibling repo/service), not a frontend change.

## 14. AI Blueprint Discovery — provider abstraction (Decision 5)

Discovery jobs run against a `DiscoveryProvider` interface (`research(certificationId, templateId): Promise<DiscoveryFindings>`), not a concrete AI SDK call. This milestone implements and ships exactly one provider — `SimulatedDiscoveryProvider`, which returns deterministic, already-known-shape findings for test/demo purposes — and no other. Selecting, configuring or paying for a real AI provider (and the credentials that would require) is explicitly out of scope and deferred to a later commercial/AI-integration milestone (`BACKEND_MILESTONE_PLAN.md`); nothing in this document set should be read as having chosen one. The interface boundary exists precisely so that swapping in a real provider later is a new class behind the same interface, not a schema or API change — `discovery_jobs`/`discovery_job_attempts` (`DATABASE_DESIGN.md` §2) are provider-agnostic by construction. Whatever provider is used, a job can only ever produce a `draft`-status `certification_template_versions` row (Workflow J, `WORKFLOW_DESIGN.md`); no code path lets a discovery job set `status='published'` or `status='verified'` directly.
