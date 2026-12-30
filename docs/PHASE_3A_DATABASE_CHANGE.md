# Phase 3A database change

Migration: `backend/prisma/migrations/20270104090000_examination_content_lock/migration.sql`

**Status: applied to `vendor_cert_test` on 2026-12-30 with explicit approval and tested there. Not applied to `vendor_cert`.** It sorts after the unapplied Phase 2 migration `20270103090000`, so applying it to `vendor_cert` also requires that one.

## Schema difference

No table, column, type, index, grant, policy or row changes, and `schema.prisma` is unchanged. The migration adds three trigger functions and six triggers.

| Trigger on | Effect |
|---|---|
| `examination_versions` | Content is locked in every state except `draft` and `changes_requested`. After publication only `availability_end` and `enrollment_deadline` change. A published, superseded or archived version never becomes editable again |
| `examination_sections`, `examination_questions`, `examination_question_pools`, `examination_evaluation_rules` | Same lock for the rows below a version. One exception: publication adds the questions picked by the draw rules |
| `examinations` | Name, code, description, certification, type and language are locked while a version is under review, approved or published. Academy and author never change |

## Why

The Milestone 08 triggers were inspected first and are kept. They have these gaps:

- They start at publication, so an approved version could still be changed before it is published.
- They leave out negative marking, the start date, the snapshot and the attempt note.
- A published version could be set back to `approved`, which removed the lock.
- They check only the new version of a moved row, so a section or question could be moved out of a locked version.

The application already enforces all of these rules. The triggers protect against mistakes in other code and in direct changes to the database.

## SQL review

- **Destructive operations:** none. No `DROP`, `ALTER TABLE`, `UPDATE` or `DELETE`.
- **Existing rows:** not checked or changed. `vendor_cert` held no examinations when last read.
- **Locks:** `CREATE TRIGGER` briefly blocks writes to the six tables.
- **Performance:** one primary-key lookup for each written child row.
- **Not enforced here:** that a version was approved before it was published, and that an audit entry exists for changed dates. The application enforces both.
- **Tested:** on `vendor_cert_test` it added nine definitions (three functions, six triggers) and changed or removed none. All 58 tests in `backend/test/database/examination-locks.db-spec.ts` pass.

## Rollback

```sql
DROP TRIGGER examinations_details_locked_chk ON examinations;
DROP TRIGGER examination_evaluation_rules_locked_chk ON examination_evaluation_rules;
DROP TRIGGER examination_question_pools_locked_chk ON examination_question_pools;
DROP TRIGGER examination_questions_locked_chk ON examination_questions;
DROP TRIGGER examination_sections_locked_chk ON examination_sections;
DROP TRIGGER examination_versions_locked_chk ON examination_versions;
DROP FUNCTION check_examination_details_locked();
DROP FUNCTION check_examination_content_locked();
DROP FUNCTION check_examination_version_locked();
```

No data is lost: the Milestone 08 triggers remain. The migration's entry in `_prisma_migrations` must be marked as rolled back as well.
