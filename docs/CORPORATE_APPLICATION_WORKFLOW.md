# Corporate Application Workflow

General rules are in [Organization Application Approval](ORGANIZATION_APPLICATION_APPROVAL.md). This page lists what is specific to a Corporate.

1. The applicant chooses **Corporate** at `/apply/organization` and enters the legal name. This creates a draft.
2. They fill in the details. A *Corporate code* is required and must be unique. *Number of employees* is optional.
3. They add the business registration document and submit. VCS creates a Corporate with status `pending_approval`.
4. Review, requests and decision work exactly as for an Academy.
5. On approval the applicant becomes **Owner**. The Corporate changes to `active` once Keycloak has confirmed the group `/corporates/{id}/Owner`.

| Application | Corporate |
|---|---|
| Draft | Does not exist |
| Submitted to Resubmitted | `pending_approval` |
| Approved, waiting for Keycloak | `pending_approval` |
| Approved and open | `active` |
| Rejected | `rejected` |
| Withdrawn after submitting | `withdrawn` |

## Changed from before

A Corporate used to have no application: only an "Approve" button on the organization, with no rejection, questions, documents or history. It now uses the same application, tables and screens as an Academy. The migration creates an application for any Corporate that was still waiting; on the existing database there was none.
