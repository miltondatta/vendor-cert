# Organization Application API

All paths start with `/api/v1`. Every route needs a valid Keycloak token. Answers use the usual `{ success, data }` envelope.

## For the applicant: `/me/organization-applications`

Every route works only on the caller's own applications; others answer 404.

| Method and path | Does |
|---|---|
| `GET /` | Lists my applications |
| `POST /` | Creates a draft: `kind` (`academy` or `corporate`), `organizationName`, and any other detail |
| `GET /:id` | Details, what is missing, documents, submissions, history |
| `PATCH /:id` | Changes details, in Draft or Information requested |
| `POST /:id/submit` | Submits or resubmits; optional `message` |
| `POST /:id/withdraw` | Withdraws, in Draft or Submitted |
| `POST /:id/documents` | Uploads: `file`, `category`, optional `replacesDocumentId` |
| `DELETE /:id/documents/:documentId` | Removes a document |
| `GET /:id/documents/:documentId/content` | Downloads a document |

Document categories: `registration` (required), `tax`, `accreditation`, `address`, `other`.

## For reviewers: `/platform-admin/organization-applications`

Reading needs the permission `academy.approve`. Routes marked **SA** also need a Super Admin.

| Method and path | Does |
|---|---|
| `GET /` | Queue. `search`, `kind`, `status`, `submittedFrom`, `submittedTo`, `sort`, `order`, `page`, `pageSize` |
| `GET /summary` | Number per status, and approved organizations that are not open |
| `POST /` | Registers an application for `applicantUserId`; needs `academy.manage` |
| `GET /:id` | Everything about one application, with `canDecide` and `approvalBlockers` |
| `GET /:id/history` | Timeline; internal notes and audit entries only for a Super Admin |
| `GET /:id/activation` | Whether the organization is open |
| `POST /:id/start-review` | **SA** |
| `POST /:id/request-information` | **SA** `version`, `reason` |
| `POST /:id/approve` | **SA** `version` |
| `POST /:id/reject` | **SA** `version`, `reason` |
| `POST /:id/activation/retry` | **SA** |
| `POST /:id/notes` | **SA** `text` |
| `PATCH /:id/documents/:documentId` | **SA** `status` (`verified` or `needs_replacement`), `note` |
| `GET /:id/documents/:documentId/content` | **SA** Downloads; recorded in the audit trail |

`version` is the submission the reviewer has looked at. Reasons need at least 10 characters.

`sort` accepts `submittedAt`, `updatedAt`, `organizationName` and `status`.

## Errors

| Status | When |
|---|---|
| 400 | Invalid or unknown fields, a file that is not allowed, or submitting while something is missing |
| 403 | Not a Super Admin, a conflict of interest, or an unverified email address |
| 404 | Unknown, or not the caller's |
| 409 | Not possible in this status, a newer submission exists, already decided, not ready for approval, or a duplicate |
| 429 | Too many requests |

## Removed

| Old route | Use instead |
|---|---|
| `POST /academies/apply`, `POST /corporate/apply` | `POST /me/organization-applications` |
| Academy onboarding routes | The applicant routes above |
| Decision routes under `/platform-admin/academies` and `/platform-admin/corporate` | The reviewer routes above |

Changed answers: the dashboard overview has one `pendingApplications` for both kinds; Academy and Corporate details list their `applications`; Academy history is a plain list, like Corporate history.
