# Keycloak Authorization: Test Report

Run on 2026-12-28 against the shared development PostgreSQL and Redis.

## Results

| Suite | Environment | Result |
|---|---|---|
| Unit, 15 files | No services | 258 passed (131 existing, 127 new) |
| End-to-end, 10 files, default setting | Live database and Redis, test signing key | 122 passed, **1 failed** (below) |
| End-to-end, 10 files, `AUTHORIZATION_SOURCE=shadow` | Same | 123 passed |
| Integration, 10 identity and tenant files | Live database | 59 passed |
| New `keycloak-authorization.spec.ts` | Live database | 11 passed |
| Type check, lint, build | – | Clean |

## The failed test

`candidate-management`: "records navigation state" returned 500 once. The database transaction was reported as no longer existing, in a request that took 14.6 seconds. Two test suites were running against the database at the same time.

The suite then passed twice on its own, and again with shadow comparison on. The failing code was not changed in this milestone. The likely cause is a stall that outlasted the transaction timeout, but this was **not proven**, and the original code was not run for comparison.

## Coverage of the brief

| Area | Covered by |
|---|---|
| Valid, expired, tampered, wrong issuer, wrong audience, no subject | `keycloak-role-resolver.spec.ts`, `token-verifier.spec.ts` |
| Missing and malformed role and group claims | `keycloak-role-resolver.spec.ts` |
| All 6 realm, 8 Academy and 9 Corporate roles | `keycloak-role-resolver.spec.ts`, `permission-resolution.spec.ts` |
| Several organizations and several roles | Same |
| Authorized, unauthorized, cross-tenant, missing context, unknown role and permission | `permission-resolution.spec.ts` |
| Real guards over HTTP, with a stand-in for the database | `authorization-guards.spec.ts` |
| Membership and organization state on real tables with row-level security | `keycloak-authorization.spec.ts` |
| Setup plan, conflicts, comparison, admin client | `keycloak-authorization-tooling.spec.ts` |

## Shadow comparison during the end-to-end run

61 differences were logged: 36 `missing_group_membership` and 25 `missing_realm_role`. That is expected, since the test tokens carry no Keycloak roles. There were no `would_expand_access` entries and no failed comparisons.

## Setup tool rehearsal

All steps ran against a small in-memory imitation of the Keycloak admin API, with real organization data read from PostgreSQL. It planned 20 additions, applied them, backfilled 2 assignments, and then reported nothing left to do. **This shows the tool's logic works. It does not show that the live Keycloak accepts it.**

## Effect on the development database

Contents of all 104 tables were fingerprinted before and after.

- 101 tables are identical, including `users` and `user_roles`.
- `audit_logs` grew by 467 rows from test activity. The table is append-only.
- The existing suites left 12 orphaned rows in `evaluations` and 8 in `question_options`. Both tables were empty before. Their parent records are gone, so nothing refers to them.

## Not run or blocked

| Check | Reason |
|---|---|
| Live realm inspection, snapshot and configuration | Done later on 2026-12-28, after approval |
| Roles and groups in a real user's token | Done: five accounts, all as expected |
| Live comparison and backfill | Done: no assignment is missing. 3 Keycloak accounts have never used VCS |
| Complete login and registration by a real user | Not done. Both Keycloak pages load (200) and show their forms |
| The other 23 integration files | Run in Milestone 03; all passed |
