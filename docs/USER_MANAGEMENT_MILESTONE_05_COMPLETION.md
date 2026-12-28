# User Management Milestone 05: Completion Report

**Status on 2026-12-29: complete and approved.** Every requirement is built, the automated tests pass, and the main flows were checked against the real Keycloak with temporary accounts. Nothing is committed. Milestone 06 has not been started.

## Acceptance

| # | Criterion | Status |
|---|---|---|
| 1 | Create new platform users | Met, including on the real Keycloak |
| 2 | Assign roles to existing Candidates | Met: same VCS id, same Keycloak subject, still a Candidate |
| 3 | Duplicate identities prevented | Met, including two simultaneous requests |
| 4 | Realm role assignment | Met, including on the real Keycloak |
| 5 | Role revocation | Met: access ends on the next request |
| 6–8 | Role directory, details and permission matrix | Met; checked in a browser |
| 9 | Assignment history | Met |
| 10 | Hierarchy enforced by the backend | Met, including direct API calls |
| 11 | Provisioning failures handled safely | Met; each step was made to fail |
| 12 | Security and regression tests | Met |

**On the final success criterion:** `AUTHORIZATION_SOURCE` is still `database`. Roles are written to Keycloak, but VCS's own record decides access until you approve the switch to `keycloak`.

Details: [users](PLATFORM_USER_MANAGEMENT.md), [roles](PLATFORM_ROLE_ADMINISTRATION.md), [matrix](PLATFORM_ROLE_PERMISSION_MATRIX.md), [provisioning](PLATFORM_USER_PROVISIONING.md).

## Earlier milestones

The code matches the Milestone 04 report, and no unresolved critical security problem was found. Two gaps were closed: assigning and revoking did not say whether Keycloak followed, and refused attempts were not audited.

## Tests

| Suite | Result |
|---|---|
| Unit | 320 passed |
| `platform-users` (new) | 21 passed, part of the next row |
| Integration except `identity-security` | 246 passed, 1 skipped |
| `identity-security`, run alone | 95 passed, 7 skipped: they apply only under Keycloak rules |
| End-to-end, `database`, `shadow` and `keycloak` (stand-in) | 133 of 133 in each |
| Lint, formatting, type checks, both builds | Clean |

The final run had no failures or reruns. Tests used longer time limits because the database is reached through an SSH tunnel. The one skipped integration file needs a local container.

**Checked in a browser** with temporary data, since removed: validation, creating with a failed email, the unfinished notice, retry, duplicate address, assign, revoke, history, role page, matrix, a phone-sized matrix, and what Platform Admin and Platform Support can reach. A locally signed token replaced the Keycloak sign-in.

**Found by the tests:** the worker process would not have started, because the retry job could not reach its queue. Fixed.

### Check against the real Keycloak

26 checks passed over HTTP, using the real backend, database, Keycloak pages and test mailbox:

- **Creating:** one Keycloak account without a password, role assigned, email received, address confirmed, password chosen, sign-in to the same VCS account. The setup link worked once only.
- **Refusals:** a role out of reach, a Candidate as creator, an address in use, an address known only to Keycloak.
- **Revoking:** gone from Keycloak, and the token already in use stopped opening the directory.
- **Existing Candidate:** same accounts, still a Candidate, and a new token carries the role.

Failures halfway were not provoked on the real Keycloak; they were tested with the stand-in. The four temporary accounts and their emails were removed; their audit entries remain.

## API

New, under `/platform-admin`: `POST /users`, `GET /users/:id/provisioning`, `POST /users/:id/provisioning/retry`, `GET /user-provisioning`, and six read endpoints under `/platform-roles`.

Changed:

| Endpoint | Change |
|---|---|
| `POST`, `DELETE /platform/users/:userId/roles` | Return `{identityProvider}` instead of nothing; accept an optional `reason` |
| The same, and bulk import | **Stricter:** Super Admin only for an active account that has signed in |
| `GET /platform-admin/users/:id` | Adds `provisioned`; `phone` prefers the new account phone |
| Reactivating an account that never finished setup | Returns it to Invited, not Active |

## Database and Keycloak

- Migration `20261230090000_platform_user_provisioning`, **already applied to the live database**: `users.phone` and the table `user_provisioning_jobs`. It and its `rollback.sql` were rehearsed in a cancelled transaction first.
- No Keycloak configuration was changed.
- Role history uses the existing `audit_logs`, so no table was added for it.

## Screens

- **New:** Create platform user; Account setup panel; Role & Permission Management with directory, role page, matrix, assign and history.
- **Changed:** user directory (two buttons, unfinished notice); user page, Roles tab (assign, revoke, history).
- **Replaced:** `/admin/real-roles` redirects to `/admin/roles`; `SuperAdminRoles.tsx` was removed.

## Files

- **Backend, new:** `identity/user-provisioning.service.ts`; in `platform-administration/`: `user-provisioning.controller.ts`, `platform-roles-admin.service.ts`, `platform-roles-admin.controller.ts`, `dto/create-platform-user.dto.ts`, `dto/role-history-query.dto.ts`.
- **Backend, changed:** `role-assignment.service.ts`, `users.service.ts`, `account-lifecycle.service.ts`, `keycloak-provisioning.service.ts`, `identity-sync.processor.ts`, `identity-sync.constants.ts`, `identity-core.module.ts`, `platform-roles.controller.ts`, `dto/assign-role.dto.ts`, `dto/update-profile.dto.ts`, `users-admin.service.ts`, `platform-administration.module.ts`, `audit.service.ts`, `roles.catalogue.ts` (descriptions and categories only), `role-policy.ts`, `schema.prisma`.
- **Frontend, new:** in `features/admin/core/`: `createUser.tsx`, `roles.tsx`, `roleManager.tsx`.
- **Frontend, changed:** `users.tsx`, `userDetail.tsx`, `userActions.tsx`, `kit.tsx`, `AdminWorkspace.tsx`, `App.tsx`, `AuthenticatedApp.tsx`, `router.ts`, and comments in `apiClient.ts` and `OrganizationApplication.tsx`.
- **Tests:** `platform-users.spec.ts` (new); `keycloak-provisioning.spec.ts`, `platform-admin.e2e-spec.ts`, `support/identity.ts`, `e2e-keycloak.setup.ts`.

## Known limitations

- **Automatic retries need the worker process.** It was not running on this computer during this milestone.
- Role user counts come from VCS, because counting in Keycloak needs an additional right.
- A Platform Admin can create and assign only Platform Support (decision D3).
- Someone who registered in Keycloak but never opened VCS must sign in once before getting a role.
- "Setup email sent" means Keycloak accepted it for sending, not that it arrived. The current mail server is a test mailbox that delivers nothing outside.
- Phone numbers are entered at creation and cannot be edited afterwards.

## Outstanding

1. The switch of `AUTHORIZATION_SOURCE`: shadow, compare, switch.
2. A second Super Admin; a separate test database; the orphaned test rows (126 now, 33 more than after Milestone 04, left by this milestone's test runs); the Keycloak administrator login in `.env`, to remove after the switch.
