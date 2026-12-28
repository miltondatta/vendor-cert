# Keycloak Authorization: Implementation (Milestone 02)

Status on 2026-12-28: the backend code is built and tested. The roles, groups and mapper were added to the live realm the same day. The live source is still `database`.

**Milestone 03 changed parts of this design.** `AUTHORIZATION_SOURCE=keycloak` now exists, and `keycloak-authorization.service.ts` serves only the shadow comparison. The current rule is in `USER_MANAGEMENT_SECURITY_REMEDIATION.md`.

## Architecture

| Step | Component (`backend/src/auth/`) | Responsibility |
|---|---|---|
| 1 | `token-verifier.service.ts` | Verifies signature, issuer, audience and expiry; requires a subject |
| 2 | `keycloak-role-resolver.ts` | Turns the verified claims into an `AuthorizationContext` |
| 3 | `auth.guard.ts` | Attaches the context to the request |
| 4 | `tenant.guard.ts`, `permission.guard.ts` | Decide from the database, as before, then report the decision to the shadow comparison |
| 5 | `permission-resolution.service.ts` | Turns roles into permissions, using the catalogue in code |
| 6 | `keycloak-authorization.service.ts` | The Milestone 03 rule: Keycloak role, plus active membership, plus available organization |
| 7 | `authorization-shadow.service.ts` | Compares rule 6 with the live decision and logs differences |

The login flow (Authorization Code with PKCE), the guard order and all API routes are unchanged.

## Transition stages

`AUTHORIZATION_SOURCE` selects the stage.

| Value | Who decides | Comparison logged |
|---|---|---|
| `database` (default) | `user_roles` | No |
| `shadow` | `user_roles` | Yes |
| `keycloak` | `user_roles` **and** the token must agree | No |
| anything else | The backend refuses to start | – |

The comparison runs after the live decision, returns nothing to the guards, and cannot change, delay or fail a request. It does add database reads for organization routes. It logs internal ids and codes only: no tokens, emails or claim values. The same difference is logged once per 10 minutes per process.

| Category | Meaning |
|---|---|
| `would_expand_access` | Keycloak would allow what is refused today. Logged as an error; blocks cutover |
| `missing_realm_role` | The platform or Candidate role is not in the token |
| `missing_group_membership` | The organization group is not in the token |
| `missing_permission` | The Keycloak role is weaker than the database role |
| `membership_not_active` | Today's guard ignores membership status; the new rule does not |
| `organization_state` | The organization is suspended or terminated |
| `scope_mismatch` | The permission does not belong to the route's scope |

## Keycloak setup tool

Run from `backend/`. It needs `KEYCLOAK_ADMIN_USER` and `KEYCLOAK_ADMIN_PASSWORD`, and never prints or stores them.

| Command | Changes Keycloak? | Effect |
|---|---|---|
| `npm run keycloak:authorization` | No | Lists what would be created |
| `… -- compare` | No | Compares `user_roles` with Keycloak |
| `… -- snapshot` | No | Saves the realm export and assignments |
| `… -- apply` | Yes | Snapshots, creates what the plan lists, then checks nothing is left |
| `… -- backfill` | Yes | Snapshots, then adds missing assignments for eligible users |

It can only create and add. The one setting it can change is the access-token lifetime, through `provisioning-apply` (Milestone 03). It stops on conflicts. PostgreSQL is only read. Output goes to `backend/.keycloak-authorization/`, which git ignores because it holds realm data.

Backfill skips suspended accounts, users who never signed in, inactive or missing memberships, and closed organizations. Each is reported instead.

## Rollback

| What | How |
|---|---|
| Shadow comparison | Set `AUTHORIZATION_SOURCE=database`, or remove it, and restart |
| Backend code | Revert the Milestone 02 changes. There is no database migration to undo |
| Keycloak | The `applied-*.json` file lists what was planned; compare it with the snapshot and remove items by hand. The live guards read none of it |

## Known limitations

- Roles are honoured only when the token's `aud` names the API. Live tokens do. Since Milestone 03, a token matching on `azp` alone is rejected.
- A role change in Keycloak takes effect at the next token refresh. The approved 5-minute lifetime is not configured yet.
- Many group memberships make the token larger. The effect has not been measured.
