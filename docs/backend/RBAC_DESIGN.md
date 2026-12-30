# RBAC and Multi-Tenancy Design

Companion: `DATABASE_DESIGN.md` §1, §11 (tables and context-enforcement mechanism), `BUSINESS_LOGIC.md` §7 (isolation rule), `SECURITY_REQUIREMENTS.md` (test requirements), `MILESTONE_01_ARCHITECTURE_DECISIONS.md` (Decisions 1 and 3, which this document implements in full).

**Revision note (2026-12-25):** Corporate roles are now a required, first-class scope (Decision 1) — every "if confirmed in scope" qualifier from the first pass is removed. The five platform roles (Decision 3) now carry full permission boundaries, separation-of-duties rules, approval restrictions and audit requirements, not just a one-line rationale. A new §3 covers how the active tenant context is selected and validated per request, since a single user can now hold roles in several tenants at once.

## 1. Role hierarchy

The frontend has a real, enforceable-looking RBAC model **only at the Academy level** (32 permissions, 8 system roles, custom roles — `src/types/vendorIdentity.ts`). Platform-level roles have no frontend precedent at all (Platform Admin is one undifferentiated persona); Corporate's 14 permissions exist in the frontend but are checked client-side only. The role sets below are binding for Platform (Decision 3) and Corporate (Decision 1); the Academy set is carried forward because it already works.

### 1.1 Platform-level roles — binding, full specification (Decision 3)

| Role | Scope of access | Explicitly excluded | Can assign roles to | Audit requirement |
|---|---|---|---|---|
| **Super Admin** | Everything, including managing other admins' role assignments and platform-wide governance settings. The only role that can grant/revoke any of the other four platform roles. | Nothing — this is the ceiling role. | Any platform, academy or corporate role. | Every action logged; role-assignment changes made *by* a Super Admin are logged with higher retention/visibility than ordinary actions (flagged `privileged=true` in `audit_logs.payload`). |
| **Platform Admin** | Day-to-day governance: academy approval/suspension, taxonomy, authorities, moderation, user administration. | `certification.template.verify`, `certification.template.publish` (reserved for Template Reviewer); `financial.manage`, `plan.manage` (reserved for Finance Administrator); cannot assign Super Admin or reassign its own role. | Academy and Corporate custom roles only (never platform roles). | Standard audit logging. |
| **Template Reviewer** | `certification.template.verify`, `certification.template.publish` only. | **Explicitly cannot also hold `certification.template.create`** — a single account is never both the drafter and the approver of the same template family. Enforced by a check constraint on `role_permissions` rejecting a role that carries both permission strings when `roles.name = 'Template Reviewer'`, and reinforced at the application layer (§4). | No role-assignment capability at all. | Every verify/publish action logged; `template_approvals` (`DATABASE_DESIGN.md` §2) is itself the detailed audit trail for this role specifically. |
| **Platform Support** | Read-only: user/academy lookups, moderation queue visibility, read access to applications. | All write permissions — no `*.create`, `*.manage`, `*.approve`, `*.publish`, `financial.*` of any kind. | Nothing. | Standard audit logging (reads are not audited individually; only the rare write exception, e.g. a password-reset trigger on a user's behalf, is). |
| **Finance Administrator** | `financial.view`, `financial.manage`, commission-rule CRUD, payout decisions, subscription-plan management. | Academy approval/suspension, content moderation, taxonomy, certification templates — no governance permissions outside finance. | Nothing. | Every financial-rule change and payout decision logged with before/after values (`audit_logs.before`/`after`). |

All five are implemented from the start (Decision 3 confirms, not merely recommends, this), seeded as system roles with fixed permission sets — **not** editable through the custom-role mechanism (§1.2 custom roles are an Academy/Corporate-only feature; platform system roles are fixed at the schema/seed level and changed only by a future migration, never by an admin UI).

### 1.2 Academy-level roles (carried forward from the frontend, unchanged by this refinement)

| Role | Frontend precedent | Typical permissions |
|---|---|---|
| Academy Owner | `v-owner` persona, "Organization Owner"→"Academy Owner" (M8 rename) | All `org.*`, `team.*`, `fin.*`; full access |
| Academy Administrator | "Organization Administrator"→"Academy Admin" | Most, excluding billing/payout destination changes |
| Academy Manager | implied by `team.manage` scoping | Team + content, no finance |
| Question Manager | `qb.*` category | `qb.view`, `qb.manage` |
| Examination Manager | `exam.*` category, `v-exam` persona | `examination.view`, `examination.create`, `exam.manage`, `examination.publish`; cannot review (`exam.grade`) |
| Instructor / Question Author | subset of `qb.*` | `qb.view`, `question.create`, no publish/approve |
| Reviewer | `v-review` persona | `question.review`, `exam.review` — **cannot** review own submissions |
| Finance Manager | `fin.*` category | `fin.view`, `fin.manage` |

Custom roles remain supported (`roles.type = 'custom'`), scoped to one academy, built from the same permission catalogue.

### 1.3 Candidate-level

Single role, **Candidate** — all permissions `self`-scoped. Unchanged. A Corporate employee acting as a candidate (attempting an exam assigned to them) uses exactly this role on exactly the same `users.id` — see §1.4.

### 1.4 Corporate-level — **binding, required (Decision 1, no longer conditional)**

The frontend's 9 roles map directly to a `corporate_role` set with the same 14 permissions already defined there:

| Role | Frontend precedent | Typical permissions |
|---|---|---|
| Owner | `owner` | All corporate permissions |
| Admin | `admin` | Most, excluding billing destination changes |
| HR | `hr` | `emp.view`, `emp.manage`, `dept.manage` |
| Training Manager | `training` | `assign`, `campaign`, `monitor` |
| Finance | `finance` | `fin.view`, `fin.manage` |
| Department Manager | `dept` | Scoped to own department (`scoped: true`) |
| Analyst | `analyst` | `analytics`, `reports` (read-only) |
| Employee | `employee` | `self` only — can view own assignments, cannot manage others |
| Read-only | `readonly` | View-only across the account |

**Identity boundary (Decision 1, restated from `DATABASE_DESIGN.md` §10):** holding a Corporate role never creates a second identity. A `corporate_employees` row always has a required `user_id`; that same `users.id` independently holds a Candidate role the moment it has any `entitlements` row, whether that entitlement came from a Corporate assignment or a personal marketplace purchase. The two roles (Corporate Employee, Candidate) coexist on one `user_roles`-bearing identity without conflict.

## 2. Permission catalogue (functional-operation level)

One row per permission in the `permissions` table (`DATABASE_DESIGN.md` §1); grouped by domain, following the brief's naming style (`module.action`).

| Domain | Permissions |
|---|---|
| Users | `user.view`, `user.create`, `user.update`, `user.delete` |
| Roles | `role.manage` (platform-scoped; a separate, narrower `team.manage`/`org.settings`-style assignment capability exists at Academy/Corporate scope — see Team/Org rows below) |
| Academies | `academy.view`, `academy.manage` (own), `academy.approve`, `academy.suspend` |
| Taxonomy | `taxonomy.manage` |
| Authorities | `authority.manage` |
| Certification templates | `certification.manage`, `certification.template.create`, `certification.template.verify`, `certification.template.publish` |
| Academy/platform certifications | `certification.view`, `certification.create` (scoped by `certifications.owner_type` at the repository layer — an Academy holding `certification.create` can only ever write `owner_type='academy'` rows for its own `academy_id`) |
| Question banks | `qb.view`, `qb.manage` |
| Questions | `question.view`, `question.create`, `question.update`, `question.review` |
| Examinations | `examination.view`, `examination.create`, `exam.manage`, `examination.publish`, `exam.grade` |
| Team | `team.view`, `team.manage` |
| Org settings | `org.settings` |
| Candidates | `candidate.manage` (support/academy-assisted view only) |
| Marketplace/commerce | `mkt.view`, `mkt.manage` |
| Finance (academy) | `fin.view`, `fin.manage` |
| Finance (platform) | `financial.view`, `financial.manage`, `plan.manage` |
| Analytics | `an.view`, `reports.view` |
| Moderation | `moderation.manage` |
| Corporate | `org.settings`, `admins`, `emp.view`, `emp.manage`, `dept.manage`, `buy`, `assign`, `campaign`, `monitor`, `analytics`, `reports`, `fin.view`, `fin.manage`, `audit` (frontend's 14, carried forward verbatim) |

Every permission string is globally unique and scope-tagged (`platform`/`academy`/`candidate`/`corporate`) so a role can't accidentally be granted a permission from the wrong scope — enforced by the check constraint joining `role_permissions` to `roles.scope`/`permissions.scope` (`DATABASE_DESIGN.md` §1).

## 3. Multi-context authorization — active tenant resolution (new, owner-required)

A single `users` row can now hold several `user_roles` rows at once across different tenants (§1.1 of `DATABASE_DESIGN.md`, restated as binding by Decision 1's own example: *"an Academy Administrator in Academy A, an Instructor in Academy B and a Candidate in the marketplace"*). The API must resolve, for every request, **which** of those contexts applies — and must never take the client's word for it.

**Mechanism:**
1. On login, the token issuance endpoint returns the caller's full list of tenant memberships (`{ academyId, role }[]` / `{ corporateId, role }[]`), not a single implied context.
2. Every request that targets a tenant-scoped resource carries the tenant id **explicitly in the resource path** (e.g. `/academies/:academyId/question-banks`, `/corporate/:corporateId/employees`) — never inferred from "the user's academy" as if there were only one.
3. The Tenant guard (`RBAC_DESIGN.md` §4, below) resolves the caller's permissions **for that specific path's tenant id** by querying `user_roles WHERE user_id = :caller AND academy_id = :pathAcademyId` (or the corporate equivalent) — if no such row exists, the request fails with `403`/`404` regardless of what roles the caller holds in *other* tenants. A client-supplied `academyId` is therefore never trusted on its own; it is only ever used as the key to look up a membership row the server itself controls.
4. Candidate-scoped endpoints (no tenant id in the path, e.g. `/candidates/me`) resolve `self` from the JWT subject claim only.

This is the same guard chain as the first pass (§4 below), restated here because Decision 1 makes "which tenant" an explicit per-request question rather than an implicit one.

## 4. Enforcement pattern (the part the frontend cannot do)

The frontend's own `MILESTONE_8_FINAL_INTEGRATION_REPORT.md` §11 states the limitation plainly: *"These checks run in the browser... and are not security."* The backend closes this with four layers, applied to **every** request:

1. **AuthN guard** — validates the JWT, attaches `req.user` (id, global claims).
2. **AuthZ guard** — a NestJS `@RequirePermission('exam.manage')` decorator resolves the caller's effective permissions *for the tenant resolved in §3* and rejects with `403 FORBIDDEN` before the controller method runs.
3. **Tenant guard** — compares the path/body tenant id against the caller's own membership row (§3); platform-scoped roles bypass this guard only via an explicit `@AllowCrossTenant()` marker, so cross-tenant access is always a deliberate, visible annotation.
4. **Database RLS** — the fourth, redundant layer (`DATABASE_DESIGN.md` §11): even a bug in layers 1–3 cannot leak another tenant's rows, because the Postgres role the application connects as has RLS policies requiring the transaction-scoped `app.current_academy_id`/`app.current_corporate_id` to match.

## 5. Self-review and cross-approval rules

- A question's `reviewer_id` cannot equal its `author_id` on any version.
- An examination's review assignment cannot equal the exam's `author_id`.
- A certification template version's `publish` actor cannot equal the actor of its most recent `verify` action whenever the acting account holds the **Template Reviewer** role (Decision 3) — enforced both by the `role_permissions` check constraint (§1.1) that prevents one account holding both `certification.template.create` and `.verify`/`.publish` as a Template Reviewer, and by an application-layer check comparing `template_approvals` rows as a second, defense-in-depth guard.

## 6. Testing requirement

RBAC and tenant isolation are covered by a dedicated automated suite for every tenant-scoped endpoint, now explicitly spanning **both** Academy and Corporate tenancy with equal rigor (Decision 1): a test creates two academies and two corporate accounts and asserts that no token for tenant X can reach tenant Y's resources by id, under any of the five platform roles, any Academy role, or any Corporate role. See `SECURITY_REQUIREMENTS.md` §23 for the full test matrix.
