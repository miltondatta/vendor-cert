# Platform User Management

How VCS staff accounts come to exist and get their platform roles. Academy and Corporate members are managed by their own organizations and are not covered here.

Related: [roles](PLATFORM_ROLE_ADMINISTRATION.md), [matrix](PLATFORM_ROLE_PERMISSION_MATRIX.md), [provisioning](PLATFORM_USER_PROVISIONING.md), [directory](USER_DIRECTORY_IMPLEMENTATION.md).

## Two ways to add staff

| Situation | Screen | What happens |
|---|---|---|
| The person has no account | User Management → **Create user** (`/admin/users/new`) | VCS and Keycloak accounts are created, the role is assigned, a setup link is emailed |
| The person has a VCS account, for example as a Candidate | User Management → **Assign existing user** (`/admin/roles/assign`) | The role is added. VCS id, Keycloak subject, Candidate role and history stay the same |

Creating with an address that already has an account is refused, and the screen offers to open the existing one.

## Creating a user

First name, last name, email and platform role are required; phone and administrative notes are optional. First and last name are separate because Keycloak stores them separately. There is no password field: the person confirms the address and chooses a password through Keycloak's email.

- The account is **Invited** and gives no access until the first sign-in with a confirmed address.
- It does not receive the VCS Candidate role. Keycloak gives every account its own default roles, Candidate among them, but VCS grants Candidate access only when its own record exists too.
- Notes are visible only to people who may create users.
- A setup link works for seven days. **Send a new setup link** on the user's page sends another.

## Who may do it

| | Super Admin | Platform Admin | Others |
|---|---|---|---|
| Create with Platform Support | Yes | Yes | No |
| Create with Platform Admin, Template Reviewer or Finance Administrator | Yes | No | No |
| Create with Super Admin | No | No | No |

Super Admin is never given at creation, because a mistyped address would receive the link. Create the account with another role and assign Super Admin after the person's first sign-in.

## API

All need `user.create`; the service then checks the role hierarchy.

| Endpoint | Result |
|---|---|
| `POST /platform-admin/users` `{firstName, lastName, email, phone?, roleId, notes?}` | `201` finished; `202` recorded but not finished; `400` invalid; `403` role out of reach; `409` address in use; `503` no Keycloak connection, nothing written |
| `GET /platform-admin/users/:userId/provisioning` | Progress, or `404` if the account was not created here |
| `POST /platform-admin/users/:userId/provisioning/retry` | Continue, or send a new link. `200` or `202` |
| `GET /platform-admin/user-provisioning` | Up to 50 unfinished creations |

Existing people are found with `GET /platform-admin/users?q=`.
