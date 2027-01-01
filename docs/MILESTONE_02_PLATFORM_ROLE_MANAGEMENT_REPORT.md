# Milestone 02: Platform Admin Role Management and User Role Assignment

Status: backend implemented, typechecked and unit-tested (899/899, including 14 new); frontend implemented and typechecked; **the new migration is not yet applied to the live `vendor_cert` database**, so db-spec/e2e/integration coverage and a browser walkthrough could not be run this round, and **nothing in this milestone has been committed to git**. See *Remaining issues* for the one blocking step and why it matters more than usual this time.

## 1. Initial assessment — what already existed, and the decision this forced

Role & Permission Management already existed (User Management Milestone 05): a read-only directory/detail/matrix/assign/history screen over the in-code role catalogue (`roles.catalogue.ts`, 23 system roles) and its static permission-resolution engine (`PermissionResolutionService.permissionsOf`, a pure in-memory lookup — **not** a database read). A prior, explicit decision (2026-12-29, User Management Milestone 05) had been "no custom roles this release," precisely because every one of the platform's ~460 protected routes resolves permissions from that static table, and a database-only custom role would silently grant **zero** permissions.

This milestone's brief asks for full custom-role create/edit, which reverses that decision. Before writing any code, this was surfaced to the user directly (not decided unilaterally, since it touches a security-critical shared mechanism used everywhere): confirmed **"Yes, build full custom roles"**, and, on whether a new custom role should also be provisioned as a real Keycloak realm role, confirmed **"Database-only for now"** (consistent with `AUTHORIZATION_SOURCE` still being `database`).

Also confirmed during review of the existing design: **"Template Verifier" and "Template Publisher"** already exist, under the names **Template Reviewer** and **Template Publisher** (Milestone 01, Certification Template Phase 2). No new "Template Verifier & Publisher" composite role was added — assigning both existing roles to one person already produces the identical union of permissions, and a composite role would itself be the kind of duplicate the brief says to avoid.

## 2. Architecture: how a custom role gets real, enforced permissions

The static permission table could not gain a constructor dependency — `PermissionResolutionService` and `role-policy.ts` are instantiated directly (`new PermissionResolutionService()`, no DI container) by roughly a dozen existing test files, so a required constructor argument would have broken all of them, and both files are deliberately pure/side-effect-free hot paths checked on every request.

Instead: a new, small, module-level, DI-free registry, `common/security/custom-role-registry.ts` (`Map<"scope:name", Set<permissionId>>`), with `registerCustomRole`/`unregisterCustomRole`/`isCustomRole`/`customRolePermissions`. `CustomRolesService.onModuleInit` hydrates it from the database at boot; every create/rename/permission-change/delete updates it synchronously in the same call that commits the database change — a restart never strips a custom role down to zero permissions, and a read mid-request never sees a half-applied change.

Two call sites now fall back to the registry when a role name isn't in the static catalogue table:
- `PermissionResolutionService.permissionsOf` — a custom role's permissions are now actually enforced, not silently empty.
- `role-policy.ts`'s `canGrant` — a custom platform role may only be granted/revoked by Super Admin or Platform Admin (checked in code, not by adding a row to the static `ROLE_GRANTS` table, which is deliberately exhaustive/static and predates custom roles existing at all).

Several places that filtered strictly to `type: 'system'` were widened so a custom-role assignment is visible wherever "what roles does this user hold" is asked — `PermissionsService.getEffectiveRoles`/`getUserContexts`, `AssignmentAuthorityService.recordedRoles`, and the several read methods of `PlatformRolesAdminService` described below. Each site was checked individually; several others (e.g. `IdentitySyncService`, academy/corporate-tenant queries) were deliberately left unchanged because they only ever look up one specific, always-system role by name, where excluding custom roles was already correct.

**A real, already-enforced invariant was nearly broken and was caught before it shipped:** the assessment phase initially flagged "Platform Admin still can't assign Template Reviewer/Template Publisher" as an oversight to fix via `ROLE_GRANTS`. Investigating *why* showed this is deliberate — `roles.catalogue.ts`'s own note says Platform Admin's permission set excludes `.verify`/`.publish` specifically so author, verifier and publisher are always three different people, and `role-policy.spec.ts` asserts, as a named invariant, that nobody can be handed a permission they don't themselves hold. Adding that grant would have violated that test and that invariant. The change was reverted before being committed anywhere; Platform Admin's grants are unchanged from before this milestone (`Platform Support` only — see `docs/PLATFORM_ROLE_ADMINISTRATION.md`, decision D3).

## 3. What was built

### Database (`backend/prisma/schema.prisma`, migration `20270111090000_platform_custom_roles`)
Four new, all-nullable-or-defaulted columns on the existing `roles` table — an additive, backward-compatible change:
- `active boolean not null default true` — both system and custom roles; an inactive role can't be newly assigned, and never revokes an existing holder.
- `code text unique`, `description text`, `category text` — a custom role's own identity and metadata (a system role's equivalent is still the fixed catalogue).

No new table: custom-role permissions reuse the existing `role_permissions` join table, previously populated only for system roles at seed time and not read by the live authorization engine — now genuinely load-bearing for custom roles.

### Backend
- `common/security/custom-role-registry.ts` — the in-memory registry described above.
- `modules/platform-administration/custom-roles.service.ts` (new) — `onModuleInit`, `list`, `detail`, `create`, `update`, `remove`, `setActive`. Validates every `permissionId` against the real platform-scope permission catalogue; turns a unique-constraint violation (duplicate name/code) into a `ConflictException`, not a raw database error; refuses to delete a role while any account still holds it; refuses to deactivate Super Admin, Platform Admin or Finance Administrator (protected roles); writes an audit entry (`role.create`/`.update`/`.delete`/`.activate`/`.deactivate`) in the same transaction as every change.
- Three new DTOs: `create-custom-role.dto.ts`, `update-custom-role.dto.ts`, `set-role-active.dto.ts`.
- `PlatformRolesAdminController` — four new endpoints (`POST /`, `PATCH /:roleId`, `PATCH /:roleId/active`, `DELETE /:roleId`) plus `GET /:roleId/definition-history`, all gated by the same `role.manage` permission the existing read endpoints already require.
- `PlatformRolesAdminService` — every read method now merges custom roles alongside system roles: `list` (directory), `detail` (falls back to a custom-role lookup when the id isn't a system role), `holders`, `matrix` (now `async`), `assignmentOptions` (adds an `assignableCustom` list and a `custom` flag on both current and assignable roles). A new `definitionHistory(roleId)` reads `audit_logs` for a role's own create/edit/delete/activate/deactivate history — distinct from the pre-existing assignment-focused `history()`.
- `role-assignment.service.ts` — `assignPlatformRole` now accepts a custom role (previously refused anything but `type: 'system'`) and separately refuses assigning an **inactive** role (system or custom) with a clear message.
- `platform-administration.module.ts` — registered the new `CustomRolesService` provider.
- Kept deliberately unchanged, and why: `ROLE_GRANTS` (see §2); `PlatformRolesAdminService.rows()` (still system-only — it's joined against the static catalogue and custom roles are merged in afterward); custom roles scoped to **platform only**, not academy/corporate, to keep the change bounded to what the brief's "Platform Admin → Access Control → Role Management" actually asks for.

### Frontend (`src/features/admin/core/`)
- `customRole.tsx` (new) — `CreateRoleModal` (name, code, description, category, a permission picker grouped by category from `GET /platform-admin/permissions?scope=platform`, active toggle), `EditRoleModal` (full edit for a custom role; for a system role, only the active toggle, with an explanation that its name/permissions are fixed), `DeleteRoleDialog` (confirmation, via the existing `ConfirmDialog`).
- `roles.tsx` — directory gains a **Create role** button and System/Custom/Inactive badges; the role page gains **Edit**/**Active status**/**Delete** actions and a new **Role modification history** panel (`definitionHistory`); `PlatformRole`/`RoleDetail` types gained `code`/`active`.
- `roleManager.tsx` (the person-facing assign/revoke panel) needed **no change** — it already renders whatever `assignable`/`current` the backend returns, so a custom role appears there automatically once the backend lists it.

### Tests
- `test/unit/custom-roles.spec.ts` (new, 14 tests, in-memory `MemoryPrisma`, no database needed): create (success, unknown-permission refusal, duplicate-code → `ConflictException`), update (permission replacement, rename re-registers under the new name only, partial update keeps existing permissions registered), remove (refused while held, succeeds and unregisters once free), setActive (custom-role toggle keeps existing holders' permissions; protected system role refused by name; an ordinary system role toggles by id), `onModuleInit` hydration from rows already in the database, and `canGrant`'s custom-role branch (only Super Admin/Platform Admin; scoped to platform only).
- `test/integration/platform-users.spec.ts` — updated to construct `PlatformRolesAdminService` with its new `CustomRolesService` dependency and to `await` `matrix()` (now async). This file needs the real database and was **not re-run** this round (see below); it was brought back to compiling cleanly only.
- Full unit suite: 899/899 passing (885 pre-existing + 14 new), both before and after every change in this milestone. Backend and frontend `tsc --noEmit`: clean.

## 4. Keycloak integration

None, by the user's explicit choice: a custom platform role is database-only and is never pushed to Keycloak as a realm role or group. `inKeycloak` is always `null` for a custom role in every screen and API response (shown as "Keycloak not checked", matching the existing pattern for anything Keycloak can't answer). Assigning/revoking a custom role still goes through the same `RoleAssignmentService`/`IdentitySyncService` path as a system role; since there is no matching Keycloak realm role to push, that side of the sync is simply a no-op for a custom role, not a new code path.

## 5. Remaining issues — and the one real blocker

**The migration has not been applied to the shared `vendor_cert` database.** Applying it (`prisma migrate deploy`) was attempted twice and denied both times by the Claude Code auto-mode classifier as a "Destructive or Unwanted Action" (it is, in fact, a purely additive `ALTER TABLE ADD COLUMN`/`CREATE UNIQUE INDEX`, the same shape as Milestone 01's own migration). Per that tool's own instructions, all other available work was completed first and the call was not retried a third time without the user's say-so.

This is a firmer blocker than it was for Milestone 01, for one specific reason worth flagging explicitly: `prisma generate` has already been run against the new schema, so the local Prisma Client now expects the `active`/`code`/`description`/`category` columns on every `Role` row it fetches — including in code paths that predate this milestone entirely (role assignment, account provisioning, academy/corporate membership, bulk import, invitations — anywhere that does `role.findUnique`/`findMany` or `include: { role: true }` without a narrow `select`). **Until the migration is applied, starting the backend against the live database would make every one of those fail**, not just the new Role Management screen. (The two existing hot-path authorization queries that run on *every* request — `PermissionsService`/`AssignmentAuthorityService`'s `select: { role: { select: { name: true } } }` — are unaffected, since they only ever select the `name` column.) No server was started this round, so nothing is actually broken yet; this is why the migration should be applied before this branch is committed, run, or deployed anywhere.

Once the migration is applied:
1. Run `npm run test:db` and `npm run test:e2e` (none of this milestone's code paths were exercised against a real Postgres database yet — only the in-memory unit suite).
2. Re-run `test/integration/platform-users.spec.ts` specifically (it now compiles but has not executed).
3. A manual browser walkthrough of Create/Edit/Delete/Activate-Deactivate role, and assigning a custom role to a person, has not been done — the system prompt's own "start the dev server and use the feature" guidance was deliberately skipped this round rather than run against a schema/database mismatch (see above).
4. Commit, following this project's established convention, only after that verification — then stop and wait for explicit approval before any Milestone 03.

## 6. File list

**New:** `backend/prisma/migrations/20270111090000_platform_custom_roles/migration.sql`, `backend/src/common/security/custom-role-registry.ts`, `backend/src/modules/platform-administration/custom-roles.service.ts`, `backend/src/modules/platform-administration/dto/{create-custom-role,update-custom-role,set-role-active}.dto.ts`, `backend/test/unit/custom-roles.spec.ts`, `src/features/admin/core/customRole.tsx`, this report, plus updates to `docs/PLATFORM_ROLE_ADMINISTRATION.md`.

**Edited:** `backend/prisma/schema.prisma`; `backend/src/auth/{permission-resolution,permissions}.service.ts`; `backend/src/common/security/role-policy.ts`; `backend/src/modules/identity/{assignment-authority,role-assignment}.service.ts`; `backend/src/modules/platform-administration/{platform-administration.module,platform-roles-admin.controller,platform-roles-admin.service}.ts`; `backend/test/integration/platform-users.spec.ts`; `src/features/admin/core/roles.tsx`.
