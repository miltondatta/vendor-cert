# Organization Invitation Workflow

## Steps

1. An authorized member enters an email address and a role they may give.
2. VCS uses the existing account, or creates a pending one without a password. No role and no Keycloak group is given yet.
3. An email with a link goes out: `/invitations#token=…`.
4. The person signs in, or registers with that address, and accepts.
5. VCS checks the invitation again, gives the role and requests the Keycloak group. Access starts when that is confirmed.

Someone without an account who signs in for the first time with the verified, invited address has accepted by doing so. Everyone else accepts on `/invitations`, also reachable from the account menu.

## Statuses

| Status | Meaning | Send again | Revoke |
|---|---|---|---|
| Pending | Waiting for an answer | Yes, after 60 seconds | Yes |
| Accepted | The person joined | No | No |
| Expired | Not answered in time | Yes, with a new period | Yes |
| Revoked | Withdrawn, or declined by the person | No; invite again | No |

## Safeguards

| Risk | Protection |
|---|---|
| Stolen or forwarded link | It only finds the invitation. Accepting needs the invited account and a verified address |
| Token leak | 256 random bits; only a hash is stored. It sits after `#`, so browsers do not send it to servers, and the page removes it from the address bar |
| Old links | Sending again replaces the token |
| Replay | A second acceptance is refused |
| Duplicates | One open invitation per person and organization, also with simultaneous requests |
| Inviter lost their rights | Checked again on acceptance |

## Messages

| Case | Response |
|---|---|
| Unknown or replaced link | 404 |
| Link opened with another account | 403 |
| Expired | 410 |
| Already accepted or no longer valid | 409 |
| Sent again within a minute | 429 |

## Settings and email

`ORGANIZATION_INVITATION_TTL_HOURS`: optional, 1 to 720, default 168 (7 days). A change applies to invitations sent afterwards. Ownership requests use the same period.

Email uses the existing SMTP settings; in development it arrives in Mailpit. If the mail server refuses an email, the invitation stays, the screen says it was not sent, and it can be sent again. `CORS_ORIGIN` must be the web address people open, because links are built from it.
