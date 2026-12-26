# Authentication Audit Report

**Scope:** Application Authentication Audit, Keycloak Integration and Demo Removal.
**Branch:** `backend`. **Date:** 2026-12-26.
**Author:** Claude (agent session), at the user's request.

This report is evidence-based: every finding cites the file(s) and code read to
reach it. It covers the application as it stood at the start of this audit,
before any of the corrections in
[`AUTHENTICATION_IMPLEMENTATION_REPORT.md`](./AUTHENTICATION_IMPLEMENTATION_REPORT.md)
were made. Where a finding was corrected, the correction is noted, with a
pointer to that report for detail.

## Summary

| # | Question | Finding |
|---|---|---|
| 1 | Is Keycloak configured anywhere? | Yes — real env vars pointing at a real, reachable server. See §1. |
| 2 | Was the `vendor-cert` realm provisioned? | **No**, before this session. Provisioned during it. See §1. |
| 3 | Does the backend validate real Keycloak JWTs? | Yes, fully — this was already production-grade. See §2. |
| 4 | Does the frontend speak OIDC to Keycloak at all? | **No** — zero OIDC code existed before this session. See §3. |
| 5 | Is every route/API gated by real authentication? | Backend: yes, always was. Frontend: **no**, before this session — fixed. See §4. |
| 6 | Does a demo login account exist? | **No, and none was fabricated.** See §5. |
| 7 | Is the business/workspace UI wired to the real backend? | **No** — this is a separate, much larger fact; see §6. |

## 1. Keycloak configuration and realm status

**Finding:** The repository-root `.env` (loaded by the backend via
`ConfigModule.forRoot({ envFilePath: ['.env', '../.env'] })`,
`backend/src/app.module.ts`) already contained `KEYCLOAK_URL`,
`KEYCLOAK_REALM=vendor-cert`, `KEYCLOAK_CLIENT_ID=vendor-cert-api`, and
`KEYCLOAK_CLIENT_SECRET` pointing at a real, reachable Keycloak server at the
LAN address in `KEYCLOAK_URL`.

**Status before this session:** *Configured but not implemented at the
infrastructure level.* `GET /realms/vendor-cert/.well-known/openid-configuration`
returned `404 {"error":"Realm does not exist"}` — the realm itself, and both
OIDC clients, had never been created. The `master` realm (Keycloak's own
default) existed, which is how the server could be confirmed reachable at all.

**Correction made:** `backend/scripts/provision-keycloak-realm.ts` (new,
following the existing `bootstrap-db-roles.ts`/`bootstrap-super-admin.ts`
convention: explicit, idempotent, run manually, never baked into seed data)
provisions the realm and both OIDC clients from env vars and the Keycloak
Admin REST API. See
[`KEYCLOAK_SETUP_AND_CONFIGURATION.md`](./KEYCLOAK_SETUP_AND_CONFIGURATION.md)
for what it configures and why. Verified live afterward — see
[`AUTHENTICATION_IMPLEMENTATION_REPORT.md`](./AUTHENTICATION_IMPLEMENTATION_REPORT.md).

**No URL, secret, realm name or client ID was invented.** Every value above was
read from the existing `.env`; the admin credentials used to run the
provisioning script were supplied by the user directly in chat, at their own
choice, and were never written to any file or echoed back.

## 2. Backend JWT validation and identity

**Finding:** This layer was already real and production-grade — no gap found,
no change needed.

- `backend/src/auth/token-verifier.service.ts`: verifies every bearer token via
  `jose`'s `jwtVerify` against the real JWKS endpoint
  (`backend/src/auth/jwks-resolver.ts`'s `RemoteJwksResolver`,
  `createRemoteJWKSet`), checks `iss` against `auth.issuer` and `aud`/`azp`
  against `auth.audience` (both derived from `KEYCLOAK_URL`/`KEYCLOAK_REALM`/
  `KEYCLOAK_CLIENT_ID` in `backend/src/common/config/configuration.ts`), and
  throws on any failure. It does not trust role claims from the token.
- `backend/src/auth/auth.guard.ts` + `backend/src/auth/auth.module.ts`: a
  global `APP_GUARD` chain (`AuthGuard` → `TenantGuard` → `PermissionGuard`),
  deny-by-default across the whole API. The only opt-out is the `@Public()`
  decorator, used only on the health-check endpoints and the payment webhook
  controller (grep-verified).
- `backend/src/modules/identity/users.service.ts` (`syncFromVerifiedIdentity`):
  just-in-time user provisioning keyed by Keycloak's `sub` claim
  (`authProviderId`), never by email alone. Email-based account linking only
  applies to a pre-existing `pending`/invited user with no `authProviderId`
  yet — never a blind merge onto an already-linked account. A brand-new
  identity is auto-granted the global Candidate role. Global account-status
  (`suspended`/`inactive`) is enforced independently of tenant membership
  status. No password is ever stored.

**Live verification performed this session** (realm newly provisioned, so
this had never been exercised against a real token before): registered a real
Keycloak user, ran the actual Authorization Code + PKCE flow, and called the
real backend with the resulting token — confirmed JWT validation, JIT user
creation, and `GET /me` / `GET /me/contexts` all work end-to-end. Full detail
in the implementation report.

## 3. Frontend authentication — before this session

**Finding: entirely simulated. No OIDC code of any kind existed.**

- `package.json` (root): dependencies were only `react`/`react-dom` — no HTTP
  client, no OIDC/PKCE library, no router library.
- `vite.config.ts`: no proxy, no API base URL, no `VITE_*` variables defined
  anywhere in the codebase.
- `src/features/authentication/entry.tsx` (484 lines): `RegisterPage`,
  `LoginPage`, `VerifyPage`, `ForgotPage`, `ResetPage`, `MfaSetupPage`,
  `MfaChallengePage` — every one simulated with `await wait(ms)` fake delays,
  a hardcoded "verification code `123456` always works," and `ProtoPanel`
  widgets letting the tester pick the simulated server response and which
  fictional persona it "returns." No network call exists anywhere in the
  file. (These panels already carried their own honest
  "· not part of the product UI" label — see §6 and §7 on why they were left
  in place rather than deleted.)
- `src/app/App.tsx` (`VcsPrototype`): the real root. Identity was **entirely
  client-side** — a `meta.person`/`meta.role` pair in `localStorage`
  (`services/demoStore`), defaulting to a `visitor` persona. Route access
  (`allowed = !ws || ws === 'public' || !!person.ws[ws] || amaraCorp`) was
  computed purely from this local, fictional state. The file's own header
  comment stated: *"Frontend only: no backend, API, database, real
  authentication, payment, email, storage or DNS."*
- `src/app/toolbar.tsx` (`Toolbar`): a persona switcher let anyone instantly
  `become(personId, role)` — for example, become Platform Admin "Farida" —
  with **zero credentials**, directly in the running app. This is the exact,
  concrete mechanism behind "every route accessible without authentication":
  access control was picking a different pretend person from a dropdown. It
  was, however, already clearly labeled: the bar carries a permanent
  "VCS Interactive Prototype" badge and the dropdown is titled
  "Prototype Persona – Simulated User," with a tooltip stating
  "Demonstration data only — nothing is sent, charged or stored on a server."
- `src/app/router.ts`: pure path↔route-object mapping tables. No auth or
  guard logic of any kind exists in the router layer.

## 4. Route and API protection

**Backend:** always real (§2) — every endpoint requires a valid Keycloak JWT
unless explicitly `@Public()`.

**Frontend, before this session:** no gate existed at all. Any URL, including
deep links into Academy, corporate, or platform-admin workspaces, rendered
immediately; "authentication" only ever decided which persona's seed data to
show, never whether to show anything.

**Correction made:** a real, mandatory gate (`src/app/AuthenticatedApp.tsx`,
`src/services/auth/AuthProvider.tsx`, `src/services/auth/AuthGate.tsx`) now
wraps the entire application in `src/main.tsx`. No business code, no demo
data, and no route is reachable until a real Keycloak session is confirmed.
Verified directly: navigating to `/admin/dashboard` with no session shows the
real sign-in screen, not the admin workspace. Full detail in the
implementation report.

## 5. Demo Login Credentials

**No verified demo username/password exists, and none was fabricated.**

- `backend/prisma/seed.ts` deliberately seeds no default account — its own
  comment cites "Milestone 03 §16 explicitly forbids that."
- `backend/scripts/bootstrap-super-admin.ts` requires a real person to sign in
  through Keycloak at least once (so JIT sync creates their row) before an
  operator grants Super Admin — there is no seeded admin credential to grant
  it to in advance.
- No hardcoded credential of any kind was found anywhere in backend source.
- The frontend's pre-existing "credentials" (§3) were never real — a fake
  password field and a hardcoded `123456` verification code, accepted by
  client-side simulation code, never checked against anything.

A real test account was created and used only to verify the Keycloak
integration end-to-end during this session (registered via the Keycloak
Admin API as a stand-in for the hosted self-registration form — same
resulting account, no password invented by the agent, generated and never
printed to chat or committed anywhere), then deleted again before this report
was written. **No demo account exists in this environment today.**

If a seeded local-development account is wanted going forward, it should be
created deliberately (for example, by registering through Keycloak's own
hosted form at the realm's `/protocol/openid-connect/registrations` endpoint)
and its credential handed to whoever needs it through a secure channel — never
committed to source control or documentation.

## 6. Business/workspace data: a separate, pre-existing fact

**This is the single most important thing to disclose honestly, per this
audit's own "no fake completeness" rule, and it goes beyond what the original
brief anticipated.**

The entire business UI — marketplace listings, Academy/Corporate/Candidate
workspaces, exams, questions, purchases, payouts, analytics — is, and
remains, backed entirely by the frontend's own browser-storage seed data
(`src/services/demoStore`, `src/data/domain/*`), not by the real backend's
PostgreSQL database. This was true before this audit and is **not** something
this task's scope covers fixing: wiring fifteen milestones' worth of UI to
real backend APIs is a separate, much larger integration effort.

What this means in practice, now that real Keycloak authentication gates the
application (§4):

- The authentication **gate** is completely real: nobody reaches any
  application content without a genuine Keycloak session, verified by the
  real backend.
- What a signed-in visitor sees **behind** that gate is still the prototype's
  own demo content, selected by the (already honestly labeled) "Prototype
  Persona" picker — not the signed-in user's actual roles or data, because no
  real Keycloak user has any role or data in this seed-data layer yet.
- `docs/AUTHENTICATION_IMPLEMENTATION_REPORT.md` records this explicitly as
  **"Ready with conditions"** for authentication specifically, and flags this
  business-data gap as the condition that matters for calling the application
  as a whole production-ready.

Rewriting the business UI against the real backend (Part E's "role-based
workspace routing... reusing existing roles") could not be done honestly in
this pass without either deleting fifteen milestones of working, demoed UI
(explicitly forbidden) or silently re-fabricating fake backend data behind a
real login (exactly what this audit's own rules forbid). The responsible
choice was to make the gate itself completely real and verifiable, and to
disclose this gap prominently rather than paper over it — which this section,
and the implementation report's readiness verdict, both do.

## 7. Demo/prototype artifact removal — scope taken

A full sweep was not performed indiscriminately: 167 frontend files reference
"mock," "demo," "simulated," or "prototype," and a large share of those are
legitimate product vocabulary — **"Mock Examination" is this platform's actual
product feature name** (a practice exam), not a demo artifact. Genuine
demonstration artifacts found (the persona switcher, `ProtoPanel`, "(prototype)"
labels, simulated-response pickers) were, on inspection, already transparently
labeled as such rather than disguised as real functionality, and were
additionally gated behind real authentication (§4) so they can never again
double as an authentication bypass.

Initially these labeled artifacts were left in their original "prototype"
wording, since §6 records the larger, separate gap they sit on top of and
rewriting them risked destabilizing the only navigation available into
Academy/Corporate/Admin content. The user subsequently reviewed the running
app, found the "VCS Interactive Prototype" badge, "Prototype Persona –
Simulated User" label, "Demo Journeys" and "Reset demo data" wording made it
look unfinished, and explicitly asked for the prototype flavor to be removed
now that the backend is real. That pass was done: the toolbar
(`src/app/toolbar.tsx`), landing page (`src/app/screens.tsx`) and app shell
(`src/app/App.tsx`) were rewritten to drop "prototype"/"demo" framing —
renaming to "Preview as", "Workspace", "Guided walkthroughs", "Reset sample
data", and rewriting the landing page's headline and footer (which
previously, and incorrectly, said "permissions are simulated and not
enforced by a server" — no longer true now that real auth gates every
route) to state plainly that sign-in is real and only the business content
underneath is still sample data. The underlying role/workspace-preview
mechanism itself was **kept, not deleted** — it remains the only way to
reach Academy/Corporate/Admin content, since no real account has those roles
yet (§6). A dedicated follow-up pass to retire or convert it once the
business data layer is wired to the real backend is still recommended.
