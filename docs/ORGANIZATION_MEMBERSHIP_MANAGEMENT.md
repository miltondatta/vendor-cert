# Organization Membership Management

Academies and Corporates share one implementation: `backend/src/modules/organization-members/` and `src/features/organization-members/`.

Related: [API](ORGANIZATION_MEMBERSHIP_API.md), [invitations](ORGANIZATION_INVITATION_WORKFLOW.md), [ownership](ORGANIZATION_OWNERSHIP_TRANSFER.md), [role hierarchy](ROLE_HIERARCHY_ENFORCEMENT.md), [access rule](ORGANIZATION_MEMBERSHIP_ACCESS_CONTROL.md).

## Who holds what

| System | Holds |
|---|---|
| Keycloak | Identity, credentials, sessions, and one group per organization and role |
| VCS database | Organizations, memberships, invitations, business rules, audit |

A person has one VCS account and one Keycloak account, however many organizations they belong to. No action here deletes or disables either.

Groups use permanent ids, never names: `/academies/{academyId}/{RoleName}` and `/corporates/{corporateId}/{RoleName}`. The API reads them from the token claim `vcs_groups` ([mapping](KEYCLOAK_ROLE_GROUP_MAPPING.md)).

`AUTHORIZATION_SOURCE` selects what decides access: `database` (default), `shadow` or `keycloak`. This milestone did not change it.

## Statuses

| Status | Access | Role | Next |
|---|---|---|---|
| Invited | None | Offered, not given | Active, or revoked |
| Active | Yes, once provisioning is confirmed | Given | Suspended, Deactivated, Removed |
| Suspended | None | Kept, unusable | Active, Deactivated, Removed |
| Deactivated | None | Kept, unusable | Active, Removed |
| Removed | None | Taken away | Only by a new invitation |

- Suspended is a restriction; Deactivated is a long absence. Both can be reversed.
- Suspending, deactivating and removing require a reason.
- A status applies to one organization only.
- A database index prevents a second staff membership for the same person and organization. A candidate of an Academy can also be on its staff.
- Access is checked on every request, so ending it works at once, even for a token already issued.

## Rules on every change

1. The organization comes from the address, never from the body.
2. Caller, membership and permission are checked, then the role hierarchy, inside the transaction that makes the change.
3. Changes to one organization run one at a time (advisory lock).
4. The last active Owner cannot be suspended, deactivated, removed or demoted.
5. Nobody changes their own role or status.

## Provisioning in Keycloak

Each membership records `not_required`, `pending` or `confirmed`.

| Case | What happens |
|---|---|
| Access is given | The membership is `pending` and gives no access until Keycloak confirms the group |
| Access is taken away | Denied by VCS at once; the group is removed right after, or by the retry |
| Keycloak does not answer | The change stays recorded, the screen says so, and the worker retries every minute |
| Someone wants to retry now | "Try now" on the member page |
| Provisioning is not configured | `not_required`; VCS's own record decides |

A retry compares the person's groups in that organization with what the membership calls for and corrects the difference, so repeating it is harmless. It uses the existing identity queue; there is no new infrastructure.

## Audit

Actions under `member.*`, `invitation.*`, `ownership.*` and `role.*` record the actor, target, organization, previous and new state, reason, result, source address and correlation id. Refused attempts are recorded too. Tokens, links and passwords never are. The table is append-only.

## Database

Migration `20261231090000_organization_membership_management` adds:

- a `suspended` Academy status;
- provisioning, status and invitation fields on both membership tables;
- the table `ownership_transfers`, with forced row-level security;
- a unique index on person, organization and member kind, replacing the one without member kind.

It changes no existing row. `rollback.sql` stands beside it.
