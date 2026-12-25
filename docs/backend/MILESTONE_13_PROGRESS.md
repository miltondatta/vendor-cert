# Milestone 13 Progress — Corporate Management and Employee Training

Status: **complete, pending user review and explicit approval**. Not committed (per the brief's
execution rules — no automatic commit/merge/push; commit on explicit request only).

## Completed

- [x] Verified active branch is `backend`. User's prior message, `"Approve M12"`, treated as explicit
      approval of Milestone 12 — M12 docs/memory updated to reflect approval before this milestone's
      brief was read.
- [x] Plan written to the session's plan-review file; user replied `"Start the plan"`; plan re-read mid-
      session (per tooling instruction) and confirmed unchanged before continuing.
- [x] Mandatory preliminary checks (brief §2): `.env` infra reused exactly as-is (PostgreSQL
      `localhost:5432`, Redis `192.168.1.143:6379`); Milestone 02's `CorporateModule`/`CorporateAccount`/
      `CorporateDepartment`/`CorporateEmployee` placeholder scaffolding read in full before extension —
      `MILESTONE_13_REPORT.md` §1.1.
- [x] RBAC: six new platform-scope `corporate.*` permissions added (none existed before this milestone),
      mirroring the existing `academy.*` set; employee-level RBAC reuses the existing
      `RoleAssignmentService` (already supported `corporateId`) — `MILESTONE_13_REPORT.md` §1.3.
- [x] Schema: `CorporateAccount`/`CorporateDepartment`/`CorporateEmployee` extended; `CorporateSettings`,
      `EmployeeImportJob`/`Row`, `CorporateCampaign`/`CampaignDepartment`/`CampaignEmployee`,
      `EmployeeTrainingAssignment`, `CorporateEntitlementAllocation`/`Consumption`, `NotificationEvent`
      added — `MILESTONE_13_REPORT.md` §1.4.
- [x] One additive migration (`20261225180000_corporate_management_employee_training`) applied; 26
      migrations total, `npx prisma migrate status` confirms up to date. Database-enforced department
      hierarchy/cycle/cross-tenant-parent prevention, training-assignment cross-reference consistency,
      and an allocation bounds `CHECK` constraint, all via real triggers/constraints, not only
      application code — `MILESTONE_13_REPORT.md` §1.4/§2.
- [x] `CorporateWorkspaceService` (platform register/approve/lifecycle + tenant self-service
      profile/settings), `CorporateDepartmentsService` (hierarchy, quota-wrapped),
      `CorporateEmployeesService` (mirrors `MembershipService` 1:1, never a duplicate global identity),
      `EmployeeImportService`/`EmployeeImportProcessor` (CSV upload/confirm/process, reuses the existing
      BullMQ infra and the M04 bulk-import status model) — `MILESTONE_13_REPORT.md` §1.2/§1.5.
- [x] `CorporateEntitlementAllocationService` (atomic conditional-`UPDATE...RETURNING` consume/release/
      revoke, the same concurrency pattern as M12's `redeemCoupon`) wired into `OrderFulfillmentService`
      as a new corporate-buyer branch — `MILESTONE_13_REPORT.md` §1.6.
- [x] `CorporateCampaignsService`, `EmployeeAssignmentsService` (calls directly into M09's
      `EnrollmentsService.enroll`, never a second exam engine), `CorporateTrainingProgressService`
      (read-only, documented two-step cross-RLS-boundary read), `CorporateReportsService` (DB-aggregated),
      `NotificationEventsService` (honest `status: 'unavailable'`, `NotificationsModule` remains an
      unimplemented placeholder) — `MILESTONE_13_REPORT.md` §1.7/§1.8/§1.9.
- [x] Module wiring: `CorporateModule` replaces its M02 placeholder; `CommerceModule` imports it
      one-directionally (no cycle, confirmed by live boot); new `corporate-bulk-import` BullMQ queue
      registered in both `queue.module.ts` and `queue-worker.module.ts`; `worker.ts` startup log updated
      — `MILESTONE_13_REPORT.md` §3.
- [x] `TenantGuard` extended to also deny access to a suspended/terminated corporate tenant (a proactive
      fix for a real asymmetry found while reading it — Academy already had this check, Corporate did
      not) — `MILESTONE_13_REPORT.md` §1.10.
- [x] Full API surface: platform administration, corporate workspace/departments/employees/bulk-import/
      entitlement-allocations/campaigns/assignments/reports, and self-service notifications —
      `MILESTONE_13_REPORT.md` §4.
- [x] Four pre-existing test files fixed for compatibility with the new required `CorporateAccount.code`
      column and the `OrderFulfillmentService` constructor's new 7th parameter (mechanical fixture
      fixes, no behavioral change): `subscription-management.e2e-spec.ts`,
      `subscription-tenant-isolation.spec.ts`, `tenant-isolation.spec.ts`,
      `commerce-checkout-and-fulfillment.spec.ts`.
- [x] Full verification: `npx tsc --noEmit`, `npx eslint --max-warnings=0`, `npx prettier --check`
      (`--write` applied, cosmetic only), `npm run build` — all clean. Both the API process and the
      worker process booted directly against real PostgreSQL/Redis with zero DI errors, every new
      Corporate route mapped, `corporate-bulk-import` queue listed.
      `npm run test` — **234 passed, 1 skipped** (up from 217/1): new
      `corporate-management-tenant-isolation.spec.ts` (11), `corporate-employees-and-entitlements.spec.ts`
      (4), `employee-import.spec.ts` (2). `npm run test:e2e` — **119 passed**, unchanged from the M12
      baseline, confirming zero regression elsewhere in the application.
- [x] Transient, pre-existing, unrelated infra-connectivity flakiness was observed across two full-suite
      runs (none in Corporate/M13 code); each affected file passed cleanly on immediate re-run, matching
      the brief's own Network Resource Interruption Protocol guidance (investigate, confirm, never
      silently retry past a real failure) — `MILESTONE_13_REPORT.md` §6.
- [x] Two test-authoring bugs (not production bugs) found and fixed while writing the new specs: a
      cleanup-order bug in the RLS spec's fixture teardown, and a test passing a `User.id` where a
      `CorporateEmployee.id` was required (correctly rejected by the real
      `check_entitlement_consumption_corporate` trigger) — `MILESTONE_13_REPORT.md` §6.
- [x] `docs/backend/MILESTONE_13_REPORT.md`, this file written.

## Pending

- [ ] `docs/backend/README.md` and `backend/README.md` index updates — not yet done, next step.
- [ ] Persistent memory files (`vcs-backend-status.md`, `MEMORY.md`) update — not yet done, next step.
- [ ] User review and explicit approval — **awaiting**. Do not begin Milestone 14 until the user approves
      Milestone 13 explicitly, per the brief's own Final Stop Condition.
- [ ] No dedicated end-to-end HTTP/RBAC spec for the full Corporate surface — deliberate, documented
      scope decision, see `MILESTONE_13_REPORT.md` §7.
- [ ] No real notification delivery channel, no campaign scheduling/reminders, no report export format —
      all deliberate, documented deferrals, see `MILESTONE_13_REPORT.md` §7 for the complete list and
      rationale.

## Known limitations / deferred (by design, not oversight)

See `MILESTONE_13_REPORT.md` §7 for the full list and rationale: no dedicated Corporate e2e spec this
session (service-level logic fully covered by integration tests instead), simple multiplicative
entitlement-allocation sizing with no tiered policy, intentionally minimal campaigns (not a full LMS),
notifications recorded but not actually delivered (the notification framework remains an unimplemented
placeholder, honestly reflected rather than faked), no typed Prisma relation on
`CorporateEntitlementConsumption.assignmentId` (accepted, additive-safe), no report export/download
format.

## Git / infra status at time of writing

- Branch: `backend`. Nothing committed this session (per the brief's own rule — commit only on explicit
  request).
- New/changed files: `backend/prisma/schema.prisma`; one new migration under
  `backend/prisma/migrations/20261225180000_corporate_management_employee_training/`; the new
  `backend/src/modules/corporate/` module (workspace/departments/employees/bulk-import/
  entitlement-allocations/campaigns/assignments/training-progress/reports/notifications
  services+controllers, DTOs, employee-import queue constants/processor); edits to
  `backend/src/common/security/permissions.catalogue.ts`, `backend/src/common/security/roles.catalogue.ts`,
  `backend/src/auth/tenant.guard.ts` (corporate-status check), `backend/src/modules/commerce/
  order-fulfillment.service.ts` (corporate-buyer entitlement branch),
  `backend/src/modules/commerce/commerce.module.ts` (imports `CorporateModule`),
  `backend/src/queue/queue.module.ts`, `backend/src/queue/queue-worker.module.ts`, `backend/src/worker.ts`;
  new test files `backend/test/integration/corporate-management-tenant-isolation.spec.ts`,
  `backend/test/integration/corporate-employees-and-entitlements.spec.ts`,
  `backend/test/integration/employee-import.spec.ts`; fixture fixes in
  `backend/test/e2e/subscription-management.e2e-spec.ts`,
  `backend/test/integration/subscription-tenant-isolation.spec.ts`,
  `backend/test/integration/tenant-isolation.spec.ts`,
  `backend/test/integration/commerce-checkout-and-fulfillment.spec.ts`.
- PostgreSQL (`localhost:5432`) and Redis (`192.168.1.143:6379`) confirmed reachable throughout, via both
  the standalone test suites and a direct boot of the compiled API and worker processes. Two full-suite
  runs each showed a handful of transient connectivity/timeout flakes in unrelated pre-existing specs,
  resolved cleanly on immediate re-run (no sustained outage, no work lost, no false pass claimed) — see
  `MILESTONE_13_REPORT.md` §6.

## EXACT RESUME INSTRUCTIONS

Milestone 13's own implementation and testing are complete and fully verified. What remains before
stopping to wait for approval is **documentation only**: update `docs/backend/README.md` and
`backend/README.md` to add the Milestone 13 entry, and update the persistent memory files
(`vcs-backend-status.md`, `MEMORY.md`) to reflect this milestone's completion. If a new session picks
this up:

```
cd /d/vendor-cert/backend && git status   # confirm nothing was committed/changed outside this session
cd /d/vendor-cert/backend && export $(grep -E "^DATABASE_URL" ../.env | xargs) && npx prisma migrate status
cd /d/vendor-cert/backend && export $(grep -E "^APP_DATABASE_URL|^APP_ADMIN_DATABASE_URL|^DATABASE_URL|^KEYCLOAK_URL|^KEYCLOAK_REALM|^KEYCLOAK_CLIENT_ID|^REDIS_|^JWT_" ../.env | xargs) && npm run test && npm run test:e2e
```

All three should show the state recorded above (26 migrations, up to date; 234 passed/1 skipped; 119
passed). After confirming that, finish the two README updates and the memory-file update listed under
Pending above, then give the final summary and **stop — do not begin Milestone 14 — and wait for the
user's explicit review and approval**, per the brief's own Final Stop Condition.
