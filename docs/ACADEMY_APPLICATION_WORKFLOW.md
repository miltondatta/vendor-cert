# Academy Application Workflow

General rules are in [Organization Application Approval](ORGANIZATION_APPLICATION_APPROVAL.md). This page lists what is specific to an Academy.

1. The applicant chooses **Academy** at `/apply/organization` and enters the legal name. This creates a draft.
2. They fill in the details. *Type of Academy* is optional and exists only here.
3. They add the business registration document and submit. VCS creates an Academy with status `pending`.
4. A Super Admin starts the review, checks each document and decides.
5. If something is missing, the application goes back to the applicant and returns as Resubmitted.
6. On approval the applicant becomes **Academy Owner**. The Academy changes to `active` once Keycloak has confirmed the group `/academies/{id}/Owner`.

| Application | Academy |
|---|---|
| Draft | Does not exist |
| Submitted to Resubmitted | `pending` |
| Approved, waiting for Keycloak | `pending` |
| Approved and open | `active` |
| Rejected | `rejected` |
| Withdrawn after submitting | `withdrawn` |

The Academy profile is filled from the last submission.

## Changed from before

- Approval opens the Academy. The separate "Activate" step after approval is gone; "Activate" now only ends a suspension.
- The onboarding routes for a pending Academy are gone. The applicant uses the application page, which needs no role.
