# Authentication & Authorization Test Report

Covers the Keycloak-centric authorization alignment task (2026-12-26). For
the original Keycloak-integration test account, see
`AUTHENTICATION_IMPLEMENTATION_REPORT.md` §7, which already distinguishes
real from mocked testing in detail — this report only adds what changed in
this task.

## 1. Backend automated suite — real PostgreSQL/Redis, real Keycloak issuer

```
npm run test:e2e   (backend/)
```

**Result: 10/10 test files, 123/123 tests passed.** Run against the live,
configured infrastructure (`localhost:5432` Postgres, Keycloak/Mailpit at
`192.168.1.143`) after the new migration, endpoints and controllers were
added — not against mocks substituted for unavailable infrastructure (see
the two real Infrastructure Interruption Protocol pauses logged in
`AUTHENTICATION_IMPLEMENTATION_PROGRESS.md`, both resolved before this run).
A handful of individual specs use a locally-signed test JWT
(`test/support/test-jwt.ts`) rather than a real Keycloak-issued token —
this is the same, already-disclosed pattern from the original audit
(`AUTHENTICATION_IMPLEMENTATION_REPORT.md` §7): it exercises JWKS/signature
validation logic in isolation and cannot be reached from any running
instance of the application, test-only by construction.

## 2. Live verification against the real, running stack

Performed in-browser, against the real frontend (`localhost:5173`), real
backend (`localhost:3001`), real Keycloak and real Mailpit — not simulated:

| Step | Result |
|---|---|
| New two-choice sign-up screen renders | Confirmed — "Sign up as Candidate" / "Sign up as Company / Academy" |
| Candidate signup choice → real Keycloak registration → real email verification (fetched and parsed from Mailpit's own API, real `action-token` link followed) | Confirmed, account `academy.applicant@vendorcert.local` created and verified |
| Returning sign-in after Company/Academy signup → `POST /me/registration-intent` fires once, recorded (`201`, confirmed in backend log) | Confirmed |
| One-time, skippable organization-application screen appears automatically post-signup | Confirmed |
| `POST /academies/apply` → real pending application created, applicant forced server-side to the caller (never client-supplied) | Confirmed via direct backend call: `applicantUserId` = caller's own id |
| Application visible in the **existing, unmodified** `GET /platform-admin/academies/pending` queue | Confirmed |
| Super Admin (`mdatta@vendorcert.local`) approves + activates via the **existing, unmodified** `POST .../approve` / `POST .../activate` | Confirmed, both `201` |
| Applicant's role list now includes real **Academy Owner** (bootstrapped automatically by the pre-existing, unchanged `bootstrapOwner` logic) alongside their original Candidate role | Confirmed via `GET /platform-admin/users/:id/roles` |
| `POST /corporate/apply` → real pending account, `primaryAdminUserId` forced to caller | Confirmed |
| Super Admin approves via the **existing, unmodified** `POST /platform-admin/corporate/:id/approve` | Confirmed, `201` |
| Applicant's role list now includes real **Corporate Owner** | Confirmed |
| Backend log reviewed for the whole sequence | No errors; every request logged with its expected status code |

## 3. What this does and does not establish

**Established:** the two new signup-choice/self-service-application
features work end to end against real infrastructure, and reuse — rather
than duplicate or weaken — the existing, already-tested approval and
tenant-isolation logic. No new authorization bypass was introduced: both
new unprivileged endpoints create only a *pending* record, never a role,
and both force the caller's own id server-side regardless of what the
request body contains.

**Not re-tested in this pass** (already covered, unchanged, and still
passing in the 123/123 result above): cross-tenant rejection, revoked-role
behavior, unauthenticated (401) / unauthorized (403) responses, password
recovery, session expiry. See `AUTHENTICATION_IMPLEMENTATION_REPORT.md` §5
and §7 for that original account.

## 4. Security checks specific to this task

- A plain Candidate cannot name a different applicant/primary-admin: both
  `SelfRegisterAcademyDto`/`SelfRegisterCorporateDto` have no such field at
  all, and the service methods (`applySelfService`) set it from
  `@CurrentUser()`, never from the request body — confirmed by reading the
  code, not just by behavior.
- Choosing "Company / Academy" at signup grants no role: confirmed live —
  the account remained Candidate-only immediately after signup and after
  recording the intent; it only gained Academy Owner after a real Platform
  Admin's real approval action.
- `registrationType` cannot reach `user_roles`: `UsersService.setRegistrationType`
  only ever calls `this.admin.user.update(...)`, never touches a role table.
