# Passwords

Keycloak owns every password. VCS has no password column, no endpoint that accepts or returns one, and no password field on any screen.

| Task | How it works |
|---|---|
| Change own password | Account & security → Change password opens Keycloak's `UPDATE_PASSWORD` action. `max_age=0` makes Keycloak ask for the current password first. Keycloak applies its policy, then returns to VCS with the result |
| Forgotten password | "Forgot your password?" on the sign-in screen opens Keycloak's recovery page. Its answer is meant to be the same whether or not the account exists; VCS adds nothing to it |
| Administrator reset | "Send password reset link" asks Keycloak to email an `UPDATE_PASSWORD` link, valid for one hour. The administrator never sees the link or the password |

## Administrator reset: `POST /platform-admin/users/:id/password-reset`

- Needs `user.update` and a target below the caller's level.
- The account must be active and have signed in before; otherwise 409.
- Without the Keycloak client it answers 503 and sends nothing.
- The current password keeps working until the person changes it. To block access at once, suspend the account or end its sessions.

## Audit

| Event | When |
|---|---|
| `user.password.reset` | With `result: sent` or `failed`, and who asked |
| `user.password.reset.refused` | A rule stopped it |
| `user.password.changed` | The person came back from Keycloak's page and Keycloak reports a password set in the last 15 minutes. Recorded once per change |

The browser's report alone never creates an audit entry. A password changed directly in Keycloak's own console, or through a recovery link, is **not** in the VCS audit log; the Security tab still shows its date. Without the Keycloak client, no change is recorded.

Password rules in the realm on 2026-12-28: at least 10 characters with upper case, lower case, a digit and a special character, and not the username. Brute-force protection is on.
