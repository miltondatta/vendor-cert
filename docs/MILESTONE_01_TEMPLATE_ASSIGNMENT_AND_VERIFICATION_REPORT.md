# Milestone 01: Exam Template Management, Assignment, Verification and Publishing

Status: backend implemented and verified against `vendor_cert_test`; frontend implemented and type-checked; **not yet applied to the live `vendor_cert` database** and **not yet verified in a browser** (see *Remaining issues* below). Nothing in this milestone has been committed to git.

## 1. Root cause: why the Template Verifier could not verify templates

Two independent gaps, not a bug in the existing state machine:

1. **Operational** — no account had ever been granted the `Template Reviewer` or `Template Publisher` platform role. `prisma/seed.ts` grants no one either role, and the role catalogue's own pre-existing note said so explicitly ("until someone is actually granted this role, only Super Admin can publish").
2. **Structural** — there was no concept of "this template belongs to this reviewer." Any account holding `certification.template.verify` could act on **every** in-review template platform-wide through a single global queue (`VerificationQueuePage` → `GET /platform-admin/certification-templates?versionStatus=in_review`). That is a mismatch with the brief's "My Assigned Templates" requirement, and it is exactly the authorization gap test scenario §11.8 (direct unauthorized API access) asks about: a Template Reviewer who knew a template's id could already act on it with no 403, regardless of whether a Platform Admin meant for them to.

The fix adds a **per-template assignment** (`TemplateAssignment`) and a single guard, `TemplateAssignmentService.assertMayActOnAssignedTemplate`, called by every verify-side workflow step. Platform Admin and Super Admin (identified by holding `certification.template.create`) remain exempt, per the brief's requirement that they retain direct verify/publish ability.

## 2. Scoping decision, confirmed with the user before implementation

Assignment scopes **verification only**, not publishing:
- `verify`, `reject`, `fieldDecision`, and the `in_review`-originating branch of `requestChanges` are assignment-gated.
- `publish`, `returnVerified` (the publisher's return of a verified version), `suspend`, `reinstate` and `retire` remain identity-gated only, via the existing `assertMayPublishOfficialTemplate` separation-of-duties check — unrestricted by assignment.

This matches the brief's text ("Platform Admin retains direct verify/publish ability... publishing must never bypass verification") and keeps publishing a genuinely separate authorization operation, as required.

## 3. What was built

### Database
- New model `TemplateAssignment` (`template_assignments`): `templateId`, `assignedToUserId`, `assignedByUserId`, `status` (`active`/`ended`), `note`, `assignedAt`, `endedAt`, `endedByUserId`, `endReason`.
- **Database-enforced** "at most one active assignment per template": a partial unique index, `CREATE UNIQUE INDEX ... ON template_assignments(template_id) WHERE status = 'active'` — the same pattern this codebase already uses for every other "unique while active" invariant. A service-layer check alone was not enough to satisfy the brief's "prevent duplicate active assignments"; this makes it impossible even by a direct SQL write.
- Grants match the existing platform-admin-only tables (`template_field_records`, `template_reviews`, …): `app_admin` gets `SELECT, INSERT, UPDATE`; there is **no** `app_user` grant (an Academy can never see who reviews a template) and **no** `DELETE` grant anywhere (assignment history is only ever ended, never deleted).
- Migration: `backend/prisma/migrations/20270110090000_template_verifier_assignment/`. Generated with `prisma migrate dev --create-only` and hand-reviewed: an unrelated, pre-existing schema/DB drift (an FK's `onDelete` behavior on `examination_template_sources`) that the generator also wanted to include was manually removed from the file, so this migration changes only what this milestone asked for.
- Applied to `vendor_cert_test` via `prisma migrate deploy` (non-interactive). **Not yet applied to `vendor_cert`** — awaiting explicit approval, per this project's established convention.

### New permission
`certification.template.assign` (platform scope) — held by Super Admin and Platform Admin only. Added to the catalogue, to both roles, and to `PermissionsService`'s existing database-backed resolution (no parallel authorization mechanism was introduced).

### New backend services and endpoints (all under `/platform-admin/certification-templates`)
- `TemplateAssignmentService` — `eligibleVerifiers()`, `assign()`, `remove()`, `assignmentDetail()`, `assertMayActOnAssignedTemplate()`, `myAssignedTemplateIds()`.
- `TemplateReviewerDashboardService` — backs "My Assigned Templates", filtered from the caller's own id only, server-side, at the Prisma query level (never a client-supplied user id, never frontend-only filtering).
- `PlatformTemplateAssignmentsController`:
  - `GET verifiers/eligible` (`.assign`) — accounts holding `.verify` (or Super Admin), for the assign picker.
  - `GET my-assignments?tab=` (`.verify`) — the reviewer's own dashboard; `tab` is one of `assigned | pending | under_review | verified | rejected | returned`.
  - `GET/POST/DELETE :id/assignment` (`.assign`) — current assignment + full history; assign/reassign; remove.
  - Registered **before** `PlatformCertificationTemplatesController` in the module, same reason as the existing change-reports controller: that controller's bare `GET :id` would otherwise swallow these literal routes.
- `TemplateWorkflowService` gained a 7th constructor dependency (`TemplateAssignmentService`) and now calls `assertMayActOnAssignedTemplate` at the start of `verify`, `reject`, `fieldDecision`, and the `in_review` branch of `requestChanges`/`sendBack`.

### Frontend (Platform Admin)
- **Rename**, scoped exactly to the official-template-library screens (not the separate "AI Research Requests" blueprint-discovery module, and not the Academy's own exam-blueprint-building wizard, which use "blueprint" for a different concept): "Exam Blueprints" → "Exam Templates" in the admin nav, the library page, the template detail page, and the Academy-facing "browse official templates" screens (`vendor/examinations/officialTemplates.tsx`, `academy-exams/templates.tsx`, `VendorWorkspace.tsx` nav).
- **Assign Verifier UI** (`assignment.tsx`): a panel on the template detail page, visible only to accounts holding `certification.template.assign`, showing the current assignment (or "not assigned"), an expandable history, and Assign/Reassign/Remove actions.
- **"My Assigned Templates" dashboard** (`my-assignments.tsx`): the 6 tabs from the brief, each showing counts, backed entirely by `GET .../my-assignments`.
- `verification.tsx` now branches on the signed-in account's own permissions (never a role name, never frontend-only logic — the backend enforces the real restriction regardless of what this renders): a Platform Admin/Super Admin still sees the original global queues; a plain Template Reviewer sees only the assignment-scoped dashboard; a Publisher's "verified, waiting for a publisher" queue stays global, consistent with §2's scoping decision.

### Candidate / exam-creation integration
Already correct before this milestone (confirmed by direct source inspection, not changed): `examination-templates.service.ts`, `examination-blueprints.service.ts` and `examination-allocations.service.ts` all filter official template selection to `status: 'published'` only. Draft/submitted/in-review/verified-unpublished/rejected/suspended templates were already unavailable to candidates; existing exam records and attempts were not touched by this milestone.

## 4. Testing

### Unit — `test/unit/template-assignment.spec.ts` (new, 16 tests, all passing)
Exercises the real `TemplateAssignmentService` + `TemplateWorkflowService` together (not stubbed), against `MemoryPrisma`: Platform Admin exemption; a Template Reviewer refused on verify/reject/requestChanges/fieldDecision with no assignment; success once assigned; a different, unassigned reviewer still refused; reassignment ending the prior active row and preserving history; `assign()` refusing a non-eligible user; `remove()`; `returnVerified` staying unrestricted; and the reviewer dashboard's tab semantics, including that history survives reassignment.

### Database — `test/database/certification-templates.db-spec.ts` (2 new tests, both passing)
Against real PostgreSQL: the partial unique index genuinely rejects a second concurrent active assignment and accepts a new one once the first is ended; `template_assignments` has no `app_user` grant and no `DELETE` grant even for `app_admin`.

### End-to-end — real HTTP, real guards, `vendor_cert_test`
- `test/e2e/exam-blueprints.e2e-spec.ts` (existing file, updated) — the full three-person release flow now explicitly assigns the Template Reviewer before they verify; all 15 tests pass.
- `test/e2e/template-assignments.e2e-spec.ts` (new, 6 tests, all passing) — eligible-verifier listing; refusing a non-eligible assignee; assign/reassign/history; the database's duplicate-assignment rule surfacing as a real 409; removal; every assignment endpoint refused to an account without `.assign`; and the core authorization scenario end to end over real HTTP — a Template Reviewer refused by template id before any assignment exists, succeeding once assigned, with publishing by a never-assigned Publisher still succeeding.
  - Kept deliberately small: every mutating certification-template route is rate-limited (`@SensitiveWrite()`, 20 writes/60s, shared across every caller since the default throttler keys by IP and all tokens share one supertest client), and a single submittable draft alone costs 9 of that budget. An earlier, larger draft of this file reliably hit `429 Too Many Requests`; service- and database-level detail (reassignment races, dashboard tab semantics) is covered faster and without this limit by the unit test above.

### Full suites
- `npx tsc --noEmit` (backend) and `npx tsc --noEmit` (frontend): zero errors.
- `test:unit` (backend): **885/885 passing**, including an existing "golden list" test (`separation-of-duties.spec.ts`) updated to expect the new `.assign` permission on Super Admin and Platform Admin.
- `test:db` (backend), run both as a full suite and with `certification-templates.db-spec.ts` re-run alone twice for confirmation: one pre-existing, environment-bound flaky test reproduces identically every time, unrelated to this milestone — see below. Every other test in every `.db-spec.ts` file this milestone touched passes (`academy-templates.db-spec.ts` 17/17, `examination-templates.db-spec.ts` 8/8, `template-change-reports.db-spec.ts` 5/5, `source-monitoring.db-spec.ts` 4/4).

**Known pre-existing flakiness, not a regression:** `certification-templates.db-spec.ts`'s `lifecycle > requests at the same time: one publication, and different version numbers` fails deterministically with `Transaction already closed` / `Transaction not found` — a hardcoded 5-second interactive-transaction timeout in `official-templates.service.ts`'s version-copy path, marginally exceeded by this environment's SSH-tunneled Postgres latency. Confirmed via `git diff` that this test's logic is untouched by this milestone, and reproduced identically (same test, same failure mode) in two independent isolated runs of the unmodified file before any of this milestone's edits existed in the working tree. Its one downstream cascade (`a published template in full, a newer draft of it not at all`, which depends on data the failed test would have created) fails only alongside it. A full-suite run on 2026-12-31 additionally showed four more tests failing and an unrelated file (`examination-locks.db-spec.ts`, never touched by this milestone) timing out; re-running `certification-templates.db-spec.ts` alone immediately afterward reproduced only the same two known failures and nothing else, confirming the extra failures were resource contention from running the whole suite back to back over the SSH tunnel, not a defect in this milestone's code.

## 5. Modified / new files

**Backend — schema & security**
- `backend/prisma/schema.prisma`, `backend/prisma/migrations/20270110090000_template_verifier_assignment/` (new)
- `backend/src/common/security/permissions.catalogue.ts`, `roles.catalogue.ts`

**Backend — new**
- `src/modules/certification-templates/template-assignment.service.ts`
- `src/modules/certification-templates/template-reviewer-dashboard.service.ts`
- `src/modules/certification-templates/platform-template-assignments.controller.ts`
- `src/modules/certification-templates/dto/assign-verifier.dto.ts`

**Backend — modified**
- `src/modules/certification-templates/certification-templates.module.ts`, `template-workflow.service.ts`

**Backend — tests**
- New: `test/unit/template-assignment.spec.ts`, `test/e2e/template-assignments.e2e-spec.ts`
- Modified (constructor wiring only, or an added assignment step): `test/unit/certification-templates.spec.ts`, `test/unit/template-change-reports.spec.ts`, `test/unit/separation-of-duties.spec.ts`, `test/database/certification-templates.db-spec.ts`, `test/database/academy-templates.db-spec.ts`, `test/database/examination-templates.db-spec.ts`, `test/database/template-change-reports.db-spec.ts`, `test/e2e/exam-blueprints.e2e-spec.ts`

**Frontend — new**
- `src/features/admin/certification-templates/assignment.tsx`, `my-assignments.tsx`

**Frontend — modified (rename + new UI wiring)**
- `src/features/admin/AdminWorkspace.tsx`, `src/features/admin/certification-templates/{kit,library,detail,verification}.tsx`
- `src/features/vendor/VendorWorkspace.tsx`, `src/features/vendor/examinations/officialTemplates.tsx`, `src/features/academy-exams/templates.tsx`

## 6. Remaining issues / next steps

1. **No browser verification of the new UI.** This environment has no Keycloak credentials for a real Template Reviewer/Publisher/Platform Admin test account, and `prisma/seed.ts` deliberately creates none (by design, so that roles are only ever granted deliberately). Typechecking passed and the API contract the UI calls against is fully covered by the automated tests above, but the "Assign Verifier" panel and the "My Assigned Templates" dashboard have not been clicked through in a real browser.
2. **Not yet applied to the live `vendor_cert` database.** Needs explicit approval before promoting the migration out of `vendor_cert_test`.
3. **No account currently holds Template Reviewer or Template Publisher** in either database — someone (a Super Admin) still needs to grant these roles to real accounts before the feature is useful in practice; that is a data/operations step, not a code change.
4. Nothing in this milestone has been committed.
