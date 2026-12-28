# VCS Permission Resolution

`PermissionResolutionService` is the single place where Keycloak roles become permissions. It uses the role and permission catalogues in code and reads no database. `role_permissions` stays in place and still serves the live guards.

## Scopes

| Request | Roles considered |
|---|---|
| Route with an Academy id | Roles in that Academy only |
| Route with a Corporate id | Roles in that Corporate only |
| Candidate route | Candidate only |
| Any other route | Platform roles only |

- Several roles in one organization add up. Roles in different organizations never do.
- A platform role, Super Admin included, gives no permission inside an organization, as today.

## Evaluation order

The first match decides. Everything except the last row is a refusal.

| Check | Reason |
|---|---|
| No authorization context | `context_missing` |
| Both an Academy and a Corporate in the request | `context_ambiguous` |
| Permission not in the catalogue | `permission_unknown` |
| Organization permission without an organization | `context_missing` |
| Permission belongs to another scope | `permission_out_of_scope` |
| No role in this scope | `role_missing` |
| Role lacks the permission | `permission_not_held` |
| Otherwise | `granted` |

## The Milestone 03 access rule

`KeycloakAuthorizationService.decide` adds the database checks. The database can only take access away.

| Outcome | Status |
|---|---|
| No role or no membership in the organization | 404, which hides that it exists |
| Membership not active | 404 |
| Organization suspended or terminated | 403 |
| Permission not held | 403 |
| Granted | 200 |

It never reads `user_roles`, so a missing Keycloak assignment cannot be made up for by a database row. A candidate's roster entry in an Academy does not count as staff membership.

In this milestone the rule is used only by the shadow comparison.
