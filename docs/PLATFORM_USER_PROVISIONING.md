# Platform User Provisioning

How a new staff account is created in VCS and Keycloak, and what happens when something fails halfway. Code: `backend/src/modules/identity/user-provisioning.service.ts`.

## Steps

Before anything is written, VCS checks the caller's authority, that Keycloak administration is connected, and that neither VCS nor Keycloak knows the address.

1. **VCS, one transaction:** the user (`pending`, no Candidate role), the role, the provisioning job and the audit entries.
2. **Identity:** a Keycloak account without a password, with an unconfirmed address and the required actions `VERIFY_EMAIL` and `UPDATE_PASSWORD`. Its id is linked to the VCS user at once.
3. **Role:** the realm role is assigned.
4. **Email, always last:** Keycloak sends the setup link, valid for seven days.

Each finished step is saved and not repeated. Only after step 4 is the job `completed` and success reported.

## When something fails

| Failure | Result |
|---|---|
| Keycloak cannot be reached before step 1 | Nothing is written |
| Identity cannot be created | `202`, reason `identity`; retried |
| Identity created but the answer or the VCS link was lost | The next attempt finds that account and continues; no second one is made |
| Role fails | Reason `role`; no email goes out |
| Email fails | Reason `email`; only the email is repeated |
| Two identical requests | One account; the other request gets `409` |
| Suspended or deleted meanwhile | No link is sent. Reactivating returns the account to Invited, and an administrator sends the link |
| **Someone else registered the address first** | The job is cancelled, the role removed and nothing linked, so a stranger cannot inherit a staff role |

An existing Keycloak account counts as VCS's own only if nobody has set a password for it and its address is unconfirmed.

An address known only to Keycloak belongs to someone who registered but never opened VCS. They sign in to VCS once, and then get the role as an existing user.

## Retries

- The **worker process** (`npm run worker:dev` in `backend`, or its container) checks every minute and continues what is due, including jobs whose request died. **Without a running worker nothing is retried automatically.**
- Waiting time doubles from one minute to at most an hour, for up to 20 attempts. The first failure and the last are audited.
- An administrator can press **Try again now** at any time. Unfinished accounts are listed above the user directory.

## First sign-in

The account becomes Active when the person signs in with a confirmed address. An unconfirmed address is refused, even with the linked Keycloak account. From then on the job has no effect.

## Data

Migration `20261230090000_platform_user_provisioning`, additive, with `rollback.sql`:

- `users.phone`, optional. The directory shows it, or the candidate's phone if it is empty.
- `user_provisioning_jobs`, one row per created user: role, requester, notes, status, time of each step, attempts, a short error code and the next attempt. The tenant-scoped database user has no access. No password, token, link or raw Keycloak error is stored.

## Keycloak

The existing client `vendor-cert-provisioning` with `manage-users` is used, and no Keycloak configuration was changed. The browser never talks to Keycloak's administration interface.
