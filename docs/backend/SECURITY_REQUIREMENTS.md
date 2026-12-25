# Security and Non-Functional Requirements

Companion: `RBAC_DESIGN.md` §4 (enforcement pattern), `BACKEND_ARCHITECTURE.md` §5 (auth stack), `DATABASE_DESIGN.md` §11 (connection-pooling/tenant-context mechanism this document's §2/§23 reference), `MILESTONE_01_ARCHITECTURE_DECISIONS.md` (Decision 1 — Corporate carries identical requirements to Academy throughout this document). The frontend has **zero** real security today — every item below is new, not a hardening of something that exists (`MILESTONE_8_FINAL_INTEGRATION_REPORT.md` §11, §15 already state this plainly: the frontend's checks "demonstrate the intended rules and are not security").

## 1. Authentication

- Argon2id password hashing (memory-hard, resistant to GPU cracking), minimum cost parameters per OWASP current guidance.
- JWT access tokens, 15-minute expiry; refresh tokens rotated on every use, stored httpOnly/secure/sameSite=strict, revocable (denylist in Redis).
- MFA (TOTP) optional per-account, enforceable per-role (recommend mandatory for all Platform Admin roles).
- Account lockout after 10 failed attempts within 15 minutes, with exponential backoff, not a permanent lock without recovery path.

## 2. Authorization

- Every endpoint declares its required permission explicitly (`RBAC_DESIGN.md` §2); there is no "authenticated = authorized" default anywhere.
- Tenant isolation enforced at application, database (RLS) and test layers (`RBAC_DESIGN.md` §4; see §23 below for the specific test matrix) — **equally for Academy and Corporate tenants** (Decision 1: Corporate is not a reduced-rigor tenant model).
- Self-review/cross-approval rules (`RBAC_DESIGN.md` §5) enforced server-side, since the frontend's equivalent checks are client-only and trivially bypassed via devtools.
- **Connection-pooling hazard (owner decision §2.D), stated here as a security requirement, not only a design note:** tenant context (`app.current_academy_id`/`app.current_corporate_id`) is set with `SET LOCAL` inside a single Prisma interactive transaction per request/job, never with session-level `SET` — because the application's connection pool reuses physical connections across different tenants' requests, a session-level setting would leak one tenant's context into the next request served by the same connection. This is not a theoretical concern: it is the specific, named failure mode that makes RLS alone insufficient and is why `DATABASE_DESIGN.md` §11 exists. Code review and CI must reject any raw `SET app.current_*` (non-`LOCAL`) anywhere in the codebase.

## 3. Password and credential security

- Passwords never logged, never returned in any API response, never emailed in plaintext (reset flow uses a time-limited, single-use token).
- Secrets (DB credentials, JWT signing keys, payment gateway keys) in a secrets manager (e.g. AWS Secrets Manager/Vault), never in source control or plain environment files checked into the repo.

## 4. Session security

- `user_sessions` records real device/IP/location per login; "sign out everywhere" revokes every refresh token for a user.
- Session fixation prevented by issuing a new token pair on every privilege change (e.g. role assignment takes effect only after re-authentication or token refresh, not mid-session silently).

## 5. API rate limiting

- Per-IP and per-account limits on `/auth/*` (aggressive, e.g. 10/min) and on write endpoints generally (e.g. 100/min per account); read endpoints more permissive. 429 responses per `API_SPECIFICATION.md` §0.
- Separate, stricter limits on exam-attempt endpoints to deter automated answer-scraping (`/attempts/:id/responses`), balanced against legitimate autosave frequency.

## 6. Input validation

- Every request body validated against a schema (NestJS + `class-validator`/Zod) before reaching business logic — rejecting unknown fields, not just checking required ones (closes a class of mass-assignment bugs the frontend's typed-but-unchecked objects can't catch).
- File uploads validated by content-sniffed MIME type (not just extension), size-capped, and stored outside the web root (S3), never executed.

## 7. SQL injection prevention

- Prisma's parameterized queries by default; any raw SQL (if ever needed for a reporting query) must use parameterized `$queryRaw` with no string interpolation of user input — enforced by a lint rule banning template-literal raw queries.

## 8. Cross-site scripting protection

- API returns JSON only, never renders user content as HTML server-side, so classic reflected/stored XSS is primarily a frontend concern — but the API still sanitizes/escapes any field later rendered as HTML by the frontend (question `content.text`, moderation case content, storefront copy) is documented as **frontend's responsibility to escape on render**, with the API adding a `Content-Security-Policy` header on any HTML it does serve (e.g. API docs page).

## 9. CSRF protection

- Not required for the token-based (Bearer) API itself (CSRF targets cookie-authenticated requests); **is** required for the refresh-token cookie flow — `sameSite=strict` plus a double-submit CSRF token on the `/auth/refresh` endpoint specifically, since that one endpoint is cookie-driven.

## 10. CORS

- Explicit allow-list of the frontend's deployed origins (no `*` in production); credentials (`Access-Control-Allow-Credentials`) enabled only for the known frontend origin, needed for the refresh cookie.

## 11. Secure file uploads

- Pre-signed, time-limited S3 upload/download URLs; virus scanning before a document is marked `verified`-eligible; academy verification documents and question media are the two upload surfaces found in the audit.

## 12. Payment webhook verification

- Gateway signature verification (e.g. Stripe's `Stripe-Signature` header) on every `/payments/webhook` call, rejecting unsigned/mis-signed payloads with 400 before any processing.
- **Idempotency (owner decision §2.C):** the event id is inserted into `processed_webhook_events` (`DATABASE_DESIGN.md` §8) in the same transaction as the side effect it triggers; a duplicate delivery's insert fails on the primary key, the transaction rolls back, and no side effect (crediting an academy's earnings, creating an entitlement) runs twice. This applies identically to subscription-payment webhooks (Decision 4) and candidate/corporate purchase webhooks.

## 13. Sensitive information protection

- PII (email, phone, address, payment method metadata) encrypted at rest where the database provider doesn't already guarantee it (column-level encryption for bank-account/payout-destination fields specifically, since those are the most sensitive field found in the audit — `PayoutMethod.masked`).
- API responses never include password hashes, full payout bank details (masked only), or another candidate's attempt data.

## 14. Audit logging

- `audit_logs` is append-only (no UPDATE/DELETE grant on the application DB role for that table), covers every state-changing action (`DATABASE_DESIGN.md` §9), and specifically closes the frontend-documented gap that template actions were only in version history, not Audit Logs.

## 15. Backup and recovery

- Automated daily Postgres backups with point-in-time recovery (WAL archiving), tested restore procedure at least quarterly, S3 versioning enabled on the file-storage bucket.

## 16. Database transaction management

- Multi-table writes that must be atomic (purchase chain, template publish, exam publish) run inside explicit Prisma `$transaction` blocks with `SERIALIZABLE` or `REPEATABLE READ` isolation where race conditions are plausible (duplicate-purchase check, concurrent payout approval).

## 17. Examination session integrity

- Server-authoritative timer (not client-reported elapsed time); server-side evaluation using the server clock; attempt state transitions (`in_progress`→`submitted`) are one-way and idempotent (a duplicate submit call is a no-op, not a second evaluation).
- Question/answer-key payloads never sent to the client before they may be shown (per `MILESTONE_8_FINAL_INTEGRATION_REPORT.md` §15's own stated gap: "answers never sent to the browser before they may be shown").

## 18. Concurrent examination attempts

- A candidate cannot open two simultaneous `in_progress` attempts on the same entitlement (unique partial index); concurrent requests to start an attempt are serialized by the same duplicate-check pattern as purchases.
- Two browser tabs with different roles overwriting each other's changes (a known frontend limitation) is closed server-side by optimistic concurrency (`updated_at`/version column checked on write) on shared editable resources (question drafts, exam drafts, template drafts).

## 19. Performance

- Pagination mandatory on all list endpoints (`API_SPECIFICATION.md` §0); no endpoint returns an unbounded collection (the frontend's 1,496-row `txns` seed is a preview of real-world transaction volume).
- Database indexes on every FK and every column used in a tenant-scoping `WHERE` clause; materialized/rollup tables (`candidate_performance`, `academy_analytics`) refreshed async rather than computed per request.

## 20. Availability

- Horizontally scalable API (stateless, JWT/Redis-backed sessions); health-check endpoint (`/healthz`) for load-balancer and container-orchestrator probes; graceful shutdown draining in-flight requests before process exit.

## 21. Monitoring

- Structured logs + traces + metrics per `BACKEND_ARCHITECTURE.md` §9; alerting on error-rate spikes, queue backlog (discovery jobs/payouts), and failed-login spikes (brute-force indicator).

## 22. Multi-tenant SaaS-specific risks identified

| Risk | Mitigation |
|---|---|
| Cross-tenant data leakage via a forgotten `WHERE academy_id=`/`WHERE corporate_id=` clause | Application guard + database RLS, both mandatory, tested per endpoint (§23) — identical requirement for both tenant types |
| **Stale tenant context leaking across a reused pooled connection** (owner decision §2.D) | `SET LOCAL`-in-transaction only, never session-level `SET`; see §2 above and `DATABASE_DESIGN.md` §11 |
| **Background worker processing jobs for multiple tenants in sequence retains a stale "current tenant"** | Each job handler opens its own transaction and sets context from the job payload at the start — no process-level "current tenant" variable (`DATABASE_DESIGN.md` §11.4) |
| Noisy-neighbor: one academy's or corporate account's heavy report query starves others | Query timeouts, read replicas for analytics, rate limits per tenant |
| Privilege escalation via role self-assignment | `role.manage` never assignable to a role that can also assign itself that permission without a platform-scoped actor in the chain; Template Reviewer specifically cannot hold `certification.template.create` (`RBAC_DESIGN.md` §1.1) |
| Template/exam immutability bypass via direct DB access or a forgotten endpoint | DB-level trigger (not just API check), §4 of `BUSINESS_LOGIC.md` |
| Payment/subscription webhook replay/spoofing | Signature verification + idempotency via `processed_webhook_events`, §12 above |
| Tenant enumeration via sequential/guessable ids | `text` cuid/ULID ids, never auto-increment integers (`DATABASE_DESIGN.md` conventions) |
| **Privileged cross-tenant reporting role (`app_admin`, `DATABASE_DESIGN.md` §11.5) becoming a general-purpose bypass** | Connected to only from specifically-reviewed platform-level service methods, never from the general request-handling connection pool; code review treats any new use of this role as a security-relevant change |
| **Polymorphic `orders.buyer_*`/`subscriptions.subscriber_*` resolving to the wrong tenant table** | Enforced by the `BEFORE INSERT/UPDATE` trigger (`DATABASE_DESIGN.md` §12), tested explicitly (a corporate-buyer order can never resolve `buyer_id` into the `users` table and vice versa) |

## 23. Required test coverage for tenant isolation

For every tenant-scoped endpoint listed in `API_SPECIFICATION.md`: a CI-run test creates Academy A and Academy B **and** Corporate X and Corporate Y, authenticates as a user scoped to one of them, and asserts that every attempt to read/write another tenant's resource id returns `404` (never `403` with a body revealing the resource exists, and never `200`). This is run with identical rigor for Academy and Corporate (Decision 1) — no reduced test matrix for either. Equivalent tests for candidates (candidate A can never reach candidate B's attempts/results, regardless of whether either candidate's entitlement originated from a personal purchase or a corporate assignment).

**Additional required test (owner decision §2.D):** a connection-pool-reuse regression test — open a transaction as Academy A, commit, then immediately (same pooled connection, forced via the test harness) open a transaction as Academy B and assert that `current_setting('app.current_academy_id')` is unset or errors rather than returning Academy A's id. This specifically tests the hazard named in §2 above, not just the steady-state RLS policy.
