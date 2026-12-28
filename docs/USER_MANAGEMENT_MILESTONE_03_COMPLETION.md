# User Management Milestone 03: Completion Report

**Status on 2026-12-28: the security fixes are complete and tested. The live switch to Keycloak as the source is not done; it needs two approvals.** Nothing is committed. Milestone 04 has not been started.

**Update, 2026-12-28 (Milestone 04):** both Keycloak changes below were approved and applied, and the provisioning code was checked against the real server. The switch to Keycloak as the source is still not done. See the [Milestone 04 report](USER_MANAGEMENT_MILESTONE_04_COMPLETION.md).

## Acceptance

| Requirement | Status |
|---|---|
| Corporate HR cannot create or remove an Owner | Met |
| Ownership transfer is protected | Met |
| Platform Admin cannot act on a Super Admin | Met |
| Inactive Academy and Corporate members lose access at once | Met |
| The last Super Admin cannot be removed, also under concurrency | Met |
| Explicit hierarchy, no self-escalation, no cross-tenant grants | Met |
| Tokens, sessions and invitations | Met in the backend; accepting an invitation has no screen |
| Keycloak is authoritative for assignments | **Built and tested, not switched on** |
| Existing features still work | Automated suites pass. **Real sign-in, sign-up and the frontend changes were not tried in a browser** |

Findings one by one: [security remediation](USER_MANAGEMENT_SECURITY_REMEDIATION.md).

## Tests

| Suite | Result |
|---|---|
| Unit | 296 passed |
| `identity-security` (new; database and Keycloak rules) | 95 passed, 7 Keycloak-only cases skipped in database mode |
| All other integration files | 206 passed, 1 skipped (needs a disposable container) |
| End-to-end, `database` | 126 passed. One new test first failed on a wrong expectation in the test; corrected and rerun |
| End-to-end, `shadow` | 126 passed |
| End-to-end, `keycloak` | 126 passed. One test first failed because the stand-in omitted the default Candidate role; corrected and rerun |
| Lint, type check and build, backend | Clean |
| Type check and build, frontend | Clean |

- In `keycloak` mode the tests use a stand-in for Keycloak. **The provisioning code has never called the real server**, because its client does not exist yet.
- With the lock deliberately removed, all six concurrency tests fail, as they should.
- PostgreSQL stopped during testing, together with Docker Desktop. The cause was not found. All results above are from after it returned, except lint and builds, which do not use it.
- Existing tests were changed where the rules changed on purpose: memberships are now required, added users must accept, and `azp`-only tokens are refused.

## Database

One additive migration, `20261228160000_user_management_security`, **already applied to the live database**: three nullable columns and the last-Super-Admin trigger. No table or existing record was removed.

The tests left rows whose parent records are gone: 21 in `evaluations`, 20 in `question_options`, 7 in `usage_events`, 4 in `usage_counters` and 1 in `webhook_events`. All five tables were empty before testing began. `audit_logs` also grew; it is append-only. No test users or organizations remain.

## Keycloak

Nothing changed in this milestone. Two changes are prepared and **await approval**:

1. A client `vendor-cert-provisioning` for the backend: service account only, no browser or password sign-in, with the single right `manage-users`. Keycloak offers nothing narrower for these tasks, and this right also allows editing and deleting users and resetting passwords. The backend code contains only role, group, enable/disable and logout calls.
2. Access tokens last 5 minutes instead of 15, for the whole realm (decision D1).

`npm run keycloak:authorization -- provisioning-plan` shows them. `provisioning-apply` takes a snapshot, applies them and writes the client's credentials to `.env` without printing them.

## Deployment

1. Apply the migration before starting the new backend. Restart the API **and** the worker, which runs the new `identity-sync` queue.
2. After approval, run `provisioning-apply`.
3. Set `AUTHORIZATION_SOURCE=shadow`, use the application normally, and check the log for differences.
4. Run `compare`. It must report no missing or extra assignment. Role changes made before provisioning is on are not sent to Keycloak, so run `backfill` if any are missing.
5. Set `AUTHORIZATION_SOURCE=keycloak` and restart. To go back, set `database`.

Rolling back the code needs no database change; the new columns are ignored and the trigger keeps protecting.

## Outstanding risks

- **One Super Admin**, who is also the only Corporate Owner.
- **No screen to accept an invitation.** An existing user added to an organization has no access until one exists or the API is called.
- Suspending the account of an organization's only Owner is allowed at platform level. That organization then has no working Owner until the account is reactivated.
- Organization role changes write their audit record just after commit, so a crash between the two loses the record.
- The Keycloak admin login is still in `.env`. Remove it after `provisioning-apply`.

## Files (`backend/` unless noted)

**New**
- `prisma/migrations/20261228160000_user_management_security/`
- `src/common/security/`: `role-policy.ts`, `keycloak-target.ts`
- `src/modules/identity/`: `active-members.ts`, `assignment-authority.service.ts`, `keycloak-provisioning.service.ts`, `identity-sync.constants.ts`, `identity-sync.service.ts`, `identity-sync.processor.ts`, `invitation.constants.ts`, `invitations.service.ts`, `ownership.controller.ts`, `dto/transfer-ownership.dto.ts`
- `scripts/keycloak-authorization/provisioning-client.ts`
- `test/`: `e2e-keycloak.setup.ts`, `support/identity.ts`, `unit/role-policy.spec.ts`, `unit/keycloak-provisioning.spec.ts`, `integration/identity-security.spec.ts`, `integration/worker-module.spec.ts`

**Modified**
- `src/auth/`: `keycloak-authorization.service.ts`, `permission-resolution.service.ts`, `permission.guard.ts`, `permissions.service.ts`, `tenant.guard.ts`, `token-verifier.service.ts`
- `src/common/config/`: `configuration.ts`, `env.validation.ts`
- `src/modules/identity/`: `identity-core.module.ts`, `identity.module.ts`, `me.controller.ts`, `role-assignment.service.ts`, `users.service.ts`
- `src/modules/platform-administration/`: `academies-admin.service.ts`, `bulk-import.processor.ts`, `bulk-import.service.ts`, `users-admin.controller.ts`, `users-admin.service.ts`
- `src/modules/`: `academies/membership.service.ts`, `audit/audit.service.ts`, `corporate/corporate-employees.service.ts`, `corporate/corporate-workspace.service.ts`
- `src/queue/queue-worker.module.ts`, `src/worker.ts`, `prisma/schema.prisma`, `.env.example`, `package.json`, `vitest.e2e.config.ts`
- `scripts/keycloak-authorization.ts`, `scripts/keycloak-authorization/admin-client.ts`
- Tests: four unit, eight integration and five end-to-end files
- Frontend (`src/`): `services/auth/apiClient.ts`, `services/auth/oidc.ts`, `services/auth/AuthProvider.tsx`, `features/admin/core/users.tsx`
