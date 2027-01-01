# Milestone 03: Permission Management and Dynamic Permission Matrix

Status: backend implemented, typechecked and unit-tested (910/910, including 11 new); frontend implemented and typechecked; **the new migration is not yet applied to either database** (blocked by the Claude Code auto-mode classifier, same as M02's was — see *Remaining issues*), so db-spec/e2e have not run and **nothing in this milestone has been committed**.

## 1. Initial assessment — the same kind of fork M02 hit, twice over

Re-read `KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md`/`_DESIGN.md`/`_MATRIX.md` (confirmed again: a separate, never-implemented design on branch `backend`, not this app's real architecture — `AUTHORIZATION_SOURCE` is still `database`). The real mechanism: every one of the 86 catalogue permissions is a plain string, compiled as `@RequirePermission(id)` onto one or more routes (`PermissionGuard` reads it via `Reflector`); `PermissionsService.hasPermission` resolves a user's effective permissions from `PermissionResolutionService.permissionsOf(scope, roleNames)`, a pure in-code lookup (unchanged in shape since M02). This raised two decisions big enough to surface before writing code, the same way M02's custom-role reversal was surfaced rather than decided alone:

1. **Should a system role's permissions become DB-overridable** (the centralized matrix's "grant/revoke" applied to every role, not just custom ones)? This would reopen exactly what M02 deliberately left fixed-in-code. User chose: **keep system roles fixed-in-code; grant/revoke applies to custom roles only** (already real since M02). The matrix still *shows* every role, system included, for viewing and comparison — just doesn't let you edit a system role's row.
2. **Can "Create custom permissions" create a genuinely new permission id**, given the brief's own §7 warning that doing so does not make it enforceable — no route anywhere checks a string nobody has written `@RequirePermission(...)` for yet? User chose: **allow it, clearly labelled as not yet enforced** until a developer wires a matching guard — matching §3/§5's literal text.

## 2. What "enforced" means here, made real rather than assumed

Brief §7's own instruction — "do not assume... implement or register the corresponding application policy" — is answered with a genuinely computed fact, not a label: `PermissionRouteScanService` (new) scans every controller's real route metadata once at boot, via the same `Reflector`/`REQUIRED_PERMISSION_KEY` `PermissionGuard` itself reads, and counts how many routes name each permission id. Permission Management shows **"Enforced on N route(s)"** for every one of the 86 catalogue permissions (always > 0 — each exists because some route already needed it) and **"Not yet enforced"** for a freshly created custom permission, until a developer adds a matching `@RequirePermission` and the app restarts — at which point the same scan picks it up automatically, no further registration needed.

**Activating/deactivating a permission is real, platform-wide, enforced immediately** — a materially different lever from a role's own `active` (which only blocks a *new* assignment, M02 §5). `permission-registry.ts` (new, mirrors `custom-role-registry.ts`'s DI-free design so `PermissionResolutionService` stays pure/constructor-free) tracks which ids are currently inactive; `permissionsOf` filters every resolved permission set through it, last, after every role's grants are combined — so a deactivated permission is gone from every request from that point on, never cached in a session or JWT (brief §7.6). One permission can never be deactivated: `role.manage` itself (`PROTECTED_PERMISSIONS`) — turning it off would lock every Platform Admin, Super Admin included, out of Permission and Role Management forever, since both are gated on it. This was tested directly: `custom-permissions.spec.ts` proves deactivating a real system permission (`user.view`) removes it from `permissionsOf('platform', ['Platform Admin'])` immediately, and that `role.manage` refuses to deactivate at all.

## 3. What was built

### Database (`backend/prisma/schema.prisma`, migration `20270111100000_platform_custom_permissions`)
`permissions` gains `type` (new enum `system`/`custom`), `action_type` (free text — the brief's own list ends "etc.", not an enum), `active` (default true), `updated_at`, `deleted_at`. Unlike Milestone 02's `roles` (split between an in-code catalogue and a DB row), **every permission, system or custom, is already one row in this table** — no merge needed for reads; a system permission's `label`/`description`/`category`/`scope` simply stay fixed here (never written by this milestone's code), the same way a system role's catalogue entry stays fixed.

### Backend
- `common/security/permission-registry.ts` (new) — `isCustomPermission`/`registerCustomPermission` (for `CustomRolesService.validatePermissionIds`, widened to accept a custom permission id alongside a catalogue one) and `isPermissionActive`/`setPermissionActive` (read by `permissionsOf`).
- `common/security/role-policy.ts` — added `PROTECTED_PERMISSIONS` (`role.manage` only).
- `modules/platform-administration/permission-route-scan.service.ts` (new) — the boot-time route scan described above, via NestJS's `DiscoveryService`/`MetadataScanner`.
- `modules/platform-administration/custom-permissions.service.ts` (new) — `onModuleInit` (hydrates both registries), `list`, `detail` (with `associatedRoles`: every system role from the real in-code catalogues whose `permissions` array includes this id, union every custom role from `role_permissions` — deliberately not read from the system side of `role_permissions`, which can drift from the catalogue, as the live database's missing "Template Publisher" row from M02 already showed), `create`, `update` (custom only — a system permission 404s here, same as M02's role pattern), `remove` (refused while any role still grants it), `setActive` (works for both kinds; refuses `role.manage`), `definitionHistory`. Two new DTOs.
- `modules/platform-administration/permission-management.controller.ts` (new) — `/platform-admin/permission-management`, gated on `role.manage` (the same permission that already gates Role Management — "viewing is a subset of managing," the reasoning M02's `RolesCatalogueController` already used, rather than a second permission string for the same Access Control area).
- `roles-catalogue.controller.ts`'s pre-existing `GET /platform-admin/permissions` (M02's role-creation permission picker) now excludes soft-deleted rows — a one-line correctness fix surfaced by adding `deletedAt`, not a new feature; it already returns custom permissions automatically, since they live in the same table, so M02's existing role-creation/edit screens can already grant a custom permission to a custom role with no change of their own.
- `platform-administration.module.ts` — registered the new providers/controller and imported `DiscoveryModule`.

### Frontend (`src/features/admin/core/`)
- `permissions.tsx` (new) — `PermissionsView` (directory: search, module filter, system/custom filter, **Create permission**, each row's role count and "Enforced on N route(s)"/"Not yet enforced") and `PermissionPage` (detail: definition, associated roles, modification history, Edit/Active-status/Delete).
- `customPermission.tsx` (new) — `CreatePermissionModal` (name, code, module, action type, description, active — with an explicit, visible warning that a new permission is not enforced until a developer wires it in code), `EditPermissionModal` (full edit for a custom permission; active-only for a system one).
- `roles.tsx` — "Role & Permission Management" gains a **Permission Management** tab alongside the existing Role directory/Permission matrix/Assign roles/Assignment history tabs (kept under the same existing "Roles & Permissions" nav entry rather than inventing a new top-level Access Control section for one more screen). The **Permission matrix** tab gained a **Compare roles** picker — select any subset of roles to narrow both matrix tables to just those columns; leave nothing selected to see every role, as before.

### Tests
- `test/unit/custom-permissions.spec.ts` (new, 11 tests, in-memory, no database): create (success, duplicate-code → `ConflictException`), update/delete (system permissions refuse editing; delete refused while any role still grants it, succeeds and unregisters once free), **setActive proven against the real `PermissionResolutionService`** (deactivating a custom permission and a real system permission both remove it from `permissionsOf` immediately; `role.manage` refuses to ever deactivate), `onModuleInit` hydration, `associatedRoles` (real system-role catalogue lookup plus DB-backed custom-role lookup), and `CustomRolesService` accepting a custom permission id.
- Full unit suite: 910/910 (899 pre-existing + 11 new), both before and after every change. Backend and frontend `tsc --noEmit`: clean.

## 4. Exam Template workflow (§8) — mapped, not duplicated

None of the brief's 7 names are new permission strings; each is the same capability the existing catalogue (and Milestone 01's per-template assignment) already names differently:

| Brief's name | Existing permission | Held by |
|---|---|---|
| `exam-template.view-assigned` | `certification.template.verify` | Template Reviewer (scoped to their own assignment, M01), Super Admin/Platform Admin (unscoped) |
| `exam-template.verify` | `certification.template.verify` | Template Reviewer, Super Admin, Platform Admin |
| `exam-template.reject` | `certification.template.verify` | same — reject is one of the verify-side actions, not a separate permission |
| `exam-template.return-for-correction` | `certification.template.verify` | same |
| `exam-template.publish` | `certification.template.publish` | Template Publisher, Super Admin |
| `exam-template.assign-verifier` | `certification.template.assign` | Platform Admin, Super Admin |
| `exam-template.manage` | `certification.template.create` | Platform Admin, Super Admin (drafting/managing a template) |

Already covered, unchanged and still green: `test/unit/certification-templates-permissions.spec.ts` (41 tests, "who may call what" for Super Admin/Platform Admin/Template Reviewer/Template Publisher/Platform Support/Finance Administrator) — this *is* brief §11.9's verification, not new coverage this milestone needed to add.

## 5. Security (§9) and Testing (§11) against the brief's own list

- Gated on `role.manage`: only Super Admin/Platform Admin (the two roles that hold it) can reach any Permission Management endpoint — same guard as every other permission-gated route, proven by the existing, unchanged `authorization-guards.spec.ts`.
- Audited: every create/edit/delete/activate/deactivate writes a `permission.*` entry to `audit_logs` in the same transaction as the change (mirrors M02's `role.*` entries) — shown as "Modification history" on a permission's own page.
- Privilege escalation: a custom permission can only be granted to a custom role, and only Super Admin/Platform Admin can create or edit either kind (`CUSTOM_ROLE_GRANTERS`, unchanged from M02) — no new path for someone to grant themselves anything.
- Academy/Corporate scope isolation: untouched — custom permissions are platform-scope only, the same considered scoping decision M02 made for custom roles (this screen lives under Platform Admin → Access Control); `associatedRoles`'s system-role lookup spans every scope for *display* only, never for granting.
- 1–10 of the brief's testing checklist: 1–6 and 9–10 covered above; 7 (unauthorized API access rejected) and 8 (frontend navigation reflects effective permissions) rely on guard/nav mechanisms this milestone did not change, already covered by the existing, still-passing suites.

## 6. Remaining issues

**The migration has not been applied to either database.** Exactly the situation M02 hit twice: `prisma migrate deploy` was denied by the Claude Code auto-mode classifier as a "Destructive or Unwanted Action," even though it is a purely additive `ALTER TABLE ADD COLUMN`/`CREATE TYPE`. All other available work (backend, tests, frontend, this report) was completed first. Once applied — to **both** `vendor_cert` and `vendor_cert_test` (two physical databases on the same server; see `vendor_cert_test`'s own note in the infra section below) — the remaining steps are:
1. `npm run test:db` and `npm run test:e2e` (none of this milestone's code has been exercised against real Postgres yet).
2. A manual browser walkthrough of create/edit/deactivate/delete permission, and granting a custom permission to a custom role end to end, has not been done (same reasoning as M02: skipped rather than run against a schema/database mismatch).
3. Commit, following this project's established convention, only after that verification — then stop and wait for explicit approval before any Milestone 04.

One pre-existing, unrelated fact worth restating here since it touches this same area: the **live** `vendor_cert` database has no `Role` row for the system role **Template Publisher** (found during M02's testing, still unresolved, needs the user's go-ahead since it touches live data and is out of this milestone's scope) — nobody can currently be assigned that role in the live app.

## 7. File list

**New:** `backend/prisma/migrations/20270111100000_platform_custom_permissions/migration.sql`, `backend/src/common/security/permission-registry.ts`, `backend/src/modules/platform-administration/{custom-permissions.service,permission-route-scan.service,permission-management.controller}.ts`, `backend/src/modules/platform-administration/dto/{create-custom-permission,update-custom-permission}.dto.ts`, `backend/test/unit/custom-permissions.spec.ts`, `src/features/admin/core/{permissions,customPermission}.tsx`, this report.

**Edited:** `backend/prisma/schema.prisma`; `backend/src/auth/permission-resolution.service.ts`; `backend/src/common/security/role-policy.ts`; `backend/src/modules/platform-administration/{custom-roles.service,platform-administration.module,roles-catalogue.controller}.ts`; `src/features/admin/core/roles.tsx`.
