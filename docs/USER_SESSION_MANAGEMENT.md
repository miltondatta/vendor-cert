# Sessions

Sessions belong to Keycloak. VCS reads them when asked and stores none; the older `user_sessions` table is unused.

| Endpoint | Purpose | Permission |
|---|---|---|
| `GET /me/security` | Own sessions and password date | Signed in |
| `POST /me/sessions/revoke` | Sign out everywhere, this browser included | Signed in |
| `GET /platform-admin/users/:id/security` | Another person's | `user.update` |
| `POST /platform-admin/users/:id/revoke-sessions` | End another person's | `user.update` and a target below the caller |

The screens show each session’s address, start and last use; the API also lists its applications. Keycloak does not report a device or browser here, so none is shown. The session ID is never returned.

## Ending sessions

1. VCS stores a cut-off time. Tokens issued before it are refused on the next request.
2. Keycloak ends the sessions, so they cannot be renewed.

Step 1 always happens. The response says whether Keycloak confirmed step 2 (`identityProvider`, see [lifecycle](USER_ACCOUNT_LIFECYCLE.md)). If it did not, a browser with a live Keycloak session can obtain a new token and continue, unless the account is also suspended, deactivated or deleted.

Suspending, deactivating and deleting do both steps. All sessions end together; ending a single one is not offered.

## Token lifetime

- Access tokens last 5 minutes.
- The browser renews tokens in the background. When a request is refused with 401 it renews once and repeats it; if Keycloak refuses, the person returns to the sign-in screen.
- Tokens are kept in `sessionStorage` and end with the tab.
- An account VCS does not admit sees "You can't open VCS with this account" and the reason, instead of an outage message.
