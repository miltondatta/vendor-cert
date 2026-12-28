# User Management Milestone 02: Completion Status

**Status on 2026-12-28: complete, except that a real sign-in and sign-up in a browser were not tested.** The live realm was configured after approval; see "Configuration changes".

## Acceptance

| # | Requirement | Status |
|---|---|---|
| 1 | Token validation | Met |
| 2 | Platform realm roles | Met; created in Keycloak |
| 3 | Academy groups | Met; the root group exists. There is no Academy yet |
| 4 | Corporate groups | Met; created for the one active Corporate |
| 5 | Several organizations | Met |
| 6 | Permission mapping with the existing catalogue | Met |
| 7 | Cross-tenant access rejected | Met |
| 8 | Login and registration still work | Partly: pages load; no real sign-in was tested |
| 9 | Existing behaviour not broken | Met, with one intermittent failure explained in the test report |
| 10 | Tests pass | Met on rerun; see the test report |

## Changed files (`backend/`)

**New**
- `src/auth/`: `authorization-context.ts`, `keycloak-role-resolver.ts`, `permission-resolution.service.ts`, `keycloak-authorization.service.ts`, `authorization-shadow.service.ts`
- `scripts/keycloak-authorization.ts` and `scripts/keycloak-authorization/` (3 files)
- `test/unit/`: `keycloak-role-resolver`, `permission-resolution`, `authorization-guards`, `keycloak-authorization-tooling`
- `test/integration/keycloak-authorization.spec.ts`

**Modified**
- `src/auth/`: `auth.guard.ts`, `auth.module.ts`, `permission.guard.ts`, `permissions.service.ts`, `request-with-user.ts`, `tenant.guard.ts`, `token-verifier.service.ts`
- `src/common/`: `config/configuration.ts`, `config/env.validation.ts`, `security/roles.catalogue.ts`
- `src/modules/identity/users.service.ts` (type only), `test/support/test-jwt.ts`
- `package.json` (one script), `.env.example`, `.dockerignore`, and the root `.gitignore`

## Configuration changes

- Keycloak, additions only, after a snapshot: 6 realm roles; Candidate as a default role; the `/academies` and `/corporates` groups; one Corporate group with its 9 role groups; the `vcs-groups` mapper on the web client. Super Admin and Corporate Owner were assigned to the one account that holds them in VCS.
- Database schema and data migrations: none.
- `.env`: not changed. `AUTHORIZATION_SOURCE` is optional and defaults to `database`.

## Live check

Tokens for five accounts carried the expected roles, groups and audience. A user in no group gets no `vcs_groups` claim, so `groups_missing` is normal for them. Tokens last 900 seconds.

## Remaining for Milestone 03 and later

- Create the separate provisioning client (decision D2) and the provisioning jobs table.
- Write role changes to Keycloak as well as the database, so the two stay in step.
- Set the 5-minute access token lifetime (D1).
- *(Since done, see the Milestone 03 report.)* Fix the security gaps found in Milestone 01: HR can grant or remove an Owner, a Platform Admin can suspend a Super Admin, inactive members keep access, and the last Super Admin is not protected.
- Protect owners before, or together with, enforcing active membership.
- Run with `AUTHORIZATION_SOURCE=shadow` until no unexplained differences remain and `would_expand_access` is zero, then switch over.

`user_roles` and `role_permissions` were not deleted or altered.
