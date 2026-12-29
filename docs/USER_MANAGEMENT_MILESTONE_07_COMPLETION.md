# User Management Milestone 07: Completion Report

**Status on 2026-12-29: built and tested, waiting for review.** Milestone 08 has not been started.

One step was left for you on purpose: a decision by a real Super Admin, signed in through Keycloak. See the [test report](ORGANIZATION_APPLICATION_TEST_REPORT.md).

## Delivered

| Area | Result |
|---|---|
| Applicant | Draft, details, documents, submit, answer requests, resubmit, withdraw, history |
| Super Admin | Queue with search, filters, sorting; document checks, request, approve, reject, internal notes |
| Rules | One table of allowed changes, checked under a lock; no double or outdated decisions |
| Opening | Only after approval and Keycloak's confirmation; automatic and manual retry |
| Notifications | Nine events, in the app and by email |
| Corporate | Same process as an Academy, for the first time |

Documents: [overview](ORGANIZATION_APPLICATION_APPROVAL.md), [Academy](ACADEMY_APPLICATION_WORKFLOW.md), [Corporate](CORPORATE_APPLICATION_WORKFLOW.md), [authorization](SUPER_ADMIN_APPROVAL_AUTHORIZATION.md), [opening](ORGANIZATION_ACTIVATION_PROVISIONING.md), [API](ORGANIZATION_APPLICATION_API.md), [tests](ORGANIZATION_APPLICATION_TEST_REPORT.md).

## Changed

**Database.** Migration `20270101090000_organization_application_approval` extends the Academy application tables to hold both kinds and adds a table for submissions. It was rehearsed in a transaction that was rolled back, then applied. No row was removed. A rollback script is beside it.

**API.** New routes under `/me/organization-applications` and `/platform-admin/organization-applications`. The old apply, onboarding and decision routes are removed; the [API page](ORGANIZATION_APPLICATION_API.md) lists the replacements.

**Keycloak.** No configuration change. The Owner groups and the client from earlier milestones are used.

**Notifications.** New built-in texts for these events. Notifications are now stored with the change they report, and the worker sends any that never reached the queue.

**Backend files.** New: `modules/organization-applications/`, `auth/super-admin.guard.ts`, `notifications/default-templates.ts`, `test/queue-isolation.setup.ts` and four test files. Changed: academies, corporate, platform-administration, notifications, audit, identity sync, queue, configuration and the tenant guard. Removed: the old application and onboarding controllers, service and DTOs.

**Frontend files.** New: `features/organization-applications/`. Changed: organization pages, dashboard, admin workspace, routes, access rules, app shell. Removed: the old application form and the verification screen with sample data.

## Configuration

- `KEYCLOAK_PROVISIONING_CLIENT_ID` and `KEYCLOAK_PROVISIONING_CLIENT_SECRET`: needed, already set.
- `CORS_ORIGIN` must be the web address people open; emailed links use it.
- The queue worker must run, for emails and automatic retries.
- `QUEUE_PREFIX`: optional; leave it empty except to separate environments that share one Redis. The backend and the worker need the same value.

## Known limits

- A rejected application cannot be reopened. The person starts a new one.
- Uploaded files are checked for type and size, not for viruses. No scanner is available in the existing infrastructure.
- A reviewer is not assigned in advance. Whoever starts the review becomes the reviewer; another Super Admin can still decide.
- Every active Super Admin is notified of every new application.

## Defects that existed before

- `validate:data` and `validate:workflows` failed in the same way before Milestone 06. They check sample data and were not run again.
- An earlier migration left a duplicate unique index on `webhook_events`. Harmless.
- The database holds about 140 orphaned rows of deleted test exams (for example 72 in `question_options` and 60 in `evaluations`). They are not from this milestone and were left alone.

## Still open from Milestone 06

The older role endpoints still let an Owner make someone else an Owner without their acceptance. Keep or close it?
