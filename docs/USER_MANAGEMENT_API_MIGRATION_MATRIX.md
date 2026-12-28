# User Management: API Migration Matrix

**Milestone:** 01. **Date:** 2026-12-28. **Commit:** `159ddb7`.
Existing routes, permissions and line numbers were extracted from the controllers with the TypeScript compiler. Target columns are recommendations.

## 1. Reading this document

- **Keep:** same path and contract; only the authorization source changes.
- **Extend:** same path; behaviour, validation or fields added.
- **Replace:** superseded; the old path stays as an alias until M8.
- **New:** does not exist today.
- Controller paths are relative to `backend/src/modules/`.
- "UI" is the current frontend consumer, verified by searching `src/`. "None" means no screen calls it.

**Scope.** All 461 business routes change authorization *source* in M2 to M3 through the shared guards, with no controller edits. This document lists only the routes whose *behaviour* changes. The full list of routes is in the existing [authorization matrix](./KEYCLOAK_AUTHORIZATION_MIGRATION_MATRIX.md), plus the one route it is missing (audit §4.2).

## 2. Identity and session

| Method and path | Permission | Location | UI | Change | M |
|---|---|---|---|---|---|
| `GET /me` | Signed in | `identity/me.controller.ts:26` | AuthProvider | Keep | – |
| `GET /me/contexts` | Signed in | `identity/me.controller.ts:44` | AuthProvider | **Extend**: from claims; add organization name, organization status, membership status | M3 |
| `POST /me/registration-intent` | Signed in | `identity/me.controller.ts:35` | Yes | Keep | – |
| `POST /auth/logout` | Signed in | `identity/auth.controller.ts:28` | `oidc.ts:118` | Keep | – |
| `GET /me/invitations` | Signed in | – | – | **New**: for the verified email | M5 |
| `POST /invitations/inspect` | Signed in | – | – | **New**: token in body; returns organization and role | M5 |
| `POST /invitations/accept`, `/reject` | Signed in | – | – | **New**: token in body | M5 |
| `GET /me/applications` | Signed in | – | – | **New** | M7 |

Password change and recovery need no VCS endpoint. The browser goes to Keycloak.

## 3. Platform: directory and accounts

| Method and path | Permission | Location | UI | Change | M |
|---|---|---|---|---|---|
| `GET /platform-admin/users` | `user.view` | `platform-administration/users-admin.controller.ts:25` | `users.tsx` | **Extend**: filters from projection and memberships; return roles and organizations; deleted filter | M4 |
| `GET /platform-admin/users/:userId` | `user.view` | `:32` | `users.tsx` | **Extend**: lifecycle and actions the caller may take | M4 |
| `PATCH /platform-admin/users/:userId` | `user.update` | `:40` | `users.tsx` | **Extend**: hierarchy (M3); sync name to Keycloak (M4) | M3, M4 |
| `GET …/:userId/memberships` | `user.view` | `:51` | `users.tsx` | Keep | – |
| `GET …/:userId/roles` | `user.view` | `:58` | `users.tsx` | **Extend**: from projection | M4 |
| `GET …/:userId/activity` | `audit.view` | `:65` | `users.tsx` | **Extend**: include events *about* the user and security events | M4 |
| `POST …/activate` | `user.update` | `:73` | `users.tsx` | **Extend**: hierarchy; enable in Keycloak | M3, M4 |
| `POST …/deactivate` | `user.update` | `:85` | `users.tsx` | **Extend**: SEC-02, SEC-05; disable in Keycloak | M3, M4 |
| `POST …/suspend` | `user.update` | `:100` | `users.tsx` | **Extend**: as above | M3, M4 |
| `POST …/reactivate` | `user.update` | `:112` | `users.tsx` | **Extend**: as above | M3, M4 |
| `POST …/revoke-sessions` | `user.update` | `:127` | `users.tsx` | **Extend**: reimplement (SEC-09) | M3 |
| `POST /platform-admin/users` | `user.create` | – | – | **New**: create with setup email | M5 |
| `POST …/:userId/password-reset` | `user.update` | – | – | **New**: Keycloak email; returns no link | M5 |
| `DELETE /platform-admin/users/:userId` | `user.delete` | – | – | **New**: soft delete | M4 |
| `POST …/:userId/restore` | `user.delete` + Super Admin | – | – | **New** | M4 |

`user.create` and `user.delete` already exist in the catalogue and are held by Super Admin and Platform Admin. If D7 is accepted, `user.delete` is removed from Platform Admin.

### 3.1 Bulk user import

Base path `/platform-admin/users/bulk-imports`, permission `user.bulk_import`, `platform-administration/bulk-import.controller.ts:34-74`. UI: none.

Six routes. **Extend** (M5): each row goes through the hierarchy policy (M3) and creates an *invitation*, not an immediate role.

## 4. Roles

| Method and path | Permission | Location | UI | Change | M |
|---|---|---|---|---|---|
| `GET /platform-admin/roles` | `role.manage` | `platform-administration/roles-catalogue.controller.ts:23` | `SuperAdminRoles.tsx` | **Extend**: from code; add protected flag and Keycloak mapping | M5 |
| `GET /platform-admin/roles/:roleId` | `role.manage` | `:33` | None | **Extend**: as above | M5 |
| `GET /platform-admin/permissions` | `role.manage` | `:45` | None | **Extend**: from code; feeds the matrix | M5 |
| `GET /platform/users/:userId/roles` | `role.manage` | `identity/platform-roles.controller.ts:25` | `SuperAdminRoles.tsx` | **Extend** | M5 |
| `POST /platform/users/:userId/roles` | `role.manage` | `:33` | `SuperAdminRoles.tsx` | **Extend**: policy (M3); limited Platform Admin grants (M5) | M3, M5 |
| `DELETE /platform/users/:userId/roles/:userRoleId` | `role.manage` | `:45` | `SuperAdminRoles.tsx` | **Extend**: last Super Admin (M3); identify by role key (M5) | M3, M5 |
| `GET /platform/role-assignments/history` | `role.manage` | – | – | **New** | M5 |
| `GET …/users/:userId/assignable-roles` | `role.manage` | – | – | **New**: per actor and target, with reasons | M5 |
| `GET /academies/:academyId/roles` | `org.view` | `academies/academy-roles-catalogue.controller.ts:16` | None | **Extend**: from code | M6 |
| `GET /academies/:academyId/roles/:roleId/permissions` | `org.view` | `:23` | None | **Extend** | M6 |
| `GET /corporate/:corporateId/roles` | `corp.emp.view` | – | – | **New**: Corporate has no catalogue route | M6 |

**Contract issue.** `:userRoleId` is a `user_roles` primary key, which will not exist. Use a stable role key such as `academy.manager`. Accept both during the transition.

## 5. Academy members

Base path `/academies/:academyId`. All currently have no UI consumer, because the Academy team screens use sample data.

| Method and path | Permission | Location | Change | M |
|---|---|---|---|---|
| `GET /members` | `team.view` | `academies/membership.controller.ts:22` | **Extend**: roles, search, filters | M6 |
| `GET /members/:userId` | `team.view` | `:33` | **Extend** | M6 |
| `GET /members/:userId/history` | `org.view` | `:44` | **Extend**: status and role history | M6 |
| `POST /members` | `team.manage` | `:56` | **Extend**: policy (M3); becomes an invitation (M6) | M3, M6 |
| `POST /members/invitations` | `team.manage` | `:68` | **Replace** by unified invitations; keep as alias | M6 |
| `PATCH /members/:userId` | `team.manage` | `:80` | **Extend**: hierarchy | M3 |
| `POST /members/:userId/deactivate` | `team.manage` | `:93` | **Extend**: SEC-03, SEC-13 | M3 |
| `POST /members/:userId/reactivate` | `team.manage` | `:106` | **Extend**: hierarchy | M3 |
| `POST /members/:userId/remove` | `team.manage` | `:119` | **Extend**: atomic, last Owner | M3 |
| `GET /members/:userId/roles` | `team.manage` | `identity/academy-roles.controller.ts:24` | **Extend** | M6 |
| `POST /members/:userId/roles` | `team.manage` | `:36` | **Extend**: policy, membership required | M3 |
| `DELETE /members/:userId/roles/:userRoleId` | `team.manage` | `:54` | **Extend**: policy, last Owner, role key | M3, M6 |
| `GET /staff`, `GET /staff/:userId` | `team.view` | `academies/staff.controller.ts:25`, `:36` | Keep; overlaps `/members`, candidate for later removal | – |
| `GET /invitations`, `POST /invitations` | `team.view`, `team.manage` | – | **New** | M6 |
| `POST /invitations/:id/revoke`, `/resend` | `team.manage` | – | **New** | M6 |
| `POST /ownership-transfers`, `/:id/accept`, `/:id/cancel` | Owner, recipient | – | **New** | M6 |
| `GET /audit-logs` | `org.view` | `academies/academy-audit.controller.ts:19` | Keep | – |

Candidate membership routes in `candidates/candidate-academies.controller.ts:43-98` keep their contract. They need regression tests for the uniqueness change.

## 6. Corporate employees

Base path `/corporate/:corporateId`. No UI consumer today.

| Method and path | Permission | Location | Change | M |
|---|---|---|---|---|
| `GET /employees`, `/:employeeId`, `/:employeeId/history` | `corp.emp.view` | `corporate/corporate-employees.controller.ts:21`, `:32`, `:43` | **Extend**: roles, history | M6 |
| `POST /employees` | `corp.emp.manage` | `:57` | **Extend**: SEC-01 (M3); becomes an invitation (M6) | M3, M6 |
| `POST /employees/invite` | `corp.emp.manage` | `:69` | **Extend** SEC-01 (M3); **replace** (M6), keep as alias | M3, M6 |
| `PATCH /employees/:employeeId` | `corp.emp.manage` | `:81` | **Extend**: hierarchy (M3); reference checks SEC-17 (M6) | M3, M6 |
| `PATCH …/:employeeId/department` | `corp.emp.manage` | `:94` | Keep | – |
| `POST …/activate` | `corp.emp.manage` | `:107` | **Extend**: hierarchy | M3 |
| `POST …/suspend` | `corp.emp.manage` | `:120` | **Extend**: SEC-04 | M3 |
| `POST …/terminate` | `corp.emp.manage` | `:135` | **Extend**: SEC-06, atomic | M3 |
| `GET /employees/:userId/roles` | `corp.emp.manage` | `identity/corporate-roles.controller.ts:24` | **Extend** | M6 |
| `POST /employees/:userId/roles` | `corp.emp.manage` | `:38` | **Extend**: SEC-01 | M3 |
| `DELETE /employees/:userId/roles/:userRoleId` | `corp.emp.manage` | `:56` | **Extend**: SEC-06, role key | M3, M6 |
| Employee imports (6 routes) | `corp.emp.manage` | `corporate/employee-import.controller.ts:38-91` | **Extend**: policy (M3); creates invitations (M6) | M3, M6 |
| Invitations and ownership transfer | As Academy | – | **New** | M6 |

**Naming trap.** Most of these routes take a *membership* id (`:employeeId`), while the role routes take a *user* id (`:userId`) under the same `/employees/` prefix. The interface must not mix them. Do not change the contract; document it, and return both ids in every employee response.

## 7. Applications

| Method and path | Permission | Location | UI | Change | M |
|---|---|---|---|---|---|
| `POST /academies/apply` | Signed in | `platform-administration/academy-application.controller.ts:32` | `OrganizationApplication.tsx` | Keep | – |
| `POST /corporate/apply` | Signed in | `corporate/corporate-application.controller.ts:32` | `OrganizationApplication.tsx` | **Extend**: create an application record | M7 |
| `GET /platform-admin/academies/pending` | `academy.approve` | `platform-administration/academies-admin.controller.ts:40` | None | **Replace** by unified queue | M7 |
| `POST …/academies/:id/mark-under-review` | `academy.approve` | `:72` | `orgs.tsx` | **Extend**: Super Admin only | M3 |
| `POST …/academies/:id/approve` | `academy.approve` | `:86` | `orgs.tsx` | **Extend**: Super Admin only (M3); provisioning (M7) | M3, M7 |
| `POST …/academies/:id/reject` | `academy.approve` | `:100` | `orgs.tsx` | **Extend**: Super Admin only | M3 |
| `POST …/academies/:id/request-information` | `academy.approve` | `:112` | `orgs.tsx` | **Extend**: Super Admin only | M3 |
| `POST /platform-admin/corporate/:id/approve` | `corporate.approve` | `corporate/corporate-admin.controller.ts:60` | `orgs.tsx` | **Extend**: Super Admin only, conflict check (M3); workflow (M7) | M3, M7 |
| `POST …/corporate/:id/reject`, `/mark-under-review`, `/request-information` | `corporate.approve` | – | – | **New** | M7 |
| `GET /platform-admin/applications` | `academy.view` and `corporate.view` | – | – | **New**: one queue, both types | M7 |
| Activate, suspend, reactivate, terminate | `*.activate`, `*.suspend`, `*.terminate` | `academies-admin.controller.ts:124-151`, `corporate-admin.controller.ts:72-110` | `orgs.tsx` | Keep | – |
| `POST /platform-admin/academies`, `/corporate` | Platform | same controllers | `orgs.tsx` | **Extend**: creator may not name themselves owner and approve | M3 |

## 8. Audit

| Method and path | Permission | Location | UI | Change | M |
|---|---|---|---|---|---|
| `GET /platform-admin/audit-logs` | `audit.view` | `platform-administration/audit-query.controller.ts:15` | None (screen uses sample data) | **Extend**: outcome, before/after, target user | M7 |
| `GET /platform-admin/audit-logs/:auditId` | `audit.view` | `:22` | None | **Extend** | M7 |
| `GET /corporate/:corporateId/audit-logs` | `corp.audit` | – | – | **New**: uses the existing unenforced permission | M7 |

## 9. Provisioning operations

| Method and path | Permission | Change | M |
|---|---|---|---|
| `GET /platform-admin/provisioning-jobs` | `role.manage` | **New** | M4 |
| `POST /platform-admin/provisioning-jobs/:id/retry` | `role.manage` | **New**: re-checks policy before retrying | M4 |
| `GET /platform-admin/reconciliation`, `POST …/run` | `role.manage` + Super Admin | **New** | M4 |

Platform invitations: `GET` and `POST /platform-admin/invitations`, plus `/:id/revoke` and `/:id/resend`. **New**, M5, permission `user.create`.

## 10. Contract rules

1. Changes that involve Keycloak return **202** with a job id and state, unless finished within the request. Clients must show "pending".
2. Every mutation accepts an `Idempotency-Key`.
3. Stable error codes, for example `ROLE_NOT_GRANTABLE`, `LAST_OWNER`, `LAST_SUPER_ADMIN`, `MEMBERSHIP_INACTIVE`, `INVITATION_EXPIRED`, `REAUTHENTICATION_REQUIRED`.
4. 404 for other organizations, as today.
5. Invitation tokens travel in request bodies only.
6. Existing response envelope and pagination are unchanged.
7. Enforced from M3: unknown roles, other-scope roles and roles above authority are refused on **every** path that accepts a `roleId`.

## 11. Avoiding duplicates

| Temptation | Use instead |
|---|---|
| A second users API | Extend `/platform-admin/users` |
| Separate invitation logic per organization type | One `InvitationsService`, thin controllers |
| A new role-assignment service | Extend `RoleAssignmentService` |
| New Academy members API beside `/members` and `/staff` | Extend `/members` |
| Separate application queue per type | One queue endpoint |

## 12. Regression risks

| Change | Could break | Check |
|---|---|---|
| Contexts from claims | Workspace access after sign-in | All role types, several organizations |
| Super Admin only approval | Platform Admin screens show refused buttons | Hide actions using the server's list |
| 202 responses | `SuperAdminRoles.tsx` expects immediate results | Update screen in the same milestone |
| Role key replaces `userRoleId` | Same screen's revoke button | Accept both until M8 |
| Employee `invited` no longer has access | Any current invited employee | Inventory before M3 |
