# User Management: Security Gap Analysis

**Milestone:** 01. **Date:** 2026-12-28. **Commit:** `159ddb7`. Evidence labels are defined in [the current-state audit](./USER_MANAGEMENT_CURRENT_STATE_AUDIT.md#0-how-to-read-this-document). `BE/` is `backend/src/`.

## 1. Result

- **All five previously reported issues are confirmed.** None is merely theoretical.
- Nine further scenarios were reproduced and several more were found by reading source.
- **No direct cross-tenant read or write through the guards was found.**
- Exposure today is limited by scale: 2 users, 1 organization, 1 Super Admin. These must be fixed before real organizations are onboarded.

### 1.1 Method

The real `RoleAssignmentService`, `UsersService`, `MembershipService`, `CorporateEmployeesService`, `CorporateWorkspaceService` and `TenantGuard` were executed against in-memory stubs. Nothing touched the database, the network or Keycloak. This proves the *business logic* permits the action. HTTP permission checks were verified separately from the decorators and role catalogue. RLS was not exercised by the stubs, but it constrains tenant and not role, so it does not block any case below.

| Scenario | Outcome |
|---|---|
| S1a HR assigns Corporate Owner through the roles endpoint | **Allowed** |
| S1b HR adds a user with `roleId` = Owner | **Allowed** |
| S1c HR terminates the only Owner | **Allowed**, owner left with no role |
| S2 Platform Admin suspends Super Admin | **Allowed** |
| S3 Deactivated Academy member passes `TenantGuard` | **Allowed**, membership `inactive` |
| S4 Suspended Corporate employee passes `TenantGuard` | **Allowed**, employee `suspended` |
| S5 Last Super Admin revokes itself | **Allowed**, 0 remain |
| S6 Soft-deleted user authenticates | **Allowed** |
| S7 Unverified email claims a pending invitation | **Allowed**, inherits its roles |
| S8 Academy Manager grants Academy Administrator | **Allowed** |
| S9 Role granted to someone who is not a member | **Allowed**, passes the guard |
| S10 Last Academy Owner revokes itself | **Allowed**, 0 remain |
| S11 Administrator removes an Owner | **Partial failure**: error returned, membership already `removed`, role kept |
| S12 Platform Admin approves a corporate naming itself primary administrator | **Allowed**, becomes Owner |
| S13 Invitation to an existing user | **Live before acceptance**, and never becomes `accepted` |
| Controls: non-member, Administrator granting Owner, self-assignment, Platform Admin granting a platform role, suspended user | All **blocked** as intended |

## 2. Findings summary

| ID | Severity | Finding | Fixed in |
|---|---|---|---|
| SEC-01 | **Critical** | Corporate HR can grant Corporate Owner, by three routes | M3 |
| SEC-02 | **Critical** | Platform Admin can suspend or deactivate a Super Admin | M3 |
| SEC-03 | **High** | Deactivated Academy members keep access | M3 |
| SEC-04 | **High** | Suspended Corporate employees keep access | M3 |
| SEC-05 | **Critical** | The last active Super Admin can be removed | M3 |
| SEC-06 | **Critical** | Corporate HR can remove a Corporate Owner | M3 |
| SEC-07 | **High** | Roles more powerful than the grantor's can be granted by proxy | M3 |
| SEC-08 | **High** | Platform Admin can approve applications, including its own corporate | M3 |
| SEC-09 | **High** | Session revocation is ineffective and probably fails outright | M3 |
| SEC-10 | **High** | Invitations: no token, expiry, revocation or acceptance; roles live at once | M3 (block access), M5 (full service) |
| SEC-11 | **High** | Invitation linking ignores email verification | M3 |
| SEC-12 | **High** (latent) | Soft-deleted users can authenticate | M3 |
| SEC-13 | **High** | Organizations can lose their last Owner; removing an Owner half-completes | M3 |
| SEC-14 | **Medium** | Roles can be assigned to non-members | M3 |
| SEC-15 | **Medium** | Privileged changes and their audit record are not atomic | M3 |
| SEC-16 | **Medium** | Suspension is not mirrored to Keycloak | M4 |
| SEC-17 | **Medium** | Department and manager references are not checked for the same organization | M6 |
| SEC-18 | **Medium** | Identity re-creation and email change are not handled | M4 |
| SEC-19 | **Medium** (future) | Stale role claims after migration | M2 design, M3 enforce |
| SEC-20 | **Low** | Audience check accepts `azp` as a fallback | M2 |
| SEC-21 | **Low** | Permission mapping can be changed by a direct database edit | M2 |
| SEC-22 | **Low** | Denied sign-in shown as an outage; navigation merges roles across organizations | M4 |

## 3. Previously reported issues

### SEC-01 Corporate HR can grant Corporate Owner. Critical, confirmed

- **Source:** `BE/modules/identity/role-assignment.service.ts:153` applies the owner rule only when `scope === academy`. `BE/modules/identity/corporate-roles.controller.ts:33` requires only `corp.emp.manage`, which HR holds (`BE/common/security/roles.catalogue.ts:254`).
- **Three paths:** the roles endpoint; `POST /corporate/:id/employees` or `/invite` with `roleId` (`corporate-employees.service.ts:114`, `:159`); and employee CSV import (`employee-import.processor.ts:63`, `:72`).
- **Root cause:** the Academy control was never mirrored for Corporate, and `corp.admins` is defined but not enforced on any route.
- **Impact:** HR has 3 permissions and Owner has 16. HR can create an Owner it controls. Self-assignment is blocked, but a second account is enough.
- **Fix:** one hierarchy policy evaluated inside the assignment service, so all three paths inherit it.

### SEC-02 Platform Admin can suspend a Super Admin. Critical, confirmed

- **Source:** `BE/modules/identity/users.service.ts:219-257`. `setStatus` validates only the status transition. All six `user.update` routes (`users-admin.controller.ts:36-129`) are open to Platform Admin.
- **Related:** the same gap allows deactivation, profile edits and session revocation of Super Admins and peers, and lets anyone act on themselves. The interface disables self-actions, the server does not.
- **Fix:** actor-versus-target check for every lifecycle action; no self-suspension.

### SEC-03 Deactivated Academy members keep access. High, confirmed

- **Source:** `BE/modules/academies/membership.service.ts:200-239` changes only `academy_members.status`. `BE/auth/tenant.guard.ts:58` counts only `user_roles`.
- **Root cause:** membership and role are separate records and the guard reads only one.
- **Fix:** the guard requires an active membership *and* an assignment. This check must remain after roles move to Keycloak.

### SEC-04 Suspended Corporate employees keep access. High, confirmed

- **Source:** `BE/modules/corporate/corporate-employees.service.ts:258-317`. Roles are revoked only for `terminate` (:291), not `suspend`.
- **Fix:** as SEC-03, against `corporate_employees.status = active`.

### SEC-05 The last Super Admin can be removed. Critical, confirmed

- **Source:** `BE/modules/identity/role-assignment.service.ts:79-111` has no count check and permits self-revocation. SEC-02 is a second path; soft deletion would become a third.
- **Live risk:** exactly **one** active Super Admin exists. One click removes all platform administration, recoverable only by database script.
- **Fix:** a serialized "at least one other active Super Admin" check on revoke, suspend, deactivate and delete.
- **Operational recommendation:** appoint a second Super Admin before Milestone 03.

## 4. Additional findings

### SEC-06 HR can remove a Corporate Owner. Critical

`setStatus('terminate')` has no target check, and `revokeTenantRole` protects owners only when `tenant.academyId` is set (`role-assignment.service.ts:217-222`). Combined with SEC-01 this is a complete organization takeover: create a new Owner, then terminate the real one.

### SEC-07 Escalation by proxy. High

`assignTenantRole` never compares the grantor's authority with the role granted, except for Academy Owner.

- Academy Manager (19 permissions) can create an Academy Administrator (30).
- Academy Administrator, deliberately denied `fin.manage`, can create a Finance Manager who has it.
- Corporate Admin can create a Finance user with `corp.fin.manage`, which Admin lacks.

**Fix:** an explicit grant matrix, with an automated test that no non-owner may grant a role containing a permission they lack.

### SEC-08 Approval authority. High

- `academy.approve` and `corporate.approve` are held by Platform Admin (`roles.catalogue.ts:126`, `:132`), contradicting approved decision 5.
- Corporate approval has no conflict-of-interest check. A Platform Admin can register a corporate with `primaryAdminUserId` set to itself (`register-corporate.dto.ts:82`), approve it, and become Owner (S12).
- **Fix:** enforce Super Admin in the service as well as the catalogue, and share one conflict check.

### SEC-09 Session revocation. High

Three independent defects:

1. `users-admin.service.ts:191-209` updates local `user_sessions` rows, but no code ever creates one (0 rows live).
2. It does not call Keycloak and no guard reads `revoked_at`.
3. `app_admin` lacks `UPDATE` on `user_sessions`, so the statement should fail. The original grants (`20261225024528…/migration.sql:457-462`) omitted it.

The interface nevertheless says revoking "signs the account out everywhere on VCS" (`src/features/admin/core/users.tsx:307`). **Fix:** end Keycloak sessions *and* set `users.access_revoked_at`, checked on every request.

### SEC-10 Invitation abuse. High

- The role is active as soon as the invitation is sent (S13).
- There is no token, so replay is not applicable today. However, there is also no expiry and no way to revoke. `expired` and `revoked` are never written.
- Any later registration with that address inherits everything pending, however old.
- An existing user gains organization access without agreeing or being told.

**Fix:** a single-use, hashed, expiring token bound to one email; no access before acceptance and provisioning both complete.

### SEC-11 Linking by unverified email. High

`users.service.ts:41-57` links on email equality and never checks `identity.emailVerified`. The provisioning script enables `verifyEmail` (:138), which should prevent such a token being issued. Safety therefore depends on one realm setting that could not be confirmed live. **Fix:** require a verified email in code. Once acceptance is bound to the signed-in subject (M5), email-based linking can be removed entirely.

### SEC-12 Soft-deletion bypass. High, latent

`finishSync` checks `status` only (`users.service.ts:129`). `deletedAt` is not consulted, and `user_roles.deleted_at` is ignored by both guards. No current code sets these columns, so it is not exploitable yet. It becomes so the moment deletion is implemented.

### SEC-13 Orphaned organizations and half-completed removal. High

- An Academy Owner may revoke its own Owner role with no last-owner check (`role-assignment.service.ts:221` exempts self).
- `MembershipService.remove` commits the membership change *before* revoking roles in separate transactions (:256-276). When an Administrator removes an Owner, the revoke is refused but the membership is already `removed` (S11).
- An Administrator may also *deactivate* an Owner without any check.

**Sequencing hazard:** today the Owner survives because the guard ignores membership. **Fixing SEC-03 alone would let an Administrator lock out the Owner.** SEC-03 and SEC-13 must ship together.

### SEC-14 Roles without membership. Medium

`assignTenantRole` never checks that the target is a member (S9). Such a person has access but appears in no member list, and cannot be removed through the member workflow.

### SEC-15 Audit atomicity. Medium

`AuditService.record` runs after the change commits and swallows its own failures (`BE/modules/audit/audit.service.ts:38-57`). A privileged change can succeed with no record. **Fix:** write the audit row in the same transaction for privileged actions. Keep best-effort for access denials.

### SEC-16 Suspension stops at VCS. Medium

VCS blocks suspended users on every request, which is effective. The Keycloak account stays enabled, so the person can still sign in and hold sessions. **Fix:** set `enabled=false` and end sessions.

### SEC-17 Cross-organization references. Medium

`departmentId` on add/invite and `reportsToEmployeeId` on add/update are stored without checking the organization (`corporate-employees.service.ts:104-107`, `:204`). Foreign keys do not apply RLS, so an id from another organization can be stored. `transferDepartment` does this check correctly (:231-237).

### SEC-18 Duplicate and re-created identities. Medium

- Email and Keycloak subject are both unique; no duplicates exist live.
- If a Keycloak account is deleted and re-created with the same email, the new subject does not match and the email is taken. The insert fails, the recovery lookup by subject finds nothing, and the user is locked out with a server error (:86-99). This is safe but needs a support path. **Never auto-relink.**
- Email changes in Keycloak do not propagate.

### SEC-19 Stale claims. Medium, introduced by the migration

Roles in a token stay valid until expiry, 15 minutes by the script. Today revocation applies on the next request. **Fix:** membership and account status checked per request in VCS; `access_revoked_at` set on every reduction in access; access tokens shortened to 5 minutes.

### SEC-20 to SEC-22 Low

- **SEC-20:** `token-verifier.service.ts:60` accepts `azp` when `aud` does not match. If a service account were enabled on `vendor-cert-api`, its tokens would pass this check, although they would then fail for lack of an email. Use a separate client for provisioning and require `aud`.
- **SEC-21:** effective permissions come from `role_permissions`. Reading the code catalogue directly closes this.
- **SEC-22:** usability and display only; see current-state audit 8.2.

## 5. Requested investigation areas

| Area | Conclusion |
|---|---|
| Self-privilege escalation | Direct self-assignment is blocked for tenant roles. By proxy: SEC-01, SEC-07, SEC-08 |
| Cross-tenant access | None found through the guards. Organization ids are validated per request and RLS is forced on membership, role and audit tables. Residual: SEC-17, and `users`, `academies`, `corporate_accounts` have no RLS |
| Role hierarchy bypass | SEC-01, 02, 06, 07 |
| Unauthorized ownership transfer | No transfer feature exists. Effective takeover through SEC-01 plus SEC-06 |
| Stale tokens and group claims | Not applicable today; SEC-19 after migration |
| Inactive membership enforcement | SEC-03, SEC-04 |
| Invitation replay and abuse | SEC-10, SEC-11 |
| Duplicate identities | SEC-18 |
| Soft-deletion bypass | SEC-12 |
| Session revocation | SEC-09 |

## 6. Controls to preserve

- RS256 signature, issuer and expiry verification; mandatory PKCE; tokens in session storage only.
- 404 rather than 403 for non-members, which hides organization existence.
- Forced RLS and transaction-local tenant context.
- Append-only audit grants for application connections.
- Self-assignment block, Academy Owner grant rule and Academy self-review block.
- Strict DTO whitelisting and rate limits on sensitive writes.
- No password handling anywhere in VCS.

## 7. Required regression tests

Each finding needs a negative test at HTTP level against an isolated database, not the shared development one.

| Test group | Covers |
|---|---|
| Grant matrix, every actor role × every target role × every entry path (roles endpoint, add, invite, both imports) | SEC-01, 07 |
| Lifecycle matrix, actor × target, including self | SEC-02, 06 |
| Access immediately after deactivate, suspend, remove, delete | SEC-03, 04, 12 |
| Two concurrent revocations of the final two Super Admins or Owners: exactly one succeeds | SEC-05, 13 |
| Approve or reject as Platform Admin, applicant and nominated owner | SEC-08 |
| A token issued before revocation is refused | SEC-09, 19 |
| Invitation: expired, revoked, reused, wrong account, unverified email | SEC-10, 11 |
| Failure injected between each step leaves no access | SEC-13, 15 |
