# Organization Membership Access Control

Academies and Corporates follow the same rule. It lives in `activeMembers` (`backend/src/modules/identity/active-members.ts`) and is used by the guards, `GET /me/contexts` and every role change.

## Rule

An organization route is open only if the caller, in **that** organization, has:

- a membership that is `active`, not deleted, and accepted or never needing acceptance, and not waiting for Keycloak to confirm it;
- at least one effective role;
- the permission the route requires.

The organization itself must not be suspended or terminated.

| Situation | Response |
|---|---|
| Not a member, or inactive, suspended, removed, deleted, not yet accepted | 404, so the organization's existence is not revealed |
| Member without the permission | 403 |
| Organization suspended or terminated | 403 |

- It is read on every request; nothing is cached.
- A Keycloak group cannot replace a membership.
- Losing one membership affects neither other organizations nor the account.
- An Academy candidate entry is not a staff membership.

Before this change, the guard looked only for a role row and ignored membership status.

## Ending a membership

Removing or terminating someone ends the membership and deletes all their roles there in one transaction. Suspending keeps the roles recorded but unusable. The person must be manageable by the caller, and the last Owner is protected.

## Invitations

| Property | Behaviour |
|---|---|
| Access before acceptance | None |
| Lifetime | 7 days unless configured otherwise. Older invitations count from their creation date |
| Who can accept | Only the invited account, with a verified email |
| Reuse | Refused (409) |
| Withdrawn or declined | Cannot be accepted |
| Inviter's authority | Checked when inviting and again when accepting |

- An existing user accepts with `POST /api/v1/me/invitations/:invitationId/accept`, or declines with `…/decline`. `GET /api/v1/me/invitations` lists them.
- A new person joins at first sign-in, if their email is verified.

**Changed behaviour:** adding an existing user used to give access at once. It now creates an invitation (decision D5). People accept on `/invitations`, added in Milestone 06: see [Organization Invitation Workflow](ORGANIZATION_INVITATION_WORKFLOW.md).
