# User Directory

The central list of every VCS account, and one profile page per person. Milestone 04. Results and open points: [completion report](USER_MANAGEMENT_MILESTONE_04_COMPLETION.md).

## Where it is

Platform Administration → User Management (`/admin/users`, `/admin/users/:id`). It extends the existing screens and endpoints; there is no second directory.

| Part | Code |
|---|---|
| List | `src/features/admin/core/users.tsx` |
| Profile page | `src/features/admin/core/userDetail.tsx` |
| Actions and edit dialog | `src/features/admin/core/userActions.tsx` |
| Reads | `backend/src/modules/platform-administration/users-admin.service.ts` |
| Changes | `backend/src/modules/identity/` (`users.service.ts`, `account-lifecycle.service.ts`, `account-security.service.ts`) |

Everything shown comes from the API. Searching, filtering, sorting and paging run in PostgreSQL.

## `GET /platform-admin/users`

| Parameter | Meaning |
|---|---|
| `q` | Up to six words. Each must match the first, last or display name or the email; a user ID must match exactly |
| `status` | `active`, `pending`, `suspended`, `inactive`, `deleted`. Without it, deleted accounts are left out |
| `registrationType` | `candidate`, `company_academy` |
| `platformRole` | A platform role name |
| `membership` | `academy`, `corporate`, `none` |
| `academyId`, `corporateId` | Members of that organization. **Changed:** this now follows memberships, not role rows |
| `registeredFrom`, `registeredTo` | ISO dates |
| `sort`, `order` | `name`, `createdAt` (default), `lastActivityAt`, `lastLoginAt`; `asc` or `desc` |
| `page`, `pageSize` | At most 100 per page |

Academy candidates are not counted as Academy members in the filters or the Organizations column; only staff are.

## Profile page

| Tab | Endpoint under `/platform-admin/users/:id` | Permission |
|---|---|---|
| Overview | (the user itself) | `user.view` |
| Roles & permissions | `/roles` | `user.view` |
| Organizations, Invitations | `/memberships` | `user.view` |
| Activity | `/activity` (**changed:** now paged) | `audit.view` |
| Security | `/security` | `user.update` |

- **Roles** are read-only. Each shows whether it gives access today and whether Keycloak holds it too. "Keycloak not checked" means it could not be asked; it is never shown as confirmed.
- **Phone** comes from the candidate profile. `users` has no phone column, so other accounts show none.
- **Last login** is the sign-in time in the Keycloak token. Values from before this milestone recorded the last request instead, until the person signs in again.
- **Last activity** is written at most once a minute. It is empty for people who have not used VCS since this milestone.
- **`actions`** in the user response lists what the caller may do to this account. It only decides which buttons appear. Every operation is checked again.

## Who may edit what

| Field | The person | Administrator with `user.update` | Neither |
|---|---|---|---|
| First and last name | Yes, also sent to Keycloak | Yes, also sent to Keycloak | |
| Display name, picture | Yes | Yes | |
| Email | In Keycloak only | | VCS follows a verified change at the next sign-in, if no other account has the address |
| Status | | Through lifecycle actions | |
| Roles, memberships, registration type, Keycloak subject | | | Not editable here |

Unknown fields are refused with 400. An administrator cannot edit anyone at or above their own level.
