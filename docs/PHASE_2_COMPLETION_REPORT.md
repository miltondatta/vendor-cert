# Phase 2 Completion Report — Official Certification Template Library and Governance

Date: 2026-12-30
Branch: `dev` (working tree only; nothing in this phase has been committed)
Base commit: `78a8ebe` "Certificate Template Build - Phase 0"

This report covers Phase 2 only, as authorized. Phase 3A, 3B, 4 and 5 were not started. AI extraction and live AI provider calls were not touched or enabled. Academy customization/adaptation was not built.

## A. Executive summary

Built the Official Certification Template Library: a new `certification-templates` backend module (data model, four services, two controllers), a new `Template Publisher` platform role completing the three-person governance rule, and a new frontend admin module (Template Library, Template Detail, Verification Queue). The database migration is written, double-validated against the live schema with `prisma migrate diff`, and left **unapplied**, per the brief's restriction on running new migrations against the shared development database without explicit authorization. All other verification (unit tests, typecheck, lint, build, both backend and frontend) is green. Publication of an official template remains blocked for everyone except Super Admin, and `assertMayPublishOfficialTemplate` blocks a Super Admin who also authored or verified the version — exactly the brief's "no override" requirement — because no second or third real person has yet been given the Template Reviewer or Template Publisher role in Keycloak.

## B. Task-by-task status (2.1–2.13)

| Task | Status | Notes |
|---|---|---|
| 2.1 New module | Done | `backend/src/modules/certification-templates/` |
| 2.2 Data model | Done | Migration written, validated, **not applied** |
| 2.3 Immutable versions | Done | DB triggers + service-level status checks (see E) |
| 2.4 Domains/objectives | Done | `template_domains`/`template_topics`, weight validation |
| 2.5 Exam structure | Done | Version columns + `template_sections`, structural validation |
| 2.6 Source evidence | Done | Standalone `BlueprintSourceDocument` creation, `TemplateFieldRecord`/`TemplateFieldEvidence` |
| 2.7 Lifecycle | Done | `TemplateWorkflowService`, 9 statuses, concurrency-safe transitions |
| 2.8 Three-person governance | Done | Reuses `separation-of-duties.ts` + a DB trigger backstop |
| 2.9 Roles | Done | New `Template Publisher` role; Keycloak provisioning is config-only, not executed (see F) |
| 2.10 Backend API | Done | Full endpoint set per the design doc's §3.2 table, plus one read-only addition (see D) |
| 2.11 Admin UI | Done | 3 route-level pages covering the 12 conceptual screens (see H) |
| 2.12 Academy read access | Done | RLS-enforced backend + a minimal read-only frontend catalogue |
| 2.13 Tests | Done | 37 new unit tests, no integration tests against the shared DB |

## C. Database changes, migration, rollback

New migration: `backend/prisma/migrations/20270103090000_certification_template_library/` — sorts after `20270102090000` as required. **Not applied to the shared database.** Structure:

1. Auto-generated DDL (tables, enums, indexes, FKs) — produced from `schema.prisma` and cross-checked twice with `prisma migrate diff --from-url <DATABASE_URL> --to-schema-datamodel <schema> --script` against the live database; both runs showed zero real SQL drift.
2. Hand-written: a partial unique index (`certification_templates_official_exam_key`, one official template per exam) and a check constraint tying `kind` to `academyId` nullability.
3. Ownership-consistency triggers (official template ⇒ must have an exam; exam's certification/authority must match) and a version-to-template academy-id consistency trigger — mirrors `check_certification_exam_ownership_consistency` exactly.
4. Content-immutability triggers: a version locks its content once it leaves `draft`; a published/superseded/retired/suspended version additionally locks its transition-bookkeeping columns, leaving only `status`, `effectiveTo`, `lastVerifiedOn`, `nextReviewOn` free. Four child-table triggers (domains, topics, sections, field records) lock the same way, with `template_field_records` allowing a reviewer to keep setting `verification`/`verifiedByUserId`/`verifiedAt`/`note`/`origin` while `in_review` (needed so a reviewer's "confirmed against the source" decision can actually be recorded).
5. A `template_reviews` insert trigger that independently re-checks the separation-of-duty rule the service already enforces (a contributor cannot record a decision on their own version; a publish decision additionally requires a recorded, non-contributor verifier who is not the publisher).
6. Grants: `app_user` gets read-only access to template/version/domain/topic/section tables (official + released rows only, enforced by RLS below); `template_field_records`/`template_field_evidence` get no `app_user` grant at all (platform-only, like `authority_source_policies`); `template_version_contributors`/`template_reviews` are append-only for `app_admin` (`REVOKE UPDATE, DELETE ... FROM app_user, app_admin, PUBLIC`, mirroring `audit_logs`).
7. RLS: `certification_templates` — visible to `app_user` when `kind='official' AND status='active'`, or the row's own `academyId`; `certification_template_versions` — visible when `academyId IS NULL AND status IN ('published','superseded','retired','suspended')`, or own `academyId`; `template_domains`/`template_topics`/`template_sections` — parent-derived `EXISTS` policies.

**Rollback:** the migration has not been applied, so there is nothing to roll back. If it is applied and needs reverting before the next migration is written: drop the 9 new tables (reverse FK order: `template_field_evidence`, `template_field_records`, `template_reviews`, `template_version_contributors`, `template_sections`, `template_topics`, `template_domains`, `certification_template_versions`, `certification_templates`), then the 7 new enums. No existing table's columns were altered, so nothing else needs reverting.

**Deliberately not done:** a `BEGIN; ...; ROLLBACK;` dry-run execution of the hand-written SQL against the live database. Even rolled back, executing it would be "running a new migration against the shared development database without explicit authorization." Validation instead relied on the `prisma migrate diff` cross-check (auto-generated portion) and careful mirroring of already-proven, already-applied trigger/grant/RLS patterns from the `examination_management` and `identity_rbac_tenant_isolation` migrations (hand-written portion).

## D. API documentation

All endpoints from `CERTIFICATION_TEMPLATE_API_AND_MODULE_DESIGN.md` §3.2 are implemented under `/platform-admin/certification-templates`, with the exact permission assignments the table specifies (`.view` for reads, `.create` for drafting, `.verify` for review decisions, `.publish` for publish/suspend/reinstate/retire/return). One endpoint was added beyond the table: `GET :id/versions/:versionId/source-documents` (permission `.view`), listing documents usable as evidence for a template's exam. The design doc's table names every write endpoint but no way to discover what a reviewer can cite — without it, `PUT .../fields/:fieldPath/evidence` is unusable from a UI. It is read-only and does not bypass any lifecycle gate.

Academy read access: `GET /academies/:academyId/exam-templates` and `.../:id`, gated by `examination.view` (no new permission), per the security doc's §2.3.

Every write endpoint carries `@SensitiveWrite()` and delegates status changes exclusively to `TemplateWorkflowService`; no controller method sets a `status` field itself.

## E. Lifecycle and versioning design

Version statuses: `draft → in_review → (verified | changes_requested | rejected)`, `verified → (published | changes_requested)`, `published → (suspended | superseded | retired)`, `suspended → (published | retired)`. `rejected` and `retired` are terminal. The brief's plain "Submitted"/"Returned for revision" map to `in_review`/`changes_requested` respectively (documented in `docs/PHASE_2_SCHEMA_DIFFERENCES.md`). A publisher's "return" action and a reviewer's "request changes" action were collapsed to one enum value (`request_changes`) after re-reading the design doc's own description of "return" — they target the identical state.

Content is editable only in `draft` (database trigger, not just application code). Submitting locks it. From `published` on, only `status`, `effectiveTo`, `lastVerifiedOn` and `nextReviewOn` may still change. Every transition's database write includes the expected starting status in its `WHERE` clause (`updateMany` + a count check), so two concurrent attempts on the same version cannot both succeed — the loser gets a 409, tested directly (`certification-templates.spec.ts`, "rejects publishing twice").

Publishing a new version automatically supersedes the template's previously published version (`status → superseded`, `effectiveTo` set, new version's `supersedesVersionId` set) — also tested.

## F. Governance and role changes

No new permissions were needed: `certification.template.view/create/verify/publish` already existed in `permissions.catalogue.ts` from an earlier milestone, unused until now. One new role was added to `roles.catalogue.ts`: **Template Publisher** (`certification.template.view` + `.publish` only — deliberately excludes `.create` and `.verify`, mirroring how Template Reviewer already excluded `.create` and `.publish`). This is the third, previously-missing role the brief's strict three-person rule needs.

`PLATFORM_ROLES` (the catalogue array) is consumed generically by `keycloak-role-resolver.ts` and `scripts/keycloak-authorization/desired-state.ts` to compute the realm's desired Keycloak role/group state — adding the one catalogue entry was sufficient; no separate hardcoded role list needed updating. Two existing unit tests that hard-coded the platform role count/list were updated to match (23 → 24 total roles; realm-role creation count 6 → 7) — a deliberate, expected change, not a regression.

**Nothing was provisioned in the real Keycloak instance.** Per the brief: "inspect Keycloak role-sync first... never auto-assign people... stop and report if role config can't safely support independent publication." The catalogue and the desired-state generator now correctly describe a Template Publisher realm role; actually creating it in Keycloak and assigning it to a real person is a manual step for the platform operator, not something this session did or should do. Until that happens, `assertMayPublishOfficialTemplate` keeps publication blocked for anyone but Super Admin, and still blocks a Super Admin who authored or verified the version — there is no path to publish an official template today without a genuinely independent third person. This matches Phase 0's own documented outstanding risk ("only one person holds the relevant platform role") and the brief's explicit "no override" instruction.

Frontend: `access.ts`'s `ADMIN_SECTIONS` map was extended so Template Reviewer and the new Template Publisher can see the `tpl-library`/`tpl-verify` sections (Platform Admin and Super Admin already could, via their existing blanket/non-finance rules).

## G. Frontend/backend integration

The new admin module (`src/features/admin/certification-templates/`) calls the real backend exclusively — no demo data, no browser-storage substitute. It reuses the existing `apiGet/apiPost/apiPatch/apiPut/apiPostForm` client and the existing `AdminHeader/Panel/Modal/ConfirmDialog/Tabs/...` UI kit, following the `blueprints` module's established conventions (same file density, same "real backend only" framing). Registered into `AdminWorkspace.tsx`'s routing (`tpl-` section prefix, alongside the existing `bp-` prefix) and sidebar nav group ("Certification Management").

One incidental, non-breaking change: extracting `ObjectStorageService` out of the `ai` module (see below) also renamed its internal storage-key prefix from `ai-blueprint-sources/` to the more accurate `source-documents/`, since the class is no longer AI-specific. This only affects the key assigned to newly uploaded files going forward; no existing row or stored object is touched (each row already stores its own `storageKey` literally, unaffected by a later change to the key-generation function).

## H. Source evidence, classification and legal controls

Standalone source documents (no discovery request) reuse the existing `BlueprintSourceDocument` table — Phase 1 had already made `discoveryRequestId` optional for exactly this. `sourceType` is always a human assertion at upload time, taken from the four existing `BlueprintSourceType` values (`official`, `customer_provided`, `platform_reference`, `unverified`); nothing in this phase sets it automatically or infers "official" status from anything. A `TemplateFieldRecord`'s `origin` starts at `official_source` when an author sets it directly; it only becomes "AI-extracted" if a later phase's AI pipeline writes it, which this phase never calls (`DocumentExtractionService` and every AI provider are untouched). No endpoint in this module calls an AI provider or the document-extraction service.

Admin UI screens 1–12 (library, detail with its overview/structure/evidence/review/history tabs, verification queue) are the 12 screens the brief names, consolidated into 3 route-level pages per this codebase's existing density convention (the `blueprints` module does the same: 4 conceptual areas in ~1,200 lines across 6 files). The mapping, for traceability: Library (1, 11, 12 — status-filtered views of one list) + its create dialog (3); Detail's Overview/Structure/Evidence/History tabs (2, 4, 5, 6, 7) plus its Field-review tab (9) and publish `ConfirmDialog` (10); Verification Queue (8).

## I. Source-policy integration and validation

Phase 1's `AuthoritySourcePoliciesService` (DB-backed, fail-closed, no hardcoded map) is untouched. It was not re-invoked for standalone source-document uploads, deliberately: that framework governs whether the platform may *automatically collect or AI-extract* from an authority's material. A standalone upload in this phase is a human entering a document directly — the same manual action the policy framework's "manual-only" default already assumes is always allowed. No automation decision is being made here for the policy to gate.

## J. Test commands and results

Backend (from `backend/`):
- `npm run typecheck` — clean
- `npm run lint` — clean
- `npm run test:unit` — **543 passed, 0 failed** (26 files; 37 of the 543 are new, in `test/unit/certification-templates.spec.ts`)
- `npm run build` — clean

Frontend (from the repo root):
- `npx tsc --noEmit` — clean
- `npm run build` (`tsc --noEmit && vite build`) — clean
- `npx vite` — dev server starts cleanly (smoke-checked; see K for what this does not prove)

No integration test was run against the shared database, per the brief.

## K. Security and org-isolation validation — and its limits

Validated by unit test (`MemoryPrisma`, no real Postgres):
- Author cannot verify their own submission (`ForbiddenException`)
- Author cannot publish their own version (`ForbiddenException`)
- Verifier cannot publish what they verified (`ForbiddenException`)
- A distinct third person can publish
- Publishing twice is rejected (status-condition concurrency check)
- A reason is required to reject or request changes
- Verification is blocked while any field is undecided or a known field lacks accepted evidence
- Publication is blocked when the certification exam is no longer active
- A template with no published version reports none to the catalogue; a published version is returned once it exists

**Not validated, and not claimed to be:** the RLS policies, the database triggers (ownership consistency, immutability, the `template_reviews` self-approval backstop), and the grant/privilege changes — none of these exist in `MemoryPrisma`, which has no concept of SQL, roles or row security. They were validated only by static review and exact mirroring of already-proven, already-applied patterns from earlier migrations, and by the `prisma migrate diff` structural cross-check for the auto-generated DDL. This is the same limitation Phase 1 reported for its own RLS/grants, restated here rather than silently assumed fixed. Org isolation for Academy template reads is enforced by the RLS policy described in section C, exercised at the query-shape level only (no academy-scoped row currently exists to filter, since Academy custom/adapted templates are Phase 3B).

The frontend module was build/typecheck-verified and dev-server-smoke-checked, but not exercised against a live, authenticated session: that needs a live backend with the migration applied, a live Keycloak session, and a real person holding Template Reviewer and/or Template Publisher — none of which exist yet (see F). This is reported accurately rather than claimed as proven.

## L. Outstanding risks and blockers

- Publication of any official template is blocked until a real Template Reviewer and a real, distinct Template Publisher are appointed in Keycloak — by design, with no override, per the brief.
- The migration is unapplied; Phase 2's new tables do not exist in the shared database yet.
- Phase 0's previously-reported outstanding risks (permission-grant refresh incomplete, no approved integration-test database, insufficient publisher staffing, authorship-on-edit gaps, some worker failures unresolved) are unchanged by this phase and remain outstanding.
- The verification queue page aggregates across templates client-side (fetches each template's detail individually); fine at this phase's scale, but a platform with many templates would want a dedicated backend query instead.
- RLS/trigger/grant behavior is unverified against a live database (see K).

## M. Git status and changed files

Branch `dev`, nothing committed this phase. New files (`??`): `backend/prisma/migrations/20270103090000_certification_template_library/`, `backend/src/modules/certification-templates/` (17 files), `backend/src/modules/storage/`, `backend/test/unit/certification-templates.spec.ts`, `docs/PHASE_2_SCHEMA_DIFFERENCES.md`, `src/features/admin/certification-templates/` (5 files). Modified (`M`): `backend/prisma/schema.prisma`, `backend/src/app.module.ts`, `backend/src/common/security/roles.catalogue.ts`, `backend/src/modules/ai/ai.module.ts` + 4 files that referenced the relocated `ObjectStorageService`, `backend/src/modules/organization-applications/{application-documents.service.ts,organization-applications.module.ts}`, `backend/src/queue/queue-worker.module.ts`, `backend/test/support/memory-prisma.ts` (added `deleteMany`), `backend/test/unit/{keycloak-authorization-tooling,keycloak-role-resolver}.spec.ts`, `src/features/admin/AdminWorkspace.tsx`, `src/services/auth/access.ts`. Deleted (`D`): `backend/src/modules/ai/object-storage.service.ts` (moved to `backend/src/modules/storage/`). Everything else showing as modified in `git status` (Phase 0/1 files, e.g. `backend/scripts/archive-blueprint-version.ts`, `src/features/admin/blueprints/{authorities,catalogue}.tsx`) predates this phase and was not touched this session.

## N. Claude Code continuity record

This phase was executed by Claude Code (Sonnet 5) in one continuous session following the user's "Start the plan" instruction against a plan file reviewed beforehand. Preflight (git state, migration-applied discrepancy, source-policy reconciliation) was done read-only, per brief §2. The one stale line found in `docs/PHASE_1_PROGRESS_REPORT.md` §E ("Migration written, not applied", contradicting §B) was corrected in place with an explanatory note. Mid-session, the plan to reuse `ObjectStorageService` surfaced a real architectural gap — it lived in the `ai` module with no exports, and `organization-applications` already independently re-provided the same class as its own separate provider — which was resolved by extracting it into a new `storage` module, documented in section G above.

**Mandatory stop.** No Phase 3A/3B work, no AI extraction work, and no Academy customization work follows this report. Waiting for explicit review and approval before any further phase begins.
