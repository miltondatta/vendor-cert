# Phase 2 remediation, Gate A: test database created

Date: 2026-12-30, between 07:10:26 and 07:10:40 UTC.

**Result: `vendor_cert_test` exists, is empty and has the intended access. No migration was run.**

## 1. Checks before creation

- The SSH tunnel at `localhost:5432` was available; PostgreSQL 17.12 answered.
- `vendor_cert_test` did not exist.

## 2. Command

From `backend`, run once, exit code 0:

```bash
npm run test-database -- create
```

The script runs only the three approved statements, and read-only listings of the databases:

```sql
CREATE DATABASE vendor_cert_test TEMPLATE template0 ENCODING 'UTF8'
  LC_COLLATE 'en_US.utf8' LC_CTYPE 'en_US.utf8';
REVOKE CONNECT, TEMPORARY ON DATABASE vendor_cert_test FROM PUBLIC;
GRANT CONNECT ON DATABASE vendor_cert_test TO app_user, app_admin;
```

Output:

```text
keycloak (owner keycloak_user)
postgres (owner vcp_user)
vendor_cert (owner vcp_user)
vendor_cert_test (owner vcp_user)
```

## 3. The new database

| Item | Value |
|---|---|
| Owner | `vcp_user` |
| Encoding | UTF8 |
| Locale (collation and character type) | `en_US.utf8`, the same as `vendor_cert` |
| Objects in the `public` schema | 0 |

## 4. Access

Stored access list: `{vcp_user=CTc/vcp_user,app_user=c/vcp_user,app_admin=c/vcp_user}`. `PUBLIC` has no entry, so it has no access.

| Account | Connect | Temporary tables | Create schemas |
|---|---|---|---|
| `vcp_user` (owner, superuser) | Yes | Yes | Yes |
| `app_admin` | Yes | No | No |
| `app_user` | Yes | No | No |
| `keycloak_user` | No | No | No |

`vcp_user`, `app_admin` and `app_user` each connected with their existing credentials.

## 5. Existing databases and accounts

Compared immediately before and after:

| Item | Result |
|---|---|
| `vendor_cert`, `keycloak`, `postgres`, `template0`, `template1`: owner, encoding, locale, access | Identical |
| `vendor_cert`: migrations and tables | Still 39 migrations, latest `20270102090000_certification_exam_foundation`; still 109 tables |
| All server accounts, including attributes and stored passwords (compared by checksum) | Identical |

The contents of `keycloak` were not inspected. No statement was sent to it.

`db:bootstrap-roles` was not run. No password or credential was changed.

## 6. Errors and warnings

None.

## 7. Git status

Branch `dev`, latest commit `b614d6d`. Nothing was committed or pushed. This report is the only file added in this step; the earlier uncommitted Phase 2 and remediation files are unchanged.

## CONTINUITY RECORD FOR RESUMPTION

- **Last completed task:** Gate A.
- **Database operations completed:** creation of `vendor_cert_test`, with its access settings.
- **Awaiting approval:** Gate B, the 40 migrations on `vendor_cert_test`. Later: the migration and the permission refresh on `vendor_cert`, and any Keycloak change.
- **Tests:** the database tests have not been run; they need Gate B.
- **Exact next action:** after approval of Gate B, run `npm run test-database -- migrate` from `backend`.
