# Phase 1 Progress Report — Certification Exam Foundation and Authority Governance

Date: 2026-12-29. Scope: Phase 1 only, per `CERTIFICATION_TEMPLATE_PHASED_IMPLEMENTATION_PLAN.md`. Branch `dev`.

## A. Executive summary

- **Code, tests and documentation for Tasks 1.1–1.3 and part of 1.5 are complete** (not yet committed — none was requested). Task 1.4 is satisfied at the schema level only (see D).
- **The migration is applied to the live database** (`localhost:5432`, `vendor_cert`), on your explicit approval. `prisma migrate status` reports the schema up to date. Verified read-only afterward (section B.1): the two new tables exist and are empty, `certification_exams` is readable by the tenant-scoped connection for platform rows as intended, and `authority_source_policies` is refused to that same connection with Postgres error `42501 permission denied` — the "Academies cannot read policies" guarantee is enforced by the database itself, not only in application code.
- **The two source-policy representations are now reconciled** (on your instruction): Phase 0's hardcoded `AUTHORITY_SOURCE_POLICIES` map is gone; the live AI-enforcement path (`CertificationSourcePolicyService`) now reads Phase 1's `authority_source_policies` table, with the identical manual-only/AI-disabled default when no row exists. See section D.1.
- 11 new backend unit tests pass, on top of the 493 that existed before Phase 1 (504 total); typecheck, lint and build pass for both backend and frontend, re-run after the migration and again after the reconciliation; the 29 Phase 0 screen checks (`validate:blueprints`) still pass unchanged.
- **Integration tests were not run** — no approved test database exists (section 4.2 of your brief). Backend/e2e tests that touch the database remain exactly where Phase 0 left them.
- **The database's permission-grant refresh (0.7's `db:seed` question) was left untouched, as instructed.** It is unrelated to Phase 1's own new tables, which need no new permissions at all (see C).
- A pre-existing discrepancy, found before any work started: `git log` shows Phase 0's commit (`78a8ebe`) already on `dev`, contradicting `PHASE_0_COMPLETION_REPORT.md`'s "nothing was committed." This was flagged to you in the plan; no action was taken on it here.

## B. The migration, now applied

Before applying it, `npx prisma migrate deploy` had been attempted and blocked by this session's own safety controls as a destructive/high-risk action; everything short of running it was already done and verified then:

- The schema change was written, formatted and validated (`prisma validate`).
- A read-only diff (`prisma migrate diff --from-url … --to-schema-datamodel …`) against the **live** database confirmed the hand-written migration SQL matches exactly what Prisma itself would generate — no drift.
- `blueprint_source_documents`, the one existing table altered, was confirmed to hold **0 rows** in the live database before this check, so the `ALTER TABLE … DROP NOT NULL` carries no data risk.

On your explicit approval, `npx prisma migrate deploy` was then run against `localhost:5432` / `vendor_cert`. It applied cleanly; `prisma migrate status` reports the schema up to date (39 migrations, all applied).

### B.1 Post-migration verification (read-only)

- `certification_exams`, `authority_source_policies`, `blueprint_source_documents`: all report 0 rows via the admin connection, as expected (nothing writes to them yet).
- Tenant-scoped (`app_user`) connection: `certification_exams.count()` succeeds (0, since no rows exist, but the RLS policy lets the platform-row branch through); `authority_source_policies.count()` fails with Postgres error `42501 permission denied for table authority_source_policies` — the intended "Academies cannot read policies" guarantee, enforced at the database level.
- `npm run test:unit`, `typecheck`, `lint` and `build` were all re-run after the migration, as a second pass against the now-live schema: identical results (503 tests passed at that point, 0 lint/type errors, both builds clean) — the reconciliation in D.1, done afterward, brought the count to 504.
- Not done: a full signed-in browser check of the two new admin panels (Exams, Source policy) — the backend server wasn't left running for it this session; the panels were verified by build/typecheck only. Let me know if you want that checked too.

## C. Task 1.1 — Reconciliation (read-only, done first)

- `CertificationAuthority` and `Certification` already existed (Milestone 06, `platform-governance` module) — reused as-is, not duplicated.
- No certification-exam, source-policy or extended source-document concept existed. Target shapes came from `CERTIFICATION_TEMPLATE_TARGET_DATABASE_DESIGN.md` §3.1/§3.2/§4, which Phase 0 had already written but not built.
- Permissions needed for Phase 1 — `certification.manage`, `authority.manage`, `certification.template.view` — **all already exist and are already held by the right roles** (confirmed against `PLATFORM_ROLE_PERMISSION_MATRIX.md`). Phase 1 required **zero** changes to `permissions.catalogue.ts` or `roles.catalogue.ts`.

## D. What was built

### Task 1.2 — `certification_exams`
- New table/model, service (`CertificationExamsService`) and controller, nested under `platform-admin/certifications/:certificationId/exams`.
- `ownerType`/`academyId`/`authorityId` are copied from the parent certification at creation (never client-settable); a database trigger guards against drift, the same pattern `questions.academy_id` already uses.
- Lifecycle: `planned → active → retiring → retired`, each transition audited.
- Enforces "a new exam needs an active certification under an active authority" (academy-owned certifications, which have no authority, skip the authority check) — a create-time business rule, so existing exams are never retroactively affected if an authority is later deactivated.
- Exam codes are unique within an authority (partial unique index), never across unrelated Academies.

### Task 1.3 — `authority_source_policies`
- New table/model, service (`AuthoritySourcePoliciesService`) and controller, nested under `platform-admin/certification-authorities/:authorityId/source-policy` (`GET`/`PUT`, one row per authority).
- The migration grants **no privilege at all** to the tenant-scoped `app_user` role on this table — Academies cannot read it, with no RLS even needed.
- `effectivePolicy()` returns the same manual-only/AI-disabled default Phase 0's hardcoded map already enforced when no row exists — "no row" is never read as permission.
- All changes audited (previous values recorded).

### D.1 Reconciliation (done on your instruction, after the migration)

`CertificationSourcePolicyService` (`ai` module — the actual AI-enforcement path blueprint discovery and analysis call) no longer carries its own hardcoded `AUTHORITY_SOURCE_POLICIES` map. It now depends on `AuthoritySourcePoliciesService` and reads the real table:

- Added `AuthoritySourcePoliciesService.effectivePolicyForCode(code)` — the existing `policyFor` callers only ever have the authority's `code` on hand (their Prisma `include` selects `{ code: true }`, not `id`), so the code→id lookup happens inside the service instead of changing five call sites' queries.
- `policyFor()` is now `async`; its five call sites (`blueprint-analysis.service.ts`, `blueprint-analysis.processor.ts`, `blueprint-discovery.processor.ts`, `blueprint-discovery.service.ts` ×2) now `await` it. All were already inside `async` functions.
- `aiExtractionMode` (not `collectionMode`) decides `processing: 'manual' | 'automated'` — it is the field that answers "may AI read this source," which is what discovery/analysis actually gate on. `collectionMode` is a separate question (how the document was obtained) that Task 1.4's metadata covers.
- `AiModule` and `QueueWorkerModule` (the worker process, where the actual job processors run) both now import `PlatformGovernanceModule` to get `AuthoritySourcePoliciesService`. No circular dependency: `platform-governance` imports neither.
- `backend/scripts/archive-blueprint-version.ts` (Phase 0's PMP-archive script) also constructed `CertificationSourcePolicyService` directly and needed the same wiring.
- `test/unit/blueprint-workflow.spec.ts`'s "every certification authority is listed, and all are manual" test — meaningless once there is no fixed list — is replaced by two tests that exercise the real reconciled path (`CertificationSourcePolicyService` → `AuthoritySourcePoliciesService` → an in-memory database, not a stand-in): a missing row is manual for *any* authority code, including ones never seen before; and an explicit, audited `with_permission` row is what it takes to permit automated extraction.
- `docs/CERTIFICATION_SOURCE_PROCESSING_POLICY.md` rewritten: the per-authority table is now documentation of current state, not the mechanism — changing it means writing the database row through the admin screen, not editing code.

Nothing about the manual-only/AI-disabled *behaviour* changed — no `authority_source_policies` rows exist, so every authority still falls through to the identical default Phase 0 enforced. What changed is where that default and any future exception live: an audited database row instead of a hardcoded map, exactly what Task 1.3 asked for.

### Task 1.4 — source-document metadata and classification
- `blueprint_source_documents.discovery_request_id` is now optional, and the table gained `authority_id`, `certification_exam_id`, `source_policy_id`, `title`, `publisher`, `web_address`, `revision_label`, `published_on`, `retrieved_at`, `file_hash`, `page_map`.
- Classification reuses the existing `BlueprintSourceType` enum (`official` / `customer_provided` / `platform_reference` / `unverified`) — it already matches your four classification categories; no second enum was added.
- **Not built this phase:** an upload endpoint that creates one of these documents *without* a discovery request. Nothing in Phase 1 yet consumes a standalone cited document (that is Phase 2's template evidence), so I did not add speculative, untested API surface for it — the schema is ready for Phase 2 to use.

### Task 1.5 — APIs
Implemented for 1.2/1.3 above. Reads use `certification.template.view` alone where the design doc asked for "`certification.manage`/`authority.manage` OR `certification.template.view`" — `RequirePermission` only takes one permission (the same limit Phase 0's own AI controller already works within), and per the permission matrix the single permission's holders are exactly the OR's union, since Super Admin and Platform Admin hold both.

### Frontend
- Certification detail page gained an "Exams" panel: list, create, and the three lifecycle actions.
- Certification Authority detail page gained a "Source policy" panel: view the effective policy (flagging when it's the unexplicit default) and an edit dialog.
- Both reuse the existing admin kit (`Panel`, `Modal`, `Field`, `ConfirmDialog`, badges) — no new screens, no new routes.

## E. Database impact

- **Migration applied:** `20270102090000_certification_exam_foundation` (named after `20270101090000`, per `CERTIFICATION_TEMPLATE_CURRENT_STATE_RECONCILIATION.md` N14). New tables `certification_exams`, `authority_source_policies`; altered `blueprint_source_documents` (see D). This line previously read "written, not applied" — stale text left over from before your approval in section B; re-verified at the start of Phase 2 (`_prisma_migrations.finished_at` set, `rolled_back_at` null, both tables present) and corrected here.
- **Seed:** not run, not touched. Phase 1 needs no seed changes — no new permissions were added.
- No migration, schema change or data correction beyond what's in this report.

## F. Test results

| Command | Result | Status |
|---|---|---|
| `npm --prefix backend run test:unit` | 25 files, 504 tests passed (11 new net) | Passed |
| `npm --prefix backend run typecheck` | exit 0 | Passed |
| `npm --prefix backend run lint` | exit 0 | Passed |
| `npm --prefix backend run build` | exit 0 | Passed |
| `npm run typecheck` (frontend) | exit 0 | Passed |
| `npm run build` (frontend) | exit 0, same pre-existing chunk-size warning as Phase 0 | Passed |
| `npm run validate:blueprints` | 29 passed, 0 failed | Passed, unchanged |
| Backend integration and end-to-end tests | – | **Not run**: no approved test database |
| Migration applied against the live database | Applied cleanly, status confirmed, read-only checks pass | **Done** |
| Signed-in check of the two new admin panels | – | **Not run**: needs a running backend, not attempted this session |

## G. Risks carried forward from Phase 0 (unchanged, not addressed here)

Authorship-on-edit, worker-hidden-failures in question generation/quality review, unchecked blueprint version ownership, a worker dying mid-job, an orphaned upload on a failed record — none of these are touched by Phase 1 and none of Phase 1's own tasks depended on them.

## H. Decisions needed from you

1. The Phase 0 git-history discrepancy (section A) — still unresolved from the plan; let me know if you want it looked into separately.
2. Everything from `PHASE_0_COMPLETION_REPORT.md` section H that is still open (role-grant refresh, test database, verifier/publisher staffing) remains open; Phase 1 did not need any of them.
3. Want a signed-in browser check of the two new admin panels? Not attempted this session (see B.1).

## I. Git status

- **Branch:** `dev`
- **Committed:** no; none was requested
- **Uncommitted, new:** `backend/prisma/migrations/20270102090000_certification_exam_foundation/migration.sql`, `backend/src/modules/platform-governance/{certification-exams,authority-source-policies}.{service,controller}.ts`, `backend/src/modules/platform-governance/dto/{create,update}-certification-exam.dto.ts`, `.../certification-exam-query.dto.ts`, `.../update-authority-source-policy.dto.ts`, `backend/test/unit/certification-exam-foundation.spec.ts`, this report.
- **Uncommitted, modified:** `backend/prisma/schema.prisma`, `backend/src/modules/platform-governance/platform-governance.module.ts`, `backend/src/modules/ai/{ai.module,certification-source-policy.service}.ts`, `backend/src/modules/ai/blueprint-{analysis.service,analysis.processor,discovery.service,discovery.processor}.ts`, `backend/src/queue/queue-worker.module.ts`, `backend/scripts/archive-blueprint-version.ts`, `backend/test/unit/blueprint-workflow.spec.ts`, `backend/test/support/memory-prisma.ts` (added a `count()` method), `src/features/admin/blueprints/{authorities,catalogue,kit}.tsx`, `src/services/auth/apiClient.ts` (added `apiPut`), `docs/CERTIFICATION_SOURCE_PROCESSING_POLICY.md`.

## J. Claude Code continuity record

**Last completed task:** reconciling the source-policy representations (D.1); this report.

**Tests completed:** 504 backend unit tests, typecheck, lint, both builds, 29 screen checks — all passed, re-run after both the migration and the reconciliation.

**Tests not run:** integration/e2e tests (no test database); a signed-in browser check of the two new admin panels.

**Known blockers:** none from Phase 1 itself; everything still open from Phase 0 section H.

**Exact next action:** wait for your answers to section H before starting Phase 2.
