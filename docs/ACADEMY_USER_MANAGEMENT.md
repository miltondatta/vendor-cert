# Academy User Management

Rules shared with Corporates are in [Organization Membership Management](ORGANIZATION_MEMBERSHIP_MANAGEMENT.md).

## Permissions and roles

| Permission | Allows |
|---|---|
| `team.view` | Member list, profiles, roles |
| `team.manage` | Everything else here, within the role hierarchy |

Roles: Academy Owner, Academy Administrator, Academy Manager, Question Manager, Examination Manager, Instructor / Question Author, Reviewer, Finance Manager. They are the same in every Academy and cannot be edited. Who may give which role is in [Role Hierarchy Enforcement](ROLE_HIERARCHY_ENFORCEMENT.md). Ownership is never given as a role here; it is [transferred](ORGANIZATION_OWNERSHIP_TRANSFER.md).

## Screens

| Address | Shows |
|---|---|
| `/academy/team` | Members: search, role and status filters, pages |
| `/academy/team/member/:id` | Profile, status, role, history, actions |
| `/academy/team/invitations` | Invitations: send again, revoke |
| `/academy/team/ownership` | Owners; request or withdraw a transfer |
| `/academy/roles` | Which role holds which permission, read only |

- "Add a person" starts with the email address. If there is an account, it is used; otherwise an invitation to register is sent. Both need acceptance.
- Buttons appear only where the backend says the action is allowed. The backend decides again when they are used.
- Someone in several Academies chooses one at the top of the page. The choice is kept for the browser tab.

These replaced sample-data screens, including an editor for custom roles that never had a backend.
