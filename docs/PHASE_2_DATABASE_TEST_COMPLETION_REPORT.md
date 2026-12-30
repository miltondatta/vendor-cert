# Phase 2 remediation: database behaviour tests

Date: 2026-12-30, 07:19 to 07:24 UTC.

**Result: all 22 tests pass against real PostgreSQL. No defect was found in the migration, triggers, grants or row-level security. `vendor_cert` is unchanged.**

## 1. Commands

From `backend`:

```bash
npm run test:db -- --reporter=verbose
```

`--reporter=verbose` only lists each test by name. The tests were then made stricter (section 8) and run again in four parallel parts, which together cover the whole suite:

```bash
npx vitest run --config vitest.db.config.ts --reporter=verbose -t "<group>"
```

No migration, reset, `db:bootstrap-roles`, permission refresh or Keycloak change was run.

## 2. Target database

- The SSH tunnel at `localhost:5432` was available.
- `test:db` uses `vitest.db.config.ts`, which includes only `test/database`. That suite takes the addresses in `.env` and always replaces the database name with `vendor_cert_test`; no setting can point it elsewhere.
- Before its first write, it asks all three connections for their database name and stops unless each answers `vendor_cert_test`. This stop was checked by reading the code. It was not triggered on purpose, because that would mean aiming the suite at another database.
- `vcp_user`, `app_admin` and `app_user` were used with their existing credentials.

## 3. Results

| Run | Passed | Failed | Time |
|---|---|---|---|
| 1. Whole suite | 22 of 22 | 0 | 111 s |
| 2. Stricter tests: structure, ownership and locking | 7 | 0 | 35 s |
| 2. Stricter tests: three-person rule | 5 | 0 | 42 s |
| 2. Stricter tests: lifecycle | 5 | 0 | 51 s |
| 2. Stricter tests: Academy access | 5 | 0 | 35 s |
| **2. Total** | **22 of 22** | **0** | |

Vitest showed one notice, that its CommonJS build is deprecated. It does not affect the results.

## 4. Governance

| Rule | Result |
|---|---|
| A contributor cannot verify, reject, return or publish their own version | Pass |
| The verifier cannot publish | Pass |
| Someone who decided only one field counts as a verifier and cannot publish | Pass |
| A third person can publish | Pass |
| No account, not even the database owner, can verify or publish by changing the status without a recorded decision | Pass |
| The recorded publisher must be the person who decided | Pass |
| Whoever suspended a version cannot reinstate it; nor can its author or verifier; an independent person can | Pass |
| Decisions and contributors can only be added, never changed or deleted | Pass |
| A decision's time is set by the database, not by the caller | Pass |
| Two publications of the same version at once: exactly one succeeds | Pass |
| Three new versions created at once get different numbers | Pass |

## 5. Triggers, locking and lifecycle

| Rule | Result |
|---|---|
| An official template matches its exam's certification, needs an exam and has no Academy; one per exam | Pass |
| A version belongs to the same Academy as its template | Pass |
| Content is locked when in review, verified or published, for `app_admin` and the owner | Pass |
| Domains, objectives and sections of a locked version cannot be added, changed, removed or moved in or out | Pass |
| Fields and evidence: only the reviewer's decision can change in review, and nothing afterwards | Pass |
| A version starts as a draft | Pass |
| From each of the nine states, every step outside the lifecycle is refused | Pass |
| Submit, return, edit, submit again, verify, publish, replace, suspend, reinstate, retire and reject all work | Pass |

## 6. Row-level security and grants

| Rule | Result |
|---|---|
| Drafts and versions in review or verified are invisible to an Academy, including their titles | Pass |
| A published template is visible in full, but not its newer draft | Pass |
| A suspended template disappears | Pass |
| The Academy view contains no author, reviewer or publisher, no quotation and no storage path | Pass |
| `app_user` cannot read fields, evidence, contributors or decisions | Pass |
| `app_user` cannot write to templates, versions, domains, topics, sections or decisions | Pass |
| One Academy's own template is hidden from another Academy and from a connection without one | Pass |
| Grants are exactly as designed on all nine tables | Pass |

## 7. Failures

None.

## 8. Corrections

**The migration and application code were not changed.** Only the test file was, `backend/test/database/certification-templates.db-spec.ts`. After the first run, three weaknesses were found in the tests themselves:

- Some refusals accepted almost any error message. Each now names the exact rule.
- Prisma puts excerpts of source code in its messages, which could match by accident. They are now left out.
- Forbidden steps were tried from four of the nine states. All nine are now covered.

## 9. Test database afterwards

- Accessible to all three accounts.
- 40 migrations applied, none unfinished or rolled back. Prisma reports "Database schema is up to date!" and "No difference detected."
- Its structure is identical to before the tests.
- About 2,000 synthetic rows remain, including 51 templates and 63 decisions. Each run uses its own identifiers, so they do not affect later runs. They were kept because decisions can never be deleted.

## 10. `vendor_cert` was not touched

Compared before and after with read-only queries:

- 39 migrations and 109 tables, with identical structure, policies and grants.
- The row count of every table is identical, 33,837 in total, and there are no synthetic users.
- All server accounts, including stored passwords, are identical by checksum.

## 11. Git

- Branch `dev`. The latest commit is now `58c8d1a`, "Certification Template - Phase-2 extension part", made by the repository's owner at 13:17 local time, after Gate B. It is also on `origin/dev` and contains the Phase 2 and remediation work up to Gate B.
- Nothing was committed or pushed during this task. Uncommitted: the stricter test file and this report.
- **The Phase 2 migration is now shared.** It may be edited in place only while nobody else has applied it. After that, a correction needs a new migration.

## 12. What is not covered

- Contributors are recorded by the application, not by a trigger. The database refuses to publish a version without any contributor, but it cannot notice a missing second one if someone edits a draft directly in the database.
- The services were tested directly. The API over HTTP, with sign-in and permissions, was not tested against this database.
- File storage was replaced by a stand-in.
- The permission refresh was not run, because this approval covered the database tests only.
- The screens were not checked in a browser.

## 13. Remaining work and recommended next action

1. Test the permission refresh on `vendor_cert_test` (needs approval).
2. Check the API and the screens against `vendor_cert_test` (needs signed-in test accounts).
3. Prepare the backup, rollback and exact command for `vendor_cert`.
4. Later, each with its own approval: the migration and the refresh on `vendor_cert`, and any Keycloak change.
5. A Keycloak administrator must check whether `Template Publisher` exists.
6. Write the final remediation report.

Recommended next: step 1.

## CONTINUITY RECORD FOR RESUMPTION

- **Last completed task:** database behaviour tests on `vendor_cert_test`.
- **Status:** 22 of 22 pass; no database defect is open.
- **Files changed:** the test file in section 8, and this report.
- **Database operations completed:** creation and migration of `vendor_cert_test`; synthetic test records there.
- **Awaiting approval:** the permission refresh trial on `vendor_cert_test`; the later items in section 13.
- **Exact next action:** after approval, copy the present platform roles and permissions into `vendor_cert_test`, then run `npm run db:refresh-permissions -- --database vendor_cert_test`, first without and then with `--apply`.
