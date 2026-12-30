# API Specification

Design exercise only — nothing in this document is implemented (business rule §7: "Do not implement these APIs"). Base path `/api/v1`. Companion: `DATABASE_DESIGN.md` (entities), `RBAC_DESIGN.md` (the permission strings referenced in every "Required permission" column), `MILESTONE_01_ARCHITECTURE_DECISIONS.md` (Decisions 1, 3, 4 reflected below).

**Revision note (2026-12-25):** Corporate is now a full, required API section (§21), not a single footnote row. §3 adds the active-context resolution endpoint (Decision 1/3). §8 reflects the unified `certifications` entity. §17 reflects the shared Academy/Corporate subscription model (Decision 4).

## 0. Conventions

- **Auth header:** `Authorization: Bearer <jwt>` on every route except `POST /auth/*` and public marketplace reads.
- **Pagination:** `?page=1&pageSize=20` (default 20, max 100). Response envelope:
  ```json
  { "data": [ /* items */ ], "pagination": { "page": 1, "pageSize": 20, "total": 134, "totalPages": 7 } }
  ```
- **Filtering:** `?filter[status]=published&filter[academyId]=aca_123` (exact match); range filters `?filter[createdAt][gte]=2026-01-01`.
- **Sorting:** `?sort=-createdAt,name` (`-` prefix = descending).
- **Errors:** uniform envelope, HTTP status carries the category:
  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "questionCount must be between 1 and 200",
               "details": [{ "field": "questionCount", "issue": "max 200" }], "requestId": "req_8f2a..." } }
  ```
  | HTTP | `code` | Meaning |
  |---|---|---|
  | 400 | `VALIDATION_ERROR` | Payload failed schema validation |
  | 401 | `UNAUTHENTICATED` | Missing/expired token |
  | 403 | `FORBIDDEN` | Authenticated but lacks the permission or tenant ownership |
  | 404 | `NOT_FOUND` | Resource doesn't exist or isn't visible to this tenant (never distinguishes the two, to avoid leaking existence across tenants) |
  | 409 | `CONFLICT` | e.g. publishing an already-published template version, duplicate entitlement |
  | 422 | `IMMUTABLE` | Attempted write to a published/superseded template or examination version |
  | 429 | `RATE_LIMITED` | — |
  | 500 | `INTERNAL_ERROR` | — |

## 1. Authentication

| Endpoint | Method | Purpose | Auth | Permission |
|---|---|---|---|---|
| `/auth/register` | POST | Create a candidate account | None | — |
| `/auth/academy-registration` | POST | Submit an Academy application (creates pending academy + application) | None | — |
| `/auth/corporate-registration` | POST | Submit a Corporate account application | None | — |
| `/auth/login` | POST | Password login, returns access+refresh tokens | None | — |
| `/auth/refresh` | POST | Rotate refresh token | Refresh cookie | — |
| `/auth/logout` | POST | Revoke current session | Bearer | — |
| `/auth/mfa/verify` | POST | Complete MFA challenge | Partial session token | — |
| `/auth/sessions` | GET | List the caller's active sessions | Bearer | `self` |
| `/auth/sessions/:id` | DELETE | Revoke one session | Bearer | `self` |

**Example — `POST /auth/login`**
```json
// Request
{ "email": "amara@example.com", "password": "•••••••" }
// 200 response
{ "data": { "accessToken": "eyJ...", "expiresIn": 900,
            "user": { "id": "usr_amara", "contexts": [
              { "type": "candidate" },
              { "type": "academy", "academyId": "aca_2010", "role": "Instructor" },
              { "type": "corporate", "corporateId": "cor_5001", "role": "hr" }
            ] } } }
// MFA required: 200 with { "data": { "mfaRequired": true, "mfaToken": "mfa_..." } }
```
**Multi-context note (Decision 1/3):** `contexts` lists every tenant membership the user holds, since one `users` row may now be an Academy Instructor in one academy, a Candidate, and a Corporate HR user simultaneously (`RBAC_DESIGN.md` §3). The client selects which context a request targets by addressing that tenant's id in the URL path (`/academies/:academyId/...`, `/corporate/:corporateId/...`); the server never infers "the" tenant from the token alone.

## 2. User Management

| Endpoint | Method | Purpose | Auth | Permission |
|---|---|---|---|---|
| `/users` | GET | List platform users (paginated, filterable by type/status) | Bearer | `user.view` |
| `/users/:id` | GET | User detail | Bearer | `user.view` or `self` |
| `/users` | POST | Platform Admin creates a user | Bearer | `user.create` |
| `/users/:id` | PATCH | Update profile/status | Bearer | `user.update` or `self` (limited fields) |
| `/users/:id` | DELETE | Deactivate (soft) | Bearer | `user.delete` |
| `/users/import` | POST | Bulk CSV import | Bearer | `user.create` |

## 3. RBAC

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/roles` | GET/POST | List/create roles (platform or academy-custom, scope-filtered) | `role.manage` |
| `/roles/:id` | PATCH/DELETE | Update/retire a role | `role.manage` |
| `/roles/:id/permissions` | PUT | Replace a role's permission set | `role.manage` |
| `/permissions` | GET | List the permission catalogue (reference data) | any authenticated |
| `/academies/:academyId/members/:userId/roles` | PUT | Assign a role to an academy member | `team.manage` |
| `/corporate/:corporateId/employees/:userId/roles` | PUT | Assign a role to a corporate employee | `admins` (corporate) |
| `/me/contexts` | GET | List every tenant membership the caller holds (platform/academy/corporate/candidate) — the server-resolved source of truth behind the login response's `contexts` array (`RBAC_DESIGN.md` §3) | `self` |

## 4. Academy Management

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/academies` | GET | List academies (admin: all; public: approved only) | `academy.view` / public |
| `/academies/:id` | GET | Academy profile | public (approved fields) / `academy.view` (full) |
| `/academies/:id` | PATCH | Update profile | `academy.manage` (own academy only) |
| `/academies/:id/approve` | POST | Approve a pending academy | `academy.approve` |
| `/academies/:id/suspend` | POST | Suspend | `academy.suspend` |
| `/academies/:id/members` | GET/POST | List/invite team members | `team.view` / `team.manage` |
| `/academies/:id/members/:memberId` | PATCH/DELETE | Update role/remove member | `team.manage` |
| `/academies/:id/applications` | GET | Verification queue (admin) | `academy.approve` |
| `/academies/applications/:id/checklist` | PATCH | Update review checklist | `academy.approve` |
| `/academies/:id/settings` | GET/PATCH | Workspace settings | `org.settings` |

**Example — `POST /academies/:id/approve`**
```json
// Request
{ "checklist": { "identity": true, "registration": true, "contact": true, "website": true, "documents": true, "industry": true, "profile": true } }
// 200 response
{ "data": { "id": "aca_2001", "status": "active", "approvedAt": "2026-12-24T10:00:00Z" } }
// 409 if checklist incomplete: { "error": { "code": "CONFLICT", "message": "All 7 checklist items must be confirmed before approval" } }
```

## 5. Industry Taxonomy

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/taxonomy/industries` | GET/POST | List/create industries | public / `taxonomy.manage` |
| `/taxonomy/industries/:id` | PATCH/DELETE | Update/retire | `taxonomy.manage` |
| `/taxonomy/categories`, `/taxonomy/subcategories` | GET/POST/PATCH/DELETE | Same pattern, nested under `industryId`/`categoryId` | public read / `taxonomy.manage` write |

## 6. Certification Authorities

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/authorities` | GET/POST | List/create (business rule §2.5–6: distinct from Academies) | public / `authority.manage` |
| `/authorities/:id` | GET/PATCH/DELETE | Detail/update/retire | public / `authority.manage` |

## 7. Certification Templates

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/certifications` | GET/POST | List/create certification catalogue entries | public / `certification.manage` |
| `/certifications/:id/templates` | GET/POST | List/create templates for a certification | public / `certification.template.create` |
| `/templates/:id/versions` | GET/POST | List/create a new draft version | public / `certification.template.create` |
| `/templates/versions/:id` | GET/PATCH | Detail / edit fields (**rejected with 422 `IMMUTABLE` if published/superseded**) | public / `certification.template.create` |
| `/templates/versions/:id/verify-field` | POST | Mark one field human-verified | `certification.template.verify` |
| `/templates/versions/:id/submit` | POST | Draft → Needs Review | `certification.template.create` |
| `/templates/versions/:id/publish` | POST | Needs Review/Verified → Published (supersedes prior published version) | `certification.template.publish` |
| `/templates/versions/:id/discovery` | POST | Launch an AI Blueprint Discovery research job | `certification.template.create` |
| `/discovery-jobs/:id` | GET | Poll job status | `certification.template.create` |

**Example — `POST /templates/versions/:id/publish`**
```json
// 200 response
{ "data": { "id": "ver_ccna_v2", "status": "published", "publishedAt": "2026-12-24T10:05:00Z", "supersedesVersionId": "ver_ccna_v1" } }
// 422 if an unverified known-value field remains:
{ "error": { "code": "VALIDATION_ERROR", "message": "2 fields require human verification before publishing",
  "details": [{ "field": "domains.DOM-1.weight", "issue": "needs-verification" }] } }
```

## 8. Certification Management (Academy-authored)

**Refined:** `/academies/:id/certifications` now reads/writes rows in the single, unified `certifications` table (`DATABASE_DESIGN.md` §2.A) scoped to `owner_type='academy' AND academy_id=:id` — an Academy can never reach a platform-owned certification row or its template versions through this endpoint, even by id guessing (`404`, not `403`, per the error-envelope convention in §0).

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/academies/:id/certifications` | GET/POST | Academy-owned certification records for Custom certifications (business rule §2.12) | `certification.view` / `certification.create` |
| `/academies/:id/examinations` | GET/POST | List/create examinations (Standard: `certificationId` resolves to a platform-owned row + `templateVersionId`; Custom: `certificationId` resolves to an academy-owned row, no template) | `examination.view` / `examination.create` |
| `/examinations/:id` | GET/PATCH | Detail / edit draft | `examination.view` / `examination.create` |
| `/examinations/:id/submit` | POST | Draft → In Review | `examination.create` |
| `/examinations/:id/publish` | POST | Approved → Published | `examination.publish` |
| `/examinations/:id/versions` | GET | Version history (immutable once published) | `examination.view` |

## 9. Question Banks

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/academies/:id/question-banks` | GET/POST | List/create banks | `qb.view` / `qb.manage` |
| `/question-banks/:id` | GET/PATCH/DELETE | Detail/update/archive | `qb.view` / `qb.manage` |
| `/question-banks/:id/import` | POST | Bulk import (CSV/XLSX) | `qb.manage` |

## 10. Question Management

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/question-banks/:id/questions` | GET/POST | List/create questions | `question.view` / `question.create` |
| `/questions/:id` | GET/PATCH | Detail / edit (creates a new draft version if already approved) | `question.view` / `question.update` |
| `/questions/:id/submit` | POST | Draft → In Review | `question.create` |
| `/questions/:id/review` | POST | Approve/reject/request-changes (reviewer ≠ author, enforced server-side) | `question.review` |
| `/questions/:id/usage` | GET | Exams this question (any version) is attached to | `question.view` |

**Example — `POST /questions/:id/review`**
```json
// Request
{ "decision": "changes_requested", "note": "Option C is ambiguous; clarify wording." }
// 403 if actor_id === question.author_id:
{ "error": { "code": "FORBIDDEN", "message": "A reviewer cannot approve their own question" } }
```

## 11. Mock Examinations

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/examinations/:id/questions` | GET/POST/DELETE | Attach/detach questions (pins current approved version) | `exam.manage` |
| `/examinations/:id/pools` | PUT | Configure randomized pool per domain/section | `exam.manage` |
| `/examinations/:id/evaluation` | PUT | Scoring/evaluation configuration | `exam.manage` |
| `/examinations/:id/availability` | PUT | Scheduling, access windows, eligibility | `exam.manage` |
| `/examinations/:id/validate` | POST | Run the blocking validation checklist (no-publish-with-errors, §8 security note) | `exam.manage` |

**As implemented (Phase 3A).** These paths replace the planned examination rows in this document. All start with `/academies/:academyId/examinations`; `V` stands for `/:id/blueprints/:versionId`. Every request is checked for permission in that Academy, and every query is limited to it.

| Path | Method | Purpose | Permission |
|---|---|---|---|
| `/` | GET | List: `page`, `pageSize`, `q`, `stage`, `examinationType` | `examination.view` |
| `/summary` | GET | Number of examinations per stage | `examination.view` |
| `/:id`, `/:id/preview`, `/:id/history`, `/:id/review-readiness` | GET | Detail, preview, history, and whether someone can review it | `examination.view` |
| `/options` | GET | Certifications and scoring methods to choose from | `examination.create` |
| `/` | POST | Create with the settings of version 1 (`blueprint`) | `examination.create` |
| `/from-template/:templateId/versions/:templateVersionId` | GET | What a draft from exactly this template version (official, or the Academy’s own) starts with, the origin of each value, what is not taken over and what is missing | `examination.create` |
| `/from-template` | POST | Create a draft from exactly this version: `templateId`, `templateVersionId`, the details, and the Academy’s own `settings`; optionally `format` (`full`, `short`, `domain`), `allocation` (`domain` with `questions` or `marks`), `marksPerQuestion`, `drawFromBankIds` | `examination.create` |
| `/from-template/plan` | POST | The same choices without creating anything: questions needed, usable and missing per domain, totals, `errors`, `valid`, usable `banks` | `examination.create` |
| `V/save-as-template` | POST | Save the settings and structure of a version as a new template draft of the Academy (`title`); `notIncluded` names what is left out | `exam.manage` |
| `V/template` | GET | The template snapshot of a version and the origin of each setting, or `{ "linked": false }` | `examination.view` |
| `/:id` | PATCH | Change the details of a draft | `exam.manage` |
| `/:id/submit-review`, `/:id/withdraw-review` | POST | Submit, take back | `exam.manage` |
| `/:id/approve`, `/:id/reject`, `/:id/request-revision` | POST | Review decision | `exam.grade` |
| `/:id/publish`, `/:id/unpublish` | POST | Publish, withdraw for good | `examination.publish` |
| `/:id/dates` | PATCH | End date and enrolment deadline of the published version | `examination.publish` |
| `/:id/deactivate`, `/:id/activate`, `/:id/archive` | POST | Suspend, resume, archive | `exam.manage` |
| `/:id/blueprints`, `V`, `V/validation` | GET | Versions, one version, completeness check | `examination.view` |
| `/:id/blueprints`, `V/clone` | POST | New version, empty or copied | `exam.manage` |
| `V` | PATCH | Change the settings | `exam.manage` |
| `V/sections`, `V/questions` | GET | Sections; chosen questions and draw rules | `examination.view` |
| `V/sections`, `V/sections/:sectionId` | POST, PATCH, DELETE | Edit sections | `exam.manage` |
| `V/questions/available`, `V/questions/sources` | GET | Published questions and banks to choose from | `exam.manage` |
| `V/questions`, `V/questions/bulk`, `V/questions/:allocationId` | POST, PATCH, DELETE | Edit chosen questions and draw rules | `exam.manage` |

`expectedUpdatedAt` in a change or decision refers to the state the person saw. If someone changed it since, the answer is 409.

Official templates are read at `/academies/:academyId/exam-templates` (`examination.view`): `/` lists published templates (`page`, `pageSize`, `q`, `authorityId`, `certificationId`, `categoryId`, `domain`), `/filters` gives the choices for these filters, and `/:id` gives one template with its structure and its selectable `versions`. A version that is unknown, unreleased or of another template is answered with 404. One that was replaced, suspended, withdrawn or is not in effect is answered with 409 and the reason, and never exchanged for a newer one. The server reads the template itself; template content in a request is refused. No endpoint changes a snapshot. `/:id/impact` compares the versions the Academy uses with the newest one and lists its examinations and templates based on them.

**Templates of the Academy (Phase 3B).** All paths start with `/academies/:academyId/my-templates`. A template of another Academy is answered with 404. The owner, the kind and the official source are never accepted from a request and never change. Every change is audited.

| Path | Method | Purpose | Permission |
|---|---|---|---|
| `/` | GET | List: `page`, `pageSize`, `q`, `kind` (`academy_custom`, `academy_adapted`), `status`, `certificationId` | `examination.view` |
| `/` | POST | Start a custom template: `title`, `certificationId` | `exam.manage` |
| `/adapt` | POST | Copy a published official version: `title`, `templateId`, `templateVersionId` | `exam.manage` |
| `/:id`, `/:id/history`, `/:id/comparison` | GET | Detail with versions; history; comparison with the official source and its newest version | `examination.view` |
| `/:id` | PATCH | Rename | `exam.manage` |
| `/:id/archive`, `/:id/restore` | POST | Archive (optional `reason`), restore | `exam.manage` |
| `/:id/dismiss-update` | POST | No further reminder of one newer official version (`versionId`) | `exam.manage` |
| `/:id/versions` | POST | New draft copied from a version (`fromVersionId`) | `exam.manage` |
| `/:id/versions/:versionId` | GET | One version with the origin of each value, and what prevents publication | `examination.view` |
| `/:id/versions/:versionId` | PATCH | Change a draft | `exam.manage` |
| `/:id/versions/:versionId/publish` | POST | Publish a draft; the version published before is superseded | `exam.manage` |

Notifications: `certification_template.new_version`, `.suspended`, `.retired` and `.unavailable` go to the staff of Academies that use the version, once for each event.

## 12. Candidate Management

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/candidates/me` | GET/PATCH | Own profile | `self` |
| `/candidates/:id/entitlements` | GET | My Exams | `self` or `candidate.manage` (academy/admin support view) |
| `/candidates/:id/study-plan` | GET/POST/PATCH | Study planner sessions/goals | `self` |
| `/candidates/:id/wishlist` | GET/POST/DELETE | Wishlist | `self` |

## 13. Examination Execution

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/entitlements/:id/attempts` | POST | Start a new attempt (rejects if no attempts remain or outside access window) | `self` |
| `/attempts/:id` | GET | Resume — returns remaining questions/time, never previously-seen answer keys | `self` |
| `/attempts/:id/responses` | PUT | Autosave an answer (idempotent per question) | `self` |
| `/attempts/:id/submit` | POST | Finalize; locks further writes, enqueues evaluation | `self` |
| `/attempts/:id/heartbeat` | POST | Server-side timer sync (closes the frontend's client-clock gap) | `self` |

**Example — `POST /entitlements/:id/attempts`**
```json
// 200 response
{ "data": { "attemptId": "att_90001", "examinationVersionId": "ver_ccna_v2", "durationMinutes": 120,
            "sections": [{ "id": "sec_1", "questionCount": 20 }], "serverStartedAt": "2026-12-24T10:10:00Z" } }
// 409 if entitlement exhausted: { "error": { "code": "CONFLICT", "message": "No attempts remaining on this entitlement" } }
```

## 14. Examination Evaluation

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/attempts/:id/result` | GET | Result once evaluated (score, domain breakdown, pass/fail) | `self` |
| `/attempts/:id/manual-review` | POST | Grader scores an essay/short-answer item | `exam.grade` |
| `/examinations/:id/performance` | GET | Aggregate pass-rate/score analytics for the academy | `examination.view` |

## 15. Purchases

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/cart` | GET/PUT | Session cart (guest or signed-in) | public/`self` |
| `/orders` | POST | Checkout. `buyerType` (`candidate`/`corporate`) + `buyerId` in the request body select who the order belongs to (`DATABASE_DESIGN.md` §8); a candidate checkout creates entitlements directly, a corporate checkout creates `corporate_entitlement_units` for later assignment (§21) | `self` (candidate) / `buy` (corporate) |
| `/orders/:id` | GET | Order detail/invoice | `self` (buyer) |

## 16. Payments

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/payments/webhook` | POST | Gateway callback. Signature-verified (`SECURITY_REQUIREMENTS.md` §12) **and** idempotency-checked against `processed_webhook_events` before any side effect runs (`DATABASE_DESIGN.md` §2.C) — a duplicate delivery returns 200 with no reapplied effect | webhook signature, no user auth |
| `/transactions` | GET | Platform ledger (admin) / academy's own (academy); every row traces to one `orderLineId` | `financial.view` |
| `/refunds` | POST | Initiate a refund | `financial.manage` |

## 17. Subscriptions

**Refined (Decision 4 — shared architecture, policy deferred):** one subscription engine serves both Academy and Corporate tenants.

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/subscription-plans` | GET/POST | Catalogue (admin-managed), `audience` field selects `academy` or `corporate` | public / `plan.manage` |
| `/academies/:id/subscription` | GET/PUT | Current plan, upgrade/downgrade | `academy.manage` |
| `/corporate/:id/subscription` | GET/PUT | Current plan, upgrade/downgrade (same engine, `subscriberType='corporate'`) | `org.settings` (corporate) |
| `/subscriptions/:id/history` | GET | Status-transition history (`subscription_history`) | owning tenant's manage permission |
| `/academies/:id/feature-entitlements`, `/corporate/:id/feature-entitlements` | GET | Resolved feature flags | `academy.manage` / `org.settings` |

**Explicitly out of scope for these endpoints (Decision 4):** billing-cycle/proration behavior on upgrade/downgrade, grace periods on `past_due`, cancellation refund amounts, tax calculation. The `PUT` endpoints above change `subscriptions.plan_id`/`status` and let the deferred policy be designed in the finance milestone (`BACKEND_MILESTONE_PLAN.md` M11) without this document guessing at it.

## 18. Financial Management

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/commission-rules` | GET/POST/PATCH | Rule engine CRUD | `financial.manage` |
| `/academies/:id/payouts` | GET/POST | Request/list payouts | `fin.view` / `fin.manage` |
| `/payouts/:id/decision` | POST | Admin approves/rejects/holds | `financial.manage` |
| `/invoices/:id` | GET | Download (pre-signed S3 URL) | `self`/`fin.view` |

## 19. Analytics

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/academies/:id/analytics` | GET | Sales + exam performance rollup | `an.view` |
| `/candidates/:id/performance` | GET | Score history, domain strengths | `self` |
| `/candidates/:id/readiness` | GET | Readiness report for a certification | `self` |
| `/admin/analytics` | GET | Platform-wide KPIs | `reports.view` |

## 20. Notifications

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/notifications` | GET | My notifications, paginated | `self` |
| `/notifications/:id/read` | POST | Mark read | `self` |
| `/notifications/preferences` | GET/PUT | Channel preferences (email/in-app) | `self` |

## 21. Corporate Management — **required (Decision 1), full section**

| Endpoint | Method | Purpose | Permission |
|---|---|---|---|
| `/corporate` | GET/POST | List (admin) / register a corporate account | `academy.view`-equivalent (admin) / none (registration) |
| `/corporate/:id` | GET/PATCH | Profile detail/update | `org.settings` (own account) |
| `/corporate/:id/departments` | GET/POST | List/create departments | `emp.view` / `dept.manage` |
| `/corporate/:id/departments/:deptId` | PATCH/DELETE | Update/archive | `dept.manage` |
| `/corporate/:id/employees` | GET/POST | List/add employees. **`POST` requires an existing or new `users` row — never creates a parallel corporate-only identity** (`DATABASE_DESIGN.md` §10); if the email matches an existing user, the new `corporate_employees` row links to it directly | `emp.view` / `emp.manage` |
| `/corporate/:id/employees/:employeeId` | GET/PATCH/DELETE | Detail/update/deactivate | `emp.view` / `emp.manage` |
| `/corporate/:id/employees/import` | POST | Bulk CSV import | `emp.manage` |
| `/corporate/:id/entitlement-units` | GET | Purchased units awaiting/under assignment | `monitor` |
| `/corporate/:id/assignments` | GET/POST | List / assign a unit to an employee — **on success, creates exactly one `entitlements` row for that employee's `user_id`** (`DATABASE_DESIGN.md` §10 mechanism) | `monitor` / `assign` |
| `/corporate/:id/assignments/:assignmentId` | GET/PATCH | Detail / revoke-or-extend | `assign` |
| `/corporate/:id/campaigns` | GET/POST | Grouped assignment drives | `campaign` |
| `/corporate/:id/analytics` | GET | Assignment/completion rollup (`corporate_analytics`) | `analytics` |
| `/corporate/:id/reports/:reportId` | GET | Named report (directory, completion, utilization, …) | `reports` |
| `/corporate/:id/finance` | GET | Corporate financial reporting — own spend, invoices, entitlement utilization (distinct from Academy earnings; a Corporate account is always a buyer, never an earner) | `fin.view` |

**Example — `POST /corporate/:id/assignments`**
```json
// Request
{ "unitId": "ceu_7001", "employeeId": "cemp_300", "accessStart": "2026-12-26", "deadline": "2027-01-31" }
// 200 response
{ "data": { "id": "casg_90001", "status": "not_started",
            "resultingEntitlementId": "ent_50002" } }
// The candidate side: GET /candidates/me/entitlements (or /entitlements, self-scoped) for this same user now
// includes ent_50002 exactly like any purchased entitlement — no corporate-specific shape.
```

## Cross-reference: audit module → API section

| `BACKEND_CODEBASE_AUDIT.md` module | API sections |
|---|---|
| Marketplace | 15 (public catalogue reads live under `/products`, `/certifications`, `/taxonomy`, omitted above as read-only GETs mirroring §6–8) |
| Authentication | 1 |
| Academy Organization | 4, 3 |
| Question Management | 9, 10 |
| Examination Management | 8, 11 |
| Commerce & Finance | 15, 16, 18 |
| Platform Operations | 4, 5, 20 |
| Platform Finance | 18 |
| Certification Templates | 6, 7 |
| Candidate Portal | 12, 19 |
| Examination Engine | 13, 14 |
| Corporate Portal | **21** (required, Decision 1 — no longer pending) |
