# User Management Milestone 04: Completion Report

**Status on 2026-12-28: complete.** Every requirement is built, the automated tests pass, and the account controls were checked against the real Keycloak with temporary accounts. Nothing is committed. Milestone 05 has not been started.

## Acceptance

| Requirement | Status |
|---|---|
| Directory, search, filters, real data | Met; checked in a browser |
| Profile editing | Met; a name change reached Keycloak |
| Suspend, reactivate, deactivate, delete, restore | Met: VCS access ends at once, the Keycloak account is disabled and its sessions end; undoing it restores sign-in |
| Soft delete keeps history | Met |
| Change own password through Keycloak | Met: current password asked first, weak password refused, old password stops working |
| Password recovery | Met, including the email. An unknown address gets no email and no hint |
| Administrator reset link | Met: Keycloak emails the link, which works once and is never shown to the administrator |
| Keycloak session list and revocation | Met: Keycloak lists no sessions afterwards and refuses to renew them |
| Audit | Met |
| Existing features still work | See tests |

Details: [directory](USER_DIRECTORY_IMPLEMENTATION.md), [lifecycle](USER_ACCOUNT_LIFECYCLE.md), [passwords](USER_PASSWORD_SECURITY.md), [sessions](USER_SESSION_MANAGEMENT.md).

## Tests

| Suite | Result |
|---|---|
| Unit | 316 passed |
| `account-lifecycle` (new) | 19 passed |
| Other integration files except the next row | Passed; `ai-evaluation-suggestion` timed out once and passed with a longer limit |
| `identity-security`, run on its own after the test fix | 95 passed; 7 skipped because they apply only to the Keycloak rules and are skipped under the database rules |
| End-to-end, `database` | 130 of 130 passed. One test timed out twice and passed with a longer limit |
| End-to-end, `keycloak` (stand-in) | 130 passed. `academies` failed once during the incident below and passed when rerun |
| End-to-end, `shadow` | 130 passed. `app` and `question-management` failed when PostgreSQL and Redis briefly became unreachable, and passed when rerun |
| Lint, type check, both builds | Clean |

These totals combine full runs with reruns of single files; no mode passed in one uninterrupted run. PostgreSQL is reached through an SSH tunnel, and each query took about 30 to 75 ms. Some tests needed longer time limits for that reason (`--testTimeout=120000 --hookTimeout=240000`). No assertion was relaxed.

### Check against the real Keycloak

60 checks passed, using the real backend, database, Keycloak sign-in pages and test mailbox. They were made over HTTP, not by clicking through the VCS screens. Deletion and restoring were called in the backend directly, with a database-only Super Admin that could not sign in. The temporary accounts and their emails were removed; their audit entries remain, because the audit log cannot be deleted from.

Because `.env` now holds the provisioning client, `test/setup.ts` blanks it so that automated tests cannot change the real Keycloak. The unit tests, three integration files and two end-to-end files were rerun after that change and passed.

### Incident: a test deleted a real account

At 16:56 UTC on 2026-12-28 the test "the database itself refuses to lose the last Super Admin" soft-deleted the real Super Admin account. It tries to remove every Super Admin and expected the database to refuse. Another test file was running at the same time and had its own Super Admin, so the database rightly allowed it. The rule itself worked as designed.

- The account was restored directly in the database within minutes, with its roles and membership intact. It was the only non-test account affected. The audit log has a `user.restore` entry.
- The test now runs those statements in a transaction that never commits.
- **These tests share a database with real accounts.** A separate test database would remove this risk.

## API changes

| Change | Endpoint |
|---|---|
| New | `GET`, `PATCH /me/profile`; `GET /me/security`; `POST /me/security/password-changed`; `POST /me/sessions/revoke` |
| New | under `/platform-admin/users/:id`: `GET /security`, `POST /password-reset`, `DELETE /`, `POST /restore` |
| More filters and sorting | `GET /platform-admin/users`. `academyId` and `corporateId` now follow memberships |
| **Response changed** | `/activity` is paged; `/revoke-sessions` returns `identityProvider` instead of `revoked: true`; the user and status-change responses have more fields; the dashboard counts leave out deleted accounts and add `deleted` |
| **Stricter** | `PATCH /platform-admin/users/:id` refuses empty names, characters Keycloak forbids, and links that are not http or https |

## Database

One additive migration, `20261229090000_user_directory_and_lifecycle`, **already applied to the live database**: five nullable columns on `users` and three indexes. The migration and its `rollback.sql` were first rehearsed in a cancelled transaction. Rolling back loses the recorded status reasons, actors and activity times.

## Keycloak

Changed on 2026-12-28, after approval and a snapshot:

1. New client `vendor-cert-provisioning`: service account only, holding `manage-users`. Its credentials are in `.env`.
2. Access tokens last 5 minutes instead of 15, for the whole realm.

A comparison with the snapshot shows no other difference. The backend uses the client to assign roles, enable and disable accounts, update first and last names, read and end sessions, read the password date, and send reset emails. A running backend must be restarted to pick it up.

To undo: set the access token lifespan back to 15 minutes, delete the client, and remove both `KEYCLOAK_PROVISIONING_CLIENT_*` lines from `.env`.

## Screens

- **New or rebuilt:** user directory, profile page with six tabs, account action dialogs, Account & security dialog.
- **Also changed:** the sign-in screen has "Forgot your password?", and an account VCS does not admit gets its own screen. Account & security in the Candidate, Academy and Corporate settings uses the same component.
- **Shared dialog:** the admin confirmation dialog now waits for the server and shows a refusal. Before, it closed after a fixed delay.

## Files

- **Backend, new:** in `modules/identity/`: `account-lifecycle.service.ts`, `account-security.service.ts`, `account.controller.ts`, `dto/update-profile.dto.ts`; in `modules/platform-administration/`: `dto/required-reason.dto.ts`.
- **Backend, changed:** `users.service.ts`, `keycloak-provisioning.service.ts`, `identity-sync.*`, `identity*.module.ts`, `audit.service.ts`, `auth.guard.ts`, `auth.module.ts`, `request-with-user.ts`, `users-admin.*`, `list-users-query.dto.ts`, `dashboard.service.ts`, `schema.prisma`. `dto/update-user.dto.ts` was replaced and removed.
- **Frontend, new:** `features/admin/core/userDetail.tsx`, `userActions.tsx`; `app/unified/SessionList.tsx`; `services/auth/useApi.ts`, `accountStatus.ts`.
- **Frontend, changed:** `features/admin/core/users.tsx`, `kit.tsx`, `dashboard.tsx`; `AdminWorkspace.tsx`; `App.tsx`; `AuthenticatedApp.tsx`; `AccountSecurity.tsx`; `AuthProvider.tsx`; `AuthGate.tsx`; `oidc.ts`; `apiClient.ts`.
- **Tests, new:** `account-lifecycle.spec.ts`, `update-profile-dto.spec.ts`, and additions to the provisioning and platform-admin tests.

## Known limitations

- Where the backend has no Keycloak client configured, a suspended or deleted person is shut out of VCS but can still sign in to Keycloak itself, and the change is **not** queued.
- A password changed outside VCS is not in the VCS audit log.
- Phone numbers exist only for candidates and are read-only.
- The only Owner of an organization can still be suspended.
- A person who was suspended while still Invited becomes Active when reactivated.
- An email change in VCS follows only at the person's next sign-in.

## Outstanding

1. Click through the password and session screens in a browser with a real sign-in.
2. Then `shadow`, `compare` and the switch to Keycloak as the source, as described in the Milestone 03 report.
3. A second Super Admin, and removing the Keycloak administrator login from `.env` once the switch in step 2 is done; the command-line tools for that step still need it.
4. 93 orphaned test rows: 53 from before this milestone and 40 left by its test runs (33 `evaluations`, 36 `question_options`, 14 `usage_events`, 8 `usage_counters`, 2 `webhook_events`). They are kept until their removal is approved.
5. A screen for accepting invitations (Milestone 05).
