# Phase 2 remediation, Gate B: migrations applied to the test database

Date: 2026-12-30, between 07:12:51 and 07:13:18 UTC.

**Result: all 40 migrations are applied to `vendor_cert_test`, without errors. The Phase 2 objects exist as designed. `vendor_cert` is unchanged.**

The objects exist, but their behaviour is not tested yet: the database test suite was not run, as instructed.

## 1. Command

From `backend`, run once, exit code 0:

```bash
npm run test-database -- migrate
```

It uses `prisma migrate deploy` only. No reset, `db push`, database recreation or `db:bootstrap-roles` was run. No data was inserted.

## 2. Connected database

- The SSH tunnel at `localhost:5432` was available; PostgreSQL 17.12.
- The script stops unless the connected database is `vendor_cert_test` (`backend/scripts/test-database.ts`, line 89). Prisma's own output also names `vendor_cert_test`.

## 3. Execution

1. The first 39 migrations were applied in order, `20261225000000_init` to `20270102090000_certification_exam_foundation`.
2. The structure was recorded.
3. `20270103090000_certification_template_library` was applied, finishing at 07:13:17 UTC.
4. The structure was compared: **335 additions; nothing that existed before was changed or removed.**

## 4. Migration status

| | Before | After |
|---|---|---|
| Migrations | None | 40 applied, none unfinished or rolled back |
| Tables | 0 | 118 |
| `prisma migrate status` | Not run | "Database schema is up to date!" |
| Comparison with `schema.prisma` | Not run | "No difference detected." |

## 5. Phase 2 objects

| Object | Expected | Found |
|---|---|---|
| Tables | 9 | 9 |
| Enums | 7 | 7 |
| Triggers, all enabled | 12 | 12 |
| Row-level security policies, all for reading only | 5 | 5 |

- **Tables:** `certification_templates`, `certification_template_versions`, `template_domains`, `template_topics`, `template_sections`, `template_field_records`, `template_field_evidence`, `template_version_contributors`, `template_reviews`.
- **Enums:** `certification_template_kind`, `certification_template_status`, `template_version_status`, `template_field_state`, `template_field_origin`, `template_field_verification`, `template_review_decision`.
- **Triggers:** on `certification_templates`, ownership; on `certification_template_versions`, Academy consistency, immutability and status; on `template_domains`, `template_topics`, `template_sections`, `template_field_records` and `template_field_evidence`, immutability; on `template_reviews`, separation of duty and append-only; on `template_version_contributors`, append-only.
- **Policies:** on templates, versions, domains, topics and sections. Row-level security is enabled and forced on these five.
- **The other four tables** (field records, evidence, contributors, reviews) have no policy by design: `app_user` has no access to them at all.

Grants:

| Tables | `app_user` | `app_admin` |
|---|---|---|
| Templates, versions, domains, topics, sections | Read | Read, add, change, delete |
| Field records, field evidence | None | Read, add, change, delete |
| Contributors, reviews | None | Read and add only |

## 6. Differences and warnings

**Line endings.** Compared with `vendor_cert`, the text of the 34 existing database functions differed. The only cause is line endings: the migration files on this computer use the Windows form, while `vendor_cert` was mostly migrated from files with the Unix form. Ignoring them, the two databases differ only by the 335 Phase 2 additions. This has no effect on how the functions work.

It does have one consequence. For 37 of the 39 migrations in `vendor_cert`, the stored checksum matches the file only in its Unix form. **Do not run `prisma migrate dev` against `vendor_cert`:** it can treat such files as modified and offer to reset the database. The planned `migrate deploy` never resets.

**Node.js warning.** `DEP0190`, about passing arguments through a shell. The script passes only fixed text and its own temporary path. No action needed.

There were no other warnings and no errors.

## 7. `vendor_cert` was not modified

Compared immediately before and after with read-only queries:

- Still 39 migrations, latest `20270102090000_certification_exam_foundation`, and 109 tables.
- Columns, triggers, policies and grants are identical by checksum.
- No Phase 2 object exists there.
- All server accounts, including their stored passwords, are identical by checksum.

Row contents were not compared; no write was sent to this database.

## 8. Git

Branch `dev`, latest commit `b614d6d`. Nothing was committed or pushed. This report is the only file added in this step; 32 changed and 21 new files are uncommitted, including it.

## 9. Remaining tasks and blockers

1. Run the database test suite on `vendor_cert_test`, and correct any defects.
2. Test the permission refresh on `vendor_cert_test`.
3. Check the application against the test database. The browser checks need signed-in test accounts.
4. Prepare the backup, rollback and exact command for `vendor_cert`.
5. Later, each with its own approval: the migration and the refresh on `vendor_cert`, and any Keycloak change.
6. A Keycloak administrator must check whether `Template Publisher` exists.
7. Write the final remediation report.

## CONTINUITY RECORD FOR RESUMPTION

- **Last completed task:** Gate B.
- **Database operations completed:** `vendor_cert_test` created and fully migrated. It holds no application data.
- **Awaiting approval:** the database tests and the permission refresh on `vendor_cert_test`; the later items in section 9.
- **Tests:** the database test suite has not been run.
- **Exact next action:** after approval, run `npm run test:db` from `backend`.
