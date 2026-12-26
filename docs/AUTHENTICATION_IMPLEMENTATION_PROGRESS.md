# Authentication Implementation — Progress & Resume Instructions

Maintained live during the Application Authentication Audit task, per its
Session/Quota Interruption Protocol. If this session ends unexpectedly, read
this file first, then [`AUTHENTICATION_AUDIT_REPORT.md`](./AUTHENTICATION_AUDIT_REPORT.md)
and [`AUTHENTICATION_IMPLEMENTATION_REPORT.md`](./AUTHENTICATION_IMPLEMENTATION_REPORT.md)
for the full picture.

**Branch:** `backend`. **Nothing has been committed** — all changes below are
in the working tree only, by design (never commit unless explicitly asked).

## Status: all four follow-up items from user review are done and verified live (2026-12-26)

The user tested the app after the initial audit, found three real problems,
and asked a fourth question. All four are resolved:

1. **"Remove the prototype flavor... make it a real app"** — done. The
   toolbar's "VCS Interactive Prototype" badge, "Prototype Persona –
   Simulated User" label, "Demo Journeys" and "Reset demo data" wording were
   removed/relabeled; the landing page's "VCS Interactive Prototype" headline
   and "permissions are simulated and not enforced by a server" footer
   (no longer true — route access *is* now enforced by the real backend) were
   rewritten. See `src/app/toolbar.tsx`, `src/app/screens.tsx`, `src/app/App.tsx`.
   The underlying role/workspace-preview picker and guided walkthroughs were
   **kept, relabeled** (e.g. "Preview as", "Guided walkthroughs", "Reset sample
   data") rather than deleted outright, because business/workspace data is
   still shared sample data, not per-account real data (see audit report §6)
   — removing the picker entirely would make Academy/Corporate/Admin content
   permanently unreachable for any real account, since no real account has
   backend-driven Academy/Corporate/Platform roles yet. This is a scoped,
   reversible judgment call, not a full redesign; flag if the user wants the
   picker gone entirely instead.
2. **"Cannot create account, says temporarily unavailable"** — real bug,
   fixed. Root cause: the old `registrationUrl()` built a link straight to
   Keycloak's `/protocol/openid-connect/registrations` endpoint without PKCE
   parameters, which that endpoint requires exactly like `/auth` does for the
   PKCE-only `vendor-cert-web` client. Fixed in `src/services/auth/oidc.ts`
   (new `startRegister()`, using `oidc-client-ts`'s internal
   `_client.createSigninRequest()` to get a fully PKCE-correct request, then
   swapping the path to `/registrations`). Verified live: full registration
   form loads correctly, a real test account was registered and verified by
   email through the real Mailpit mail-catcher.
3. **A second, previously-unknown real bug was found while verifying fix
   #2**: a brand-new identity's first authenticated page load fires
   `GET /me` and `GET /me/contexts` concurrently; both raced to
   `INSERT` the same new `users` row, and the loser hit Postgres's
   `auth_provider_id` unique-constraint violation, surfacing as a real `500`
   on `/me/contexts` — which is exactly the "temporarily unavailable" screen
   the user hit even after fix #2. Fixed in
   `backend/src/modules/identity/users.service.ts` (`syncFromVerifiedIdentity`
   now catches Prisma's `P2002` on the race, re-reads the winner's row, and
   recovers idempotently instead of failing — using the same
   catch-P2002-and-recover pattern already established elsewhere in this
   codebase). Regression test added in
   `backend/test/e2e/auth-rbac.e2e-spec.ts` (fires the same two calls
   concurrently for a brand-new identity, asserts both succeed and exactly
   one user row is created). **Full backend suite: 123/123 passing**
   (one unrelated test, `question-management.e2e-spec.ts`'s longest case,
   hit the suite's 20s timeout under full-suite load; re-run alone it passed
   in ~13s — confirmed as pre-existing flakiness under load, not a
   regression from this change).
4. **"Which role does the demo account have?"** — answered directly in
   chat: `candidate.demo@vendorcert.local` holds only the global
   **Candidate** role (auto-granted to every brand-new identity), no
   Academy/Corporate/Platform role. Confirmed via the real
   `GET /me/contexts` response:
   `{"platformRoles":[],"academies":[],"corporates":[],"isCandidate":true}`.

**Live, end-to-end re-verification performed after all fixes above** (backend
rebuilt via `npm run build` and restarted on the fixed code first):

- Registration → Keycloak's real email-verification requirement → sign-in:
  completed successfully for `browser.test.account@vendorcert.local` — no
  more "temporarily unavailable". The `/me`/`/me/contexts` race no longer
  500s.
- Sign-out: clicking the real "Sign out" control calls
  `POST /api/v1/auth/logout` (confirmed `204` in the backend log), and the
  browser was then forced through a genuinely fresh Keycloak login form (not
  an auto-resumed SSO session) — confirming the server-side Keycloak session
  was actually ended, not just local tokens cleared.
- Typecheck (`npx tsc --noEmit`) clean on both frontend and backend after all
  changes.

**One cleanup item left pending, not done:** the test Keycloak account
`browser.test.account@vendorcert.local` (created during this verification)
should be deleted, but doing so requires the Keycloak admin password, which
this session does not store and will not re-request (per the user's own
earlier instruction never to echo/re-request that credential). The user
should delete it directly in the Keycloak admin console (Users →
`browser.test.account@vendorcert.local` → Delete) if they want it gone.

## New: real Super Admin role-administration screen (2026-12-26)

The user asked the natural follow-up question after learning self-registration
only ever grants the global Candidate role: since nobody can self-escalate,
who grants Platform Admin / Academy Owner / Corporate roles to a real account,
and where? Investigation confirmed the backend already has fully-built,
already-gated endpoints for this (`RoleAssignmentService`,
`PlatformRolesController` at `/platform/users/:userId/roles`,
`UsersAdminController` at `/platform-admin/users`,
`RolesCatalogueController` at `/platform-admin/roles`) — **zero backend
changes were needed.** What was missing was a frontend screen to use them; the
existing admin UI is still the fictional persona system, not wired to these
real endpoints.

Built `src/services/auth/SuperAdminRoles.tsx` — a new, real, backend-wired
screen, reachable only at `/admin/real-roles`, entirely outside the
prototype's own fictional routing (wired into
`src/app/AuthenticatedApp.tsx`'s `Gate()`, which now special-cases this path
before loading the business-data layer at all, the same way it already
special-cases the OIDC callback path). It:

- Is gated client-side on the real, signed-in account's real
  `contexts.platformRoles.includes('Super Admin')` (from the actual
  `GET /me/contexts` response) — shows a plain "Not authorized" message
  otherwise. The mutating endpoints are independently enforced server-side
  regardless (`RoleAssignmentService.assignPlatformRole` throws `Forbidden`
  for anyone who isn't Super Admin), so this is defense in depth, not the
  only check.
- Searches real accounts (`GET /platform-admin/users?q=`), shows a selected
  account's real roles across every scope (`GET /platform-admin/users/:id/roles`),
  and grants/revokes **platform-wide** roles only
  (`POST`/`DELETE /platform/users/:id/roles`), using the real platform role
  catalogue (`GET /platform-admin/roles?scope=platform`) for the dropdown.
- A real, backend-enforced role grant and revoke were both exercised live in
  a browser against `candidate.demo@vendorcert.local` (granted "Platform
  Admin", confirmed `201` in the backend log and in the UI, then revoked,
  confirmed `200`, account correctly back to "no platform role"). The account
  itself does not and should not hold Super Admin, per the earlier Q&A with
  the user — a separate test account, `browser.test.account@vendorcert.local`,
  was promoted to Super Admin via `backend/scripts/db:bootstrap-super-admin`
  (the existing, deliberately-manual, out-of-band bootstrap script — see its
  own doc comment) purely to exercise this new screen. A small "Role admin"
  link now appears in the toolbar next to "Sign out", but only when the real
  signed-in account actually holds Super Admin.
- A real bug was found and fixed during this same live verification: the
  user-search endpoint returns a paginated envelope
  (`{data: [...], pagination}`), which the screen's generic fetch helper was
  unwrapping once, then trying to `.map()` the paginated envelope itself as
  if it were the array — `TypeError: users?.map is not a function`, caught
  via `read_console_messages` and fixed by unwrapping one level deeper for
  that specific call.

**Deliberately out of scope for this pass:** Academy Owner and Corporate
Owner/Admin assignment. The real backend endpoint for this exists too
(`RoleAssignmentService.assignTenantRole`), but it assigns into a specific
real Academy/Corporate tenant, and this app does not yet create or list real
Academy/Corporate entities for a real account to be assigned into (the
business-data gap in audit report §6). The screen shows a selected user's
existing Academy/Corporate/Candidate-scope roles read-only, with that
limitation stated plainly in the UI, rather than build a assignment flow
with no real tenants to assign into.

## Not yet done (unchanged from before, still explicitly out of scope)

1. Business/workspace data integration (wiring the fifteen milestones' UI to
   the real backend instead of browser-storage seed data) — the single
   largest remaining gap for full production readiness; see audit report §6.
   Item 1 above intentionally did not attempt this — it only removed
   cosmetic/wording "prototype" signals, since inventing real per-account
   business data was explicitly flagged as a separate, much larger task.
2. `src/features/authentication/entry.tsx`'s old simulated login/signup pages
   are still present and still unreachable from the real auth flow (the real
   `AuthGate` intercepts before any route renders); one dead link to them
   (`onSignIn` in the old `NoAccess` screen) was repointed to the app's home
   route rather than the fake login page, since a real session already
   exists by the time that screen can ever render. The files themselves were
   left in place, matching the audit's original scoped decision not to delete
   unreachable code outside the agreed scope.
3. No git commit has been made. Do not commit unless the user explicitly
   asks.

## Resume instructions

If this session ends and work resumes later:

1. Confirm the backend is running the latest build
   (`cd backend && npm run build && node dist/main.js`, or check
   `netstat -ano | grep :3001` for a stale process first).
2. Everything in this file is already verified live as of 2026-12-26; no
   outstanding live-verification work remains for the four items above.
3. Per the original brief's final instruction: **stop for the user's
   review** — do not proceed into business-data integration or the
   `entry.tsx` cleanup without being asked.

## New task (2026-12-26): Keycloak-centric authorization alignment — PAUSED on infrastructure interruption

A new, large brief asked to align the app with "Keycloak as the single source
of truth for authentication, roles and permissions." Work so far:

1. Wrote `docs/KEYCLOAK_AUTHORIZATION_ARCHITECTURE_AUDIT.md` — full audit.
   **Central finding:** Keycloak is real for authentication; authorization
   (roles/permissions/tenant isolation) has always been, by original design,
   a separate database-backed RBAC engine (372 permission-gated routes, full
   Academy/Corporate RLS) that Keycloak was never meant to own. This directly
   conflicts with the new brief's "no separate role-management module"
   requirement — and the Super Admin screen built the turn before this task
   (`src/services/auth/SuperAdminRoles.tsx`) is exactly such a module.
2. Asked the user to resolve this via `AskUserQuestion`. **Decision: keep the
   database-backed RBAC engine as-is (Keycloak stays authentication-only);
   keep the Super Admin role screen.** No Keycloak-authorization migration,
   no rewrite of `PermissionGuard`/tenant isolation.
3. Began the two concrete, non-conflicting gaps identified in the audit §14:
   - **§14.1 Candidate vs Company/Academy signup choice.** Schema change
     made: `backend/prisma/schema.prisma` — new `RegistrationType` enum
     (`candidate` | `company_academy`) and a nullable `registrationType`
     column on `User` (business/onboarding-routing only, never an
     authorization source; JIT sync still only ever auto-grants the global
     `Candidate` role regardless of this field, unchanged from before).
     **Migration NOT yet generated or applied** — blocked, see below.
   - **§14.2 Self-service Academy/Corporate application.** Investigated and
     designed, not yet coded: `AcademiesAdminService.register()` and
     `CorporateWorkspaceService.register()` already create a pending
     application/account row and (on later admin approval) already
     bootstrap the named `applicantUserId`/`primaryAdminUserId` as
     Academy Owner / Corporate Owner (`bootstrapOwner`, Milestone 05 fix —
     see `academies-admin.service.ts`'s top-of-file comment). Plan: add a
     new unprivileged method to each service (`applySelfService`) that calls
     the existing `register()` logic but **forces** the applicant/admin id
     to the caller's own id (never client-supplied), reached through a new,
     authenticated-only (no special permission) controller. This reuses the
     entire existing, tested approval lifecycle — no new workflow invented.
   - Frontend signup-choice screen and the organization-application form:
     designed, not yet built.

### BLOCKED — Infrastructure Interruption (per protocol)

At 2026-12-26, mid-session, found **multiple required dependencies
unreachable simultaneously**, confirmed by direct checks (not assumed):

- `localhost:5432` (configured Postgres): `npx prisma migrate dev` →
  `P1001: Can't reach database server at localhost:5432`.
- `192.168.1.143:8080` (Keycloak) and `192.168.1.143:8025` (Mailpit): both
  time out (`curl --max-time 5` → exit 28; `ping` → 100% loss) — this host
  appears to be down or unreachable from this machine entirely, not just one
  service on it.
- The backend process itself is not listening on its port (`netstat` shows
  no listener on 3000/3001; `curl localhost:3000/health` → connection
  refused). `tasklist` shows 5 live `node.exe` processes, presumably the
  frontend Vite dev server (which **is** still reachable at
  `http://localhost:5173`, 200 OK) and leftovers — not the backend, which
  cannot run without its database regardless.
- Docker Desktop itself is not running (`docker ps` →
  "failed to connect to the docker API ... npipe ... cannot find the file
  specified"), which is almost certainly why Postgres/Keycloak/Redis/Mailpit
  all vanished together, since the earlier parts of this session's own work
  (see `KEYCLOAK_SETUP_AND_CONFIGURATION.md`) ran this environment's own
  infrastructure through `backend/docker-compose.yml`.

**Per the brief's Infrastructure Interruption Protocol: stopping here.** No
migration has been generated or applied; no backend code changes beyond the
Prisma schema edit above; nothing requiring a live database, Keycloak, or a
running backend has been attempted since this was discovered. Working tree
is otherwise clean of partial/broken state — the schema edit alone is inert
until a migration is generated and applied.

## EXACT RESUME INSTRUCTIONS

1. Start Docker Desktop, then bring the stack back up:
   `cd backend && docker compose up -d` (brings back Postgres/Keycloak/Redis/
   Mailpit together, per `backend/docker-compose.yml`).
2. Confirm all four are actually reachable before doing anything else:
   - `curl http://localhost:5432` refuses cleanly (expected for Postgres,
     it's not HTTP) but `psql`/`npx prisma db pull` or similar should connect.
   - `curl http://192.168.1.143:8080/realms/vendor-cert` → 200.
   - `curl http://192.168.1.143:8025` → 200.
3. Generate and apply the pending migration:
   `cd backend && set -a; source ../.env; set +a; npx prisma migrate dev --name add_user_registration_type`
4. Resume at §14.1/§14.2 above: add the `/me/registration-intent` endpoint,
   the two `applySelfService` methods + their new unprivileged controllers,
   then the frontend signup-choice screen and organization-application form.
5. Rebuild and restart the backend
   (`cd backend && npm run build && node dist/main.js` — check
   `netstat -ano | grep LISTENING | grep :3001` first for a stale process to
   `taskkill //PID <pid> //F`), then verify live in the browser exactly as
   every prior change this session was verified (real sign-up choice, real
   self-service application, real approval by the Super Admin account
   `mdatta@vendorcert.local` via the existing admin review endpoints).
6. Continue with the remaining required docs
   (`KEYCLOAK_AUTHENTICATION_AND_AUTHORIZATION.md`,
   `KEYCLOAK_CONFIGURATION_AND_SETUP.md`,
   `AUTHENTICATION_AUTHORIZATION_TEST_REPORT.md`) and the final report once
   implementation and live verification are complete.

## Update (same day, later): infra came back, more work done, then PAUSED again — narrower interruption

The user confirmed the stack was back up. Verified directly (not assumed):
Keycloak 200, Mailpit 200, `npx prisma db execute 'SELECT 1'` succeeded.
Resumed and completed:

- Migration `20261226084111_add_user_registration_type` generated, reviewed
  (additive only: one `CREATE TYPE`, one nullable `ALTER TABLE ... ADD
  COLUMN`), and applied. Prisma client regenerated (had to `taskkill` a
  stale backend process — PID 22288 — holding the `.dll` file lock first).
- Backend: `POST /me/registration-intent` (`MeController` +
  `UsersService.setRegistrationType`, `RegistrationIntentDto`) — self-only,
  no permission beyond authentication, writes only the new
  `registrationType` column, never `user_roles`.
- Backend: self-service organization application —
  `AcademiesAdminService.applySelfService` / `CorporateWorkspaceService.applySelfService`
  (both force the caller as applicant/primary-admin, delegate to the
  existing, unchanged `register()`/approval lifecycle — `bootstrapOwner`
  already makes an approved applicant the Owner, nothing new invented
  there), reached through two new unprivileged controllers:
  `POST /academies/apply` (`AcademyApplicationController`,
  `platform-administration` module) and `POST /corporate/apply`
  (`CorporateApplicationController`, `corporate` module). Both built, both
  compile clean (`npm run build`).
- Frontend: signup-choice UI (`AuthGate.tsx`'s `SignInScreen` now offers
  "Sign up as Candidate" / "Sign up as Company / Academy", via a new
  `signupIntent.ts` sessionStorage helper and `AuthProvider.tsx`'s
  `register(intent)` + one-time `POST /me/registration-intent` call in
  `loadContexts`), and a new self-service application screen
  (`OrganizationApplication.tsx`, reachable at `/apply/organization` and
  shown once automatically, skippably, right after a `company_academy`
  signup with no organization yet — wired into `AuthenticatedApp.tsx`'s
  `Gate()`). `npx tsc --noEmit` clean.
- Backend e2e suite was run in the background right after these changes;
  by the time it actually executed, Postgres had already dropped again (see
  below), so the two DB-dependent spec files failed on connection, not on
  anything this session changed — **114 passed, 8 skipped (pre-existing,
  infra-gated), 1 failed-to-connect** out of the suite. Not yet re-run
  clean against a stable connection.

### BLOCKED again — same root cause as before, narrower this time

Checked directly again: Keycloak (`192.168.1.143:8080`) and Mailpit
(`192.168.1.143:8025`) are **still up** (200/200, `ping` 0% loss) — this is
not a repeat of the full outage. But local Postgres is down again:
`prisma db execute` → `P1001`, nothing listens on `localhost:5432`, and
`tasklist` shows **no `Docker Desktop.exe` process at all** — the daemon
has stopped (or was stopped) a second time since it was last confirmed up.

Per protocol, stopped here again rather than retrying in a loop or working
around it. Nothing was lost: every file change above is saved to disk, the
backend builds clean, the frontend typechecks clean — only the e2e re-run
and any live browser verification are blocked, both of which need the
backend running, which needs Postgres.

## EXACT RESUME INSTRUCTIONS (updated)

1. Start Docker Desktop again, then `cd backend && docker compose up -d`.
2. Verify before anything else: `npx prisma db execute --stdin <<< "SELECT 1;"`
   (from `backend/`, with `set -a; source ../.env; set +a` first) must
   succeed; Keycloak/Mailpit were already confirmed up so no need to
   re-check those unless something else changed.
3. Re-run the full e2e suite (`npm run test:e2e`) to confirm the pre-existing
   123/123 baseline plus the new code hasn't regressed anything.
4. Rebuild and restart the backend (check `netstat -ano | grep LISTENING | grep :3001`
   for a stale process first, `taskkill //PID <pid> //F` if present), then
   verify live in the browser: the new two-button signup screen, a full
   `company_academy` signup ending at the new organization-application
   screen, a submitted application appearing in the Super Admin's existing
   `platform-admin/academies`/`platform-admin/corporate` pending queues
   (`mdatta@vendorcert.local` already holds Super Admin), and approving one
   to confirm `bootstrapOwner` still makes the applicant the real Owner.
5. Then continue with the remaining required docs and the final report.

## Update (same day): resumed, verified, and completed

Docker Desktop confirmed stable; re-verified Keycloak/Mailpit/Postgres
directly before proceeding (not assumed). Completed:

- Full e2e suite re-run clean: **10/10 files, 123/123 tests passed.**
- Backend rebuilt and restarted (stale process on 3001 checked for, none
  found); confirmed healthy (`GET /health` → 200).
- Live-verified in the browser end to end: new signup-choice screen → real
  Keycloak registration → real Mailpit email verification → signed in →
  `POST /me/registration-intent` recorded → one-time organization
  application screen → real `POST /academies/apply` → visible in the
  existing, unmodified Platform Admin pending-applications queue →
  approved/activated by the real Super Admin account
  (`mdatta@vendorcert.local`) through the existing, unmodified endpoints →
  applicant's role list now shows real Academy Owner, alongside their
  original Candidate role, never replacing it. Repeated the same check for
  `POST /corporate/apply` → approve → real Corporate Owner. Full detail in
  `AUTHENTICATION_AUTHORIZATION_TEST_REPORT.md`.
- Remaining required docs written:
  `KEYCLOAK_AUTHENTICATION_AND_AUTHORIZATION.md` (consolidated reference,
  states explicitly that role/permission administration stays in the
  application database per the user's decision, not Keycloak's admin
  console), `KEYCLOAK_CONFIGURATION_AND_SETUP.md` (points to the
  pre-existing `KEYCLOAK_SETUP_AND_CONFIGURATION.md` rather than forking a
  near-duplicate, plus what's new), `AUTHENTICATION_AUTHORIZATION_TEST_REPORT.md`.
- No git commit made. Do not commit unless the user explicitly asks.

**Task complete, stopping for review** — per the brief's own Phase 5 and
this project's standing instruction not to proceed into further work
without being asked. Final report delivered in chat.

## Update (same day): Docker Desktop crashed a third time, mid test-run

User confirmed Postgres was back up; verified directly (`npx prisma db
execute 'SELECT 1'` succeeded) before starting. Kicked off the full e2e
suite. It ran for ~260s, and partway through, connections started failing
again (`Can't reach database server at localhost:5432`) — 8 of 10 spec
files failed, all with the same connection error, not a real assertion
failure (`question-management.e2e-spec.ts`'s couple of 500s are the same
underlying cause — a request landing while the DB connection was already
gone). Checked immediately after: `docker ps` again failed with
`failed to connect to the docker API ... npipe ... cannot find the file
specified` — **Docker Desktop had stopped again**, this time mid-run rather
than between sessions.

This is now the third time in this task that Docker Desktop has gone down
unprompted (twice between turns, once mid-test-run just now). That pattern
— not just "it's down right now" — is worth knowing before the next retry:
restarting it and immediately re-running the full suite risks hitting the
exact same wall again if something is making Docker Desktop itself crash or
exit under load (resource limits, a WSL2 issue, Windows power/sleep
settings, a crash log in Docker Desktop's own UI). Nothing on this
project's side caused it — the suite's own DB usage here is identical to
every previous clean run this session.

Stopped here again, same as before: nothing lost, all code changes already
saved and building/typechecking clean; only the e2e re-run and live
verification are blocked. Resume instructions are unchanged from the
section above — the only addition is to check Docker Desktop's own
stability (not just whether it's up at the moment of starting work) before
assuming a long-running suite will complete without it dropping again.

## Update (2026-12-26): persona navigation removed, workspaces follow real roles

- The landing page, workspace toolbar and guided walkthroughs are deleted (`toolbar.tsx`, `journeys.ts`, `Landing`). `/` redirects to the account's own workspace.
- `src/services/auth/access.ts` maps `GET /me/contexts` to workspaces, home page and visible admin sections. Other URLs show "You don't have access".
- `src/services/auth/identity.ts` puts the real name and email into the sample records each workspace reads its current user from.
- Checked in a browser for nine role types with mocked `/me` responses, not with real Keycloak accounts.
- Still sample data: all business content, including the organization name shown in Academy (Northwind) and Corporate (Harbor Logistics) workspaces.
