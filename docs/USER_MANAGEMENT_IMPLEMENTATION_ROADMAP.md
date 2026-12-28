# User Management: Implementation Roadmap

**Milestone:** 01. **Date:** 2026-12-28. **Status:** proposal. Each milestone ends with a report and **stops for explicit approval**.

## 1. Overview

| # | Milestone | Outcome | Depends on |
|---|---|---|---|
| 1 | Architecture and codebase audit | These six documents | – |
| 2 | Keycloak authorization foundation | Keycloak holds assignments; decisions compared, not enforced | 1, Keycloak admin access |
| 3 | Critical security remediation | All Critical and High access issues closed; Keycloak becomes the source | 2 |
| 4 | Central User Directory and lifecycle | Full directory, suspend, delete, restore, synchronization | 3 |
| 5 | Platform user creation and role administration | Create, invite, passwords, **platform role UI** | 4 |
| 6 | Academy and Corporate membership management | Real team screens, **organization role UI**, ownership transfer | 5 |
| 7 | Application approval and audit | One approval queue; real audit screens | 6 |
| 8 | Integration testing and migration closure | Legacy authorization retired from code | 7 |

### Where the two requested features sit

| Feature | Milestone |
|---|---|
| Role policy and server-side checks | **3** |
| Role UI A: Platform roles | **5** |
| Role UI D: Permission matrix | **5** platform, **6** organizations |
| Role UI E: Assignment history | Data from **3**; screens in **5** and **6** |
| Role UI B and C: Academy and Corporate roles | **6** |
| Password: change own, forgot, initial setup, administrator reset | **5** |
| Session revocation | **3** |
| Security event history | **4** |

## 2. Before Milestone 2 starts

| # | Needed from you | Why |
|---|---|---|
| P1 | Keycloak administrator access, supplied through your own secret handling and not in chat | The live realm cannot be inspected or changed otherwise |
| P2 | Approval to change realm configuration in M2 | Forbidden during M1 |
| P3 | Answers to decisions D1 to D7 in the [target architecture](./USER_MANAGEMENT_TARGET_ARCHITECTURE.md#14-decisions-requested) | D1 and D2 block M2; D3 blocks M3 |
| P4 | A second Super Admin account | Only one exists; it is a single point of failure |
| P5 | A separate test database and test realm on the existing servers | Tests appear to have written about 16,000 audit rows into the shared database |

P5 would create a database and a realm on the *existing* services, not new services. It still needs your approval, because the brief forbids duplicate infrastructure.

### 2.1 Should the urgent fixes come first?

The Critical issues do not depend on Keycloak. The recommended order keeps your eight milestones, because the system has two users and no real organizations.

**If real organizations will be onboarded before M3 finishes, do SEC-01, 02, 05 and 06 first.** They can be fixed in the existing services and none of that work is wasted: the policy is reused in M3.

## 3. Milestones

### Milestone 2: Keycloak authorization foundation

**Scope**
- Inspect the live realm and record differences from the provisioning script. Export it first.
- Make the script additive: realm roles, default Candidate role, root groups, `vcs_groups` mapper, provisioning client, events, token lifetime.
- `keycloakName` mapping in the catalogue. `KeycloakAdminService`, provisioning jobs and worker (DB-1).
- Verify claims in the token; strict group parsing.
- Mirror role writes to Keycloak. Backfill existing assignments: dry run, approval, apply.
- Shadow comparison. Database still decides.

**Exit criteria**
- Script run twice makes no changes the second time.
- A real test-user token carries the expected claims and audience.
- Backfill comparison: new ⊆ old for every user.
- Candidate registration, sign-in and all existing sign-in flows unchanged.
- Keycloak stopped during a job: it retries and completes.

**Rollback:** set the source to `database`; restore the realm export if needed.

### Milestone 3: Critical security remediation

**Scope, in this order**
1. `RolePolicyService` with the full matrix, applied to every path that assigns or revokes (SEC-01, 06, 07, 14).
2. Account hierarchy, no self-suspension, last Super Admin (SEC-02, 05).
3. Last Owner and atomic removal (SEC-13).
4. **Only then** enforce active membership in `TenantGuard` (SEC-03, 04). Enforcing it before step 3 creates an Owner lock-out.
5. Approval restricted to Super Admin with a conflict check (SEC-08).
6. Cut-off, access hold, real session revocation (SEC-09, 19).
7. Verified email and deleted-account checks (SEC-11, 12); no access for unaccepted invitations (SEC-10).
8. Audit in the same transaction for privileged actions (SEC-15); role history (DB-2).
9. Frontend: 401 refresh, contexts reload, correct wording on the revoke-sessions and application screens.
10. **Cutover to Keycloak**, once the shadow criteria are met.

**Exit criteria**
- Every scenario in the security document is refused at HTTP level, with tests that fail on the old code.
- Concurrent removal of the last two Owners or Super Admins leaves one.
- Shadow comparison has no unexplained difference.
- Measured time from revocation to refusal: next request.

**Rollback:** source back to `shadow`. Security fixes stay active in every mode.

### Milestone 4: Central User Directory and lifecycle

- Directory filters for role and organization in the UI; member, role and organization columns.
- Suspend, deactivate, reactivate, soft delete, restore, mirrored to Keycloak (SEC-16).
- Profile and email synchronization; missing and re-created identities (SEC-18).
- Provisioning status, retry, reconciliation report.
- Security tab with Keycloak events. Clear messages for suspended and refused users (SEC-22).
- DB-3.

**Exit criteria:** account and membership status proven independent; a deleted user cannot sign in, appears only under the deleted filter, and keeps examination, purchase and audit records; restoring grants no roles.

### Milestone 5: Platform user creation and role administration

- Create and invite platform users; find an existing Candidate and add a role.
- Unified invitation service and acceptance page (DB-4), platform scope first.
- Password: change own, setup email, administrator reset.
- Role UI A, D and E for the platform. Replace `/admin/real-roles` with a redirect.
- Bulk import moved to invitations.

**Exit criteria:** no duplicate identity for an existing Candidate; subject unchanged; a password never passes through VCS (checked in network traffic and logs); invitation tests for expired, revoked, reused, wrong account and unverified email; Platform Admin limits proven through the API, not only the UI.

### Milestone 6: Academy and Corporate membership management

- Connect the Academy team and Corporate employee screens to the real API.
- Invitations, add existing person, role changes, deactivate, reactivate, remove, history.
- Role UI B, C, D and E for organizations. Custom role editor removed from navigation.
- Ownership transfer. Reference checks (SEC-17). Per-organization switching in `access.ts`.
- DB-5, including the uniqueness change.

**Exit criteria:** two organizations tested side by side with no cross-visibility; one person with different roles in two organizations sees the correct navigation in each; Candidate and staff coexist in one Academy; candidate join, leave and approval unchanged.

This is the largest milestone. If it needs splitting, deliver Academy first, then Corporate, **inside** M6.

### Milestone 7: Application approval and audit

- Corporate application records and states (DB-6); one queue for both types.
- Applicant status page, response to information requests, re-application.
- Approval creates groups and Owner through provisioning.
- Replace the sample verification and audit screens. Corporate audit view.

**Exit criteria:** Platform Admin refused on every decision route; applicant has no organization role before approval; failed provisioning leaves the organization unusable and retryable, never half-open; every event listed in the brief appears with before, after and outcome.

### Milestone 8: Integration testing and migration closure

- Full end-to-end run against the test environment: all role types, both organization types, Keycloak outage, concurrent changes.
- Final reconciliation with no unexplained drift.
- Remove the `database` and `shadow` options and all legacy reads. Stop writes to `user_roles` and remove write grants.
- Update the documents superseded by this work. Operations guide: break-glass, retries, reconciliation, secret rotation.
- Production checklist: HTTPS, real SMTP, restricted Keycloak console.

**Exit criteria:** no code reference to `user_roles` or `role_permissions` in authorization; an altered `user_roles` row has no effect on access; full regression suite passes. Dropping tables is **not** included.

## 4. Deliverables per milestone

Code and tests, a milestone report (changes, evidence, known issues), updated API documentation, migration and rollback notes where applicable. Then stop.

## 5. Regression protection

These must pass at the end of **every** milestone:

| Area | Check |
|---|---|
| Candidate | Register, verify email, sign in, profile, enrolment, examination attempt |
| Sign-in | Login, silent renewal, logout, forgot password |
| Super Admin | Can still sign in and administer |
| Tenant isolation | Organization A cannot reach B |
| Business data | Row counts for organizations, examinations, results, orders unchanged by migrations |
| Existing suites | Unit and end-to-end tests. Baseline **not run in M1**; record it at the start of M2 |

## 6. Main risks

| Risk | Likelihood | Impact | Response |
|---|---|---|---|
| Live realm differs from the script | Medium | High | Inspect and export before any change |
| Only Super Admin locked out | Medium | Critical | P4, tested break-glass |
| Provisioning secret leaked | Low | Critical | Separate client, narrow code, rotation |
| Keycloak unavailable | Medium | High | Fail closed, retries; high availability is a production decision |
| Role changes appear slow to users | High | Low | Honest pending state, automatic token refresh |
| Token too large for heavy users | Low | Medium | Alert and cache fallback |
| Scope growth in M6 | High | Medium | Academy first, then Corporate |

## 7. Out of scope

Custom roles and permission editing, merging organization tables, dropping legacy tables, connecting unrelated sample screens to real data, new infrastructure.
