# Who May Decide on Applications

Only a Super Admin. The backend checks this for every request; the screens only hide what would be refused.

## The checks

1. **Guard.** The verified Keycloak token must carry the Super Admin realm role, and VCS must have that role recorded as active. Both are needed in every authorization mode. Someone who was just given the role must sign in again.
2. **Service.** Checks again that the person is an active Super Admin before changing anything.
3. **Conflict of interest.** The applicant, the named contact and anyone with a role in the organization cannot review it, not even as a Super Admin.
4. **State.** The change must be allowed from the current status, and the decision must be about the latest submission.

Refusals are written to the audit trail.

## By role

| Role | Queue and details | Documents, internal notes, audit | Decide |
|---|---|---|---|
| Super Admin | Yes | Yes | Yes, except own applications |
| Platform Admin | Read only | No | No |
| Platform Support, Finance Administrator | No | No | No |
| Academy and Corporate roles, HR | Own application only | No | No |
| Candidate | Own application only | No | No |

Platform Admins can read the queue because the existing permission `academy.approve` already allows it. To remove that, take the permission away from the role; no code change is needed. They can also register an application on behalf of a person who has an account. That application is reviewed like any other.

## Attempts that are refused

| Attempt | Result |
|---|---|
| Calling a decision route directly without the role | 403, audited |
| A role written into the request, or a role in the token that VCS does not have | Ignored or 403 |
| Sending a status in the request | 400 |
| Opening someone else's application or document | 404 |
| Repeating a decision, or deciding twice at once | 409; the first one counts |
| Approving a rejected or withdrawn application | 409 |
