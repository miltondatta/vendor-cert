# Organization Application Approval

How an Academy or a Corporate joins VCS. A person applies, a Super Admin decides, and the workspace opens only after approval and once Keycloak has confirmed the Owner.

Details per topic: [Academy](ACADEMY_APPLICATION_WORKFLOW.md), [Corporate](CORPORATE_APPLICATION_WORKFLOW.md), [who may decide](SUPER_ADMIN_APPROVAL_AUTHORIZATION.md), [opening the workspace](ORGANIZATION_ACTIVATION_PROVISIONING.md), [API](ORGANIZATION_APPLICATION_API.md), [tests](ORGANIZATION_APPLICATION_TEST_REPORT.md).

## Statuses

Two stored names are older than this milestone and were kept.

| Shown as | Stored as | Meaning |
|---|---|---|
| Draft | `draft` | Only the applicant sees it. No organization exists |
| Submitted | `pending_review` | Waiting for a reviewer |
| Under review | `under_review` | A Super Admin has started |
| Information requested | `more_info_required` | The applicant can edit again |
| Resubmitted | `resubmitted` | Back in the queue |
| Approved | `approved` | Final |
| Rejected | `rejected` | Final |
| Withdrawn | `withdrawn` | Final |

## Allowed changes

| From | To | By |
|---|---|---|
| Draft | Submitted, Withdrawn | Applicant |
| Submitted | Withdrawn | Applicant |
| Submitted, Resubmitted | Under review | Super Admin |
| Under review | Information requested, Approved, Rejected | Super Admin |
| Information requested | Resubmitted | Applicant |

Nothing else is possible. The table is in `application-policy.ts` and is checked while the application's row is locked, so two decisions at the same moment cannot both succeed. A decision also names the submission it is about; if the applicant has sent a newer one, it is refused.

A rejected application cannot be reopened. The applicant starts a new one. Reopening would need its own audited workflow, which was not requested.

## Submitting

- The applicant must be signed in and have a verified email address.
- Required: legal name, contact name, email and phone, address, country, business registration number, a business registration document, and for a Corporate its code.
- Each person can have one open application of each kind. The database enforces this.
- The first submission creates the organization in a closed state. Nobody can use it, and the applicant gets no role yet.
- Every submission keeps a copy of the details and the list of documents, so earlier versions stay readable.

## Documents

PDF, PNG or JPEG, up to 10 MB each and 20 per application. The file's content is checked, not only its name. Files are in the existing private object storage and are only sent through the backend, after an access check. There are no direct links. Replaced files are kept once they were submitted.

## Three kinds of text

| Text | Applicant sees it |
|---|---|
| Request for information, note on a document | Yes |
| Reason for a rejection | Yes |
| Internal note | No |

## Notifications

In the app and by email, through the existing queue. They name the organization and the reference and link to VCS. They never contain what a reviewer or applicant wrote.

| Event | To |
|---|---|
| Submitted, review started, information requested, resubmitted, approved, rejected, workspace open | Applicant |
| Application waiting, activation failed | Every active Super Admin |

They are stored together with the change and sent afterwards, so a mail problem never undoes a decision. Failed mails are retried, and the worker picks up any that never reached the queue. These notifications cannot be switched off.

## Screens

- `/apply/organization`: apply, follow the status, answer requests, withdraw. Also in the account menu.
- `/admin/applications`: the queue, with search, filters, sorting and pages; and one page per application. The old address `/admin/academies` still works.
