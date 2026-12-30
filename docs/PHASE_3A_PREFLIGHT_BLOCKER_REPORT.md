# Phase 3A preflight: blocked

Date: 2026-12-30. Database read at 06:53 UTC inside a read-only transaction.

## 1. Result

**The Phase 2 readiness gate fails. Phase 3A was not started.** No application code, schema, database, Keycloak or infrastructure was changed. This report is the only new file.

The main blocker is that the Phase 2 migration is not applied. An examination that keeps the template version it came from needs tables that do not exist yet.

## 2. Gate checks

| Check | Result | Evidence |
|---|---|---|
| Phase 2 migration `20270103090000` | **Not applied** | Latest applied is `20270102090000`; none failed or rolled back |
| Phase 2 tables, types, functions, triggers, policies, grants | **None exist** | Catalogue queries returned nothing for all nine tables |
| Academy template browsing API | **Cannot work** | The query for published versions, which its list reads first, fails with "relation `certification_template_versions` does not exist" |
| Permission and role refresh | **Not done** | See section 3 |
| Separate test database | **None** | The server has only `postgres`, `keycloak` and `vendor_cert` |
| People for official publication | **Not enough** | One active platform role holder, a Super Admin |
| Keycloak | **Partly checked** | See section 4 |
| Signed-in browser check | **Not done** | |
| Infrastructure | Available | PostgreSQL, Keycloak, Redis, SeaweedFS and Mailpit accept connections; only reachability was checked |
| Phase 2 code | Not approved or committed | The corrections are uncommitted on `dev`, base `b614d6d` |

The backend was not running, so the API was checked through its query, not over HTTP.

## 3. Roles and permissions in the database

Access is decided by the code catalogue, so the stored grants do not change who may do what. They are still out of date:

- `certification.template.view` is missing.
- Template Reviewer has the old publish grant.
- `Template Publisher` does not exist, so it cannot be assigned.

The examination permissions are complete: `examination.view`, `examination.create`, `examination.publish`, `exam.manage`, `exam.grade`, `exam.attempt`.

**Do not use `npm run db:seed` as it stands for the refresh.** Besides permissions and roles, it also resets the fields it defines for certification authorities and subscription plans, which would overwrite edits made to them. A refresh limited to permissions and roles is safer.

## 4. Keycloak

Read with the project's own service client, GET requests only:

- The Academy has one role group, `Owner`, with one member. The backend creates other role groups when a role is first assigned, so their absence is not a fault.
- Realm roles could not be read: the client is refused (403). Whether `Template Publisher` exists there is **unknown**. An administrator can find out with `npm run keycloak:authorization`, which only shows the plan. It needs administrator credentials, which are not in `.env`.

## 5. Effect of each blocker on Phase 3A

| Blocker | Effect | Blocks |
|---|---|---|
| Migration not applied | No template can be selected, and no examination can refer to a template version | Sections 5.3 and 7 of the brief, and any Phase 3A migration, which must come after this one |
| No test database | Tenant isolation, locks and triggers cannot be tested; the existing integration tests use the shared database | Sections 11 and 12 |
| No published official template | The template path can only be shown with test data | Demonstration only |
| Role refresh | `Template Publisher` cannot be assigned | Official publication, not Academy examinations |
| One person in the only Academy | An examination cannot be approved (decision Q9 keeps this rule) | Demonstration only |
| No browser check | Phase 2 screens are unproven | Acceptance |

## 6. What the code review found for Phase 3A

The backend already has a modular examination system (examinations, versions, sections, question pools, review, publication and scoring) and it can be extended. The database holds no examinations, question banks or questions yet, so changes carry little data risk.

| Topic | Today | Needed |
|---|---|---|
| Publishing (Q8) | Uses `exam.grade` | Use `examination.publish`. Today a Reviewer can publish and an Examination Manager cannot |
| Creating (Q8) | Examination Manager lacks `examination.create` | Add the existing permission to the role |
| Second person (Q9) | Enforced in the service | Keep; explain it on screen |
| Evaluation methods (Q10) | The database knows two; new versions always get `simple_pass_fail` | API to choose between the two; hide the other six |
| Dates after publication (Q11) | Dates exist in the table, but the version requests do not accept them. The database lock does not cover them | API, audit entry, and a lock on the start date |
| Unpublishing | Returns a version to `approved`, where the database lock no longer applies | Withdraw it without unlocking it |
| Database lock | Starts at publication and misses several columns, such as negative marking | Start at submission and cover all content |
| "Suspended" | No such examination state; `inactive` is the nearest | Decision below |
| Template link | No column on `examination_versions` | A new migration, after Phase 2's |
| Screens | Examination and question screens run on browser data | Connect question banks and questions first; examinations depend on them |

**Scope note.** The approved plan put template selection and snapshots in Phase 3B. This brief moves them to Phase 3A, and the brief will be followed. That move is why the Phase 2 migration now blocks this phase.

## 7. Recommended actions, in order

Each step needs explicit approval.

1. **Create a test database** `vendor_cert_test` on the same PostgreSQL server. Apply all migrations there, then test the Phase 2 triggers, grants and row-level security. The database roles `app_user` and `app_admin` are shared by the whole server: they must be reused, and `db:bootstrap-roles` must not be run, because it changes their passwords.
2. **Correct Phase 2** if those tests find faults. Its migration can still be edited because it is not applied.
3. **Apply the Phase 2 migration to `vendor_cert`** after a backup. It adds tables and does not change existing ones.
4. **Refresh permissions and roles only**, without the rest of the seed.
5. **Check Keycloak** with an administrator account and add `Template Publisher` if it is missing.
6. **Check the Phase 2 screens** signed in.
7. **Start Phase 3A.**

Steps 1 to 3 are enough to start Phase 3A. Steps 4 to 6 can follow, but are needed before official templates can be published.

## 8. Decision needed for Phase 3A

Should "suspended" be shown for the existing `inactive` state, or be a separate state? Recommendation: use `inactive` and show it as "Suspended". It needs no new state.

## CONTINUITY RECORD FOR RESUMPTION

- **Last completed task:** Phase 3A readiness gate and code review.
- **Status:** blocked at section 2 of the brief. No Phase 3A code written.
- **Files changed:** this report only. The Phase 2 corrections are still uncommitted.
- **Tests executed:** none; no code changed.
- **Remaining tasks:** all of Phase 3A.
- **Blockers:** section 5.
- **Exact next action:** wait for approval of step 1 in section 7.
