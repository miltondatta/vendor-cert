# Keycloak Authorization Design

Companion to [`KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md`](./KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md)
(read that first — it maps every current dependency this design replaces).
This document is the design only — no implementation has started yet; see
`KEYCLOAK_AUTHORIZATION_MIGRATION_PROGRESS.md` for what has actually been
built against this design and what remains.

## 1. The one decision this design is built on

Keycloak tells the application **which roles a user holds, in which
organizations.** The application still owns a static, unchanging table of
**what each role name means** (`roles.catalogue.ts`/`permissions.catalogue.ts`,
kept verbatim — see audit §2). This split matters: it means "migrate to
Keycloak" is "stop writing/reading `user_roles`, start reading role names
out of a validated token," not "re-invent 86 permission definitions inside
Keycloak's own policy language." Keycloak is the source of truth for the
*grant*; the code is the source of truth for the unchanging *meaning* of a
role name — exactly as legitimate as any other enum in the codebase, and
explicitly not "an independent application-side role and permission
management system" in the sense the instruction prohibits, because nothing
about it is per-user or writable at runtime.

## 2. Platform-wide roles → Keycloak realm roles

The 5 platform roles (Super Admin, Platform Admin, Template Reviewer,
Platform Support, Finance Administrator) and the 1 candidate role become
**realm roles** on the `vendor-cert` realm — global, not tied to any
organization, exactly matching their current platform/candidate scope.
Composite roles are used to reflect the existing hierarchy where real
(e.g. Finance Administrator's permission set is a strict subset
relationship isn't actually composite today — each role's permission list
is independently hand-authored per `roles.catalogue.ts`; composites are
**not** used to avoid silently granting more than the catalogue says. Each
realm role is a flat, independent grant, matching current behavior exactly.

| Keycloak realm role | Mirrors | Who can hold it |
|---|---|---|
| `Super Admin` | Platform role | Bootstrapped once manually, then assigned by an existing Super Admin |
| `Platform Admin` | Platform role | Assigned by Super Admin |
| `Template Reviewer` | Platform role | Assigned by Super Admin/Platform Admin |
| `Platform Support` | Platform role | Assigned by Super Admin/Platform Admin |
| `Finance Administrator` | Platform role | Assigned by Super Admin/Platform Admin |
| `Candidate` | Candidate role | Auto-assigned on first sign-in (Keycloak Admin API call from the backend, not a Keycloak-side default-role mechanism — see §6, keeping the current "every identity is a Candidate from the moment it exists" guarantee exactly) |

## 3. Academy/Corporate-scoped roles → Keycloak groups

Keycloak realm/client roles have no native per-tenant scoping. **Groups
do** — and Keycloak already supports nested groups and a built-in "Group
Membership" protocol mapper that emits every group a user belongs to, as
full paths, in the `groups` claim of the access token. Convention:

```
/academies/<academyId>/<RoleName>
/corporates/<corporateId>/<RoleName>
```

e.g. a user who is Academy Owner of academy `cmy48c4jv...` is a member of
the group `/academies/cmy48c4jv.../Academy Owner`. A user who also works at
a Corporate employer is, independently, a member of
`/corporates/<corporateId>/Employee`. **A user can hold multiple,
independent group memberships** — this is exactly how "Academy Owner in
Academy A, Academy Staff in Academy B, also a Corporate Employee" (brief §4)
is represented: three unrelated group memberships, no composite roles
needed, no second identity created.

The group tree is created lazily and idempotently: the first time any role
is ever granted in a given Academy/Corporate, the backend's Keycloak Admin
API client creates that organization's group (and the specific role
subgroup, if missing) before adding the user to it. Removing a user from a
group (not deleting the group) revokes the role; deleting the group itself
only ever happens if the whole organization is deleted — out of scope here
(no code path currently deletes an Academy/Corporate).

### Why groups, not client roles with an attribute

An alternative considered: client roles on a dedicated `vendor-cert-authz`
client, with a custom user attribute like `academy_roles:
{"cmy48c4jv...":"Academy Owner"}`. Rejected: Keycloak user attributes are a
single flat value per key (no native per-org list without JSON-encoding and
hand-rolled parsing, which is strictly worse than the group tree Keycloak
already gives for free), and attribute changes don't benefit from
Keycloak's own group-membership protocol mapper or its admin UI's
"Members" tab (a real operational win when a human administrator needs to
look at a group in Keycloak's own console and see who's in it).

## 4. Resolving organization context on every request (brief §4)

Unchanged in spirit from today's `TenantGuard` — only the data source
changes:

1. `AuthGuard` validates the token and, in addition to today's `sub`/`email`/name claims, extracts `realm_access.roles` (platform/candidate roles) and `groups` (full paths) — both already present in a standard Keycloak access token once the realm role and group-membership mappers are in place (§6), needing no custom claim logic.
2. For a request path carrying `:academyId`/`:corporateId`, `TenantGuard` checks whether any entry in the token's `groups` claim starts with `/academies/<thatExactId>/` (or `/corporates/<thatExactId>/`) — if not, `404`, unchanged from today's non-member behavior and still never revealing a tenant's existence to a non-member.
3. `PermissionGuard` extracts the specific role name from the matching group path's last segment, looks up that role's permission set in `roles.catalogue.ts` (platform scope: role names from `realm_access.roles` instead), and checks the required permission exactly as today.
4. PostgreSQL RLS stays exactly as-is — it is a second, independent backstop keyed to the same `academyId`/`corporateId` the first three layers already validated; nothing here weakens it, and nothing here needs to change it.

**A frontend-supplied `academyId`/`corporateId` is still never trusted
alone** — it is only ever a lookup key the guard uses to search the
token's own `groups` claim, exactly mirroring today's "it's only ever a
lookup key into a server-controlled table" principle (audit §7), with the
server-controlled table now being Keycloak's own issued token instead of
the `user_roles` table.

## 5. Approval-time provisioning (brief §7)

`AcademiesAdminService.approve()` / `CorporateWorkspaceService.setStatus('approve', ...)`
keep their exact current shape and queue — only the one line that writes
`user_roles` changes to a Keycloak Admin API call
(`KeycloakAdminService.addUserToGroup(userId, '/academies/<id>/Academy Owner')`,
creating the group first if it doesn't exist). **If that call fails, the
whole approval transaction must not commit as a success** — the brief is
explicit ("the application must not report the organization as successfully
authorized" on a provisioning failure). The existing `$transaction` wrapper
already used for the state-transition + audit-log write is extended to
include the Keycloak call's result before the HTTP response is sent; on
failure, the academy/corporate status is rolled back to its pre-approval
state and the error surfaces to the Platform Admin, who can retry the same
`approve` call (idempotent — adding an already-present group member is a
no-op in Keycloak, not an error).

## 6. Keycloak-side configuration changes required

All additive to the existing realm — **no realm recreation, no user
deletion**, consistent with the instruction's explicit constraint. Applied
through the same idempotent, scripted pattern
`backend/scripts/provision-keycloak-realm.ts` already established (extended,
not replaced):

1. **Enable the service account** on `vendor-cert-api` (currently
   `serviceAccountsEnabled: false` — confirmed in the audit). This is the
   identity the backend's own `KeycloakAdminService` authenticates as
   (client-credentials grant, confidential client, secret already in
   `.env`/never exposed to the browser — the public `vendor-cert-web`
   client is untouched and still has no secret to hold).
2. Grant that service account the `realm-management` client roles it
   actually needs, least-privilege: `manage-users` (add/remove group
   membership, assign realm roles), `query-groups`, `query-users`,
   `view-realm` — **not** `manage-realm`/`manage-clients` (no reason for
   the application's own runtime identity to be able to reconfigure the
   realm itself).
3. Create the 6 realm roles (§2).
4. Add a **Group Membership** protocol mapper (built-in Keycloak mapper
   type, `full.path: true`) to both clients' default client scope, so
   every access token carries a `groups` claim.
5. Confirm the **roles** client scope (also built-in) is a default scope on
   both clients, so `realm_access.roles` is present — Keycloak includes
   this out of the box unless a realm was specifically configured to
   exclude it; this realm was not.

No change to redirect URIs, PKCE requirement, password policy, email
verification, or anything already covered in
`KEYCLOAK_SETUP_AND_CONFIGURATION.md` — none of that is authorization.

## 7. The persona/workspace picker (brief §9)

Once `contexts` (`GET /me/contexts`, unchanged endpoint shape, now resolved
from token claims instead of the database — audit §10) genuinely reflects a
real user's real memberships, the prototype's seed-driven persona picker on
the Landing page becomes replaceable: show only the workspaces the signed-in
user's own `contexts` actually authorizes (Candidate always; Academy/
Corporate workspace(s) per their real group memberships; Platform
Administration if any platform realm role is present). A user with no
authorized business context beyond Candidate sees the existing
organization-application nudge (already built) rather than a workspace
picker with nothing real to pick. **This is sequenced after the guard/service
migration (§3–5) is verified**, since the picker is a consumer of
`contexts`, not a blocker to migrating the data source underneath it — see
the migration matrix doc's staging order.

## 8. Fate of `roles` / `user_roles` / `role_permissions`

Per the instruction's own caution ("do not drop tables until... verified")
and this project's standing git-safety rules: **not dropped in this
migration.** Staged as:

- **Stage 1 (this migration):** stop writing to `user_roles` for any new
  grant (Candidate auto-grant, platform role assignment, tenant role
  assignment, approval bootstrap) — all become Keycloak Admin API calls.
  Stop reading `user_roles` for any authorization decision — `PermissionsService`/
  `TenantGuard` read token claims instead. Existing rows become historical/
  frozen, never written to again by the running application.
  `roles`/`role_permissions` remain only as the (now-redundant with
  `roles.catalogue.ts`) seeded reference rows they always were — harmless,
  unread by any guard.
- **Stage 2 (a later, separate, explicitly-approved pass, not part of this
  migration):** a one-time reconciliation script mirrors every existing
  `user_roles` row into the equivalent Keycloak realm role/group, so no
  current user silently loses access the moment Stage 1 ships (see the
  migration matrix doc's cutover plan — this script is implementation, not
  design, and is the first concrete piece built).
- **Stage 3 (future, out of scope here):** once Stage 1 has run
  successfully in the real environment for a confirmed safe period and the
  reconciliation in Stage 2 is verified complete, a separate, explicitly
  requested migration may drop `user_roles`/`role_permissions` (keeping
  `roles` only as long as `roles.catalogue.ts`'s seed step still populates
  it, or retiring that too). **Not performed as part of this task** — doing
  so now, before the new system has run for real, is exactly the kind of
  destructive-before-verified step the instruction itself prohibits.

## 9. `/admin/real-roles` (brief §6)

Repurposed, not deleted: it still needs to exist as *some* UI for a Super
Admin to grant/revoke roles, because Keycloak's own admin console has no
knowledge of which Academy/Corporate group path corresponds to which
business organization name — a Platform Admin working at
`/admin/real-roles` picks "Northbridge Training Academy" by its real name
and role, and the screen's backend calls the Keycloak Admin API
(`KeycloakAdminService`) on their behalf, through the existing
`PlatformRolesController`-equivalent backend route, never giving the
frontend Keycloak admin credentials directly (brief §6: "do not expose
Keycloak administrative credentials to the frontend" — the frontend still
only ever talks to this application's own backend, exactly as before; only
what that backend endpoint *does* internally changes, from a Prisma write
to a Keycloak Admin API call).
