# Organization Membership Test Report

Run on 2026-12-29 against the existing PostgreSQL, Redis and Mailpit.

**Not tested: the real Keycloak.** This machine has no provisioning client or Keycloak administrator credentials. Group changes were tested with a stand-in that behaves like Keycloak's API. What is left to check is under "Still to do".

## Results

| Suite | Result |
|---|---|
| Unit and integration, except `identity-security` | 608 passed, 1 skipped |
| `identity-security`, run alone | 95 passed, 7 skipped |
| End-to-end, `database` rules | 141 passed |
| End-to-end, `shadow` rules | 141 passed |
| End-to-end, `keycloak` rules with the stand-in | 141 passed |
| Backend lint, type check, build; formatting of the changed files | Clean |
| Frontend type check and build | Clean |
| Database schema against `schema.prisma` | No difference |
| `npm run validate:data`, `npm run validate:workflows` | **Fail**, exactly as on the last commit |

New in this milestone, and included above: 42 integration and 8 end-to-end tests. Each case runs for an Academy and for a Corporate.

Skipped: one file that needs a local container, and seven cases that apply only under Keycloak rules. The frontend has no lint or test script.

Existing data was compared before and after all runs: unchanged. Test audit entries remain because the audit table is append-only, and test emails remain in Mailpit.

## Required cases

| # | Case | Covered by |
|---|---|---|
| 1, 2, 4, 5 | Owners and administrators manage members | Integration, end-to-end |
| 3, 6 | Academy Manager and HR cannot exceed their authority | Integration: role hierarchy |
| 7 | No platform roles from an organization | Integration: refused with 400 |
| 8, 9 | Several Academies, several Corporates | Integration: two organizations of each kind |
| 10 | An Academy and a Corporate together | Browser: suspended in one, still active in the other |
| 11 | No duplicate identity for an existing user | Integration |
| 12 | Invitation and acceptance | Integration; end-to-end with the link from the real email |
| 13, 14 | Expiry, revocation, replay | Integration |
| 15 | No duplicate membership | Integration, with simultaneous requests |
| 16 | Suspension ends access | End-to-end: the same unexpired token is refused |
| 17, 18 | Account and other organizations unaffected | Integration |
| 19 | An active Owner always remains | Integration |
| 20 | Provisioning failures can be retried | Integration, stand-in |
| 21 | Audit entries | Integration, end-to-end |
| 22 | Direct API calls cannot bypass the screens | End-to-end |
| 23 | Existing workflows | Full regression in three modes. Real Keycloak sign-in was not exercised |

## Browser check

Headless Chrome with the real API and database, temporary people, and only the Keycloak sign-in replaced: member list, adding an existing person, change role, suspend, history, invitations, accepting, handing over and accepting ownership, role matrix, Corporate with an HR account, an invalid link, and two phone-sized pages. No console errors.

Not tried in the browser: inviting an address without an account, remove, deactivate, reactivate, resend, revoke, decline, "Try now", and choosing between several organizations. All but the last are covered by backend tests.

Found and fixed: unreadable brand name on the invitations page, a stray scroll bar on the tabs, unclear breadcrumbs.

## Still to do on the real Keycloak

1. Accept an invitation: the group appears, and a new token lists it in `vcs_groups`.
2. Suspend and reactivate: the group goes and returns.
3. Transfer ownership: both people's groups change.
4. Open an emailed link signed out, sign in, and land on the invitation.
