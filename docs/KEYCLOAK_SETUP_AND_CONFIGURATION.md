# Keycloak Setup and Configuration

Companion to [`AUTHENTICATION_AUDIT_REPORT.md`](./AUTHENTICATION_AUDIT_REPORT.md)
and [`AUTHENTICATION_IMPLEMENTATION_REPORT.md`](./AUTHENTICATION_IMPLEMENTATION_REPORT.md).
**No secrets appear in this document.**

## 1. Realm and clients

Realm: `vendor-cert`. Two OIDC clients, provisioned by
`backend/scripts/provision-keycloak-realm.ts`:

| Client | Type | Used by | Flow |
|---|---|---|---|
| `vendor-cert-api` | Confidential (has a secret) | Backend only — JWT audience, and `AuthController.logout`'s own call to Keycloak's admin-adjacent token endpoints where applicable | Never used for an interactive login |
| `vendor-cert-web` | Public (no secret) | Browser (frontend) | Authorization Code + PKCE (`pkce.code.challenge.method: S256`) |

**Why two clients, and why it matters for logout:** the browser never holds a
client secret (a public client has none to hold). The backend's own identity
is a separate, confidential client used only for the server-to-server JWT
audience check. A refresh token is always scoped to the client that issued
it — Keycloak's `/protocol/openid-connect/logout` endpoint rejects a refresh
token revoked through any client other than the one that issued it, with
`invalid_grant: "Token client and authorized client don't match"`. This was
found and fixed during this audit: `AuthController.logout`
(`backend/src/modules/identity/auth.controller.ts`) now authenticates that
call as `KEYCLOAK_WEB_CLIENT_ID` (public, no secret), never
`KEYCLOAK_CLIENT_ID` (confidential). Verified live: after calling the
backend's logout endpoint, attempting to refresh the same session returns
Keycloak's `"Session not active"` error, confirming the session was actually
ended, not just locally forgotten.

**Audience mapping:** `vendor-cert-web` has a protocol mapper
(`oidc-audience-mapper`, named `audience-vendor-cert-api`) that adds
`vendor-cert-api` to the `aud` claim of every access token it issues. This is
what lets tokens issued to the public browser client satisfy the backend's
existing audience check (`TokenVerifierService`, checking `aud`/`azp` against
`KEYCLOAK_CLIENT_ID`) without any backend code change.

## 2. Realm settings

Set by the provisioning script, idempotently (safe to re-run):

- `registrationAllowed: true`, `registrationEmailAsUsername: true`,
  `duplicateEmailsAllowed: false`, `loginWithEmailAllowed: true`
- `verifyEmail: true` (realm's SMTP server is configured from `SMTP_HOST`/
  `SMTP_PORT`/`SMTP_FROM` when present, matching the project's local
  dev mail-catcher)
- `resetPasswordAllowed: true`, `editUsernameAllowed: false`
- `bruteForceProtected: true` (`failureFactor: 10`,
  `waitIncrementSeconds: 900`, `maxFailureWaitSeconds: 900`)
- `passwordPolicy`: minimum length 10, upper + lower case, a digit, a special
  character, not equal to the username
- `accessTokenLifespan: 900` (15 min), `ssoSessionIdleTimeout: 1800` (30 min),
  `ssoSessionMaxLifespan: 36000` (10 h)

## 3. PKCE, redirect URIs, and MFA

- `vendor-cert-web` requires PKCE (`S256`); `standardFlowEnabled: true`,
  `implicitFlowEnabled: false`, `directAccessGrantsEnabled: false`,
  `serviceAccountsEnabled: false`.
- `redirectUris`: `{WEB_ORIGIN}/*` (default `http://localhost:5173/*`).
  `webOrigins`: `{WEB_ORIGIN}`.
  `post.logout.redirect.uris` attribute: `{WEB_ORIGIN}/*`.
  **Update these to the real deployed origin before going to any
  environment beyond local development** — re-run the provisioning script
  with `WEB_ORIGIN` set to that origin.
- Two-step verification (MFA/OTP) is never a custom VCS screen — the frontend
  links out to Keycloak's own Account Console
  (`{authority}/account`) for setup, and Keycloak's own login flow handles
  any OTP challenge during sign-in. There is no VCS-side MFA code.

## 4. Environment variables

See `.env.example` / `backend/.env.example` for the full annotated list.
Summary:

| Variable | Where | Secret? | Purpose |
|---|---|---|---|
| `KEYCLOAK_URL`, `KEYCLOAK_REALM` | Backend + provisioning script | No | Issuer/JWKS base |
| `KEYCLOAK_CLIENT_ID` | Backend + provisioning script | No | Confidential API client id (JWT audience) |
| `KEYCLOAK_CLIENT_SECRET` | Backend + provisioning script | **Yes** | Confidential API client's secret |
| `KEYCLOAK_WEB_CLIENT_ID` | Backend (logout only) + provisioning script | No | Public browser client id |
| `KEYCLOAK_ADMIN_USER`, `KEYCLOAK_ADMIN_PASSWORD` | Provisioning script only, exported in the shell, never committed | **Yes** | One-time realm/client setup via the Admin API |
| `VITE_KEYCLOAK_URL`, `VITE_KEYCLOAK_REALM`, `VITE_KEYCLOAK_CLIENT_ID` | Frontend (`VITE_*`, Vite exposes these to browser code) | No | Browser's OIDC client config (PKCE needs no secret) |
| `VITE_API_BASE_URL` | Frontend | No | Backend API origin the frontend calls for `/me`, `/me/contexts`, `/auth/logout` |

## 5. Local/dev setup (one-time)

```bash
cd backend
# In the shell only — never commit these, never let them land in a script:
export KEYCLOAK_ADMIN_USER=admin
export KEYCLOAK_ADMIN_PASSWORD='...'   # the real Keycloak admin password
npm run keycloak:provision
unset KEYCLOAK_ADMIN_USER KEYCLOAK_ADMIN_PASSWORD
```

This creates/reconciles the realm and both clients from the already-present
`.env` values. It does not create any user. Re-running it is safe — every
step checks the current state first and only creates what's missing.

## 6. Troubleshooting

- **`404 Realm does not exist`** at `{KEYCLOAK_URL}/realms/vendor-cert/...` —
  the provisioning script has not been run against this Keycloak server yet.
- **`invalid_grant: Token client and authorized client don't match`** on
  logout — `KEYCLOAK_WEB_CLIENT_ID` is unset or wrong in the backend's env;
  it must equal the realm's public client id (`vendor-cert-web` by default).
- **Frontend redirects to Keycloak but the callback fails** — check that
  `VITE_KEYCLOAK_CLIENT_ID`'s `redirectUris` on the Keycloak client actually
  include the origin the frontend is served from; a mismatch here is the
  most common PKCE failure.
- **Backend rejects a real Keycloak token with `401`** — check `KEYCLOAK_URL`/
  `KEYCLOAK_REALM`/`KEYCLOAK_CLIENT_ID` match between the backend's `.env` and
  the realm the token was actually issued from (`iss` claim), and that the
  audience mapper (§1) is present on `vendor-cert-web` — without it, tokens
  issued to the public client won't carry `vendor-cert-api` in `aud` and the
  backend's audience check fails.
- **Identity provider unreachable** — the frontend's sign-in gate shows an
  explicit "Sign-in is temporarily unavailable" state in this case, never a
  fallback to a fake or local session. If the backend itself can't reach
  Keycloak's JWKS endpoint, already-issued tokens will fail verification;
  this is expected and correct, not a bug to route around.
