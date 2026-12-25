# Milestone 04 Progress — Platform Administration and User Management

Status: **complete and approved** by the user (2026-12-25). Not committed (per the brief's
execution rules — no automatic commit/merge/push); commit on explicit request only.

## Completed

- [x] Verified active branch is `backend` before starting; confirmed Milestone 02/03 were approved
      (see `vcs-backend-status.md` memory and the M03 report/progress status lines).
- [x] Read `BACKEND_MILESTONE_PLAN.md`, `DATABASE_DESIGN.md` §3, `RBAC_DESIGN.md` §2,
      `API_SPECIFICATION.md`'s pagination envelope, and `BACKEND_ARCHITECTURE.md` §12 (API/worker
      process split) before writing any code; identified and documented the Milestone 04 vs.
      actual-brief renumbering (report §0) and followed `DATABASE_DESIGN.md`'s real
      `academies`/`academy_applications`/`academy_application_documents`/
      `academy_application_events` four-table split rather than inventing a different schema.
- [x] Extended `prisma/schema.prisma`: `AcademyStatus`/`AcademyApplicationStatus`/
      `AcademyDocumentStatus`/`BulkImportJobStatus`/`BulkImportRowStatus` enums; converted
      `academies.status` to the new enum non-destructively; new models `AcademyApplication`,
      `AcademyApplicationDocument`, `AcademyApplicationEvent`, `BulkImportJob`, `BulkImportRow`.
      Generated, hand-edited (non-destructive column conversion, grants block), and applied the
      migration for real via `prisma migrate deploy`.
- [x] Two small follow-up migrations after live testing surfaced gaps: `app_admin` needed `DELETE`
      on the five new tables; `user_roles`' compound unique constraint never actually fires in
      Postgres (NULL-vs-NULL semantics) for any academy/corporate-scope row — two new partial
      unique indexes close that gap, mirroring Milestone 03's existing platform/candidate one.
- [x] `src/common/security/permissions.catalogue.ts`/`roles.catalogue.ts` — four new permission
      strings (`academy.activate`, `academy.terminate`, `user.bulk_import`, `audit.view`),
      distributed to Super Admin/Platform Admin (all four) and Platform Support (`audit.view`
      only); `academy.manage`'s label clarified. Re-seeded (idempotent, confirmed on a second run).
- [x] `UsersService` (Milestone 03 file, extended): `createPendingUser` (idempotent by email,
      auto-grants Candidate, used by bulk-import), `setStatus` (validated status-machine
      transitions, audited), and a blocked-status check on `syncFromVerifiedIdentity` so a
      suspended/inactive user is rejected on their very next request regardless of token validity.
- [x] `RoleAssignmentService.isSuperAdmin` — promoted from a private helper, reused by bulk-import's
      authorization re-derivation.
- [x] New `IdentityCoreModule` (controller-free) — fixes a worker-process DI break found while
      smoke-testing `worker.ts` after wiring the bulk-import queue; `IdentityModule` now imports and
      re-exports it, `QueueWorkerModule` imports it directly.
- [x] New `src/modules/platform-administration/` module: `DashboardService`/`Controller`;
      `UsersAdminService`/`Controller` (list/search/detail/update/activate/deactivate/suspend/
      reactivate/revoke-sessions/memberships/roles/activity); `AcademiesAdminService`/`Controller`
      (register/list/pending/get/history/mark-under-review/approve/reject/request-information/
      activate/suspend/terminate, `@AllowCrossTenant()` at the class level, self-review check,
      transition validation); `BulkImportService`/`Controller` + `BulkImportProcessor` (upload/
      validate/confirm/process/retry/errors, CSV via `csv-parse@7`, new `bulk-user-import` BullMQ
      queue); `RolesCatalogueController` (read-only); `AuditQueryService`/`Controller` (read-only
      over the existing `audit_logs`). Registered in `app.module.ts`, `queue.module.ts`,
      `queue-worker.module.ts`.
- [x] `TenantGuard` extended: an academy's `suspended`/`terminated` status now blocks an ordinary
      member's route with 403 (audited `access.denied.academy_status`) — platform-admin's own
      `@AllowCrossTenant()` routes are unaffected, by design.
- [x] Found and fixed a guard-interaction bug surfaced by this milestone's own e2e test:
      `PermissionGuard` was deriving tenant scope purely from path-param presence, which made every
      `@AllowCrossTenant()` route with a `:academyId`/`:corporateId` segment (i.e. every new
      platform-admin academy route) unreachable even by Super Admin. Fixed by resolving at platform
      scope whenever `@AllowCrossTenant()` is present, while keeping the real path id in the
      denial's audit record. Re-ran Milestone 03's own e2e suite afterward — unaffected.
- [x] `RequirePermission`'s return type widened to `MethodDecorator & ClassDecorator` (needed for
      `BulkImportController`'s class-level decorator), mirroring `AllowCrossTenant`'s existing type.
- [x] New shared `src/common/pagination/` helper (`PaginationQueryDto`, `paginationArgs`,
      `paginate`), matching `API_SPECIFICATION.md`'s documented envelope, capped at 100/page.
- [x] Added `csv-parse@7` (after rejecting `@5` for a moderate vulnerability in the exact code path
      needed) and `@types/multer@1` (devDependency); `npm audit` confirmed unchanged from the
      Milestone 02/03 baseline (43 findings).
- [x] Full automated test suite: `test/integration/platform-admin-academies.spec.ts` (6),
      `test/integration/platform-admin-users.spec.ts` (4), `test/integration/bulk-import.spec.ts`
      (4), `test/e2e/platform-admin.e2e-spec.ts` (6) — all new, all passing against the real live
      database; Milestone 02/03's full pre-existing suite re-run and still green.
- [x] `docs/backend/MILESTONE_04_REPORT.md`, this file, `backend/README.md`, and
      `docs/backend/README.md`'s index updated.
- [x] Confirmed no frontend file changed; confirmed nothing committed; confirmed branch is still
      `backend`.

## Verification run (this session, against the live shared infrastructure)

- `npm run typecheck` — clean
- `npm run lint` — clean
- `npm run format:check` — clean
- `npm run build` — clean
- `npm run test` — 48 passed, 1 skipped (Testcontainers — no Docker daemon in this sandbox, same as
  M02/M03)
- `npm run test:e2e` — 18 passed (12 Milestone 02/03 + 6 new Milestone 04)
- Manual run: booted the full API app (`NestFactory.create` against `dist/src/app.module`) and the
  separate worker process (`worker.ts` via `ts-node/register`) directly, confirming both connect
  cleanly to the live `app_user`/`app_admin` Postgres roles — this is what caught the worker-process
  DI break before any test existed for it. No stray process left running afterward.

## Known issues / deferred

1. `revokeSessions` does not invalidate the user's real Keycloak SSO session (no admin
   credentials/provisioned realm in this environment, same gap as Milestone 03);
   `setStatus('suspend')` is the real, fully enforced cutoff.
2. Four new permission strings not in `RBAC_DESIGN.md` §2's literal catalogue — documented,
   necessary additions.
3. Two pre-existing issues found and fixed this milestone rather than deferred: the
   `PermissionGuard`/`@AllowCrossTenant()` scope bug, and the `user_roles` duplicate-assignment gap
   — see the report §1.4/§1.5.
4. Bulk-import/academy-application document storage is metadata-only — no binary upload/virus
   scanning, per `DATABASE_DESIGN.md`'s own scope for those tables.
5. `npm audit` unchanged from Milestone 02/03 (43 findings, all pre-existing dev-dependency); still
   deferred to Milestone 15.
6. Docker daemon unreachable in this sandboxed session, same as M02/M03 — not re-verified, no
   Docker-relevant change made this milestone.

## Resume point

Milestone 04 is finished and approved. Milestone 05 is the next milestone per
`BACKEND_MILESTONE_PLAN.md`; per standing instructions, it is not started until the user
explicitly sends that brief.
