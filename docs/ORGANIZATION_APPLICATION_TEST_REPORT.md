# Organization Application Test Report

Run on 2026-12-29 against the existing PostgreSQL, Redis, SeaweedFS, Mailpit and Keycloak.

## Results

| Suite | Result |
|---|---|
| Unit and integration, except `identity-security` | 714 passed, 1 skipped |
| `identity-security`, run alone | 95 passed, 7 skipped |
| End-to-end, `database` rules | 147 passed |
| End-to-end, `keycloak` rules with the stand-in | 147 passed |
| End-to-end, `shadow` rules | 147 passed |
| Real Keycloak, running API and worker | 42 of 42 checks |
| Backend lint and type check | Clean |
| Frontend type check and build | Clean |

Skipped: one file that needs a local container, and seven cases that apply only under Keycloak rules. The frontend has no lint or test script.

Accounts, roles, memberships and organizations were compared before and after: identical. All temporary accounts, organizations and files were removed.

## Required scenarios

Integration tests run for an Academy and for a Corporate.

| # | Scenario | Covered by |
|---|---|---|
| 1 to 6 | Applicant, Platform Admin, Support, Finance Administrator, Academy Owner and Corporate Owner cannot approve | End-to-end; the applicant also with a real Keycloak token |
| 7 | Only a Super Admin approves | End-to-end: role needed in the token and in VCS |
| 8 | Private documents are isolated | End-to-end with the real store, including a direct storage address; real Keycloak |
| 9 | An applicant cannot set Approved | End-to-end |
| 10, 11 | Rejected and withdrawn applications cannot be approved | Unit, integration |
| 12 | Simultaneous approve and reject | Integration |
| 13 | Duplicate submissions | Integration |
| 14, 15 | No duplicate identities or memberships | Integration, real Keycloak |
| 16 | Failed activation recovers | Integration; real Keycloak, by the running worker |
| 17 | Failed notification recovers | Integration |
| 18 | Internal notes stay hidden | Integration, end-to-end |
| 19 | Existing memberships and roles stay | Integration; comparison before and after |
| 20, 21 | Candidate access | End-to-end; first sign-in on the real Keycloak |
| 22 | Direct API calls do not bypass the screens | End-to-end |

## Check on the real Keycloak

Three temporary people signed in on Keycloak's own page. For each kind: draft, upload, submit, information requested, document replaced, resubmitted, approved, Owner group present, group in a new token, workspace opened, and all six applicant emails in Mailpit.

For the Academy, the approval ran with a wrong Keycloak secret. The decision was kept, the workspace stayed closed, and the running worker opened it later.

## Browser check

Headless Chrome with the real API and database, and only the sign-in replaced: the whole path of an application on both sides, including replacing a document, internal notes, approval and rejection; Platform Admin's read-only queue; Platform Support refused; dashboard, organization pages, and two phone-sized pages. No errors in the console.

Found and fixed: the applicant page stopped the whole app from loading; switching tabs reloaded the page; error messages appeared out of view; labels were cut off.

## Not covered

- **A Super Admin deciding with a real Keycloak token.** This would have meant giving a temporary account the highest role in the real Keycloak, so the reviewer's steps ran through the application's own services instead. The same routes are tested over HTTP with test tokens. Your first review covers this.
- **Keycloak's registration form.** Temporary accounts were created directly in Keycloak. This milestone did not change registration.
- **In the browser:** withdrawing, downloading, "Try again now", and submitting the form that registers an application for someone else. The backend tests cover the first three.

## Test runs and a running worker

A worker that is running for development used to take the tests' jobs and make some tests fail at random. Test runs now use their own queue names (`QUEUE_PREFIX`), and remove them afterwards.
