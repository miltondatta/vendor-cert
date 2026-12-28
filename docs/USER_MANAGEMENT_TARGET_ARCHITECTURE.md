# User Management: Target Architecture

**Milestone:** 01. **Date:** 2026-12-28. **Status:** proposal awaiting approval; nothing here is implemented.
Everything in this document is a **recommendation** unless marked *approved* (from the brief) or *verified* (from [the audit](./USER_MANAGEMENT_CURRENT_STATE_AUDIT.md)).

## 1. The access rule

> A request is allowed only if **all** of these hold:
> 1. the token is valid and was issued after the user's access cut-off;
> 2. the VCS account is active and not deleted;
> 3. for organization requests, the VCS membership is active, has no access hold, and the organization is operational;
> 4. **Keycloak** says the user holds a role in that scope;
> 5. the static policy in code maps that role to the required permission.

Items 2 and 3 can only *restrict*. Only item 4 can grant. PostgreSQL therefore never becomes a second source of access.

## 2. Ownership (approved)

| Concern | Owner | Notes |
|---|---|---|
| Identity, credentials, email verification, required actions, sessions | Keycloak | VCS never sees a password |
| Platform role and organization role **assignments** | Keycloak | Realm roles and groups |
| Account enabled/disabled | Keycloak | Mirrors VCS lifecycle; VCS also blocks independently |
| Permission catalogue and role-to-permission policy | VCS code | `permissions.catalogue.ts`, `roles.catalogue.ts` |
| Who may grant what | VCS code | New hierarchy policy, section 5 |
| Profiles, organizations, membership and its lifecycle | PostgreSQL | |
| Invitations, applications, audit, provisioning jobs | PostgreSQL | |
| Tenant isolation | VCS guards + RLS | Unchanged |

```mermaid
flowchart LR
  B[Browser] -- OIDC + PKCE --> K[Keycloak]
  B -- access token --> G[VCS guards]
  G -- account, membership, org status --> P[(PostgreSQL)]
  G --> C[Static role policy in code]
  S[VCS management services] -- membership, invitation, audit, job --> P
  W[Provisioning worker] -- reads jobs --> P
  W -- Admin API: users, groups, realm roles, sessions --> K
```

## 3. Keycloak design

### 3.1 Realm roles (approved list)

`Super Admin`, `Platform Admin`, `Template Reviewer`, `Platform Support`, `Finance Administrator`, `Candidate`.

`Candidate` should be part of the realm's **default roles**, so the first token after registration already carries it. Granting it by API after first sign-in would leave that first token without candidate access.

### 3.2 Groups (approved structure)

| Path | Catalogue role (verified name) |
|---|---|
| `/academies/{academyId}/Owner` | Academy Owner |
| `/academies/{academyId}/Administrator` | Academy Administrator |
| `/academies/{academyId}/Manager` | Academy Manager |
| `/academies/{academyId}/Question Manager` | Question Manager |
| `/academies/{academyId}/Examination Manager` | Examination Manager |
| `/academies/{academyId}/Instructor` | Instructor / Question Author |
| `/academies/{academyId}/Reviewer` | Reviewer |
| `/academies/{academyId}/Finance Manager` | Finance Manager |
| `/corporates/{corporateId}/{Owner, Admin, HR, Training Manager, Finance, Department Manager, Analyst, Employee, Read-only}` | Same names |

- Ids are the existing immutable `academies.id` and `corporate_accounts.id`. Organization names never appear in paths.
- The mapping is an explicit `keycloakName` field on each catalogue entry. Do not derive it from display names: "Instructor / Question Author" contains `/`, which would corrupt a path. This replaces the slug rule in the earlier design.
- A user may hold several roles in one organization and roles in many organizations.
- Group trees are created when an organization is approved, not when it applies.
- The two root groups and organization groups carry **no** Keycloak role mappings. VCS interprets the path.

### 3.3 Token contract

| Claim | Use | Requirement |
|---|---|---|
| `iss`, signature, `exp` | Already verified | Keep |
| `aud` | Must contain `vendor-cert-api` | Remove the `azp` fallback once confirmed on live tokens |
| `iat` | Compared with the access cut-off | New |
| `realm_access.roles` | Platform roles | Only names in the catalogue are recognized; others ignored |
| `vcs_groups` | Full group paths | New group-membership mapper, full path on, access token only |

**Use the claim name `vcs_groups`, not `groups`.** The realm offers the `microprofile-jwt` scope [verified], which emits a `groups` claim holding *realm roles*. A shared name could mix the two.

Parsing is strict: exactly three segments, known root, known role name. Anything else is ignored and logged. A missing `vcs_groups` claim means no organization access, never a fallback to the database.

**Token size.** Each group adds about 50 to 60 bytes. A user in 50 organizations adds roughly 3 KB. Set an alert at 4 KB of claims; if real users approach it, look up groups by user from a short-lived server cache.

### 3.4 Provisioning client

A **separate** confidential client, for example `vendor-cert-provisioner`, with a service account. Reasons:

- The API client accepts its own id as audience today (SEC-20). Keeping duties apart avoids tokens that serve both purposes.
- Its secret is needed only by the worker.

It needs the realm-management roles for viewing and managing users and groups. The exact minimum depends on the Keycloak version and **must be tested in M2**.

> **Risk to accept knowingly:** user-management rights in Keycloak are broad and include resetting any password. The secret is as sensitive as a Super Admin account. VCS must expose only specific operations, never a generic proxy, and must never call the "set password" operation.

If policy forbids a new client, enabling the service account on `vendor-cert-api` works, with weaker separation. This is decision D2.

### 3.5 Realm settings to change in M2 (with approval)

| Setting | From (script) | To |
|---|---|---|
| Access token lifetime | 900 s | 300 s |
| Refresh token reuse | Not set | Rotate |
| Login and admin events | Not set | Enabled, for the security history |
| Default roles | Not set | Include `Candidate` |

The script must be changed to be additive, because today it rewrites realm and client settings on each run.

## 4. Backend components

Extend what exists; do not build parallel modules.

| Component | Action | Responsibility |
|---|---|---|
| `TokenVerifierService` | Extend | Return roles, groups, `iat` |
| `AuthGuard` | Extend | Cut-off, deleted and lifecycle checks |
| `TenantGuard` | Extend | Active membership (staff kind for academies), access hold, organization status, group present |
| `PermissionGuard`, `PermissionsService` | Change source | Claims + static policy instead of `user_roles` |
| `RoleAssignmentService` | Extend | Remains the **single** entry point for assignments |
| `RolePolicyService` | **New** | The hierarchy decision, a pure function |
| `KeycloakAdminService` | **New** | Narrow typed client for the Admin API |
| `ProvisioningService` + BullMQ worker | **New**, reuses existing queue infrastructure | Outbox jobs, retries |
| `InvitationsService` | **New** | One implementation for all three scopes |
| `ReconciliationService` | **New** | Detect and report drift |
| `UsersService`, `UsersAdminService`, `MembershipService`, `CorporateEmployeesService` | Extend | Lifecycle |
| `AuditService` | Extend | Transactional variant for privileged actions |

## 5. Hierarchy policy

### 5.1 General rules, applied in order

1. Actor and target scope must be the same organization.
2. No one may change their own roles, status or membership upward. Self-removal is allowed unless it breaks rule 5.
3. The actor must outrank **both** the target's current highest role and the role being granted or revoked.
4. The actor may not grant a role containing a permission the actor lacks.
5. The last active Super Admin and the last active Owner cannot be removed, by any path.
6. Super Admin may act inside any organization only through explicit, audited platform operations.

### 5.2 Grant and revoke matrix

| Actor | May grant and revoke |
|---|---|
| Super Admin | All platform roles, including Super Admin |
| Platform Admin | Platform Support. See D3 for Template Reviewer and Finance Administrator |
| Academy Owner | All Academy roles. Owner through transfer or co-owner grant |
| Academy Administrator | Manager, Question Manager, Examination Manager, Instructor, Reviewer |
| Academy Manager | Question Manager, Instructor |
| Corporate Owner | All Corporate roles. Owner through transfer or co-owner grant |
| Corporate Admin | HR, Training Manager, Department Manager, Analyst, Employee, Read-only |
| Corporate HR | Department Manager, Employee |
| Everyone else | None |

These follow from rules 3 and 4 applied to the verified catalogue. For example, Administrator lacks `fin.manage`, so it cannot grant Finance Manager. Manager lacks `exam.grade`, so it cannot grant Reviewer. HR lacks `corp.fin.view`, so it cannot grant Read-only.

**D3 explained.** The brief lets a Platform Admin assign platform roles "within their authority" and forbids Super Admin and Platform Admin. Template Reviewer and Finance Administrator hold permissions a Platform Admin deliberately lacks (template verify/publish, `financial.manage`, `plan.manage`). Allowing the grant would let a Platform Admin gain them through a second account. The recommended default is to leave those two to Super Admin.

### 5.3 Lifecycle actions on accounts

| Actor | Suspend, deactivate, reset, revoke sessions, delete |
|---|---|
| Super Admin | Anyone except the last active Super Admin; not self |
| Platform Admin | Users with no platform role, or Platform Support |
| Organization administrators | Membership only, never the account |

A Platform Admin acting on an organization Owner's *account* is allowed but flagged with a confirmation, because it affects the organization.

## 6. Consistency between PostgreSQL and Keycloak

There is no shared transaction, so ordering decides safety. **Every failure must leave less access, not more.**

| Operation | Order |
|---|---|
| **Grant** | 1. In one transaction: membership `provisioning`, history, audit, job. 2. Worker adds the Keycloak group. 3. Mark membership `active`. |
| **Remove membership** | 1. In one transaction: membership inactive or removed, cut-off set, history, audit, job. *Access ends here.* 2. Worker removes groups. 3. Worker ends sessions. |
| **Reduce or change a role** | 1. In one transaction: **access hold** set, audit, job. *Access pauses here.* 2. Worker updates Keycloak. 3. Set the cut-off to now and clear the hold. |
| **Platform role removal** | As above, with the hold on the user's platform access |

Why the hold matters: between the request and the Keycloak update, a user could refresh and obtain a *new* token that still carries the old role. Its `iat` would be later than the cut-off. The hold closes that window, and the cut-off is set only after Keycloak has changed.

- Jobs are idempotent: "ensure user is in group", not "add".
- Retry with exponential backoff, then `failed`, visible in the interface with a Retry action.
- If Keycloak is down: grants wait, removals still take effect immediately, sign-in is unavailable. Nothing falls back to the database.
- `iat` has one-second precision. Reject when `iat` is less than or equal to the cut-off second, and allow for clock difference between hosts.

### 6.1 Reading assignments for screens

Tokens describe only the signed-in user. To list *other* people's roles, maintain a **display projection** (`role_assignment_projection`) updated by the worker and by reconciliation.

It must never be read by a guard. Enforce this with an automated import-boundary test.

### 6.2 Last-owner and last-Super-Admin check

Take a PostgreSQL advisory lock for the scope, read the *current* members from Keycloak, count those whose VCS account and membership are active, then proceed. If Keycloak cannot be read, refuse. The lock prevents two administrators removing each other at the same moment.

### 6.3 Reconciliation

A scheduled, report-first job compares Keycloak with VCS.

| Drift | Action |
|---|---|
| Group without active membership | No access already. Report; removal needs confirmation |
| Active membership without group | No access already. Report; offer re-provisioning |
| Realm role changed outside VCS | Raise a security alert |
| Disabled in one system only | Apply the more restrictive state |
| Keycloak user missing | Mark `identity_missing`; never relink by email |

Changes made directly in the Keycloak console bypass VCS rules. Console access should be limited to break-glass use.

## 7. Lifecycles

### 7.1 Account

```mermaid
stateDiagram-v2
  [*] --> Invited
  Invited --> Active: identity verified
  Active --> Suspended
  Suspended --> Active
  Active --> Deactivated
  Deactivated --> Active
  Active --> SoftDeleted
  Suspended --> SoftDeleted
  Deactivated --> SoftDeleted
  Invited --> SoftDeleted
  SoftDeleted --> Deactivated: restore, Super Admin only
```

| State | VCS | Keycloak |
|---|---|---|
| Invited | No access | May not exist yet |
| Active | Normal | Enabled |
| Suspended | Blocked; security or policy hold | Disabled, sessions ended |
| Deactivated | Blocked; no longer in use | Disabled, sessions ended |
| Soft-deleted | Blocked, hidden by default | Disabled, assignments removed, **account kept** |

Existing database values `pending` and `inactive` map to Invited and Deactivated, so no enum rename is needed. Restoring never restores roles; they must be granted again.

### 7.2 Membership

`invited → provisioning → active ⇄ suspended / inactive → removed`. Independent of the account: a suspended member of Academy A keeps access to Corporate B.

## 8. Workflows

### 8.1 Platform users

- **Create:** the administrator enters name, email and roles. VCS checks for an existing person, creates the Keycloak user with "verify email" and "update password" required actions, and Keycloak emails a setup link. No password is entered, displayed or transmitted.
- **Invite:** section 8.4.
- **Find an existing Candidate:** search the directory, then add a platform role. The same identity, subject and Candidate data are kept.
- **Change, suspend, reactivate, reset, view activity:** from the user's page, subject to section 5.

### 8.2 Academy and Corporate staff

Same screens and service for both, with different catalogues.

- **Add existing:** search by *exact* email. To avoid exposing the user base, organization administrators do not get a directory search, and the response does not reveal whether an address is registered.
- Adding someone always creates an invitation they must accept. There is no silent enrolment.
- **Deactivate, reactivate, remove:** section 6 ordering.
- **History:** membership and role events for that organization only.
- A Candidate of an Academy may also become staff there. This needs the uniqueness change in the [database plan](./USER_MANAGEMENT_DATABASE_MIGRATION_PLAN.md).

### 8.3 Ownership transfer

1. Current Owner chooses an active member and signs in again (recent authentication, 5 minutes).
2. The recipient accepts.
3. The recipient receives Owner in Keycloak and it is confirmed.
4. Only then is the previous Owner moved to the chosen role, or leaves.

At every point at least one Owner exists. If no Owner is reachable, Super Admin may perform a recovery transfer with a mandatory reason.

### 8.4 Unified invitations

| Topic | Design |
|---|---|
| States | `pending`, `provisioning`, `accepted`, `rejected`, `revoked`, `expired`, `failed` |
| Token | 256-bit random, stored only as a SHA-256 hash, single use, 7-day expiry |
| Delivery | Existing notification module; link carries the token in the URL **fragment** so it stays out of server logs |
| Binding | The signed-in Keycloak email must be verified and equal the invited address |
| Duplicate | One open invitation per email, scope and organization, enforced by a unique index |
| Resend | Issues a new token and invalidates the old one |
| Authority | Re-checked at acceptance. If the inviter no longer has authority, the invitation fails |
| New person | Signs up or signs in through Keycloak, then returns to accept |

```mermaid
sequenceDiagram
  participant A as Administrator
  participant V as VCS
  participant U as Invitee
  participant K as Keycloak
  A->>V: Invite (email, role, scope)
  V->>V: Check hierarchy, store hashed token, audit
  V-->>U: Email with link
  U->>K: Sign in or register, verify email
  U->>V: Accept
  V->>V: Re-check, set provisioning, queue job
  V->>K: Ensure group or realm role
  K-->>V: Confirmed
  V->>V: Membership active, invitation accepted, audit
  U->>K: Refresh token
```

Access exists only after the last VCS step *and* a refreshed token. Acceptance is therefore never enough by itself, as the brief requires.

### 8.5 Applications

One process for both organization types: `pending_review → under_review → more_info_required → approved / rejected`.

- Only Super Admin decides. Platform Admin may read.
- The reviewer may not be the applicant or the nominated owner.
- Approval creates the group tree, then grants the applicant Owner through the provisioning queue. The organization becomes usable when that succeeds.
- **Legitimate difference to keep:** Academy approval and activation stay separate, because an Academy is onboarded before it is public. Corporate activates on approval.
- The applicant can see status, respond to information requests and read a rejection reason.
- Rejected applicants may apply again with a new application.

## 9. Passwords and sessions

| Need | Mechanism |
|---|---|
| Change own password | Keycloak, through an application-initiated `UPDATE_PASSWORD` action, returning to VCS |
| Forgot password | Existing Keycloak link |
| Initial password | Setup email with required actions |
| Administrator reset | VCS asks Keycloak to email an update-password link. The administrator sees "sent", never a link or password |
| Compromised account | Reset **and** end sessions, offered as one action |
| Session revocation | Set the cut-off, then end the user's Keycloak sessions |
| Security events | Keycloak events shown read-only in the user's security tab |

VCS has no password field, endpoint, column or log entry. Screens should confirm an email was requested without confirming it was delivered.

**Dependency:** Keycloak needs working SMTP. The script points it at the development mail catcher (verified in source). Production needs a real mail service and HTTPS.

## 10. Role and Permission Management UI

System roles are read-only definitions. The screens assign roles; they do not edit them.

| Screen | Who | Content |
|---|---|---|
| **A. Platform roles** | Super Admin; Platform Admin limited | Role list, holders, assign and revoke, protected badge |
| **B. Academy roles** | Academy Owner, Administrator, Manager | Same, within one Academy |
| **C. Corporate roles** | Corporate Owner, Admin, HR | Same, within one Corporate |
| **D. Permission matrix** | Anyone who can manage roles in scope | Roles by permission, grouped by category; protected permissions flagged; "effective permissions" for a chosen person; no edit controls |
| **E. Assignment history** | As A to C, own scope | Who, whom, organization, before, after, time, outcome, reason |

Behaviour:

- The server returns the roles the actor may grant to *this* target. The interface shows the rest disabled with the reason. The server re-checks on submit.
- Each change shows a confirmation with permissions gained and lost.
- Status is honest: Pending, Active or Failed with Retry. Never "done" before Keycloak confirms.
- Protected permissions: `role.manage`, `user.delete`, `*.approve`, `*.terminate`, `financial.manage`, `fin.manage`, `corp.fin.manage`, `corp.admins`, `team.manage`, `corp.emp.manage`.

### 10.1 Navigation

```text
Platform administration
  People
    Users                  /admin/users            (exists, extend)
    Invitations            /admin/invitations      (new)
  Access
    Roles                  /admin/roles            (replaces /admin/real-roles)
    Permission matrix      /admin/roles/matrix     (new)
    Assignment history     /admin/roles/history    (new)
  Organizations
    Applications           /admin/applications     (replaces sample /admin/academies)
    All organizations      /admin/organizations    (exists)
  Audit log                /admin/audit            (replaces sample screen)

Academy workspace                    Corporate workspace
  Team                                 Employees
    Members                              Members
    Invitations                          Invitations
    Roles and matrix                     Roles and matrix
    History                              History

Every user: Account and security, My invitations, My applications
```

### 10.2 Frontend rules

- Reuse the existing components, tables, dialogs and Academy team layouts. Replace their data source, not their design.
- Remove the custom role editor from reachable navigation (`roles.tsx:171`).
- Keep roles per organization in `access.ts`; remove the flattening. Reload contexts after each token renewal.
- On a 401, refresh once and retry once, then ask the user to sign in.
- Distinguish suspended, not permitted and unavailable.
- Redirect old addresses so bookmarks keep working.

## 11. Audit

Every event in section 6(I) of the brief is recorded, in the same transaction as the change, with: actor id **and a name/email snapshot**, target user, organization, action, before, after, outcome, reason, correlation id. No token, password or invitation secret is stored.

Provisioning results are recorded as separate events with the same correlation id, so "requested" and "completed" are both visible.

## 12. Future custom roles (not in this release)

To introduce them safely later:

1. Definitions in VCS, versioned and organization-scoped, limited to an allow-list of non-protected permissions.
2. No custom role may exceed its creator's permissions, evaluated at creation *and* at grant.
3. Assignment stays in Keycloak as `/academies/{id}/custom/{roleId}`, using an id and not a name.
4. The parser would need a fourth segment; today it must reject one.
5. Definition changes set the access cut-off for all holders.

`roles.type = custom` already exists in the schema and is unused. Leave it unused.

## 13. Assumptions

| # | Assumption | Verify in |
|---|---|---|
| A1 | The installed Keycloak version supports the group mapper and application-initiated actions as described | M2 |
| A2 | The live realm matches what the script applies | M2 |
| A3 | No other application shares this realm's roles or groups | M2, please confirm |
| A4 | Users can belong to a moderate number of organizations | M2 token test |
| A5 | Clocks on the Keycloak and backend hosts are synchronized | M2 |

## 14. Decisions requested

| # | Decision | Recommendation |
|---|---|---|
| D1 | Shorten access tokens to 5 minutes | Yes |
| D2 | Separate provisioning client or service account on the API client | Separate |
| D3 | May Platform Admin grant Template Reviewer and Finance Administrator? | No; Super Admin only |
| D4 | May an organization have more than one Owner? | Yes; reduces lock-out risk |
| D5 | Must existing users accept before joining an organization? | Yes |
| D6 | Invitation lifetime | 7 days |
| D7 | Who may soft-delete and restore users? | Super Admin only |
