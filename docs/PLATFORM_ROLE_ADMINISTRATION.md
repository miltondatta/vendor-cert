# Platform Role Administration

Platform Administration → **Roles & Permissions** (`/admin/roles`). The former `/admin/real-roles` redirects there.

## Screens

| Screen | Shows |
|---|---|
| Role directory | Name, description, category, Keycloak role, number of permissions, number of users, protected/system-or-custom/active badges; search, category filter, **Create role** |
| Role page | Permissions, assigned users, who may assign it, restrictions, assignment history, role modification history; **Edit**, **Active status** and (custom roles) **Delete** |
| Permission matrix | See [matrix](PLATFORM_ROLE_PERMISSION_MATRIX.md) |
| Assign roles | Find a person, see their roles, assign, revoke, see their history |
| Assignment history | Everyone's changes, by role and result |

The user's own page has the same assign and revoke controls in its Roles tab. Every assignment and revocation asks for confirmation; protected roles say so.

**User counts and lists come from VCS**, not Keycloak. Listing role holders in Keycloak needs an extra right (`view-realm`) that the VCS client does not have. Each listed person's platform role is checked in Keycloak individually and marked if it is missing there.

## Rules, enforced in the backend

1. Super Admin may assign and revoke every platform role. Platform Admin may assign and revoke **Platform Support** only. Nobody else may.
2. Nobody changes their own roles.
3. A person can be managed only by someone who could grant every role that person holds. A Platform Admin therefore cannot touch a Super Admin, another Platform Admin, a Finance Administrator or a Template Reviewer.
4. At least one active Super Admin remains. The service checks it and the database enforces it.
5. Super Admin goes only to an active account that has already signed in. This applies to bulk import too.
6. Suspended, deactivated and deleted accounts receive no role.
7. Candidate is given at sign-up and is never assigned here.

Super Admin, Platform Admin and Finance Administrator are marked **Protected**. Template Reviewer is not, but only a Super Admin can assign it (decision D3).

The rules are in `common/security/role-policy.ts` and `assignment-authority.service.ts`. Screens use the same functions to decide what to offer, and the backend decides again on every change.

## Custom roles (Milestone 02)

A Platform Admin or Super Admin can define a new **platform-scope custom role** — a name, an optional code/description/category, and a chosen set of platform permissions — without touching code. It is not provisioned in Keycloak (`AUTHORIZATION_SOURCE` is still `database`; see above): it lives only in `roles`/`role_permissions` and is assigned the same way as a system role, through the existing assign/revoke screen.

- Only Super Admin or Platform Admin may create, edit, delete, or assign/revoke a custom role (`CustomRolesService`, `custom-role-registry.ts`). This is a fixed rule, not itself configurable.
- A system role's name, description and permissions stay fixed in `roles.catalogue.ts` and are never editable here.
- **Active / inactive** applies to both kinds of role. An inactive role cannot be newly assigned; it never revokes anyone who already holds it. Super Admin, Platform Admin and Finance Administrator can never be deactivated.
- Deleting a custom role is refused while anyone still holds it (revoke it from them first). It is then soft-deleted, not removed outright.
- No "Template Verifier & Publisher" composite role was added: assigning the existing **Template Reviewer** and **Template Publisher** roles together already gives the same union of permissions, and Platform Admin still cannot grant either one itself (decision D3, unchanged by this milestone — see "Rules" above) — only Super Admin can, by design, since Platform Admin's permission set deliberately excludes `.verify`/`.publish` for separation of duties.
- Every definition change (create/edit/delete/activate/deactivate) is written to `audit_logs` as `role.create`/`role.update`/`role.delete`/`role.activate`/`role.deactivate` and shown on the role's own page as **Role modification history** — a different list from the assign/revoke **Assignment history** above.

## What a change does

VCS records the change and its audit entry in one transaction, then updates Keycloak and reports the outcome in `identityProvider`:

| Value | Meaning |
|---|---|
| `confirmed` | Keycloak has it |
| `pending` | Keycloak could not be reached; the worker process keeps retrying |
| `no_identity` | The person has no Keycloak account linked yet |
| `not_connected` | The backend has no Keycloak client configured |
| `null` | The person already had the role |

A revocation takes effect in VCS on the next request, whatever Keycloak answers.

`AUTHORIZATION_SOURCE` is still `database`, so today VCS's own record decides access and Keycloak is kept in step. With `keycloak`, access needs both the record and the role in the token. That switch is a separate decision.

## History

History is read from `audit_logs`; there is no second history table. It is a record, never a source of access. Deleting an account now adds one revocation per platform role, and refused attempts are recorded with the reason. Entries about accounts that no longer exist are hidden until asked for.

## API

Reading (`role.manage`, all `GET`):

| Endpoint under `/platform-admin/platform-roles` | Returns |
|---|---|
| `/` | Directory, including `canAssign` for the caller |
| `/:roleId` | One role with permissions and restrictions |
| `/:roleId/users` | Holders, paged |
| `/matrix` | Roles and permissions |
| `/history?role=&userId=&event=&includeMissing=` | History, paged |
| `/users/:userId` | A person's roles and what the caller may change |
| `/:roleId/definition-history` | Created/edited/deleted/activated/deactivated events for one role's own definition |

Changing (`role.manage`):

| Endpoint | Body |
|---|---|
| `POST /platform/users/:userId/roles` | `{roleId, reason?}` |
| `DELETE /platform/users/:userId/roles/:userRoleId` | `{reason?}` |
| `POST /platform-admin/platform-roles` | Create a custom role: `{name, code, description?, category?, permissionIds[], active?}` |
| `PATCH /platform-admin/platform-roles/:roleId` | Edit a custom role: any of `{name, description, category, permissionIds[], active}` |
| `PATCH /platform-admin/platform-roles/:roleId/active` | `{active}` — system or custom role |
| `DELETE /platform-admin/platform-roles/:roleId` | Delete a custom role (refused while anyone holds it) |

Both of the first two used to return nothing and now return `{identityProvider}`. `GET /platform-admin/permissions?scope=platform` (pre-existing, `RolesCatalogueController`) lists the permissions a custom role can be given.
