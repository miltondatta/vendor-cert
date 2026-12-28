# User Management: Database Migration Plan

**Milestone:** 01. **Date:** 2026-12-28. **Status:** plan only. No migration has been written or run.
Current-state facts were verified against `backend/prisma/schema.prisma` and the live database in a read-only transaction. Everything proposed is a recommendation.

## 1. Principles

1. **Expand, migrate, contract.** Add first, move readers and writers, retire much later.
2. No table or row is dropped in Milestones 2 to 8. Dropping legacy tables is a separate, later approval.
3. All steps are idempotent and resumable.
4. No step may increase anyone's access.
5. After cutover, PostgreSQL cannot grant access, including during failure.

## 2. Current tables

| Table | Live rows | Purpose | Target |
|---|---|---|---|
| `users` | 2 | Profile, Keycloak subject, status | Keep, extend |
| `user_roles` | 4 | **Authorization source today** | Legacy. Stop reading, then stop writing, retain |
| `roles` | 23 | Role definitions | Legacy; code is authoritative |
| `permissions` | 86 | Permission definitions | Legacy; code is authoritative |
| `role_permissions` | Matches catalogue | Role-to-permission mapping | Legacy; code is authoritative |
| `academies` | 0 | Organization | Keep |
| `corporate_accounts` | 1 | Organization and, while pending, its application | Keep; separate the application |
| `academy_members` | 0 | Staff and candidate membership | Keep, extend |
| `corporate_employees` | 1 | Membership | Keep, extend |
| `academy_applications` (+ documents, events) | 0 applications | Application workflow | Keep |
| `user_sessions` | 0 | Unused | Legacy; Keycloak owns sessions |
| `audit_logs` | 16,366 | Append-only trail | Keep, extend |

**Do not merge** `academies` with `corporate_accounts`, or the two membership tables, into generic `organizations` and `organization_memberships`. They are referenced throughout examinations, commerce, finance and their RLS policies. Merging adds high risk and no user-management benefit.

## 3. Changes to existing tables

### 3.1 `users`

| Column | Type | Purpose |
|---|---|---|
| `access_revoked_at` | timestamptz null | Tokens issued at or before this are refused |
| `platform_access_hold` | boolean default false | Pauses platform roles while a reduction is applied |
| `status_reason` | text null | Shown to administrators |
| `status_changed_at`, `status_changed_by` | timestamptz, text null | |
| `deleted_by` | text null | Completes the existing `deleted_at` |
| `identity_state` | enum `linked`, `provisioning`, `missing` | Default `linked` when a subject exists |

Status values are unchanged: `pending` means Invited, `inactive` means Deactivated. Soft deletion stays `deleted_at`, so it cannot conflict with status.

Email matching must become case-insensitive. Live data has no case-variant duplicates. Add a unique index on `lower(email)` after re-checking.

`email` stays unique for soft-deleted users too. The person is restored, not duplicated.

### 3.2 `academy_members` and `corporate_employees`

| Change | Table | Note |
|---|---|---|
| `access_hold` boolean default false | Both | |
| Status values `invited`, `provisioning`, `suspended` | `academy_members` | Existing: `active`, `inactive`, `removed` |
| Status value `provisioning` | `corporate_employees` | Existing: `invited`, `active`, `inactive`, `suspended`, `terminated` |
| `status_changed_at`, `status_changed_by`, `status_reason` | Both | |
| Unique `(user_id, academy_id)` becomes `(user_id, academy_id, member_kind)` | `academy_members` | Lets a Candidate also be staff |

> **The uniqueness change is the riskiest schema step.** `userId_academyId` is used at 16 places in `membership.service.ts`, `candidate-academies.service.ts` and `academies-admin.service.ts`. Every one must specify the kind. Create the new index, change the code, then remove the old one. It belongs in M6 with its own tests.
>
> Rolling back after a person holds both kinds would violate the old constraint. Treat it as one-way.

PostgreSQL enum values cannot be removed once added. An unused value after rollback is harmless.

### 3.3 `audit_logs`

Add nullable `actor_snapshot` (jsonb: name, email), `outcome`, `before` and `after`. Existing rows are untouched. This matters because 16,318 existing rows already have no actor.

### 3.4 Privileges

- `user_sessions`: `app_admin` lacks `UPDATE`. **Do not fix this by granting it.** Replace the feature with the access cut-off and Keycloak sessions, then the statement disappears.
- New tables need explicit grants, tested with the real application connections. The missing grant above shows that relying on defaults is unsafe.

## 4. New tables

### 4.1 `invitations`

| Column | Notes |
|---|---|
| `id` | |
| `scope` | `platform`, `academy`, `corporate` |
| `academy_id`, `corporate_id` | Exactly one for organization scope, none for platform. Check constraint |
| `email` | Lower-cased |
| `role_keys` | Array of catalogue keys |
| `token_hash` | Unique. The token itself is never stored |
| `status` | `pending`, `provisioning`, `accepted`, `rejected`, `revoked`, `expired`, `failed` |
| `expires_at`, `sent_at`, `send_count`, `responded_at` | |
| `invited_by`, `accepted_by`, `revoked_by` | User references |
| `profile` | jsonb: title, department, employee code |
| `created_at`, `updated_at` | |

Partial unique index on `(scope, academy_id, corporate_id, lower(email))` for open states, using `NULLS NOT DISTINCT` (available in the installed PostgreSQL 17). RLS by organization. Platform rows are visible only to the administrative connection.

### 4.2 `invitation_events`

`invitation_id`, `event`, `actor_user_id`, `metadata`, `created_at`. Append-only grants.

### 4.3 `user_provisioning_jobs`

| Column | Notes |
|---|---|
| `id`, `correlation_id` | Links to audit |
| `kind` | `create_identity`, `set_enabled`, `ensure_realm_role`, `remove_realm_role`, `ensure_group`, `remove_group`, `end_sessions`, `send_actions_email`, `ensure_org_groups` |
| `user_id`, `academy_id`, `corporate_id`, `role_key` | |
| `idempotency_key` | Unique |
| `status` | `queued`, `running`, `succeeded`, `failed`, `cancelled` |
| `attempts`, `next_attempt_at`, `last_error_code` | Error *code* only, never a response body |
| `created_by`, `created_at`, `completed_at` | |

This is the outbox: the row is committed with the business change, then the queue is notified. A lost queue message is recovered by a sweep.

Jobs for the same user and scope run in order, so a grant cannot overtake a later removal.

### 4.4 `role_assignment_history`

`user_id`, `scope`, organization id, `previous_roles`, `new_roles`, `actor_user_id`, `actor_snapshot`, `reason`, `outcome` (`requested`, `applied`, `failed`, `denied`), `source` (`ui`, `invitation`, `application`, `transfer`, `migration`, `reconciliation`), `correlation_id`, `created_at`. Append-only.

### 4.5 `membership_status_history`

`membership_type`, `membership_id`, `user_id`, organization id, `from_status`, `to_status`, `actor_user_id`, `reason`, `created_at`. Append-only.

### 4.6 `role_assignment_projection`

`user_id`, `scope`, organization id, `role_key`, `observed_at`. Display only. **Never read by guards.** It can be rebuilt from Keycloak at any time.

### 4.7 `identity_sync_runs` and `identity_sync_findings`

A run (mode, counts, timings) and its findings (type, subject, severity, resolution). Used for shadow comparison and reconciliation.

### 4.8 `corporate_applications` and `corporate_application_events`

Mirror `academy_applications` so both use one workflow service and the same states. Extending `academy_applications` to both types was considered and rejected: its required academy reference and existing consumers make that a larger change.

### 4.9 `ownership_transfers`

Organization, from, to, previous owner's new role, status, `expires_at`, timestamps. One open transfer per organization.

### 4.10 Which tables are really needed?

| Need raised in the brief | Verdict |
|---|---|
| Provisioning jobs | **Required.** There is no shared transaction with Keycloak |
| Invitation lifecycle | **Required** |
| Role assignment history | **Required.** Audit rows lack before and after values |
| Membership lifecycle | **Required**, small |
| Synchronization and reconciliation | **Required** for migration, useful afterwards |

## 5. Order of migrations

| Step | Milestone | Content | Reversible |
|---|---|---|---|
| DB-1 | M2 | `user_provisioning_jobs`, `identity_sync_*`, `role_assignment_projection` | Yes |
| DB-2 | M3 | `users` and membership hold/cut-off columns; `role_assignment_history`; audit columns | Yes |
| DB-3 | M4 | Remaining `users` lifecycle columns; `lower(email)` index | Yes |
| DB-4 | M5 | `invitations`, `invitation_events` | Yes, until used |
| DB-5 | M6 | Membership statuses, `membership_status_history`, `ownership_transfers`, uniqueness change | Uniqueness: **no**, once used |
| DB-6 | M7 | `corporate_applications`, events, backfill | Yes |
| DB-7 | After M8, separate approval | Archive and drop legacy tables | No |

New columns are nullable or have constant defaults, so no table rewrite is expected. Create indexes on larger tables concurrently, outside a transaction.

## 6. Moving role assignments to Keycloak

### 6.1 Procedure

1. **Backup.** A verified backup of PostgreSQL *and* a Keycloak realm export. Test the restore.
2. **Freeze** role changes for the short window.
3. **Inventory** (read-only). List each active `user_roles` row with account, membership and organization status.
4. **Classify:**

| Case | Action |
|---|---|
| Active role, linked user, active membership, operational organization | Migrate |
| Candidate | Realm role `Candidate` |
| User never signed in (no subject) | Do **not** migrate. Convert to an invitation |
| Role without active membership | Do **not** migrate. Report |
| Membership inactive, suspended or removed | Do **not** migrate |
| Employee still `invited` | Do **not** migrate silently. Report for confirmation |
| Suspended or deleted account | Do **not** migrate |

5. **Dry run.** Produce the exact list of intended Keycloak changes for approval.
6. **Apply** through "ensure" operations. Safe to re-run.
7. **Verify.** For every user and organization, compare effective permissions from the old and new sources.

Expected on today's data: 2 Candidate, 1 Super Admin, 1 Corporate Owner. The inventory must be re-run at that time.

### 6.2 No expansion of privilege

The comparison must show, for every user and scope: **new ⊆ old**. Any extra permission stops the migration. Any missing permission needs an explanation from the classification above.

### 6.3 Shadow period

Guards continue to decide from the database, compute the Keycloak decision as well, and record differences without personal data. Exit criteria:

- zero cases where Keycloak would allow and the database refuses;
- every opposite case explained;
- all 439 permission-protected routes covered by tests, not only by observed traffic.

A duration alone is not a sufficient criterion while the system has two users.

### 6.4 Cutover and rollback

A single configuration value selects the source: `database`, `shadow` or `keycloak`. There is no "either" mode, because accepting both would be a union of privileges.

| Phase | Legacy `user_roles` | Rollback |
|---|---|---|
| M2 shadow | Read and written; writes mirrored to Keycloak | Set to `database` |
| M3 cutover | Written as a mirror, not read by guards | Set to `shadow`, **only** if the mirror is verified current |
| M4 to M7 | Mirror continues; remaining display reads moved | Same |
| M8 closure | Writes stop; application write grants removed; option removed from code | Restore from backup only |

Rolling back must not restore access removed since cutover. The mirror therefore applies removals *before* acknowledging them, and membership checks remain active in every mode.

## 7. Dependencies on legacy tables

Each must be removed before `user_roles` can stop being written.

| Reader or writer | Location | Replacement | Milestone |
|---|---|---|---|
| Permission resolution, contexts | `auth/permissions.service.ts:42`, `:81` | Claims and code policy | M2 to M3 |
| Membership check | `auth/tenant.guard.ts:58` | Membership tables and claims | M3 |
| Role assignment | `identity/role-assignment.service.ts` | Provisioning jobs | M2 onward |
| Candidate auto-grant | `identity/users.service.ts:259` | Default realm role | M2 |
| Directory role and organization filters | `platform-administration/users-admin.service.ts:49-64` | Projection, membership tables | M4 |
| User role list | same file, `:153` | Projection | M4 |
| Owner notification, conflict check, Owner bootstrap | `academies-admin.service.ts:323`, `:398`, `:347` | Projection for display; Keycloak for decisions | M7 |
| Corporate Owner bootstrap | `corporate-workspace.service.ts:246` | Provisioning job | M7 |
| Bulk user import | `bulk-import.processor.ts:113-139` | Invitation service | M5 to M6 |
| First Super Admin script | `backend/scripts/bootstrap-super-admin.ts:63` | Keycloak realm role | M2 |
| Seeding | `backend/prisma/seed.ts` | Keep until closure | M8 |
| End-to-end test fixtures | `backend/test/e2e/*` | Keycloak fixtures | M2 onward |

Paths without a prefix are under `backend/src/` and its `modules/` folder. Repeat a full search for `userRole`, `rolePermission` and `user_roles` before closure.

## 8. Retiring legacy tables

Only after M8, with separate approval, when all are true:

- 30 days without a read or write, confirmed from database statistics;
- no code reference;
- a verified archive exists;
- the trigger `trg_check_user_role_consistency`, RLS policies and grants are included in the removal.

## 9. Risks

| Risk | Mitigation |
|---|---|
| Tests write to the shared development database | Separate database and realm for tests before M2 |
| Lock-out of the only Super Admin at cutover | Two Super Admins; Keycloak break-glass account tested first |
| Candidates lose access | Default role plus backfill; Candidate journey is a release gate |
| Email uniqueness conflicts | Pre-check query; stop on conflict |
| Missing grants or RLS on new tables | Tests using the application connections |
| Partial Keycloak migration | Idempotent, resumable, compared afterwards |
| Personal data in job errors | Store codes only |
