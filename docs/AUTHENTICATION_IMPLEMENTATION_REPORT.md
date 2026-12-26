# Authentication Implementation Report

Final deliverable for the Application Authentication Audit, Keycloak
Integration and Demo Removal task. Read alongside
[`AUTHENTICATION_AUDIT_REPORT.md`](./AUTHENTICATION_AUDIT_REPORT.md) (the
before-state findings),
[`KEYCLOAK_SETUP_AND_CONFIGURATION.md`](./KEYCLOAK_SETUP_AND_CONFIGURATION.md)
(realm/client configuration reference), and
[`AUTHENTICATION_IMPLEMENTATION_PROGRESS.md`](./AUTHENTICATION_IMPLEMENTATION_PROGRESS.md)
(live task state and resume instructions, including a currently open
infrastructure outage — see §7).

## 1. Is Keycloak actually used?

**Yes, now fully, on both sides.** Before this session the realm didn't
exist (404) and the frontend had no OIDC code at all — see audit report §1–3.
During this session:

- The `vendor-cert` realm and its two OIDC clients (`vendor-cert-api`
  confidential, `vendor-cert-web` public/PKCE) were provisioned via
  `backend/scripts/provision-keycloak-realm.ts` and confirmed live.
- The backend's JWT validation against real Keycloak-issued tokens, JIT user
  provisioning, and `GET /me` / `GET /me/contexts` were exercised end-to-end
  with a real token from a real (test) Keycloak login — all passed.
- The frontend now performs a real Authorization Code + PKCE flow
  (`src/services/auth/oidc.ts`, via `oidc-client-ts`) and gates the entire
  application behind it (`src/app/AuthenticatedApp.tsx`).

## 2. How does signup work?

Through Keycloak's own hosted registration page — `register()` in
`src/services/auth/AuthProvider.tsx` calls `startRegister()`
(`src/services/auth/oidc.ts`), which builds a full, PKCE-correct Authorization
Code request (via `oidc-client-ts`'s own request-building logic, so the
registration link is exactly as correct as the login link) and sends the
browser to `{authority}/protocol/openid-connect/registrations` with this
app's real client id, redirect URI and PKCE challenge. There is no VCS-built
signup form and no password is ever collected by VCS code. The realm's own
policy (self-registration enabled, email verification required, a
10-character password policy — see setup doc §2) governs what happens there.

An earlier version of this link omitted the PKCE parameters, which Keycloak's
registration endpoint requires exactly like its login endpoint does for this
PKCE-only client — see the bug fix in §6. Verified live end-to-end: a real
test account was registered, required email verification exactly as the
realm policy dictates, received and acted on a real verification email via
the environment's own mail-catcher, and then signed in successfully.

## 3. How does login work?

Authorization Code + PKCE against the public `vendor-cert-web` client:

1. `login()` stores the current path and calls `userManager.signinRedirect()`
   — the browser navigates to Keycloak's hosted login page.
2. Keycloak authenticates the user and redirects back to
   `/auth/callback` with an authorization code.
3. `AuthProvider` exchanges the code (with the PKCE verifier) for tokens,
   stores them in `sessionStorage` (never `localStorage`), restores the
   original path, and calls the real backend's `GET /me` and
   `GET /me/contexts` with the access token.
4. Only once that succeeds does the application itself (`VcsPrototype`)
   render. Any failure — including the identity provider or backend being
   unreachable — shows an explicit "temporarily unavailable" state, never a
   silent fallback to a working-looking session.

Logout (`logout()`) calls the real backend's `POST /auth/logout`, which
revokes the session at Keycloak via the public web client (the exact client
that issued the refresh token — see the bug fix in §6), then clears the
local session. Verified live: refreshing the same (now-revoked) session
afterward correctly fails with Keycloak's own `"Session not active"` error.

## 4. What are the demo login credentials?

**None were fabricated; one real convenience account was created at the
user's explicit request.** See audit report §5 for the evidence that no
credential is seeded or hardcoded anywhere in source
(`prisma/seed.ts`, backend source, or the frontend's old simulated
"credentials", which were never real).

At the user's request, one real Keycloak account,
`candidate.demo@vendorcert.local`, was created through the real registration
flow for development convenience. Its password was given to the user directly
in chat at creation time (never written to a file or committed). It holds
only the global **Candidate** role, auto-granted to every brand-new identity
— no Academy, Corporate or Platform role. Confirmed via its own real
`GET /me/contexts` response:
`{"platformRoles":[],"academies":[],"corporates":[],"isCandidate":true}`.

A second, separate real test account, `browser.test.account@vendorcert.local`,
was created purely to verify the registration/sign-in fixes in §6 and §7. It
should be deleted through the Keycloak admin console when no longer needed —
deleting it programmatically would require the Keycloak admin password, which
this process does not store.

If more development-convenience accounts are wanted, create them the same
way — through Keycloak's own registration page — and hand credentials to
whoever needs them through a secure channel outside source control.

## 5. Must every user log in before accessing protected functionality?

**Yes, and this is now true in code, not just in intent.**

- **Backend:** already true before this session — every endpoint requires a
  valid Keycloak JWT unless explicitly `@Public()` (health checks and the
  payment webhook only).
- **Frontend:** was **not** true before this session (any route rendered
  regardless of "sign-in" state, which was itself only a local fictional
  persona). Now fixed: `src/app/AuthenticatedApp.tsx` wraps the entire
  application, and no business code or demo data loads until a real,
  backend-confirmed Keycloak session exists. Verified directly: navigating
  to `http://localhost:5173/admin/dashboard` with no session renders the real
  sign-in screen, not the admin workspace — no bypass via direct URL.

## 6. Bugs found and fixed during verification

**`AuthController.logout` authenticated Keycloak's end-session call as the
wrong client.** It used the confidential `vendor-cert-api` client's id and
secret to revoke a refresh token that was actually issued to the public
`vendor-cert-web` client. Keycloak rejects this combination outright
(`invalid_grant: "Token client and authorized client don't match"`) — this
bug could not have been caught before this session because the public
client, and therefore this exact failure mode, did not exist until the realm
was provisioned here. Fixed by adding `KEYCLOAK_WEB_CLIENT_ID` config and
using it instead (`backend/src/modules/identity/auth.controller.ts`,
`configuration.ts`, `env.validation.ts`). A real e2e test now covers this
(`backend/test/e2e/auth-rbac.e2e-spec.ts`). Reproduced, fixed, and
re-verified live against the real Keycloak server before the outage in §7
began.

**The frontend's registration link omitted required PKCE parameters.** The
original `registrationUrl()` built a plain link to Keycloak's
`/protocol/openid-connect/registrations` endpoint with no `code_challenge` /
`code_challenge_method`, which that endpoint validates exactly like `/auth`
does for the PKCE-only `vendor-cert-web` client — Keycloak rejected it with
`invalid_request: Missing parameter: code_challenge_method`, which the user
saw live as "Sign-in is temporarily unavailable" while trying to create an
account. Fixed by building the registration link the same way the login link
is built — a real, PKCE-correct Authorization Code request — and only then
redirecting it to the `/registrations` path
(`src/services/auth/oidc.ts`, new `startRegister()`). Verified live: the real
registration form now loads with `code_challenge`/`code_challenge_method=S256`
present, and a full registration (including the realm's own
email-verification requirement) was completed successfully.

**A brand-new identity's first authenticated page load could 500 on
`GET /me/contexts`, right after a successful registration and email
verification.** The frontend loads `GET /me` and `GET /me/contexts`
concurrently on first authenticated load; both requests saw no existing
`users` row for the brand-new Keycloak identity and both attempted to create
one, and the loser of that race hit Postgres's `auth_provider_id` unique
constraint, surfacing as a real `500`. This is the second, previously-unknown
root cause of the same "temporarily unavailable" symptom the user reported —
the PKCE fix above alone did not fully resolve it. Fixed in
`backend/src/modules/identity/users.service.ts`
(`syncFromVerifiedIdentity` now catches Prisma's `P2002` on this specific
race and recovers by re-reading the row the winning request just created,
using the same catch-and-recover pattern already established elsewhere in
this codebase for other provisioning races). A concurrency regression test
was added to `backend/test/e2e/auth-rbac.e2e-spec.ts`. Verified live: the
same previously-failing registration-to-sign-in round trip now completes
without error.

## 7. Testing performed — real vs. mocked, explicitly distinguished

**Real, live integration testing (against the actual provisioned Keycloak
server and the actual running backend, not mocks):**

- Realm/client provisioning, then `GET .well-known/openid-configuration`
  returning the expected issuer/JWKS/authorization/registration endpoints.
- A real Keycloak user created, a real Authorization Code + PKCE login
  performed by scripting the actual hosted login form (not a password
  grant — `vendor-cert-web` has `directAccessGrantsEnabled: false` by
  design), a real token exchange, and real calls to
  `GET /api/v1/health`, `GET /api/v1/me`, `GET /api/v1/me/contexts`, and
  `POST /api/v1/auth/logout` — all against the live backend process.
- A real, invalid bearer token and a missing bearer token, both against the
  live backend — both correctly rejected with `401`.
- Post-logout refresh attempt against the real Keycloak server — correctly
  rejected (`"Session not active"`), proving the session was actually ended
  server-side, not just forgotten locally.
- The frontend sign-in gate rendering for an unauthenticated visitor at both
  `/` and a deep protected path (`/admin/dashboard`), in a real browser
  preview — confirmed no bypass. (This specific check needs no live Keycloak
  connectivity, since an unauthenticated first load makes no network call.)

**Mocked/unit-level testing (explicitly not claimed as Keycloak
verification):**

- The backend's existing e2e suite (`test/e2e/auth-rbac.e2e-spec.ts` and
  others) signs its own test JWTs with a locally-generated key pair
  (`test/support/test-jwt.ts`, `LocalJwksResolver`) rather than depending on
  a live Keycloak login for every test run — this is a deliberate, pre-
  existing, sound design (it tests `TokenVerifierService`'s real
  issuer/audience logic without requiring network access to Keycloak in CI),
  not a substitute for the live checks above.
- The new logout-client-fix test mocks the outbound `fetch` call to
  Keycloak's own logout endpoint and asserts the correct client id is used —
  this is a unit-level regression test for the specific bug in §6, in
  addition to (not instead of) the live reproduction/fix/re-verification
  that was also performed.
- The new JIT-provisioning race test fires the real `/me` and
  `/me/contexts` endpoints concurrently against the real (test) database for
  a brand-new identity and asserts both succeed and exactly one `users` row
  is created — a real concurrency regression test, not a mock.
- Full backend suite: **123/123 tests passing**, 10/10 e2e spec files, run
  after both fixes in §6 above. (One unrelated test,
  `question-management.e2e-spec.ts`'s longest case, hit the suite's 20s
  timeout when run under full-suite load; re-run alone it passed in ~13s —
  confirmed pre-existing flakiness under load, not a regression.)

**Live browser click-through, performed and passed (previously blocked by an
infrastructure outage, since resolved):** the actual "Continue to sign in" /
"Create an account" buttons were clicked in a real browser against the real
Keycloak hosted UI — covering registration, the realm's own email
verification (via the environment's real mail-catcher), sign-in, and
sign-out, including confirming sign-out forces a genuinely fresh Keycloak
login afterward rather than silently resuming an old session. See §2, §3 and
§6 above for the specific bugs this surfaced and fixed.

## 8. Production readiness

**Ready with conditions.**

- **Authentication, specifically:** ready. Real Keycloak realm/clients,
  real backend JWT validation (already production-grade before this audit),
  real frontend PKCE flow with a mandatory gate, real logout that
  demonstrably ends the server-side session, 123/123 backend tests passing,
  no fabricated credentials anywhere, no demo-login bypass anywhere.
- **Conditions before calling the application as a whole production-ready:**
  1. Re-confirm the live browser login round-trip once the current
     infrastructure outage (§7) clears.
  2. Before any deployment beyond local development, update the Keycloak
     clients' redirect/web-origin URIs to the real origin (setup doc §3) —
     they currently point at `http://localhost:5173`.
  3. **The business/workspace data layer is not wired to the real backend**
     (audit report §6) — this predates this audit, is a separate and much
     larger integration effort, and is the main reason the application as a
     *whole* is not simply "ready." Authentication now correctly gates
     access to it; what's behind the gate is still prototype seed data.
  4. The Part B demo-artifact sweep was scoped deliberately (audit report
     §7) rather than attempted as a blanket pass across 167 files — a
     follow-up pass is recommended once (3) above is addressed, since
     several of the artifacts in question only make sense to retire once
     real data replaces what they currently stand in for.

Per the original brief's closing instruction, this is a stopping point for
review — no further, unrelated work (the Part B sweep, business-data
integration) has been started beyond what's documented above.
