# Account Lifecycle

| Shown as | Stored as | Can sign in |
|---|---|---|
| Invited | `status = pending` | First sign-in activates the account |
| Active | `status = active` | Yes |
| Suspended | `status = suspended` | No |
| Deactivated | `status = inactive` | No |
| Deleted | `deleted_at` set | No |

The global status is separate from membership status. An ended membership never changes the account.

## Actions

| Action | From | Who | Endpoint under `/platform-admin/users/:id` |
|---|---|---|---|
| Activate | Deactivated | Super Admin, Platform Admin | `POST /activate` |
| Deactivate | Active | Super Admin, Platform Admin | `POST /deactivate` |
| Suspend | Active, Deactivated, Invited | Super Admin, Platform Admin | `POST /suspend` |
| Reactivate | Suspended | Super Admin, Platform Admin | `POST /reactivate` |
| Delete (reason required) | Any but Deleted | Super Admin | `DELETE /` |
| Restore (reason required) | Deleted | Super Admin | `POST /restore` |

Rules checked inside the transaction, under the same locks as role changes:

- Nobody acts on themselves, or on anyone at or above their level. A Platform Admin cannot touch a Super Admin.
- The last active Super Admin cannot be suspended, deactivated or deleted. A database trigger enforces this too.
- The only active Owner of an organization cannot be deleted; ownership must be transferred first. They **can** be suspended, which leaves the organization without an active Owner until they return.
- A refused attempt is recorded as `<action>.refused`.

## What each action does

**Suspend and deactivate** set the status and a cut-off time, so tokens already issued are refused on the next request. VCS then disables the Keycloak account and ends its sessions. Memberships and roles stay.

**Activate and reactivate** enable the Keycloak account. No membership is reactivated. Tokens from before the cut-off stay refused.

**Delete** does all of this in one transaction:

1. Marks the account deleted, with time, actor and reason.
2. Removes all roles except Candidate. The audit entry lists them.
3. Ends active Academy and Corporate memberships and revokes open invitations.
4. Refuses all issued tokens.

Then Keycloak is told to remove the roles, disable the account and end its sessions. Neither the VCS row nor the Keycloak identity is deleted, so exam, certificate, purchase and audit history keep their owner.

**Restore** returns the account as Deactivated, with no roles and no active memberships. Activate it separately.

**Reuse of a deleted identity.** The email stays taken. Signing in with the old Keycloak account, or registering a new one with the same address, is refused with 403. Inviting the address is refused with 409. Restore is the only way back.

## When Keycloak does not answer

VCS saves its change first, so access to VCS always ends at once. Every response then carries `identityProvider`:

| Value | Meaning |
|---|---|
| `confirmed` | Keycloak accepted the change |
| `pending` | No answer yet; a queued job retries |
| `no_identity` | The person has never signed in, so there is nothing to change |
| `not_connected` | The backend has no Keycloak client. **Keycloak was not changed, and no retry is queued** |

The screens word each one differently and never report an unconfirmed change as done in Keycloak.
