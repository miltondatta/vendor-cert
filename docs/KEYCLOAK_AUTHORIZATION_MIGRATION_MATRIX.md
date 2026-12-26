# Keycloak Authorization Migration — Route Matrix

Companion to [`KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md`](./KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md)
and [`KEYCLOAK_AUTHORIZATION_DESIGN.md`](./KEYCLOAK_AUTHORIZATION_DESIGN.md).

**Revision note (2026-12-26, design review pass):** the first version of
this document undercounted permission-protected routes — its extraction
script only read **method-level** `@RequirePermission(...)` decorators and
missed **class-level** ones (`@RequirePermission(...)` placed once above
`export class ...`, which NestJS's `Reflector.getAllAndOverride` applies to
every method in that controller that has no method-level override of its
own — confirmed by reading `PermissionGuard`'s own reflector calls). That
undercounted "authenticated only" routes as 211; the real figure is **45**.
All counts below are from the corrected extraction. See
`KEYCLOAK_AUTHORIZATION_FINAL_DESIGN_REVIEW.md` §6 for how this was found.

**Methodology:** every row was extracted directly from source by a parser
script that walks every `*.controller.ts` file under `backend/src/modules`,
records each route's HTTP method and full path (controller prefix + method
path), and resolves its effective `@RequirePermission`/`@AllowCrossTenant`/
`@CandidateScope` decorators using the same precedence `PermissionGuard`
itself uses: a method-level decorator wins; otherwise the controller
class's own decorator applies. **460 routes total.**

## How to read "New authorization guard or policy" and "Migration status"

Per the design doc Sec.1-4: the *mechanism* every route uses does not change
per-route — three reusable guards (`AuthGuard`/`TenantGuard`/`PermissionGuard`)
cover all 460 routes today, and will cover all 460 after migration too. So:

- **New authorization guard or policy** is the same for every row: *JWT
  `realm_access.roles` (platform scope) or `groups` claim, resolved against
  the matching organization path, permission checked against the static
  `roles.catalogue.ts` table* — stated once here rather than repeated 460
  times.
- **Migration status** for every row is currently **Stage 0 — design
  complete and reviewed, implementation not started** (see
  `KEYCLOAK_AUTHORIZATION_MIGRATION_PROGRESS.md` for live status once
  implementation begins).

## Module summary (corrected)

| Module (`src/modules/<name>`) | Routes | Distinct permissions used | Cross-tenant routes | Candidate-scope routes | Inherited from class decorator |
|---|---|---|---|---|---|
| academies | 29 | 4 | 0 | 0 | 0 |
| ai | 42 | 5 | 5 | 0 | 25 |
| analytics | 4 | 3 | 1 | 0 | 2 |
| candidates | 28 | 3 | 2 | 10 | 8 |
| commerce | 33 | 6 | 14 | 0 | 14 |
| corporate | 55 | 15 | 9 | 0 | 29 |
| evaluation | 24 | 4 | 0 | 0 | 5 |
| examinations | 31 | 4 | 0 | 0 | 0 |
| finance | 23 | 5 | 15 | 0 | 19 |
| identity | 13 | 3 | 0 | 0 | 0 |
| integrations | 12 | 3 | 4 | 0 | 12 |
| notifications | 8 | 1 | 5 | 0 | 5 |
| platform-administration | 39 | 11 | 12 | 0 | 18 |
| platform-governance | 35 | 4 | 0 | 0 | 8 |
| questions | 52 | 8 | 0 | 0 | 21 |
| subscriptions | 32 | 3 | 22 | 0 | 30 |
| **Total** | **460** | **86 catalogue permissions used across all modules** | **89** | **10** | **196** |

**414** of 460 routes require a specific permission (248 via a method-level
decorator, 166 more via a class-level decorator applying to every method in
that controller — see revision note above). **45** require only
authentication. **1** is `@Public()`.

Test coverage per module (e2e, real Keycloak/Postgres, see
`KEYCLOAK_AUTHORIZATION_MIGRATION_TEST_REPORT.md` for current pass/fail):
`academies.e2e-spec.ts`, `candidate-management.e2e-spec.ts`,
`certification-management.e2e-spec.ts`,
`evaluation-and-results.e2e-spec.ts`,
`examination-management.e2e-spec.ts`, `platform-admin.e2e-spec.ts`,
`question-management.e2e-spec.ts`, `subscription-management.e2e-spec.ts`,
plus `auth-rbac.e2e-spec.ts` (cross-cutting: authentication, platform/tenant
role checks, cross-tenant rejection) and `app.e2e-spec.ts` (health/shutdown).
Coverage is organized by business capability, not 1:1 per module.

## Staging order (which modules migrate in what order, and why)

1. **`identity`** first — it owns `AuthGuard`/`PermissionGuard`/`TenantGuard`,
   `UsersService`, `RoleAssignmentService`, and `PermissionsService`. Every
   other module's routes are migrated *for free* once these change, because
   they only ever declare `@RequirePermission(...)`/`@CandidateScope()` —
   never call the database directly themselves.
2. **`platform-administration`**, **`academies`**, **`corporate`** next —
   these own the approval-bootstrap call sites (design doc Sec.5) and the
   `/admin/real-roles` repurposing (design doc Sec.9). **`candidates`** is
   also in this group, specifically for `membership.service.ts`/
   `candidate-academies.service.ts`/`corporate-employees.service.ts`'s
   invite flows, which have a confirmed, not-yet-designed-for dependency on
   pending (not-yet-Keycloak-registered) users — see the final design
   review's §4 finding before migrating these.
3. Every remaining module needs **zero code changes** of its own — only
   `@RequirePermission(...)` usage, unchanged; the guard underneath is what
   changed in stage 1.

## Full per-route table

| # | Method | Path | Required permission | Inherited from class | Cross-tenant | Candidate-scope | New Keycloak guard source |
|---|---|---|---|---|---|---|---|
| 1 | GET | `/academies/:academyId/audit-logs` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 2 | GET | `/academies/:academyId/roles` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 3 | GET | `/academies/:academyId/roles/:roleId/permissions` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 4 | GET | `/academies/:academyId/members` | `team.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 5 | POST | `/academies/:academyId/members` | `team.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 6 | GET | `/academies/:academyId/members/:userId` | `team.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 7 | PATCH | `/academies/:academyId/members/:userId` | `team.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 8 | POST | `/academies/:academyId/members/:userId/deactivate` | `team.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 9 | GET | `/academies/:academyId/members/:userId/history` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 10 | POST | `/academies/:academyId/members/:userId/reactivate` | `team.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 11 | POST | `/academies/:academyId/members/:userId/remove` | `team.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 12 | POST | `/academies/:academyId/members/invitations` | `team.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 13 | PATCH | `/academies/:academyId/onboarding` | `org.settings` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 14 | POST | `/academies/:academyId/onboarding/activate` | `org.settings` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 15 | GET | `/academies/:academyId/onboarding/missing-fields` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 16 | GET | `/academies/:academyId/onboarding/status` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 17 | POST | `/academies/:academyId/onboarding/submit` | `org.settings` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 18 | GET | `/academies/:academyId/profile` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 19 | PATCH | `/academies/:academyId/profile` | `org.settings` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 20 | GET | `/academies/:academyId/profile/completion` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 21 | GET | `/academies/:academyId/settings` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 22 | PATCH | `/academies/:academyId/settings` | `org.settings` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 23 | GET | `/academies/:academyId/staff` | `team.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 24 | GET | `/academies/:academyId/staff/:userId` | `team.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 25 | GET | `/academies/:academyId/workspace/activities` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 26 | GET | `/academies/:academyId/workspace/membership-summary` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 27 | GET | `/academies/:academyId/workspace/stats` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 28 | GET | `/academies/:academyId/workspace/status` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 29 | GET | `/academies/:academyId/workspace/summary` | `org.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 30 | GET | `/academies/:academyId/ai/evaluation-suggestions` | `ai.use` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 31 | POST | `/academies/:academyId/ai/evaluation-suggestions` | `ai.use` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 32 | GET | `/academies/:academyId/ai/evaluation-suggestions/:suggestionId` | `ai.use` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 33 | POST | `/academies/:academyId/ai/evaluation-suggestions/:suggestionId/decide` | `ai.use` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 34 | GET | `/platform-admin/ai/prompt-templates` | `ai.prompt_template.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 35 | POST | `/platform-admin/ai/prompt-templates` | `ai.prompt_template.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 36 | GET | `/platform-admin/ai/prompt-templates/:templateId` | `ai.prompt_template.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 37 | POST | `/platform-admin/ai/prompt-templates/:templateId/versions` | `ai.prompt_template.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 38 | POST | `/platform-admin/ai/prompt-templates/:templateId/versions/:versionId/activate` | `ai.prompt_template.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 39 | GET | `/academies/:academyId/ai/quality-review` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 40 | POST | `/academies/:academyId/ai/quality-review` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 41 | GET | `/academies/:academyId/ai/quality-review/:reviewId` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 42 | POST | `/academies/:academyId/ai/quality-review/:reviewId/findings/decide` | `ai.review` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 43 | GET | `/platform-admin/ai/usage/by-provider-model` | `ai.usage.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 44 | GET | `/platform-admin/ai/usage/failed-jobs` | `ai.usage.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 45 | GET | `/platform-admin/ai/usage/provider-status` | `ai.usage.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 46 | GET | `/platform-admin/ai/usage/records` | `ai.usage.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 47 | GET | `/platform-admin/ai/usage/summary` | `ai.usage.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 48 | GET | `/academies/:academyId/ai/blueprint-analysis` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 49 | POST | `/academies/:academyId/ai/blueprint-analysis` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 50 | GET | `/academies/:academyId/ai/blueprint-analysis/:runId` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 51 | POST | `/academies/:academyId/ai/blueprint-analysis/:runId/findings/decide` | `ai.review` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 52 | GET | `/academies/:academyId/ai/blueprint-discovery` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 53 | POST | `/academies/:academyId/ai/blueprint-discovery` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 54 | GET | `/academies/:academyId/ai/blueprint-discovery/:requestId` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 55 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/regenerate` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 56 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/sources` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 57 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/start` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 58 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/versions/:versionId/archive` | `ai.review` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 59 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/versions/:versionId/review` | `ai.review` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 60 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/versions/:versionId/submit-for-review` | `ai.use` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 61 | GET | `/platform-admin/ai/blueprint-discovery` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 62 | POST | `/platform-admin/ai/blueprint-discovery` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 63 | GET | `/platform-admin/ai/blueprint-discovery/:requestId` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 64 | POST | `/platform-admin/ai/blueprint-discovery/:requestId/sources` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 65 | POST | `/platform-admin/ai/blueprint-discovery/:requestId/start` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 66 | POST | `/platform-admin/ai/blueprint-discovery/:requestId/versions/:versionId/review` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 67 | POST | `/platform-admin/ai/blueprint-discovery/:requestId/versions/:versionId/submit-for-review` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 68 | GET | `/academies/:academyId/ai/question-generation` | `ai.use` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 69 | POST | `/academies/:academyId/ai/question-generation` | `ai.use` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 70 | GET | `/academies/:academyId/ai/question-generation/:requestId` | `ai.use` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 71 | GET | `/academies/:academyId/ai/question-generation/:requestId/generated-content` | `ai.use` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 72 | GET | `/academies/:academyId/analytics/overview` | `an.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 73 | GET | `/me/analytics/overview` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 74 | GET | `/corporate/:corporateId/analytics/overview` | `corp.analytics` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 75 | GET | `/platform-admin/analytics/overview` | `analytics.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 76 | GET | `/academies/:academyId/candidates` | `candidate.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 77 | GET | `/academies/:academyId/candidates/:candidateId` | `candidate.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 78 | POST | `/academies/:academyId/candidates/:candidateId/approve` | `candidate.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 79 | POST | `/academies/:academyId/candidates/:candidateId/deactivate` | `candidate.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 80 | GET | `/academies/:academyId/candidates/:candidateId/history` | `candidate.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 81 | POST | `/academies/:academyId/candidates/invitations` | `candidate.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 82 | POST | `/academies/:academyId/candidates/join` | `candidate.profile.manage` |  | yes | yes | JWT realm/client role + group path (see design doc Sec.3-4) |
| 83 | POST | `/academies/:academyId/candidates/leave` | `candidate.profile.manage` |  | yes | yes | JWT realm/client role + group path (see design doc Sec.3-4) |
| 84 | GET | `/sessions/:sessionId/answers` | `exam.attempt` | yes |  | yes | JWT realm/client role + group path (see design doc Sec.3-4) |
| 85 | DELETE | `/sessions/:sessionId/answers/:questionVersionId` | `exam.attempt` | yes |  | yes | JWT realm/client role + group path (see design doc Sec.3-4) |
| 86 | PUT | `/sessions/:sessionId/answers/:questionVersionId` | `exam.attempt` | yes |  | yes | JWT realm/client role + group path (see design doc Sec.3-4) |
| 87 | GET | `/candidates/me` | `candidate.profile.manage` | yes |  | yes | JWT realm/client role + group path (see design doc Sec.3-4) |
| 88 | PATCH | `/candidates/me` | `candidate.profile.manage` | yes |  | yes | JWT realm/client role + group path (see design doc Sec.3-4) |
| 89 | GET | `/candidates/me/academies` | `candidate.profile.manage` | yes |  | yes | JWT realm/client role + group path (see design doc Sec.3-4) |
| 90 | GET | `/examinations/:examinationId/availability` | `exam.attempt` | yes |  | yes | JWT realm/client role + group path (see design doc Sec.3-4) |
| 91 | GET | `/examinations/:examinationId/eligibility` | `exam.attempt` | yes |  | yes | JWT realm/client role + group path (see design doc Sec.3-4) |
| 92 | GET | `/candidates/me/enrollments` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 93 | GET | `/enrollments/:enrollmentId` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 94 | POST | `/enrollments/:enrollmentId/cancel` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 95 | POST | `/examinations/:examinationId/enroll` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 96 | GET | `/candidates/me/attempts` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 97 | POST | `/examinations/:examinationId/sessions` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 98 | GET | `/sessions/:sessionId` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 99 | GET | `/sessions/:sessionId/delivery` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 100 | POST | `/sessions/:sessionId/navigation` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 101 | POST | `/sessions/:sessionId/resume` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 102 | POST | `/sessions/:sessionId/submit` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 103 | GET | `/sessions/:sessionId/time-remaining` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 104 | GET | `/platform-admin/coupons` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 105 | POST | `/platform-admin/coupons` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 106 | POST | `/platform-admin/coupons/:couponId/deactivate` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 107 | GET | `/candidates/me/orders` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 108 | POST | `/candidates/me/orders` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 109 | GET | `/corporate/:corporateId/orders` | `corp.fin.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 110 | POST | `/corporate/:corporateId/orders` | `corp.buy` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 111 | GET | `/corporate/:corporateId/orders/:orderId` | `corp.fin.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 112 | POST | `/corporate/:corporateId/orders/:orderId/pay` | `corp.buy` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 113 | GET | `/orders/:orderId` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 114 | POST | `/orders/:orderId/cancel` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 115 | POST | `/orders/:orderId/pay` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 116 | GET | `/platform-admin/orders` | `financial.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 117 | GET | `/platform-admin/orders/:orderId` | `financial.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 118 | POST | `/platform-admin/payments/:paymentTransactionId/confirm-manual` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 119 | POST | `/platform-admin/payments/:paymentTransactionId/mark-failed` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 120 | GET | `/academies/:academyId/products` | `mkt.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 121 | POST | `/academies/:academyId/products` | `mkt.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 122 | GET | `/academies/:academyId/products/:productId` | `mkt.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 123 | PATCH | `/academies/:academyId/products/:productId` | `mkt.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 124 | POST | `/academies/:academyId/products/:productId/activate` | `mkt.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 125 | POST | `/academies/:academyId/products/:productId/archive` | `mkt.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 126 | POST | `/academies/:academyId/products/:productId/deactivate` | `mkt.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 127 | GET | `/platform-admin/products` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 128 | POST | `/platform-admin/products` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 129 | GET | `/platform-admin/products/:productId` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 130 | PATCH | `/platform-admin/products/:productId` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 131 | POST | `/platform-admin/products/:productId/activate` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 132 | POST | `/platform-admin/products/:productId/archive` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 133 | POST | `/platform-admin/products/:productId/deactivate` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 134 | GET | `/commerce/products` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 135 | GET | `/commerce/products/:productId` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 136 | POST | `/commerce/webhooks/:provider` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 137 | GET | `/platform-admin/corporate` | `corporate.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 138 | POST | `/platform-admin/corporate` | `corporate.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 139 | GET | `/platform-admin/corporate/:corporateId` | `corporate.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 140 | POST | `/platform-admin/corporate/:corporateId/activate` | `corporate.activate` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 141 | POST | `/platform-admin/corporate/:corporateId/approve` | `corporate.approve` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 142 | GET | `/platform-admin/corporate/:corporateId/history` | `corporate.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 143 | POST | `/platform-admin/corporate/:corporateId/reactivate` | `corporate.activate` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 144 | POST | `/platform-admin/corporate/:corporateId/suspend` | `corporate.suspend` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 145 | POST | `/platform-admin/corporate/:corporateId/terminate` | `corporate.terminate` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 146 | POST | `/corporate/apply` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 147 | GET | `/corporate/:corporateId/campaigns` | `corp.campaign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 148 | POST | `/corporate/:corporateId/campaigns` | `corp.campaign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 149 | GET | `/corporate/:corporateId/campaigns/:campaignId` | `corp.campaign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 150 | PATCH | `/corporate/:corporateId/campaigns/:campaignId` | `corp.campaign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 151 | POST | `/corporate/:corporateId/campaigns/:campaignId/cancel` | `corp.campaign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 152 | POST | `/corporate/:corporateId/campaigns/:campaignId/departments/:departmentId` | `corp.campaign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 153 | DELETE | `/corporate/:corporateId/campaigns/:campaignId/employees/:employeeId` | `corp.campaign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 154 | POST | `/corporate/:corporateId/campaigns/:campaignId/employees/:employeeId` | `corp.campaign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 155 | GET | `/corporate/:corporateId/departments` | `corp.emp.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 156 | POST | `/corporate/:corporateId/departments` | `corp.dept.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 157 | DELETE | `/corporate/:corporateId/departments/:departmentId` | `corp.dept.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 158 | GET | `/corporate/:corporateId/departments/:departmentId` | `corp.emp.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 159 | PATCH | `/corporate/:corporateId/departments/:departmentId` | `corp.dept.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 160 | GET | `/corporate/:corporateId/employees` | `corp.emp.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 161 | POST | `/corporate/:corporateId/employees` | `corp.emp.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 162 | GET | `/corporate/:corporateId/employees/:employeeId` | `corp.emp.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 163 | PATCH | `/corporate/:corporateId/employees/:employeeId` | `corp.emp.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 164 | POST | `/corporate/:corporateId/employees/:employeeId/activate` | `corp.emp.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 165 | PATCH | `/corporate/:corporateId/employees/:employeeId/department` | `corp.emp.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 166 | GET | `/corporate/:corporateId/employees/:employeeId/history` | `corp.emp.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 167 | POST | `/corporate/:corporateId/employees/:employeeId/suspend` | `corp.emp.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 168 | POST | `/corporate/:corporateId/employees/:employeeId/terminate` | `corp.emp.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 169 | POST | `/corporate/:corporateId/employees/invite` | `corp.emp.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 170 | GET | `/corporate/:corporateId/entitlement-allocations` | `corp.assign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 171 | GET | `/corporate/:corporateId/entitlement-allocations/:allocationId` | `corp.assign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 172 | GET | `/corporate/:corporateId/entitlement-allocations/:allocationId/history` | `corp.assign` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 173 | POST | `/corporate/:corporateId/entitlement-allocations/:allocationId/revoke` | `corp.fin.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 174 | GET | `/corporate/:corporateId/reports/campaigns/:campaignId` | `corp.reports` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 175 | GET | `/corporate/:corporateId/reports/departments/:departmentId` | `corp.reports` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 176 | GET | `/corporate/:corporateId/reports/overview` | `corp.reports` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 177 | GET | `/corporate/:corporateId/profile` | `corp.org.settings` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 178 | PATCH | `/corporate/:corporateId/profile` | `corp.org.settings` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 179 | GET | `/corporate/:corporateId/settings` | `corp.org.settings` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 180 | PATCH | `/corporate/:corporateId/settings` | `corp.org.settings` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 181 | GET | `/corporate/:corporateId/assignments` | `corp.monitor` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 182 | POST | `/corporate/:corporateId/assignments` | `corp.assign` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 183 | GET | `/corporate/:corporateId/assignments/:assignmentId` | `corp.monitor` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 184 | POST | `/corporate/:corporateId/assignments/:assignmentId/cancel` | `corp.assign` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 185 | GET | `/corporate/:corporateId/assignments/employees/:employeeId/progress` | `corp.monitor` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 186 | GET | `/corporate/:corporateId/employee-imports` | `corp.emp.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 187 | POST | `/corporate/:corporateId/employee-imports` | `corp.emp.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 188 | GET | `/corporate/:corporateId/employee-imports/:importId` | `corp.emp.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 189 | POST | `/corporate/:corporateId/employee-imports/:importId/confirm` | `corp.emp.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 190 | GET | `/corporate/:corporateId/employee-imports/:importId/errors` | `corp.emp.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 191 | POST | `/corporate/:corporateId/employee-imports/:importId/retry` | `corp.emp.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 192 | POST | `/academies/:academyId/attempts/:attemptId/re-evaluate` | `result.evaluate` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 193 | GET | `/academies/:academyId/attempts/:attemptId/result-history` | `result.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 194 | GET | `/academies/:academyId/evaluations/pending` | `result.evaluate` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 195 | GET | `/academies/:academyId/results` | `result.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 196 | GET | `/academies/:academyId/results/:resultId` | `result.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 197 | POST | `/academies/:academyId/results/:resultId/approve` | `result.release` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 198 | POST | `/academies/:academyId/results/:resultId/release` | `result.release` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 199 | POST | `/academies/:academyId/results/:resultId/withhold` | `result.release` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 200 | DELETE | `/academies/:academyId/criteria/:criterionId` | `result.evaluate` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 201 | PATCH | `/academies/:academyId/criteria/:criterionId` | `result.evaluate` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 202 | GET | `/academies/:academyId/question-versions/:questionVersionId/criteria` | `result.evaluate` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 203 | POST | `/academies/:academyId/question-versions/:questionVersionId/criteria` | `result.evaluate` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 204 | POST | `/academies/:academyId/result-questions/:resultQuestionId/marks` | `result.evaluate` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 205 | GET | `/academies/:academyId/evaluations/status` | `reports.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 206 | GET | `/academies/:academyId/examinations/:examinationId/reports/attempts` | `reports.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 207 | GET | `/academies/:academyId/examinations/:examinationId/reports/performance` | `reports.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 208 | GET | `/academies/:academyId/examinations/:examinationId/reports/questions` | `reports.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 209 | GET | `/academies/:academyId/examinations/:examinationId/reports/sections` | `reports.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 210 | GET | `/candidates/me/results` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 211 | GET | `/sessions/:sessionId/result` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 212 | GET | `/sessions/:sessionId/result/history` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 213 | GET | `/sessions/:sessionId/result/questions` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 214 | GET | `/sessions/:sessionId/result/sections` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 215 | GET | `/sessions/:sessionId/result/summary` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 216 | GET | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 217 | POST | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 218 | DELETE | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions/:allocationId` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 219 | PATCH | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions/:allocationId` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 220 | POST | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions/validate` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 221 | GET | `/academies/:academyId/examinations/:examinationId/blueprints` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 222 | POST | `/academies/:academyId/examinations/:examinationId/blueprints` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 223 | GET | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 224 | PATCH | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 225 | POST | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/clone` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 226 | POST | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/validate` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 227 | GET | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/sections` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 228 | POST | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/sections` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 229 | DELETE | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/sections/:sectionId` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 230 | PATCH | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/sections/:sectionId` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 231 | GET | `/academies/:academyId/examinations` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 232 | POST | `/academies/:academyId/examinations` | `examination.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 233 | GET | `/academies/:academyId/examinations/:examinationId` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 234 | PATCH | `/academies/:academyId/examinations/:examinationId` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 235 | POST | `/academies/:academyId/examinations/:examinationId/activate` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 236 | POST | `/academies/:academyId/examinations/:examinationId/approve` | `exam.grade` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 237 | POST | `/academies/:academyId/examinations/:examinationId/archive` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 238 | POST | `/academies/:academyId/examinations/:examinationId/deactivate` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 239 | GET | `/academies/:academyId/examinations/:examinationId/history` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 240 | GET | `/academies/:academyId/examinations/:examinationId/preview` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 241 | POST | `/academies/:academyId/examinations/:examinationId/publish` | `exam.grade` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 242 | POST | `/academies/:academyId/examinations/:examinationId/reject` | `exam.grade` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 243 | POST | `/academies/:academyId/examinations/:examinationId/request-revision` | `exam.grade` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 244 | POST | `/academies/:academyId/examinations/:examinationId/submit-review` | `exam.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 245 | POST | `/academies/:academyId/examinations/:examinationId/unpublish` | `exam.grade` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 246 | GET | `/academies/:academyId/examinations/pending-reviews` | `examination.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 247 | GET | `/platform-admin/commission-rules` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 248 | POST | `/platform-admin/commission-rules` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 249 | POST | `/platform-admin/commission-rules/:ruleId/deactivate` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 250 | GET | `/academies/:academyId/financial-reports/history` | `fin.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 251 | GET | `/academies/:academyId/financial-reports/summary` | `fin.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 252 | GET | `/corporate/:corporateId/financial-reports/summary` | `corp.fin.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 253 | GET | `/platform-admin/financial-reports/reconciliation/discrepancies` | `financial.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 254 | GET | `/platform-admin/financial-reports/summary` | `financial.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 255 | GET | `/corporate/:corporateId/invoices/:invoiceId` | `corp.fin.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 256 | GET | `/invoices/:invoiceId` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 257 | GET | `/platform-admin/invoices/:invoiceId` | `financial.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 258 | GET | `/academies/:academyId/payouts` | `fin.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 259 | POST | `/academies/:academyId/payouts` | `fin.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 260 | GET | `/academies/:academyId/payouts/balance` | `fin.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 261 | GET | `/platform-admin/payouts` | `financial.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 262 | POST | `/platform-admin/payouts/:payoutId/decision` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 263 | POST | `/platform-admin/payouts/:payoutId/mark-failed` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 264 | POST | `/platform-admin/payouts/:payoutId/mark-paid` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 265 | GET | `/platform-admin/refunds` | `financial.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 266 | POST | `/platform-admin/refunds` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 267 | GET | `/platform-admin/refunds/:refundId` | `financial.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 268 | POST | `/platform-admin/refunds/:refundId/approve` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 269 | POST | `/platform-admin/refunds/:refundId/entitlement-action` | `financial.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 270 | GET | `/academies/:academyId/members/:userId/roles` | `team.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 271 | POST | `/academies/:academyId/members/:userId/roles` | `team.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 272 | DELETE | `/academies/:academyId/members/:userId/roles/:userRoleId` | `team.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 273 | POST | `/auth/logout` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 274 | GET | `/corporate/:corporateId/employees/:userId/roles` | `corp.emp.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 275 | POST | `/corporate/:corporateId/employees/:userId/roles` | `corp.emp.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 276 | DELETE | `/corporate/:corporateId/employees/:userId/roles/:userRoleId` | `corp.emp.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 277 | GET | `/me` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 278 | GET | `/me/contexts` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 279 | POST | `/me/registration-intent` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 280 | GET | `/platform/users/:userId/roles` | `role.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 281 | POST | `/platform/users/:userId/roles` | `role.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 282 | DELETE | `/platform/users/:userId/roles/:userRoleId` | `role.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 283 | GET | `/academies/:academyId/webhook-subscriptions` | `webhook.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 284 | POST | `/academies/:academyId/webhook-subscriptions` | `webhook.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 285 | PATCH | `/academies/:academyId/webhook-subscriptions/:subscriptionId` | `webhook.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 286 | GET | `/academies/:academyId/webhook-subscriptions/:subscriptionId/deliveries` | `webhook.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 287 | GET | `/corporate/:corporateId/webhook-subscriptions` | `corp.webhook.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 288 | POST | `/corporate/:corporateId/webhook-subscriptions` | `corp.webhook.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 289 | PATCH | `/corporate/:corporateId/webhook-subscriptions/:subscriptionId` | `corp.webhook.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 290 | GET | `/corporate/:corporateId/webhook-subscriptions/:subscriptionId/deliveries` | `corp.webhook.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 291 | GET | `/platform-admin/webhook-subscriptions` | `integration.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 292 | POST | `/platform-admin/webhook-subscriptions` | `integration.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 293 | PATCH | `/platform-admin/webhook-subscriptions/:subscriptionId` | `integration.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 294 | GET | `/platform-admin/webhook-subscriptions/:subscriptionId/deliveries` | `integration.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 295 | GET | `/me/notifications` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 296 | GET | `/me/notification-preferences` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 297 | PUT | `/me/notification-preferences` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 298 | GET | `/platform-admin/notification-templates` | `notification.template.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 299 | POST | `/platform-admin/notification-templates` | `notification.template.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 300 | GET | `/platform-admin/notification-templates/:templateId` | `notification.template.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 301 | POST | `/platform-admin/notification-templates/:templateId/versions` | `notification.template.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 302 | POST | `/platform-admin/notification-templates/:templateId/versions/:versionId/activate` | `notification.template.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 303 | GET | `/platform-admin/academies` | `academy.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 304 | POST | `/platform-admin/academies` | `academy.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 305 | GET | `/platform-admin/academies/:academyId` | `academy.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 306 | POST | `/platform-admin/academies/:academyId/activate` | `academy.activate` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 307 | POST | `/platform-admin/academies/:academyId/approve` | `academy.approve` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 308 | GET | `/platform-admin/academies/:academyId/history` | `academy.view` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 309 | POST | `/platform-admin/academies/:academyId/mark-under-review` | `academy.approve` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 310 | POST | `/platform-admin/academies/:academyId/reject` | `academy.approve` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 311 | POST | `/platform-admin/academies/:academyId/request-information` | `academy.approve` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 312 | POST | `/platform-admin/academies/:academyId/suspend` | `academy.suspend` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 313 | POST | `/platform-admin/academies/:academyId/terminate` | `academy.terminate` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 314 | GET | `/platform-admin/academies/pending` | `academy.approve` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 315 | POST | `/academies/apply` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 316 | GET | `/platform-admin/audit-logs` | `audit.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 317 | GET | `/platform-admin/audit-logs/:auditId` | `audit.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 318 | GET | `/platform-admin/users/bulk-imports` | `user.bulk_import` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 319 | POST | `/platform-admin/users/bulk-imports` | `user.bulk_import` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 320 | GET | `/platform-admin/users/bulk-imports/:importId` | `user.bulk_import` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 321 | POST | `/platform-admin/users/bulk-imports/:importId/confirm` | `user.bulk_import` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 322 | GET | `/platform-admin/users/bulk-imports/:importId/errors` | `user.bulk_import` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 323 | POST | `/platform-admin/users/bulk-imports/:importId/retry` | `user.bulk_import` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 324 | GET | `/platform-admin/dashboard/academies` | `academy.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 325 | GET | `/platform-admin/dashboard/overview` | `academy.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 326 | GET | `/platform-admin/dashboard/recent-activities` | `audit.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 327 | GET | `/platform-admin/dashboard/users` | `academy.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 328 | GET | `/platform-admin/permissions` | `role.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 329 | GET | `/platform-admin/roles` | `role.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 330 | GET | `/platform-admin/roles/:roleId` | `role.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 331 | GET | `/platform-admin/users` | `user.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 332 | GET | `/platform-admin/users/:userId` | `user.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 333 | PATCH | `/platform-admin/users/:userId` | `user.update` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 334 | POST | `/platform-admin/users/:userId/activate` | `user.update` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 335 | GET | `/platform-admin/users/:userId/activity` | `audit.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 336 | POST | `/platform-admin/users/:userId/deactivate` | `user.update` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 337 | GET | `/platform-admin/users/:userId/memberships` | `user.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 338 | POST | `/platform-admin/users/:userId/reactivate` | `user.update` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 339 | POST | `/platform-admin/users/:userId/revoke-sessions` | `user.update` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 340 | GET | `/platform-admin/users/:userId/roles` | `user.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 341 | POST | `/platform-admin/users/:userId/suspend` | `user.update` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 342 | GET | `/academies/:academyId/certification-associations` | `certification.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 343 | DELETE | `/academies/:academyId/certification-associations/:certificationId` | `certification.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 344 | GET | `/academies/:academyId/certification-associations/:certificationId` | `certification.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 345 | PATCH | `/academies/:academyId/certification-associations/:certificationId` | `certification.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 346 | POST | `/academies/:academyId/certification-associations/:certificationId` | `certification.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 347 | POST | `/academies/:academyId/certification-associations/:certificationId/deactivate` | `certification.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 348 | GET | `/academies/:academyId/certification-associations/:certificationId/history` | `certification.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 349 | POST | `/academies/:academyId/certification-associations/:certificationId/reactivate` | `certification.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 350 | GET | `/academies/:academyId/certifications` | `certification.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 351 | POST | `/academies/:academyId/certifications` | `certification.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 352 | GET | `/academies/:academyId/certifications/:certificationId` | `certification.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 353 | PATCH | `/academies/:academyId/certifications/:certificationId` | `certification.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 354 | POST | `/academies/:academyId/certifications/:certificationId/activate` | `certification.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 355 | POST | `/academies/:academyId/certifications/:certificationId/archive` | `certification.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 356 | POST | `/academies/:academyId/certifications/:certificationId/deactivate` | `certification.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 357 | GET | `/academies/:academyId/certifications/:certificationId/history` | `certification.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 358 | GET | `/certification-authorities` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 359 | POST | `/certification-authorities` | `authority.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 360 | GET | `/certification-authorities/:id` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 361 | PATCH | `/certification-authorities/:id` | `authority.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 362 | POST | `/certification-authorities/:id/activate` | `authority.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 363 | GET | `/certification-authorities/:id/certifications` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 364 | POST | `/certification-authorities/:id/deactivate` | `authority.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 365 | GET | `/certifications` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 366 | GET | `/certifications/:id` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 367 | GET | `/platform-admin/certifications` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 368 | POST | `/platform-admin/certifications` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 369 | GET | `/platform-admin/certifications/:id` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 370 | PATCH | `/platform-admin/certifications/:id` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 371 | POST | `/platform-admin/certifications/:id/activate` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 372 | POST | `/platform-admin/certifications/:id/archive` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 373 | POST | `/platform-admin/certifications/:id/deactivate` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 374 | GET | `/platform-admin/certifications/:id/history` | `certification.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 375 | GET | `/certification-categories` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 376 | GET | `/certification-levels` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 377 | GET | `/platform-admin/question-banks` | `question_bank.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 378 | POST | `/platform-admin/question-banks` | `question_bank.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 379 | GET | `/platform-admin/question-banks/:bankId` | `question_bank.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 380 | PATCH | `/platform-admin/question-banks/:bankId` | `question_bank.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 381 | POST | `/platform-admin/question-banks/:bankId/activate` | `question_bank.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 382 | POST | `/platform-admin/question-banks/:bankId/archive` | `question_bank.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 383 | POST | `/platform-admin/question-banks/:bankId/deactivate` | `question_bank.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 384 | GET | `/platform-admin/question-banks/:bankId/questions` | `question.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 385 | GET | `/platform-admin/questions` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 386 | POST | `/platform-admin/questions` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 387 | GET | `/platform-admin/questions/:questionId` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 388 | PATCH | `/platform-admin/questions/:questionId` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 389 | POST | `/platform-admin/questions/:questionId/approve` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 390 | POST | `/platform-admin/questions/:questionId/archive` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 391 | POST | `/platform-admin/questions/:questionId/publish` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 392 | POST | `/platform-admin/questions/:questionId/reject` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 393 | POST | `/platform-admin/questions/:questionId/request-revision` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 394 | GET | `/platform-admin/questions/:questionId/reviews` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 395 | POST | `/platform-admin/questions/:questionId/submit-review` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 396 | POST | `/platform-admin/questions/:questionId/unpublish` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 397 | GET | `/platform-admin/questions/:questionId/versions` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 398 | GET | `/platform-admin/questions/:questionId/versions/:versionId` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 399 | POST | `/platform-admin/questions/check-duplicates` | `question.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 400 | GET | `/academies/:academyId/question-banks` | `qb.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 401 | POST | `/academies/:academyId/question-banks` | `qb.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 402 | GET | `/academies/:academyId/question-banks/:bankId` | `qb.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 403 | PATCH | `/academies/:academyId/question-banks/:bankId` | `qb.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 404 | POST | `/academies/:academyId/question-banks/:bankId/activate` | `qb.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 405 | POST | `/academies/:academyId/question-banks/:bankId/archive` | `qb.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 406 | POST | `/academies/:academyId/question-banks/:bankId/deactivate` | `qb.manage` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 407 | GET | `/academies/:academyId/question-banks/:bankId/questions` | `question.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 408 | GET | `/academies/:academyId/question-imports` | `qb.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 409 | POST | `/academies/:academyId/question-imports` | `qb.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 410 | GET | `/academies/:academyId/question-imports/:importId` | `qb.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 411 | POST | `/academies/:academyId/question-imports/:importId/confirm` | `qb.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 412 | GET | `/academies/:academyId/question-imports/:importId/errors` | `qb.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 413 | POST | `/academies/:academyId/question-imports/:importId/retry` | `qb.manage` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 414 | GET | `/academies/:academyId/questions` | `question.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 415 | POST | `/academies/:academyId/questions` | `question.create` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 416 | GET | `/academies/:academyId/questions/:questionId` | `question.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 417 | PATCH | `/academies/:academyId/questions/:questionId` | `question.update` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 418 | POST | `/academies/:academyId/questions/:questionId/approve` | `question.review` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 419 | POST | `/academies/:academyId/questions/:questionId/archive` | `question.update` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 420 | POST | `/academies/:academyId/questions/:questionId/publish` | `question.review` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 421 | POST | `/academies/:academyId/questions/:questionId/reject` | `question.review` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 422 | POST | `/academies/:academyId/questions/:questionId/request-revision` | `question.review` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 423 | GET | `/academies/:academyId/questions/:questionId/reviews` | `question.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 424 | POST | `/academies/:academyId/questions/:questionId/submit-review` | `question.update` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 425 | POST | `/academies/:academyId/questions/:questionId/unpublish` | `question.review` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 426 | GET | `/academies/:academyId/questions/:questionId/versions` | `question.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 427 | GET | `/academies/:academyId/questions/:questionId/versions/:versionId` | `question.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 428 | POST | `/academies/:academyId/questions/check-duplicates` | `question.view` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 429 | GET | `/academies/:academyId/subscription` | `subscription.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 430 | GET | `/academies/:academyId/subscription/entitlements` | `subscription.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 431 | GET | `/academies/:academyId/subscription/history` | `subscription.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 432 | GET | `/academies/:academyId/subscription/periods` | `subscription.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 433 | GET | `/corporate/:corporateId/subscription` | `corp.subscription.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 434 | GET | `/corporate/:corporateId/subscription/entitlements` | `corp.subscription.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 435 | GET | `/corporate/:corporateId/subscription/history` | `corp.subscription.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 436 | GET | `/corporate/:corporateId/subscription/periods` | `corp.subscription.view` | yes |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 437 | GET | `/platform-admin/subscription-plans` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 438 | POST | `/platform-admin/subscription-plans` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 439 | GET | `/platform-admin/subscription-plans/:planId` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 440 | POST | `/platform-admin/subscription-plans/:planId/activate` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 441 | POST | `/platform-admin/subscription-plans/:planId/deactivate` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 442 | POST | `/platform-admin/subscription-plans/:planId/versions` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 443 | PATCH | `/platform-admin/subscription-plans/:planId/versions/:versionId/retire` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 444 | GET | `/subscription-plans` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 445 | GET | `/subscription-plans/:planId` | `_(authenticated only)_` |  |  |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 446 | GET | `/platform-admin/entitlement-overrides` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 447 | POST | `/platform-admin/entitlement-overrides` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 448 | POST | `/platform-admin/entitlement-overrides/:overrideId/revoke` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 449 | GET | `/platform-admin/subscriptions` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 450 | POST | `/platform-admin/subscriptions` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 451 | GET | `/platform-admin/subscriptions/:subscriptionId` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 452 | POST | `/platform-admin/subscriptions/:subscriptionId/activate` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 453 | POST | `/platform-admin/subscriptions/:subscriptionId/cancel` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 454 | POST | `/platform-admin/subscriptions/:subscriptionId/change-plan` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 455 | POST | `/platform-admin/subscriptions/:subscriptionId/convert-trial` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 456 | GET | `/platform-admin/subscriptions/:subscriptionId/entitlements` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 457 | POST | `/platform-admin/subscriptions/:subscriptionId/extend` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 458 | POST | `/platform-admin/subscriptions/:subscriptionId/renew` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 459 | POST | `/platform-admin/subscriptions/:subscriptionId/resume` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |
| 460 | POST | `/platform-admin/subscriptions/:subscriptionId/suspend` | `plan.manage` | yes | yes |  | JWT realm/client role + group path (see design doc Sec.3-4) |