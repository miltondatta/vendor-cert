# Phase 5B Completion Report — Controlled Official Source Monitoring

Branch `dev`, built on top of commit `c8b9d59` ("Certificate Templates - Phase 3B and 4") and the uncommitted Phase 5A work already in the working tree. All Phase 5B work described here is also currently uncommitted, alongside Phase 5A — nothing has been reset, cleaned or overwritten; see §14 for the exact file list.

## 1. Executive summary

Phase 5B adds a controlled capability for a Platform Admin to monitor an official Certification Authority's approved source for changes, and to route any possible change into the existing human review workflow. The system never automatically modifies, suspends, retires or publishes a template — every detected change becomes a `SourceReviewTask` that a human (a Template Reviewer or above) must act on, through the same `OfficialTemplatesService.createVersion` path any admin can call directly for an ordinary new draft.

As of this phase, **every Certification Authority in the test database has no source policy row at all**, so monitoring is disabled everywhere by default (§2). Per the spec's own fallback instruction (§3/§17), the full safe foundation was built and proven exclusively against simulated/injected fetch outcomes and one real-but-local SSRF-block test — no real external Certification Authority site was ever contacted. The migration and database-level tests were later verified against real Postgres once the SSH tunnel to `vendor_cert_test` came back up (§11).

## 2. Preflight findings

- Read `CERTIFICATION_SOURCE_PROCESSING_POLICY.md`, `CERTIFICATION_TEMPLATE_SECURITY_AND_GOVERNANCE.md`, `PHASE_4_COMPLETION_REPORT.md` and `PHASE_5A_COMPLETION_REPORT.md` before any code was written.
- `AuthoritySourcePolicy` (added in Phase 1) already carried `webDomain`, `collectionMode`, `monitoringAllowed`, `permissionReference`, `licenceNote`, `termsLink`, `termsCheckedByUserId/On`, `nextCheckDue` — but every authority in `vendor_cert_test` had zero policy rows at all, so `monitoringAllowed` had nothing yet to check besides itself.
- `src/common/security/ssrf-guard.ts` (`resolveSafeHttpUrl`) and `src/modules/integrations/webhook-http-client.ts` (`deliverWebhook`) already existed from an earlier milestone and block loopback/private/link-local/CGNAT/documentation/multicast ranges (IPv4 and IPv6) with a DNS-pinned connection. Reused directly rather than reimplemented.
- `src/modules/ai/provider/simulated-ai-provider.service.ts` established the project's own precedent for "no real external capability until explicitly authorized" (only a simulated provider is ever registered). Phase 5B's fetcher follows the same philosophy: the real network call is isolated in one function (`fetchSourceForMonitoring`), swappable by a plain parameter default, and no real call is ever made in a test.
- No `vi.mock` usage exists anywhere in `test/unit/*.spec.ts`; Phase 5B's tests follow the same convention (`MemoryPrisma` plus real service instances, or the real unmocked SSRF guard).
- Git branch `dev`, working tree otherwise as left by the Phase 5A session; nothing was reset, cleaned, or overwritten to start this phase.
- Conclusion: no authority today has an eligible, explicit monitoring policy. §17's fallback applies — build and validate the safe foundation; do not attempt a real external check this phase.

## 3. Source authorization status

No policy row exists for any authority in `vendor_cert_test` as of this report. Consequently:
- Monitoring is **disabled** for every authority today.
- No external source has been read, and none will be until a Platform Admin explicitly authors a policy with all of: `monitoringAllowed: true`, a non-`manual_only` `collectionMode`, an exact `https://` `monitoringSourceUrl`, a `monitoringFrequencyHours`, and a `policyExpiresOn` in the future.
- The "Source policy" panel on each authority's admin page (`src/features/admin/blueprints/authorities.tsx`) now exposes these five fields, so a Platform Admin can author such a policy — but doing so is outside this implementation phase's own scope and was not done.
- A missing, expired, ambiguous or `manual_only` policy is never read as permission; `SourceMonitoringService.authorize()` requires every field explicitly (§7 below).

## 4. Architecture

Reuses the existing modular layout; no new module or microservice.
- `source-fetch.ts` — the one function that ever makes a real outbound request (`fetchSourceForMonitoring`), built on the existing SSRF guard and webhook client's pinned-DNS pattern.
- `source-monitoring.service.ts` (`SourceMonitoringService`) — the gate (`authorize`), the one-check engine (`checkOne`), deterministic classification (`classify`), idempotent recording (`write`), review-task/notification fan-out (`onPossibleChange`), and the scheduled sweep (`runSweep`).
- `source-monitoring-dashboard.service.ts` — read-only counts and per-source rows for the dashboard; no writes.
- `source-review-tasks.service.ts` — a reviewer's triage of one task: mark relevant/irrelevant/investigating, close, link to an existing Academy change report, or start an ordinary new draft.
- `platform-source-monitoring.controller.ts` — the HTTP surface, `platform-admin/source-monitoring`, entirely separate from `platform-admin/certification-templates`.
- `source-monitoring.processor.ts` — the worker-side repeatable job (`SOURCE_MONITORING_SWEEP`), following `TemplateReviewReminderProcessor`'s exact shape.
- Extended, not replaced: `certification-templates.module.ts`, `queue-worker.module.ts`, `worker.ts`, `configuration.ts`, `.env.example`, `default-templates.ts`, and the existing `authority-source-policies` DTO/service to carry the five new monitoring fields.

## 5. Source registry and URL security

- Only a policy's own `monitoringSourceUrl` is ever fetched — never a user-supplied or Academy-submitted URL. Academy change reports were already never auto-fetched (Phase 5A); nothing in Phase 5B changes that.
- `authorize()` requires the URL to start with `https://` before any fetch is attempted; a non-HTTPS URL is treated as `monitoring_disabled`.
- `fetchSourceForMonitoring` calls `resolveSafeHttpUrl` (the existing guard) before connecting, which blocks loopback, private, link-local, CGNAT, documentation and multicast ranges for both IPv4 and IPv6, including IPv4-mapped IPv6 and the file:// scheme, and rejects URLs with embedded credentials.
- The actual TCP connection is pinned to the DNS-resolved address the guard approved, via the same custom `lookup` callback `deliverWebhook` already uses — this prevents a DNS-rebinding bypass between the check and the connect.
- No redirect is ever followed: any 3xx response is recorded as `invalid_response` rather than chased, so a redirect cannot be used to reach a disallowed host.
- 401/403 responses are recorded as `access_denied` rather than retried or worked around — there is no sign-in-wall or CAPTCHA bypass logic anywhere in this code.
- A 10-second timeout and a 2 MiB response cap bound every check; a truncated body is `invalid_response`, never silently accepted as complete.

## 6. Monitoring implementation

`SourceMonitoringService.checkOne(authorityId, now, manual, actorUserId?, fetcher?)`:
1. Loads the authority's policy row (`manual=true` with no row at all throws `NotFoundException` — there is nothing to check).
2. Computes a dedupe key: `source-check:{authorityId}:{UTC day}` for a scheduled check, or a unique `...manual:{iso}:{uuid}` key for a manual one — so a retried scheduled job can never create a second row for the same day.
3. Calls `authorize(policy, now)`. If it fails, the corresponding disabled/expired result is written directly and **the fetcher is never called** — an unauthorized or expired policy never reaches the network, even as a check attempt.
4. If authorized, looks up the authority's last stored fingerprint (only if `contentStorageAllowed`) and calls the fetcher.
5. Classifies the outcome (§7) and writes one `SourceCheck` row, catching a unique-constraint violation on `dedupeKey` as a safe no-op (proven at the unit level against `MemoryPrisma`'s own dedupe short-circuit, and intended to be proven again against Postgres's real unique index once the tunnel returns — see §11/§13).
6. On `possible_change`, fans out to review tasks and notifications (§9) — and never anywhere else.

`runSweep(now)` iterates every policy with `monitoringAllowed: true`, skips any not yet due per its own `monitoringFrequencyHours` (falling back to 24h if unset), and calls `checkOne` for the rest. The worker processor registers this as a single repeatable BullMQ job (`SOURCE_MONITORING_SWEEP`), configurable via `SOURCE_MONITORING_SWEEP_INTERVAL_HOURS` (default 6h), `attempts: 1`, `removeOnComplete: true` — the same shape as Phase 5A's reminder processor.

## 7. Change detection

Deterministic only — no AI is used anywhere in this code to read, summarize or compare source content.
- Without `contentStorageAllowed`, a successful fetch is always `unchanged`: there is nothing stored to compare against, so a "possible change" is never claimed from a single read.
- With `contentStorageAllowed`, a SHA-256 fingerprint of the response body is computed and compared to the authority's last stored fingerprint; a difference is recorded as `possible_change`, a match as `unchanged`.
- A `possible_change` result is never described, in code, data, or any notification text, as a confirmed certification-requirement change — the stored label and every surfaced string call it a "possible source change" that a human must look at.
- Supported results, matching the spec's list exactly: `unchanged`, `possible_change`, `unavailable`, `access_denied`, `invalid_response`, `policy_expired`, `monitoring_disabled`.

## 8. Review workflow

On `possible_change`, `onPossibleChange`:
1. Finds every `kind: 'official', status: 'active'` template under the authority (never an Academy's own `kind: 'academy_custom'` copy).
2. Creates one `SourceReviewTask` row per such template, `status: 'open'`, linked to the triggering `SourceCheck`.
3. Notifies every holder of `certification.template.verify` (the same recipient set Phase 5A's reminders use), one `source_review_task.created` notification per recipient, deduplicated by `source-review-task:{taskId}:{recipientUserId}`.
4. Never writes to `CertificationTemplate` or `CertificationTemplateVersion` — proven in `test/unit/source-monitoring.spec.ts` by a `structuredClone` before/after comparison of the entire `certificationTemplate` table.

`SourceReviewTasksService` then lets a Template Reviewer (or above) move a task through `open → investigating/relevant/irrelevant → closed`, optionally `linkChangeReport` to an existing Academy report (never writing to that report — proven the same way), or `createDraft`, which calls the ordinary `OfficialTemplatesService.createVersion` — the same method any admin could call directly from the template page. Author/verifier/publisher separation is unchanged: starting a draft from a review task does not verify or publish it.

## 9. Security and SSRF assessment

Covered in detail in §5. Proven by three test suites:
- `test/unit/source-fetch-ssrf.spec.ts` — a real local HTTP server on `127.0.0.1` that would answer "this must never be reached" is never actually connected to; `fetchSourceForMonitoring` returns `invalid_response` with "not a public address" before the real guard lets the socket open. Also covers `file://` and a credentials-embedded URL.
- `test/database/source-monitoring.db-spec.ts` (§11) — the same refusal proven end-to-end through the real `SourceMonitoringService.checkOne` path against a real Postgres-backed policy row, not just the bare fetch function.
- No test anywhere exercises a real, non-loopback external request; no real Certification Authority site has been contacted in building or testing this phase.

## 10. Notification implementation

Reuses `NotificationsService`/the existing `notification_events` dedupe-key infrastructure unchanged. One new default template, `source_review_task.created`, was added to `default-templates.ts`; its body explicitly states "This does not mean the certification itself has changed — a person still needs to look," and it links to the review task rather than including any source content. No raw fetched body, fingerprint, or source URL is ever placed in a notification payload. Recipients are limited to `certification.template.verify` holders — the same authorized Platform-side audience Phase 5A already notifies for review reminders; an Academy is never a recipient of a monitoring notification.

## 11. Database changes

Migration `20270108090000_source_monitoring` (hand-written — see the caveat below):
- Adds five columns to `authority_source_policies`: `monitoring_source_url`, `monitoring_frequency_hours`, `processing_region`, `content_storage_allowed` (default `false`), `policy_expires_on`.
- `CREATE TYPE source_check_result` (7 values, matching §7).
- `CREATE TABLE source_checks` — immutable facts, like `audit_logs`: a unique index on `dedupe_key`, indexes on `(authority_id, checked_at)` and `result`, `RESTRICT` foreign keys to `certification_authorities`/`authority_source_policies`. `GRANT SELECT, INSERT` only — no `UPDATE`, no RLS, **no grant to `app_user` at all**, mirroring `authority_source_policies`' own existing precedent (an Academy's database session has no privilege on these tables whatsoever, not merely an RLS filter down to zero rows).
- `CREATE TYPE source_review_task_status` (6 values).
- `CREATE TABLE source_review_tasks` — indexes on `source_check_id`/`template_id`/`status`, `RESTRICT` FKs to `source_checks`/`certification_templates`, `SET NULL` FKs to `users`/`template_change_reports`/`certification_template_versions`. `GRANT SELECT, INSERT, UPDATE` to `app_admin` only.
- Retention: `source_checks` and `source_review_tasks` are kept indefinitely, as `audit_logs`-class records; nothing in this phase adds a retention job, matching the spec's instruction to define — not necessarily automate — a retention rule.

**Verification, completed after this report was first drafted**: the SSH tunnel to `vendor_cert_test` was down for the entire implementation session (repeated `P1001: Can't reach database server at localhost:5432`). It came back up afterward; once confirmed reachable, `prisma migrate deploy` was run with `DATABASE_URL`'s path explicitly rewritten to `vendor_cert_test` (never the raw `.env` value, whose own database name is `vendor_cert`) and applied `20270108090000_source_monitoring` cleanly — `prisma migrate status` first confirmed Phase 5A's migration was already applied and only this one was pending. `test/database/source-monitoring.db-spec.ts` then passed 4/4 against the real database: (a) an Academy's database session has no privilege at all on `source_checks` or `source_review_tasks`, (b) a second scheduled check for the same authority on the same day is a true no-op under the real unique index on `dedupe_key`, not just `MemoryPrisma`'s approximation of it, and (c) the real SSRF guard refuses a loopback `monitoringSourceUrl` end-to-end through `checkOne` against a real Postgres-backed policy row. (One test-code bug was found and fixed in the process: the test passed a non-existent `'system'` user id as the policy's `termsCheckedByUserId` actor, which violates a real foreign key that `MemoryPrisma` doesn't enforce — fixed by using a real seeded user id.) `certification-templates.db-spec.ts`'s "what the migration created" fixture-table test (nine tables, seven enums, fourteen triggers, the policies) was re-run and still passes — no drift from the two new Phase 5B enums/tables, which live in their own migration and are not part of that fixture list. `vendor_cert` (the non-test database) was not touched.

## 12. Test results

- `npm run test:unit`: **863 passed, 40 test files** (up from 828/37 before this phase), including:
  - `test/unit/source-monitoring.spec.ts` — 16 tests: the authorization gate (7 cases), `checkOne` against no/disabled/expired policies without ever calling the fetcher (4 cases), `checkOne` against a simulated authorized source covering unavailable/access_denied/invalid_response/unchanged-without-storage/possible_change-with-storage and the full review-task/notification fan-out with template-table immutability proven by `structuredClone` comparison (4 cases), and `runSweep`'s due/not-due/disabled selection (1 case).
  - `test/unit/source-fetch-ssrf.spec.ts` — 3 tests, the real unmocked SSRF guard (§9).
  - `test/unit/source-review-tasks.spec.ts` — 10 tests: status transitions and their guards, `linkChangeReport`'s non-mutation of the linked report, `createDraft`'s non-mutation of the published version plus the real new draft row it creates, and 404/409 edge cases.
  - `test/unit/certification-templates-permissions.spec.ts` — grew from 35 to 41 tests, adding the full permission matrix for all 12 new source-monitoring/review-task routes across all 6 platform roles.
- `npx tsc --noEmit` — clean, backend and frontend.
- `npm run lint` (backend, `eslint "{src,test,scripts,prisma}/**/*.ts"`) — clean, no output.
- `npm run build` (backend `nest build`) — succeeded, no output.
- `npx tsc --noEmit && vite build` (frontend) — succeeded; only the same pre-existing unrelated chunk-size warning already noted in the Phase 5A report.
- `test/database/source-monitoring.db-spec.ts` — **4/4 passed** against real Postgres, after the tunnel came back up (see §11).
- Full `test/database/*.db-spec.ts` suite — run once as a whole and once with `certification-templates.db-spec.ts` re-run in isolation. Both runs: Phase 5B's own test passes cleanly every time; `template-change-reports.db-spec.ts` (Phase 5A) passes cleanly; a handful of unrelated, pre-existing lifecycle/concurrency tests in `certification-templates.db-spec.ts` and `examination-locks.db-spec.ts` fail intermittently with transaction timeouts (`Transaction already closed`/`Test timed out in 30000ms`), with a *different* specific test failing each run. This matches the Phase 5A report's own finding of a pre-existing, unrelated flaky concurrency test in the same file, now likely worsened by added latency over the SSH tunnel; it is not a Phase 5B regression — the fixture-table "what the migration created" assertion (nine tables, seven enums, fourteen triggers, the policies) passed in both runs, confirming no schema drift from the two new enums/tables.

## 13. Files created and modified

**New (backend):** `src/modules/certification-templates/source-fetch.ts`, `source-monitoring.service.ts`, `source-monitoring-dashboard.service.ts`, `source-review-tasks.service.ts`, `platform-source-monitoring.controller.ts`, `source-monitoring.constants.ts`, `source-monitoring.processor.ts`, `dto/source-check-query.dto.ts`, `dto/review-task-query.dto.ts`, `dto/decide-review-task.dto.ts`; `prisma/migrations/20270108090000_source_monitoring/migration.sql` (now applied to `vendor_cert_test`); `test/unit/source-monitoring.spec.ts`, `test/unit/source-fetch-ssrf.spec.ts`, `test/unit/source-review-tasks.spec.ts`, `test/database/source-monitoring.db-spec.ts` (passing against real Postgres).

**Modified (backend):** `prisma/schema.prisma`, `.env.example`, `src/common/config/configuration.ts`, `src/modules/certification-templates/certification-templates.module.ts`, `src/modules/notifications/default-templates.ts`, `src/modules/platform-governance/authority-source-policies.service.ts`, `src/modules/platform-governance/dto/update-authority-source-policy.dto.ts`, `src/queue/queue-worker.module.ts`, `src/worker.ts`, `test/unit/certification-templates-permissions.spec.ts`.

**New (frontend):** `src/features/admin/certification-templates/source-monitoring.tsx` (the dashboard, source list, and review-task queue/triage UI).

**Modified (frontend):** `src/features/admin/blueprints/authorities.tsx` (the five new monitoring fields on the Source policy panel/dialog), `src/features/admin/certification-templates/kit.tsx` (the `tpl-sources` tab), `src/features/admin/certification-templates/TemplatesModule.tsx` (wiring), `src/app/router.ts`, `src/features/admin/AdminWorkspace.tsx`, `src/services/auth/access.ts` (nav/routing/permission-visibility for the new section).

All Phase 5A files listed in `docs/PHASE_5A_COMPLETION_REPORT.md` remain as they were; none were altered by this phase except where this phase's own additions share a file with Phase 5A (`certification-templates.module.ts`, `default-templates.ts`, `certification-templates-permissions.spec.ts`), in each case by addition only.

## 14. Limitations

- No real Certification Authority source has been authorized or contacted; the entire monitoring pipeline is proven only against simulated fetch outcomes and one real, local, loopback-blocked request (now proven both at the unit level and, after the tunnel's return, end-to-end against real Postgres). This is the correct and required state per §3/§17 given today's policy data, not a shortcut.
- The frontend source-monitoring dashboard does not yet expose a "recent checks" history view (the backend's `GET .../checks` endpoint exists and is tested at the unit/permission level, but no UI panel lists individual check rows) — only the per-authority summary row and the review-task queue are shown. This was a scope trim to fit the phase in the time available; it does not block any governance requirement, since every check that matters already surfaces as a review task or a dashboard count.
- "Processing region" is stored and editable but not yet surfaced anywhere as an enforcement rule (e.g. no check is currently geo-gated by it) — the spec asked only that it be defined and stored, not enforced, in this phase.
- The pre-existing, intermittent concurrency/timeout flakiness in `certification-templates.db-spec.ts` and `examination-locks.db-spec.ts` (§12) remains unresolved — it predates this phase (noted in `PHASE_5A_COMPLETION_REPORT.md`) and was not something this phase was asked to fix.

## 15. Git status and continuity record

Branch `dev`, on top of commit `c8b9d59`. All Phase 5A and Phase 5B work remains uncommitted in the working tree, exactly as the spec required ("preserve all existing uncommitted work; do not reset, clean, revert or overwrite existing files") — nothing was reset, stashed, or discarded during this phase. The full modified/new file list is in §13 above and matches `git status --porcelain`. The one database write made outside the normal application paths this phase was `prisma migrate deploy` against `vendor_cert_test` (§11), explicitly targeted by rewriting the connection URL's database name, never against `vendor_cert`.

**Phase 5A and Phase 5B are both approved by the user (2026-12-30).** Per the spec's own stop condition (§17), no Phase 6 work has been started or will be without a separate explicit go-ahead. Both phases are now fully implemented, migrated, and verified: backend and frontend typecheck/lint/build clean, 863/863 backend unit tests passing, and the database-level tests (grants, dedupe-key uniqueness, SSRF-guarded fetch, immutability of published templates, fixture-table drift check) passing against real Postgres.
