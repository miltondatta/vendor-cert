# User Management Milestone 07: Gap Report

**Closed on 2026-12-29:** the credentials were added, the Milestone 06 check passed, and Milestone 07 was built. See the [completion report](USER_MANAGEMENT_MILESTONE_07_COMPLETION.md). The text below is the situation before that.

**Implementation has not started.** The brief says to stop if an earlier milestone is incomplete. Milestone 06 still lacks its check against the real Keycloak. No code, data or Keycloak setting was changed for this report.

## What blocks the start

`KEYCLOAK_PROVISIONING_CLIENT_ID` and `KEYCLOAK_PROVISIONING_CLIENT_SECRET` are not in `.env`. Without them VCS cannot change Keycloak groups. So these cannot be verified here:

- the four open Milestone 06 checks in the [test report](ORGANIZATION_MEMBERSHIP_TEST_REPORT.md);
- Milestone 07's own requirement that activation is synchronized with Keycloak.

To clear it, either:

1. add both values to `.env`, if the client already exists; or
2. create the client with `npm run keycloak:authorization -- provisioning-apply`, which needs Keycloak administrator credentials in that shell, then add the values.

## Earlier milestones

| Check | Result |
|---|---|
| Milestones 01 to 05 | Complete according to their reports; regression passes |
| Milestone 06 | Built and committed; real Keycloak check open |
| PostgreSQL, Keycloak, Redis, object storage, SMTP, Mailpit | Ports reachable |
| Unit and integration | 703 passed, 8 skipped |
| End-to-end, `database` rules | 141 passed |
| Existing data | Unchanged by the test runs |

The other two authorization modes last passed earlier today, before the Milestone 06 commit.

## Problems in the current approval code

These are for Milestone 07 to fix. The database holds no Academy and no application today, and one active Corporate, so none of them affects a pending application.

| # | Problem | Effect |
|---|---|---|
| 1 | Academy and Corporate decisions check the status before the transaction and do not check it again when saving | Two simultaneous decisions can both succeed. An Academy could be rejected and still get an Owner |
| 2 | On approval the Owner's membership is not marked as waiting for Keycloak | The Milestone 06 rule "no access before confirmation" does not hold for a new Owner |
| 3 | An applicant's email does not have to be verified | Section 6 requires it |
| 4 | An applicant can name any storage key as their document | Harmless while nothing serves these files; must be closed before downloads exist |
| 5 | Submitting twice creates two applications | Duplicates |

These were found by reading the code; I did not reproduce them.

## What exists and what is missing

| Area | Exists | Missing |
|---|---|---|
| Decisions | Super Admin only, no self-approval, tested | Protection against simultaneous decisions |
| Academy application | Application, documents and event tables; approve, reject, request information | Draft, resubmitted and withdrawn; versions; reference number; separate internal notes |
| Corporate application | Only a `pending_approval` status on the organization | Application record, reject, request information, history, documents |
| Applicant screens | One form at `/apply/organization` | Status, requests, documents, resubmitting, withdrawing |
| Review screens | Organization pages with real data | Dedicated queue. The existing verification screen uses sample data |
| Documents | Object storage service, used by the AI module | Private upload and download with access checks |
| Notifications | Queue, retries and delivery status | Everything except Academy approved and rejected; Corporate applicants hear nothing |
| Activation | Academy: a separate step after approval. Corporate: immediate | One controlled, retryable process |

An applicant whose Academy is sent back for information cannot answer today: the resubmit route needs a role they only receive on approval.

## Proposed approach

1. One application model for both kinds, extending the Academy tables. Corporate gets an application record for the first time.
2. Statuses follow the brief: `pending_review` maps to Submitted and `more_info_required` to Information Requested; Draft, Resubmitted and Withdrawn are added.
3. Approval only from Under Review, saved with a condition on the current status.
4. Approval activates the organization once Keycloak confirms the Owner. Until then it shows as waiting for activation and can be retried.
5. Platform Admins can read the queue but get no decision buttons. This matches today's permissions.

## Decision needed

Provide the credentials so both milestones can be verified, or approve starting Milestone 07 with the stand-in. In the second case neither milestone can be marked complete until the real check is done.
