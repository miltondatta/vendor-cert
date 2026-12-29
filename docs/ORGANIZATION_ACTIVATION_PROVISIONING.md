# Opening an Approved Organization

Approval and opening are two steps, because Keycloak can be unreachable at the moment of the decision.

## What happens on approval

1. In one database transaction: the application becomes Approved, the applicant gets one membership and the Owner role, and the application is marked `activation: pending`. Existing memberships and roles are reused, never doubled.
2. VCS adds the applicant to the organization's Owner group in Keycloak. No account is created: the applicant already has one.
3. When Keycloak confirms, a second transaction makes the organization `active` and marks the application `completed`.
4. The applicant is told that the workspace is open.

If step 2 fails, the decision stays, the organization stays closed, and the Owner has no access.

## When it does not finish

| Reason shown | Meaning |
|---|---|
| `keycloak_unavailable` | Keycloak has not confirmed the group |
| `owner_not_active` | The applicant's account is suspended or deleted |
| `membership_missing` | The applicant's membership was removed meanwhile |
| `unexpected` | See the server log |

- The queue worker tries again every minute, until it works.
- Super Admins get one notification at the first failure. The application shows the number of attempts and the reason.
- A Super Admin can press **Try again now**.
- Every attempt can be repeated safely, also at the same time as another.

## Access while it is closed

Only organizations with status `active` can be used. The tenant guard refuses all others, even for someone with a role.

## Configuration

`KEYCLOAK_PROVISIONING_CLIENT_ID` and `KEYCLOAK_PROVISIONING_CLIENT_SECRET` must be set for the backend and the worker, and the worker must run. Without these two values VCS does not send groups to Keycloak and its own record decides access, as in Milestone 06.
