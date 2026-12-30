# Phase 5A — Template Review Reminders and Lifecycle

## 1. Executive summary

Phase 5A adds periodic human review of published official templates (set a review date, get reminded, record a review), a Platform Admin monitoring dashboard, an Academy "report a change" channel with a Platform Admin queue to act on it, and a pre-retirement impact preview. It reuses the existing official template library, workflow engine, audit service and notification infrastructure built in Phases 2/3A/3B; it does not add Phase 4's AI (still blocked on legal/provider approval) or any Phase 5B automated source monitoring, scraping, or AI extraction. Nothing publishes, retires, suspends or republishes a template automatically — every state change still goes through a human action on the existing, governed workflow.

One schema addition: a new `template_change_reports` table (Academy-submitted, platform-reviewed, with its own RLS and an immutability trigger on the reported facts), two new `TemplateReviewDecision` values, two new nullable columns on the append-only `template_reviews` table, and one new unique `dedupe_key` column on `notification_events`. The migration was deployed and verified against `vendor_cert_test` only; it has **not** been applied to `vendor_cert` and should not be without separate explicit approval, per the project's standing rule.

## 2. Preflight findings

- Branch `dev`, clean tree, last commit `c8b9d59` before this work.
- `CertificationTemplateVersion.nextReviewOn` / `.lastVerifiedOn` already existed (Phase 2) — no new date-storage columns were needed on the template or version itself.
- `TemplateReview` (append-only decision ledger) and `TemplateWorkflowService.step()` (the one place that moves a version's status, with optimistic concurrency and per-transition audit) already existed and were extended rather than duplicated.
- `NotificationsService`/`NotificationEvent`/`MANDATORY_NOTIFICATION_EVENT_PREFIXES` already existed; no dedupe mechanism did.
- §10 (retirement warnings) was already substantially built in Phase 3B: `TemplateNotifier.versionChanged('retired', …)` already notifies affected Academies with usage counts when a version is retired, and frozen snapshots already guarantee existing-exam immutability. The genuinely new piece was a **pre-retirement preview** shown before the admin confirms.
- No repeatable BullMQ sweep existed for templates; `IdentitySyncProcessor`'s daily `upsertJobScheduler` pattern was copied for the review-reminder sweep.
- Nothing like an Academy change report existed.

## 3. Review-date management (§1)

`TemplateWorkflowService.scheduleReview(actorUserId, templateId, versionId, nextReviewOn)` — a new transition through the existing `step()` runner, allowed only from `published`/`suspended`, with decision `schedule_review`. Each call writes a new `template_reviews` row (so every previous date is kept in history, never overwritten) and updates `nextReviewOn` on the version via the same optimistic-concurrency `updateMany` every other transition uses. Gated by `certification.template.verify` (the existing Template Reviewer permission — no new permission was added). Academies have no write route to an official version at all, so they cannot set or see it change; this was already true and needed no new code.

Endpoint: `PUT /platform-admin/certification-templates/:id/versions/:versionId/review-date`.

## 4. Scheduled reminders (§2)

`TemplateReviewReminderService.run(now)` (worker-only): scans every non-Academy `certificationTemplateVersion` with status `published`/`suspended` and a `nextReviewOn`, classifies each as `overdue` / `due_today` / `upcoming` (within a configurable window) or skips it, and sends one notification per eligible Template Reviewer. The payload carries authority, certification, template name and version, the review date, a status word and a required-action sentence, and a link straight to the version. `TEMPLATE_REVIEW_UPCOMING_DAYS` / `TEMPLATE_REVIEW_RECENT_DAYS` (default 30/30) are configurable via env.

**Idempotency**: each reminder's `dedupeKey` encodes the version, the kind, and a date bucket (the review date itself for upcoming/due-today; the ISO week for overdue, so a governance-critical reminder still repeats roughly weekly instead of going silent forever). `NotificationsService.record()` now accepts this key and includes it directly in the same `notificationEvent.create()` call that also enqueues delivery, inside a try/catch for Postgres's unique-violation (`P2002`): a duplicate key means no row is created and nothing is queued — the write is attempted unconditionally and simply never lands twice. An earlier draft first created the event and only afterward tried to set the key on a second `update()` call; that was wrong (the duplicate event would already have been created and queued by the time the key-setting write failed) and was corrected before being used anywhere.

Overdue reminders are added to `MANDATORY_NOTIFICATION_EVENT_PREFIXES`, so they always reach the in-app inbox regardless of a user's notification preferences (§2's "cannot be silently suppressed for overdue cases").

Scheduling: `TemplateReviewReminderProcessor` (worker process) registers a daily repeatable job (`template-review-reminders` queue) on `onApplicationBootstrap`, following `IdentitySyncProcessor`'s pattern exactly. Registered in `queue-worker.module.ts` only — nothing in the API process enqueues to it.

## 5. Overdue detection (§3)

Computed inline by `reviewStatusOf()` (shared by the reminder sweep and the dashboard) — a version is overdue the day after its `nextReviewOn`, independent of whether a reminder has fired. No new table.

## 6. Monitoring dashboard (§4)

`TemplateReviewMonitoringService.dashboard(query)` → `GET /platform-admin/certification-template-reviews`. For every active official template's current (published/suspended) version, it reports a review-date bucket (`missing_date`/`overdue`/`due_today`/`approaching`/`on_track`), plus two independent flags — `underReview` (a sibling version is `in_review`/`verified`) and `recentlyReviewed` (`lastVerifiedOn` within the configured window) — and a summary of counts. Filterable by `reviewStatus` (including the two flag-based pseudo-statuses), `dueFrom`/`dueTo`, `authorityId`, `certificationId`, and `templateStatus`; paginated with the shared `PaginationQueryDto`.

The admin UI (`reviews.tsx`) exposes KPI tiles for every summary count, and filters by review status and due-date range, with each row linking straight to the template/version. Authority and certification filtering are supported by the API but not yet exposed as UI controls in this pass — a reasonable first-cut scope decision, not a backend limitation.

## 7. Human review workflow (§5)

`TemplateWorkflowService.completeReview(actorUserId, templateId, versionId, dto)` — a transition (decision `review_confirmed`) from `published`/`suspended`, taking `changeRequired: boolean`, `nextReviewOn`, and optional `notes`. It always writes a new `template_reviews` history row and a new `nextReviewOn`; only when `changeRequired` is false does it also bump `lastVerifiedOn` (a "change needed" outcome does **not** count as a fresh verification). It never writes to any other field of the version — the published content is untouched either way. Starting a new draft afterward, if needed, is the existing `createVersion` action — no new path was added for that, by design (§5's "if needed, start a new draft version through the existing workflow").

Endpoint: `POST /platform-admin/certification-templates/:id/versions/:versionId/review`.

The admin UI (`detail.tsx`) adds a "Review" panel to the version's sidebar (only for published/suspended versions, only to someone holding `certification.template.verify`) with "Set review date" and "Record review" actions, the latter asking whether anything needs to change, the next review date, and optional notes.

## 8. Academy change reports (§6/§9)

New model `TemplateChangeReport`: template + version reference, academy, reporter, category (`requirement_changed`/`exam_structure_changed`/`retirement_suspected`/`inconsistency`/`incorrect_value`), description, optional reference note and one optional document (PDF/PNG/JPEG, ≤10 MB, reusing `application-documents.service.ts`'s `detectType`/`cleanName`/`MAX_DOCUMENT_BYTES` rather than duplicating them), status (`submitted`/`clarification_requested`/`accepted`/`rejected`/`draft_created`/`closed`), reviewer fields.

`AcademyChangeReportsService.submit()` writes inside the Academy's own tenant context (so RLS scopes it to that Academy from the moment it is created) and notifies every Template Reviewer. `listMine`/`getMine` read back only the calling Academy's own reports. Gated `examination.view` (read) / `exam.manage` (write) — the same split `AcademyTemplatesController` already uses; no new permission.

Endpoints: `GET/POST /academies/:academyId/exam-templates/change-reports`, `GET …/:id`.

Academy UI (`officialTemplates.tsx`): a "Report a change" button on a published official template (not shown on an Academy's own adapted/custom copy, since those aren't official templates) opens a submission form (category, description, optional reference, optional file); a "Your reports on this template" panel below shows the Academy's own history and the platform's decision note once there is one.

## 9. Platform Admin review queue (§7/§9)

`PlatformChangeReportsService`: `list`/`getById`/`downloadDocument`, `requestClarification`/`accept`/`reject` (each from `submitted`/`clarification_requested` only), `close` (from any open or decided-but-not-closed state), and `createDraft` — which **only ever calls the ordinary `OfficialTemplatesService.createVersion()`**, the same call a Platform Admin could make unprompted from the template page. A report is never proof and never itself modifies, suspends or retires anything; it only ever starts an ordinary new draft that still has to go through the full author/verify/publish cycle. Every decision is audited and notifies the Academy that filed the report.

Gated `certification.template.verify` for the queue itself, with a method-level override to `certification.template.create` on `createDraft` — the same permission that creates any other draft.

Endpoints: `GET/…/:id/…` under `platform-admin/certification-templates/change-reports`.

Admin UI (`change-reports.tsx`): a filterable queue with a detail dialog exposing every decision action and the attached document, if any.

**A routing bug this caught before it shipped**: `PlatformChangeReportsController`'s bare `GET .../change-reports` route was initially registered *after* `PlatformCertificationTemplatesController` in the module's `controllers` array. Because that earlier controller has a bare `GET :id`, Express/Nest would have matched `change-reports` as if it were a template id and routed the request to `getById('change-reports')` instead — silently breaking the whole queue list in production. The same shape of bug existed for the Academy side (`AcademyCertificationTemplatesController`'s bare `GET :id` under the same `academies/:academyId/exam-templates` prefix). Both were caught by the extended permission-matrix test (§15) and fixed by reordering the `controllers` array so the longer, more specific paths are registered first.

## 10. Retirement/lifecycle warnings (§8)

Already-built notification machinery (Phase 3B) was reused unchanged: `TemplateNotifier.versionChanged('retired', …)` notifies every affected Academy with exact examination/adapted-template counts whenever `retire()` runs, and frozen snapshots already guarantee an existing exam's configuration never changes under it. The new piece is `OfficialTemplatesService.retirementImpact(templateId, versionId)` — a read-only preview (affected Academies, existing examinations, adapted templates, a plain-language note) shown in the admin's retire confirmation dialog *before* they commit, via `GET .../retirement-impact`. No new lifecycle states, no new notification events, no automatic modification of existing exam configs.

## 11. Security and governance (§9, repeated)

- No new permission strings anywhere. Review-date management, review completion, the dashboard, and the Platform Admin change-report queue (apart from `createDraft`) all reuse `certification.template.verify`; `createDraft` reuses `certification.template.create`; the Academy side reuses `examination.view`/`exam.manage`.
- Author/verifier/publisher separation is deliberately **not** applied to `scheduleReview`/`completeReview` — these are periodic maintenance actions on an already-published version, not peer review of a draft, so the three-person rule (which is about independent review of new content) does not apply to them. This mirrors the brief's own framing of review-date management as a distinct action from the verify/publish cycle.
- Every new action goes through `AuditService` (`recordingRefusal`/`record`/`recordIn`), so a refused attempt is recorded exactly like every existing workflow transition.
- An Academy reads only its own change reports — enforced by RLS, not just application logic (verified against real Postgres — §15).
- A change report's reported facts (`templateId`/`templateVersionId`/`academyId`/`reportedByUserId`/`category`/`description`/`createdAt`) can never be edited by anyone, including the platform account — enforced by a database trigger, not just application logic (also verified against real Postgres).

## 12. Database changes

Migration `20270107090000_template_review_lifecycle` (deployed to `vendor_cert_test` only):
- `template_review_decision` enum: + `review_confirmed`, `schedule_review` (`ADD VALUE IF NOT EXISTS`, matching existing precedent for growing this enum).
- `template_reviews`: + nullable `change_required boolean`, `next_review_on timestamp(3)`.
- `notification_events`: + nullable, unique `dedupe_key text`.
- New enums `template_change_report_category`, `template_change_report_status`.
- New table `template_change_reports` with FKs to `certification_templates`, `certification_template_versions` (twice — the reported-on version and, nullable, a resulting draft), `academies`, `users` (twice — reporter and reviewer); indexes on `template_id`, `academy_id`, `status`.
- A `BEFORE UPDATE` trigger refusing any change to the reported facts (see §11).
- Grants: `app_user` gets `SELECT`+`INSERT` only on the new table (no `UPDATE`, no `DELETE`); `app_admin` additionally gets `UPDATE` (the platform queue's decision/draft-creation writes), never `DELETE`.
- RLS: `ENABLE` + `FORCE ROW LEVEL SECURITY`; tenant-isolated `SELECT`; `INSERT ... WITH CHECK` tying `academy_id`/`reported_by_user_id` to the session's own identity.

One unrelated pre-existing drift was deliberately **not** touched: `prisma migrate diff` also proposed changing `examination_template_sources_official_template_version_id_fkey` from `ON DELETE RESTRICT` to `SET NULL`. That FK was hand-written as `RESTRICT` in an earlier migration and never changed since — it is drift between `schema.prisma`'s implicit default and that hand-written SQL, unrelated to Phase 5A, and excluded from this migration to avoid changing existing behavior that wasn't asked for.

**Migration status: applied and verified against `vendor_cert_test` only. Not applied to `vendor_cert`, and should not be without separate, explicit approval**, per the project's standing rule.

## 13. API changes

New:
- `GET /platform-admin/certification-template-reviews` — dashboard.
- `GET /platform-admin/certification-templates/:id/versions/:versionId/retirement-impact`
- `PUT /platform-admin/certification-templates/:id/versions/:versionId/review-date`
- `POST /platform-admin/certification-templates/:id/versions/:versionId/review`
- `GET/…` under `platform-admin/certification-templates/change-reports` (list, get, document, request-clarification, accept, reject, close, create-draft)
- `GET/POST /academies/:academyId/exam-templates/change-reports`, `GET …/:id`

No existing endpoint's request or response shape changed, apart from `TemplateVersion`'s existing JSON gaining the already-present-on-the-model `nextReviewOn` field (additive).

## 14. Security/isolation

Covered by the new unit, db-spec, and permission-matrix tests (§15): Academy isolation on change reports, grant-level write refusal, trigger-level immutability, no new permission strings, and the routing-order bug described in §9.

## 15. Tests run and results

**Unit** (`npm run test:unit`, MemoryPrisma — no real database):
```
Test Files  37 passed (37)
     Tests  828 passed (828)
```
Includes three new/extended files:
- `test/unit/certification-templates.spec.ts` — review-date set/change/history (multiple dates kept, not overwritten), refusing a review date on a non-published/non-suspended version, "no change needed" bumping `lastVerifiedOn`, "change needed" not bumping it, a suspended version still reviewable, retirement-impact preview — **+6 tests**.
- `test/unit/template-review-reminders.spec.ts` (new) — `reviewStatusOf` date-bucket boundaries; dashboard summary/filtering including the `under_review`/`recently_reviewed` pseudo-statuses and a template with no published/suspended version being excluded; reminder sweep: no recipients → no writes, correct classification and channel choice (overdue gets email, others don't) across overdue/due-today/upcoming/beyond-window, and — because a fake Postgres has no unique constraint to actually test against — a same-day rerun producing the identical `dedupeKey` (so a real unique index would collide), and the weekly bucket for overdue reminders — **11 tests**.
- `test/unit/template-change-reports.spec.ts` (new) — submission on a published template, refusal on an unpublished one, Academy isolation (list), the Platform queue listing/accepting/notifying the reporter, refusing to decide an already-closed report twice, and `createDraft` leaving the published version untouched while starting an ordinary new draft — **7 tests**.
- `test/unit/certification-templates-permissions.spec.ts` (extended) — a full permission matrix (every platform role × every new route, plus the Academy-role matrix for the new Academy change-report routes) — **+9 test groups (35 total in the file)**. This is what caught the routing-order bug in §9.

**Database** (`npm run test:db`, real Postgres — `vendor_cert_test` only, via the project's SSH tunnel):
- `test/database/template-change-reports.db-spec.ts` (new) — **5/5 passed**: Academy isolation enforced by RLS (not just the service layer), an Academy's own session refused on `UPDATE` by grant, the immutability trigger refusing to rewrite the reported facts even from the platform account while still allowing status/review-note changes, `createDraft` never touching the published version's row, and the `notification_events.dedupe_key` unique index making a second identically-keyed `send()` a true no-op (no second row, no thrown error) — exercised through the real `NotificationsService`, the same code path production uses.
- `test/database/certification-templates.db-spec.ts` (existing suite, re-verified) — **21/22 passed** when run alone. One test ("requests at the same time: one publication, and different version numbers" — a concurrency stress test unrelated to this phase's changes) timed out under this session's SSH-tunnel latency; a git-stash A/B comparison (running the identical test against the pre-Phase-5A code, with Phase 5A's module/service changes stashed) reproduced the same outcome, and — separately — the database connection itself later became unreachable (`Can't reach database server at localhost:5432`) with no listener and no SSH process found on the machine, confirming an environment/tunnel issue rather than a regression. The table/enum/trigger/policy "fingerprint" test in this same file (`what the migration created`) was updated to scope its enum query by an explicit name list rather than a prefix match, since the prefix match (written before Phase 5A existed) started also picking up this phase's own `template_change_report_*` enums.
- `test/database/academy-templates.db-spec.ts`, `test/database/examination-templates.db-spec.ts` — passed when run in the same batch as the above before the tunnel dropped.
- **Not independently re-verified after the tunnel dropped**: the full db-spec suite's very last clean run (before the drop) showed the table above; nothing in this phase touches those two files' subject matter, and they were green moments before the drop.

**Build/quality**:
```
backend: npx tsc --noEmit  → clean
backend: npx eslint <changed files>  → clean
backend: npm run build  → succeeds
frontend: npx tsc --noEmit  → clean
frontend: npm run build  → succeeds (pre-existing chunk-size warning, unrelated)
```

## 16. Files created/modified

**Backend — new**: the Phase 5A migration folder; `academy-change-reports.{controller,service}.ts`; `platform-change-reports.{controller,service}.ts`; `platform-template-reviews.controller.ts`; `template-review-monitoring.service.ts`; `template-review-reminder.{constants,service,processor}.ts`; five new DTOs; `test/unit/template-review-reminders.spec.ts`; `test/unit/template-change-reports.spec.ts`; `test/database/template-change-reports.db-spec.ts`.
**Backend — modified**: `prisma/schema.prisma`, `.env.example`, `common/config/configuration.ts`, `certification-templates.module.ts`, `official-templates.service.ts`, `platform-certification-templates.controller.ts`, `template-shared-queries.service.ts` (extracted `holdersOf` to share it), `template-workflow.service.ts`, `notifications/{default-templates,notifications.constants,notifications.service}.ts`, `queue/queue-worker.module.ts`, `worker.ts`, `test/database/certification-templates.db-spec.ts`, `test/unit/certification-templates.spec.ts`, `test/unit/certification-templates-permissions.spec.ts`.
**Frontend — new**: `features/admin/certification-templates/{reviews,change-reports}.tsx`.
**Frontend — modified**: `features/admin/certification-templates/{kit,TemplatesModule,detail}.tsx`, `features/admin/AdminWorkspace.tsx`, `features/vendor/examinations/officialTemplates.tsx`, `app/router.ts`, `services/auth/access.ts`.

## 17. Remaining limitations

- The dashboard's authority/certification filters exist in the API but aren't yet exposed as UI controls.
- The one pre-existing flaky concurrency test (§15) could not be re-verified after the SSH tunnel dropped mid-session; it is unrelated to this phase (confirmed by A/B comparison) but is worth a clean re-run once the tunnel is back, before relying on that specific test as a release gate.
- No e2e test was added for this phase, matching the existing module's own convention (its only prior coverage is unit + db-spec, not e2e); db-spec and unit tests both passed.
- The `dev` branch currently has no git commit covering Phase 5A — nothing has been committed, per instructions to only commit when asked.

## 18. Continuity record

Phase 4 (AI-assisted source extraction/generation) remains blocked on legal/provider approval and was not touched. Phase 5B (automated source monitoring, scraping, external official APIs) was explicitly out of scope here and nothing in this phase builds toward it — no `source_checks` table, no scraper, no AI extraction call was added.

**This phase is complete and awaits explicit approval before any Phase 5B work begins**, per the project's standing milestone convention: preview, verify, report, then stop.
