# User Management Security Remediation (Milestone 03)

Status on 2026-12-28: fixed in the backend and tested. The live backend still runs with the default `AUTHORIZATION_SOURCE`; the switch to `keycloak` waits for two approvals (see the completion report). The fixes below apply in every mode.

Related: [role hierarchy](ROLE_HIERARCHY_ENFORCEMENT.md), [membership access](ORGANIZATION_MEMBERSHIP_ACCESS_CONTROL.md), [Super Admin protection](SUPER_ADMIN_PROTECTION.md), [completion report](USER_MANAGEMENT_MILESTONE_03_COMPLETION.md).

## Shared root causes

1. Delegation was guessed from role names and permissions, with separate checks per route. Routes without the check were open.
2. Membership status was stored but never read by the guards.
3. Checks ran before the change and outside its transaction, so two requests could both pass.
4. The database alone decided access, and `role_permissions` could widen it.

## Findings

| ID | Vulnerability | Fix | Status |
|---|---|---|---|
| SEC-01 | Corporate HR could grant Owner by three routes | One explicit grant table and one service for every route, including imports and invitations | Fixed |
| SEC-02 | Platform Admin could suspend a Super Admin | Target's roles are checked on every suspend, deactivate, edit, sign-out and role change | Fixed |
| SEC-03 | Inactive Academy members kept access | Membership is read on every request | Fixed |
| SEC-04 | Inactive Corporate employees kept access | Same rule | Fixed |
| SEC-05 | Last Super Admin could be removed | Locked check in the service, plus a database trigger | Fixed |
| SEC-06 | HR could remove an Owner | Same hierarchy check on member lifecycle | Fixed |
| SEC-07 | Roles above the grantor's could be granted by proxy | Grant table; a test proves no non-owner row exceeds its grantor | Fixed |
| SEC-08 | Platform Admin could approve applications | Decisions are Super Admin only; a corporate's own primary administrator cannot approve it | Fixed |
| SEC-09 | Session revocation did not work | Tokens issued before the cut-off are refused; Keycloak logout once provisioning is on | Fixed |
| SEC-10 | Invitations were live at once, never expired, could not be refused | Pending until accepted; 7 days; single use; bound to the person; inviter's authority rechecked on acceptance | Fixed in the API; no screen yet |
| SEC-11 | Invitation linking ignored email verification | An unverified email never links to an existing account | Fixed |
| SEC-12 | Soft-deleted users could authenticate | Refused at sign-in | Fixed |
| SEC-13 | An organization could lose its last Owner; removal half-completed | Last-Owner check; membership and roles end in one transaction | Fixed |
| SEC-14 | Roles could be given to non-members | Refused | Fixed |
| SEC-15 | Changes and audit records not atomic | Account status, session and platform role changes are atomic. Organization role changes and ownership transfers write the audit record just after commit | Partly fixed |
| SEC-16 | Suspension not mirrored to Keycloak | Implemented; active once the provisioning client exists | Built, not live |
| SEC-17 | Department or manager could belong to another organization | Checked | Fixed |
| SEC-19 | Stale role claims | The database record must agree, so a removal counts at once whatever the token says | Fixed |
| SEC-20 | Audience accepted `azp` as a fallback | Removed: `aud` must name the API | Fixed |
| SEC-21 | Permissions could be changed by editing `role_permissions` | The catalogue in code decides; the table grants nothing | Fixed |

SEC-18 (identity re-creation, email change) and SEC-22 (sign-in messages, navigation) belong to Milestone 04.

## The access rule

A role gives access only when all of these agree:

1. `user_roles` records it as active.
2. In an organization, the membership is active, accepted and not deleted.
3. With `AUTHORIZATION_SOURCE=keycloak`, the verified token carries it.

Each can only take access away. Nothing is cached. What a role permits comes from `roles.catalogue.ts`.

This is stricter than "Keycloak alone is authoritative": a role added directly in the Keycloak console has **no effect** without a VCS record. That makes removals immediate and avoids trusting an old token.

## Keycloak and PostgreSQL together

They share no transaction. VCS commits first and Keycloak is updated afterwards, under a per-person lock.

- Removal: effective on commit, even if Keycloak is down.
- Grant: no effect until Keycloak has it (in `keycloak` mode).
- Failure: recorded as `identity.sync.deferred` and retried by the `identity-sync` queue. The retry reads the current state, so a late one cannot undo a newer change.
- Ownership transfer is the exception: Keycloak must confirm the new Owner before VCS commits. Otherwise nothing changes.
- In `keycloak` mode, a privileged change while Keycloak is unreachable is refused (503).

## Sessions

`users.access_revoked_at` refuses every token issued at or before it. It is set by suspend, deactivate and "revoke sessions", and stays after reactivation, so old tokens remain dead. If the clocks of Keycloak and the backend differ, a token issued close to the cut-off may be judged wrongly by that difference.

The frontend renews a token once and repeats the request after a 401. This compiles but has not been tried in a browser.

## Route inventory

Scanned from the controllers on 2026-12-28: 471 routes, 466 before this milestone.

- 5 new: `GET /me/invitations`, accept, decline, and the two ownership transfers.
- 4 public: health, readiness, metrics and the payment webhook.
- 26 need sign-in but no permission: the caller's own data, public catalogues, applications to join, sign-out, and the internal demo queue.
- All others require a permission. No route containing an organization id lacks one.

`_internal/demo-queue` is open to any signed-in user. It is outside this milestone and should be reviewed.
