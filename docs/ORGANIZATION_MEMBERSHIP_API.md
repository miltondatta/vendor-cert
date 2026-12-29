# Organization Membership API

Base: `/api/v1`. Responses are wrapped as `{ success, data }`. Every route needs a valid access token.

**T** is `/academies/:academyId/team` or `/corporate/:corporateId/team`. **View** is `team.view` or `corp.emp.view`; **manage** is `team.manage` or `corp.emp.manage`. Changes also follow the role hierarchy.

## Members

| Request | Needs | Body or query |
|---|---|---|
| `GET T/members` | View | `search`, `roleId`, `status`, `page`, `pageSize` |
| `GET T/members/:userId` | View | |
| `GET T/members/:userId/history` | Manage | `page`, `pageSize` |
| `GET T/roles` | View | |
| `POST T/members/lookup` | Manage | `email`: returns only `state` and, where it applies, a name |
| `POST T/members` | Manage | `email`, `roleId`, `title?`: invites an existing account |
| `PATCH T/members/:userId/role` | Manage | `roleId`, `reason?` |
| `POST T/members/:userId/suspend`, `/deactivate`, `/remove` | Manage | `reason` (5 to 1000 characters) |
| `POST T/members/:userId/reactivate` | Manage | `reason?` |
| `POST T/members/:userId/provisioning/retry` | Manage | |

Lists return `{ data, pagination: { page, pageSize, total, totalPages } }`. `status` is `active`, `suspended`, `deactivated`, `invited` or `removed`. Each member carries `manageable`: whether the caller may act on them.

Role, status and retry requests return `{ member, identityProvider }`, where `identityProvider` is `confirmed`, `pending`, `no_identity` or `not_connected`.

## Invitations

| Request | Needs | Body or query |
|---|---|---|
| `GET T/invitations` | Manage | `status`, `page`, `pageSize` |
| `POST T/invitations` | Manage | `email`, `roleId`, `title?`, `firstName?`, `lastName?` |
| `POST T/invitations/:userId/resend` | Manage | |
| `POST T/invitations/:userId/revoke` | Manage | `reason?` |

## Ownership

| Request | Needs | Body |
|---|---|---|
| `GET T/ownership/transfer` | Manage | Returns the open request or `null` |
| `POST T/ownership/transfer` | Owner | `newOwnerUserId`, `reason?` |
| `DELETE T/ownership/transfer/:transferId` | Owner | |

## The signed-in person

| Request | Purpose |
|---|---|
| `GET /me/organizations` | Organizations they are active in |
| `GET /me/invitations` | Their open invitations |
| `POST /me/invitations/lookup` | `token` from an emailed link to an invitation |
| `POST /me/invitations/:id/accept`, `/decline` | Answer an invitation |
| `GET /me/ownership-transfers` | Requests addressed to them |
| `POST /me/ownership-transfers/:id/accept`, `/reject` | Answer a request |

## Errors

| Code | Meaning |
|---|---|
| 400 | Invalid input |
| 401 | Not signed in |
| 403 | Permission missing, or the target is out of reach in the hierarchy |
| 404 | Not found. Also returned to people outside the organization |
| 409 | Not possible in the current state, such as a duplicate or the last Owner |
| 410 | Expired |
| 429 | Too many requests |

Limits: 100 requests a minute, 20 for changes. Errors carry no Keycloak details.

## Compatibility

Removed: `POST /academies/:academyId/ownership/transfer` and `POST /corporate/:corporateId/ownership/transfer` (see [Ownership](ORGANIZATION_OWNERSHIP_TRANSFER.md)). The other existing member, employee and import endpoints are unchanged in form.
