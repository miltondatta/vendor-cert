# User Management Milestone 08: Gap Report

**Status on 2026-12-29: stopped before migration closure, waiting for your decisions.** Section 1 of the brief asks for this when an earlier milestone is incomplete. Milestones 02 and 03 are: Keycloak is built and proven as the source of authorization, but not switched on.

**Readiness: not ready for production.** No critical problem is known. After decisions 1 to 3 and a repeated check, a controlled UAT is realistic.

Nothing is committed. No migration was run, no table or existing record was removed, and neither `.env` nor any Keycloak setting was changed.

## Decisions for you

| # | Decision | Recommendation |
|---|---|---|
| 1 | Switch on Keycloak as the source of authorization | Yes. Set `AUTHORIZATION_SOURCE=shadow` for a few days, which only logs differences, then `keycloak`. Restart the API and the worker each time. To go back, restore the old value |
| 2 | May an Owner make someone an Owner without that person accepting? The older role endpoints allow it; the screens do not | Close it. Ownership then always needs acceptance |
| 3 | Decide one application as the real Super Admin, signed in through Keycloak | Needed: this is the only decision step not tested with a real token |
| 4 | Name a second Super Admin | Yes. There is only one, so losing that account locks everyone out of approvals |
| 5 | Add three database indexes (additive migration) | Yes: `audit_logs.created_at`, `corporate_employees.user_id`, `user_roles.role_id` |
| 6 | Upgrade NestJS and BullMQ to new major versions | Yes, as separate work before production |
| 7 | A separate database for tests | Yes. Tests and real records share one database today |

## Earlier milestones

| Milestone | Code compared with its report | Result |
|---|---|---|
| 01 Audit and plan | 22 security findings traced | 20 fixed; SEC-15 and the menu part of SEC-22 remain (see Low findings) |
| 02 Keycloak authorization | Matches | **Incomplete: not switched on** |
| 03 Security fixes | Matches | **Incomplete: same reason** |
| 04 Directory and lifecycle | Matches | Complete |
| 05 Platform users and roles | Matches | Complete |
| 06 Organization members | Matches | Complete; decision 2 open |
| 07 Applications | Matches | Complete; decision 3 open. Its roadmap also listed the audit log screen, which still showed invented entries. Now built |

## Fixed in this milestone

| Severity | Problem | Fix |
|---|---|---|
| High | The upload library `multer` 2.0.2 has known denial-of-service flaws, reachable by any signed-in person through application documents | Version 2.5.0, set in `package.json` |
| Medium | The Audit Logs screen showed invented entries | Real entries, with names, filters by event, person and date, and details |
| Low | Any signed-in person could use the diagnostic queue endpoints | Platform administrators only (`integration.manage`) |
| Low | The stored hash of an invitation token appeared in some member responses. It cannot be used to accept an invitation | Removed from every response |
| Low | The API documentation page was public in every environment | Off when `NODE_ENV` is `production` |

**Restart the API and the worker to use these fixes.** The API still runs the old upload library until then.

## Open findings

**Critical:** none known.

**High**
- Keycloak is not the deciding source (decision 1). Access is still safe today: every request checks the recorded role and an active membership. But a role removed only in Keycloak has no effect.

**Medium**
- `npm audit` for the backend lists 16 packages, 5 of them high. Most need decision 6. Not every one is reachable here; I did not try to exploit them.
- One Super Admin only (decision 4).
- An Owner can be added without accepting (decision 2).
- Tests and real records share a database (decision 7).
- Keycloak is reached over plain `http`, and email goes to a test mailbox. Both must change before production.
- Uploaded documents are not scanned for viruses.

**Low**
- SEC-15: ownership transfer, and the roles removed when a membership ends, write their audit entry just after the change instead of with it. A crash in between would lose the entry.
- The notification bell shows sample items in every workspace. Real notifications exist in the API and by email.
- `/metrics` is public; restrict it at the proxy. An incoming `x-request-id` is accepted at any length.
- SEC-22: someone in several organizations sees a menu that combines their roles. The API still decides correctly for each organization.
- The newest-entries query of the audit log scans the whole table: about 23 ms at 29,500 rows (decision 5).

**Informational**
- Settings, finance, moderation and some dashboards still use sample data. They are outside User Management.
- Some older membership and role endpoints are secured but no longer used by the web app.
- `validate:data` and `validate:workflows` fail on the sample data.
- Older test runs left orphaned rows in `question_options` and `evaluations`.

## Legacy tables

| Table | Still used? | Conclusion |
|---|---|---|
| `user_roles` | Yes. It holds each person's roles, history and state, and is checked on every request in every mode, also after decision 1 | **Keep.** It cannot be removed in this design |
| `role_permissions` | Not for access; the catalogue in code decides. Two role pages read it for display and the seed script writes it | **Keep for now.** Could be removed after those pages read the catalogue, with your approval |

## Database and Keycloak

- 38 migrations applied, none pending, no difference between schema and database.
- No duplicate person, membership or role; no organization role without an active membership; no active organization without an Owner; no unvalidated constraint. Audit entries cannot be changed or deleted by the application.
- Keycloak has 5 accounts. Two have used VCS; both are linked, and their roles and groups match exactly. The other three are Candidates who never opened VCS.
- Password sign-in through the API, unknown redirect addresses and sign-in without PKCE are refused. Brute-force protection is on.
- I could not read all realm settings: the VCS client has no right to, by design.

## Tests

Run on 2026-12-29 with the fixes above, except where noted. Nothing failed.

| Suite | Passed | Failed | Skipped |
|---|---|---|---|
| Unit | 395 | 0 | 0 |
| Integration, except the next row | 322 | 0 | 1 (needs a local container) |
| `identity-security`, run alone | 95 | 0 | 7 (apply only under Keycloak rules) |
| End-to-end, `database` rules | 149 | 0 | 0 |
| End-to-end, `keycloak` rules, stand-in for Keycloak | 149 | 0 | 0 |
| End-to-end, `shadow` rules | 149 | 0 | 0 |
| Real Keycloak deciding: one person's account from registration to deletion | 48 | 0 | 0 |
| Real Keycloak deciding: 4 organizations and platform roles | 61 | 0 | 0 |
| Lint, type checks, both builds | Clean | | |

The two real Keycloak rows ran on a private copy of the API **before** the fixes. The fixes do not touch the authorization logic, but the check should be repeated after decision 1. In it, the Super Admin's own steps were called in the backend directly.

By area, from the same runs. End-to-end tests are counted once, not three times; shared or unrelated suites are left out, so the rows do not add up to the totals.

| Area | Cases | Passed | Failed | Blocked | Also checked against the real Keycloak |
|---|---|---|---|---|---|
| Authentication | 15 | 15 | 0 | 0 | Yes. A token that really expired was not tested |
| User lifecycle | 39 | 39 | 0 | 0 | Yes |
| Platform roles | 43 | 43 | 0 | 0 | Yes |
| Platform administration over HTTP | 18 | 18 | 0 | 0 | Partly |
| Academy and Corporate membership, invitations, ownership | 63 | 63 | 0 | 0 | Yes |
| Organization approval | 120 | 119 | 0 | 1: decision 3 | Yes, except decision 3 |
| Keycloak authorization | 166 | 166 | 0 | 0 | Yes |
| Tenant isolation | 86 | 86 | 0 | 0 | Yes |
| Security (`identity-security`) | 102 | 95 | 0 | 7 skipped | Yes |
| Database integrity | Read-only queries, listed above | No violation | | | |
| Frontend integration | No automated suite exists | | | | The new audit log was opened in a browser at desktop and mobile width, with real entries served by a small read-only stand-in for the API |

Test accounts, organizations and files were removed. Afterwards the fingerprint of the existing records was identical to the one from before. Audit entries from the tests remain, because that log cannot be deleted from.

## API

539 endpoints. 494 require a named permission. 41 need only a sign-in: a person's own data, or the shared catalogue. 4 are public: `/health`, `/ready`, `/metrics` and the payment webhook, which checks a signature.

## What remains

After your decisions: apply 2 and 5, repeat the regression and the real Keycloak check, then write the ten closing documents and the final report. They describe the final state, so writing them earlier would record something that is about to change.

Closing the milestone still does not allow a production deployment or removing any table. Those need your separate approval.
