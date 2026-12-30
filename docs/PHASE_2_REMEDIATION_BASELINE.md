# Phase 2 remediation: baseline and first approval gate

Date: 2026-12-30. The database was read at 06:58 UTC, in a read-only transaction. No database, role or Keycloak setting has been changed.

## 1. Git

- Branch `dev`, level with `origin/dev` at the last fetch. Latest commit `b614d6d`, "Certificate Template Generation - Phase 02".
- The Phase 2 corrections are uncommitted: 31 changed files (one only in its line endings) and 9 new ones, counting the Phase 3A blocker report. All belong to Phase 2 or its reports; no unrelated change was found.
- Phase 2 consists of its migration, `schema.prisma`, `backend/src/modules/certification-templates/`, its two unit test files, `src/features/admin/certification-templates/`, `src/features/vendor/examinations/officialTemplates.tsx`, small changes to routing and access, and its documents.

## 2. Database `vendor_cert`

| Item | State |
|---|---|
| Server | PostgreSQL 17.12, UTF-8, `en_US.utf8` |
| Migrations | 39 applied, none failed or rolled back; the project has 40 |
| `20270102090000_certification_exam_foundation` | Applied 2026-12-29 17:17 UTC |
| `20270103090000_certification_template_library` | **Not applied**; none of its nine tables exist |
| Size | 36 MB, 109 tables |
| Other databases | `keycloak`, `postgres`. **No `vendor_cert_test`** |

**`localhost:5432` is an SSH tunnel** (a MoTTY process on this computer), so the server itself runs elsewhere. If the tunnel closes, work stops.

## 3. Roles and permissions

Server accounts: `vcp_user` (superuser, owns `vendor_cert`), `app_admin` (bypasses row-level security), `app_user` (bound by it) and `keycloak_user`.

Stored template permissions, compared with the code catalogue:

| Role | Stored | Catalogue |
|---|---|---|
| Super Admin | create, verify, publish | view, create, verify, publish |
| Platform Admin | none | view, create |
| Template Reviewer | verify, publish | view, verify |
| Template Publisher | role missing | view, publish |

`certification.template.view` is missing as a permission. The application decides access from the code catalogue, so these rows do not change what anyone can do today.

## 4. Code

Checks that need no database, run today with the new files included:

| Check | Result |
|---|---|
| Backend unit tests | First run: 599 passed, 1 failed. Second run: 600 passed |
| `validate:blueprints` | 0 failed |
| Backend type check, lint and compile | Pass |
| Frontend type check and build | Pass |
| Phase 2 database tests | **Written, not run**; they need the test database |

The one failure was `authorization-guards.spec.ts`, "says nothing when both sources agree". It ran at the same time as the builds. The test and the code in `src/common` are unchanged since `b614d6d`. The cause was not established; it is treated as intermittent.

`validate:data` (nine failures) and `validate:workflows` ("Version not found") failed before Phase 2 and were not run again today.

## 5. Prepared for this remediation

| File | Purpose |
|---|---|
| `backend/scripts/test-database.ts`, `test-database-url.ts` | Create and migrate `vendor_cert_test` only. No delete command |
| `backend/test/database/certification-templates.db-spec.ts`, `backend/vitest.db.config.ts` | Tests of triggers, governance, grants and row-level security with the real database accounts. They refuse any other database |
| `backend/scripts/refresh-platform-permissions.ts`, `platform-permission-plan.ts` | Targeted refresh. Writes only `permissions`, `roles` and `role_permissions`; shows changes unless told to apply; assigns no role to anyone |
| `backend/test/unit/platform-permission-plan.spec.ts`, `examination-suspension.spec.ts` | Tests of the refresh plan and of suspension |
| `src/features/vendor/examinations/apiStatus.ts` | Shows the examination state `inactive` as "Suspended" |
| `backend/package.json`, `scripts/validate-blueprint-ui.mjs` | Three new commands; one new check |

**Suspension.** No new state or enum value was added. `inactive` already blocks candidates, and only an active examination can be suspended. The examination screens still use browser data, so **no screen shows this label yet**; Phase 3A will use it when it connects them.

## 6. Risks

| Risk | Handling |
|---|---|
| The accounts `app_user` and `app_admin` are shared by the whole server | Reused as they are. `db:bootstrap-roles` is not run. The migrations create them only if missing |
| The normal integration tests use the address in `.env`, which is `vendor_cert` | Only `test:db` is used |
| Free disk space on the server cannot be seen from here | A full copy of the structure needs well under 100 MB, but please confirm there is room |
| The default `pg_dump` on this computer is version 16 and cannot back up a version 17 server | Use the version 17.4 in `C:\Program Files\pgAdmin 4\runtime`. It has not been tried yet |
| Decisions and contributors can never be deleted | Test data stays in the test database, marked `SYNTHETIC` |

## 7. Sequence

1. **Gate A (now):** create `vendor_cert_test`.
2. **Gate B (now):** apply the 40 migrations to it.
3. Run the database tests, correct defects, and test the permission refresh there.
4. Check the application against the test database.
5. Prepare the backup, rollback and exact command for `vendor_cert`.
6. **Later gates:** the migration on `vendor_cert`, the refresh on `vendor_cert`, and any Keycloak change.
7. Write the completion report.

## 8. Gate A: create the test database

Command, from `backend`: `npm run test-database -- create`. It runs exactly:

```sql
CREATE DATABASE vendor_cert_test TEMPLATE template0 ENCODING 'UTF8'
  LC_COLLATE 'en_US.utf8' LC_CTYPE 'en_US.utf8';
REVOKE CONNECT, TEMPORARY ON DATABASE vendor_cert_test FROM PUBLIC;
GRANT CONNECT ON DATABASE vendor_cert_test TO app_user, app_admin;
```

- **Affects:** the server at `localhost:5432`, which gains one empty database owned by `vcp_user`. No other database, account or password changes.
- **Safeguard:** it stops if the database already exists.
- **Undo:** `DROP DATABASE vendor_cert_test;`, only with your approval.

## 9. Gate B: apply the migrations to the test database

Command, from `backend`: `npm run test-database -- migrate`.

- **Affects:** `vendor_cert_test` only. The script checks the name of the connected database before it starts.
- **Steps:** it applies the first 39 migrations, records the structure, applies the Phase 2 migration, and reports any existing definition that changed.
- **Undo:** the same as gate A.

## CONTINUITY RECORD FOR RESUMPTION

- **Last completed task:** Task 1, and the preparation for Tasks 2, 3 and 6.
- **Status:** waiting at gates A and B.
- **Files changed:** those in section 5, and this document.
- **Database operations completed:** reads only.
- **Database operations awaiting approval:** gates A and B; later, the migration and the refresh on `vendor_cert`.
- **Tests:** section 4.
- **Remaining blockers:** the approvals above; a Keycloak administrator must check whether `Template Publisher` exists (`npm run keycloak:authorization`, which only shows the plan); signed-in test accounts for the browser checks.
- **Exact next action:** after approval, run the two commands in sections 8 and 9, then `npm run test:db`.
