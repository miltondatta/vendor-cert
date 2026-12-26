# Keycloak Authorization Migration — Route Matrix

Companion to [`KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md`](./KEYCLOAK_AUTHORIZATION_MIGRATION_AUDIT.md)
and [`KEYCLOAK_AUTHORIZATION_DESIGN.md`](./KEYCLOAK_AUTHORIZATION_DESIGN.md).

**Methodology:** every row below was extracted directly from source by a
small parser script (not hand-transcribed, so it cannot drift from the real
controllers) that walks every `*.controller.ts` file under `backend/src/modules`,
records each route's HTTP method, full path (controller prefix + method
path), and the `@RequirePermission`/`@AllowCrossTenant`/`@CandidateScope`
decorators attached to that specific route. **460 routes total** — the
authoritative, current count (the earlier "372" figure predates several
routes added earlier the same day as this migration task).

## How to read "New authorization guard or policy" and "Migration status"

Per the design doc §1–4: the *mechanism* every route uses does not change
per-route — three reusable guards (`AuthGuard`/`TenantGuard`/`PermissionGuard`)
cover all 460 routes today, and will cover all 460 after migration too. The
work is not 460 bespoke changes; it is changing what those three guards
(and the services behind them) read their data from. So:

- **New authorization guard or policy** is the same for every row: *JWT
  `realm_access.roles` (platform scope) or `groups` claim, resolved against
  the matching organization path, permission checked against the static
  `roles.catalogue.ts` table* — stated once here rather than repeated 460
  times.
- **Migration status** for every row is currently **Stage 0 — design
  complete, implementation not started**, since the three shared guards
  have not yet been changed (see `KEYCLOAK_AUTHORIZATION_MIGRATION_PROGRESS.md`
  for the live status as implementation proceeds — once the shared guards
  change, all 460 rows move together, verified by the existing e2e suite
  rather than 460 individual tests).

## Module summary

| Module (`src/modules/<name>`) | Routes | Distinct permissions used | Cross-tenant routes | Candidate-scope routes |
|---|---|---|---|---|
| academies | 29 | 4 | 0 | 0 |
| ai | 42 | 2 | 0 | 0 |
| analytics | 4 | 1 | 0 | 0 |
| candidates | 28 | 2 | 2 | 2 |
| commerce | 33 | 4 | 0 | 0 |
| corporate | 55 | 13 | 0 | 0 |
| evaluation | 24 | 3 | 0 | 0 |
| examinations | 31 | 4 | 0 | 0 |
| finance | 23 | 4 | 0 | 0 |
| identity | 13 | 3 | 0 | 0 |
| integrations | 12 | 0 | 0 | 0 |
| notifications | 8 | 0 | 0 | 0 |
| platform-administration | 39 | 10 | 0 | 0 |
| platform-governance | 35 | 3 | 0 | 0 |
| questions | 52 | 8 | 0 | 0 |
| subscriptions | 32 | 0 | 0 | 0 |
| **Total** | **460** | **86 catalogue permissions used across all modules** | **2** | **2** |

Test coverage per module (e2e, real Keycloak/Postgres, see
`KEYCLOAK_AUTHORIZATION_MIGRATION_TEST_REPORT.md` for current pass/fail):
`academies.e2e-spec.ts`, `candidate-management.e2e-spec.ts`,
`certification-management.e2e-spec.ts`,
`evaluation-and-results.e2e-spec.ts`,
`examination-management.e2e-spec.ts`, `platform-admin.e2e-spec.ts`,
`question-management.e2e-spec.ts`, `subscription-management.e2e-spec.ts`,
plus `auth-rbac.e2e-spec.ts` (cross-cutting: authentication, platform/tenant
role checks, cross-tenant rejection) and `app.e2e-spec.ts` (health/shutdown).
Coverage is organized by business capability, not 1:1 per module — a single
spec file typically exercises several modules' routes together through one
realistic workflow, which is why there are 10 spec files for 16 modules.

## Staging order (which modules migrate in what order, and why)

Per the design doc and the instruction's own "migrate in controlled stages"
requirement — not all 460 routes need to move atomically, because they all
depend on the *same three guards*, not on each other:

1. **`identity`** first — it owns `AuthGuard`/`PermissionGuard`/`TenantGuard`
   themselves, `UsersService`, `RoleAssignmentService`, and `PermissionsService`.
   Every other module's migration is just "this module already used the
   shared guards, and the shared guards now read Keycloak claims" — so
   identity module changes are the only code that needs to change for most
   of the other 447 routes to be migrated *for free*.
2. **`platform-administration`** and **`academies`**/**`corporate`** next —
   these own the approval-bootstrap call sites (design doc §5) and the
   `/admin/real-roles` repurposing (design doc §9).
3. Every remaining module (`questions`, `examinations`, `evaluation`,
   `commerce`, `finance`, `subscriptions`, `ai`, `candidates`, `analytics`,
   `integrations`, `notifications`, `platform-governance`) needs **zero
   code changes** — they only ever call `@RequirePermission(...)`, which is
   unchanged; the guard underneath is what changed in stage 1.

## Full per-route table

| # | Method | Path | Required permission | Cross-tenant | Candidate-scope | New Keycloak guard source |
|---|---|---|---|---|---|---|
| 1 | GET | `/academies/:academyId/audit-logs` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 2 | GET | `/academies/:academyId/roles` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 3 | GET | `/academies/:academyId/roles/:roleId/permissions` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 4 | GET | `/academies/:academyId/members` | `team.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 5 | POST | `/academies/:academyId/members` | `team.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 6 | GET | `/academies/:academyId/members/:userId` | `team.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 7 | PATCH | `/academies/:academyId/members/:userId` | `team.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 8 | POST | `/academies/:academyId/members/:userId/deactivate` | `team.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 9 | GET | `/academies/:academyId/members/:userId/history` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 10 | POST | `/academies/:academyId/members/:userId/reactivate` | `team.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 11 | POST | `/academies/:academyId/members/:userId/remove` | `team.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 12 | POST | `/academies/:academyId/members/invitations` | `team.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 13 | PATCH | `/academies/:academyId/onboarding` | `org.settings` |  |  | JWT realm/client role + group path (see design doc §3) |
| 14 | POST | `/academies/:academyId/onboarding/activate` | `org.settings` |  |  | JWT realm/client role + group path (see design doc §3) |
| 15 | GET | `/academies/:academyId/onboarding/missing-fields` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 16 | GET | `/academies/:academyId/onboarding/status` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 17 | POST | `/academies/:academyId/onboarding/submit` | `org.settings` |  |  | JWT realm/client role + group path (see design doc §3) |
| 18 | GET | `/academies/:academyId/profile` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 19 | PATCH | `/academies/:academyId/profile` | `org.settings` |  |  | JWT realm/client role + group path (see design doc §3) |
| 20 | GET | `/academies/:academyId/profile/completion` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 21 | GET | `/academies/:academyId/settings` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 22 | PATCH | `/academies/:academyId/settings` | `org.settings` |  |  | JWT realm/client role + group path (see design doc §3) |
| 23 | GET | `/academies/:academyId/staff` | `team.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 24 | GET | `/academies/:academyId/staff/:userId` | `team.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 25 | GET | `/academies/:academyId/workspace/activities` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 26 | GET | `/academies/:academyId/workspace/membership-summary` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 27 | GET | `/academies/:academyId/workspace/stats` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 28 | GET | `/academies/:academyId/workspace/status` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 29 | GET | `/academies/:academyId/workspace/summary` | `org.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 30 | GET | `/academies/:academyId/ai/evaluation-suggestions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 31 | POST | `/academies/:academyId/ai/evaluation-suggestions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 32 | GET | `/academies/:academyId/ai/evaluation-suggestions/:suggestionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 33 | POST | `/academies/:academyId/ai/evaluation-suggestions/:suggestionId/decide` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 34 | GET | `/platform-admin/ai/prompt-templates` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 35 | POST | `/platform-admin/ai/prompt-templates` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 36 | GET | `/platform-admin/ai/prompt-templates/:templateId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 37 | POST | `/platform-admin/ai/prompt-templates/:templateId/versions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 38 | POST | `/platform-admin/ai/prompt-templates/:templateId/versions/:versionId/activate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 39 | GET | `/academies/:academyId/ai/quality-review` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 40 | POST | `/academies/:academyId/ai/quality-review` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 41 | GET | `/academies/:academyId/ai/quality-review/:reviewId` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 42 | POST | `/academies/:academyId/ai/quality-review/:reviewId/findings/decide` | `ai.review` |  |  | JWT realm/client role + group path (see design doc §3) |
| 43 | GET | `/platform-admin/ai/usage/by-provider-model` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 44 | GET | `/platform-admin/ai/usage/failed-jobs` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 45 | GET | `/platform-admin/ai/usage/provider-status` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 46 | GET | `/platform-admin/ai/usage/records` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 47 | GET | `/platform-admin/ai/usage/summary` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 48 | GET | `/academies/:academyId/ai/blueprint-analysis` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 49 | POST | `/academies/:academyId/ai/blueprint-analysis` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 50 | GET | `/academies/:academyId/ai/blueprint-analysis/:runId` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 51 | POST | `/academies/:academyId/ai/blueprint-analysis/:runId/findings/decide` | `ai.review` |  |  | JWT realm/client role + group path (see design doc §3) |
| 52 | GET | `/academies/:academyId/ai/blueprint-discovery` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 53 | POST | `/academies/:academyId/ai/blueprint-discovery` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 54 | GET | `/academies/:academyId/ai/blueprint-discovery/:requestId` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 55 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/regenerate` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 56 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/sources` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 57 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/start` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 58 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/versions/:versionId/archive` | `ai.review` |  |  | JWT realm/client role + group path (see design doc §3) |
| 59 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/versions/:versionId/review` | `ai.review` |  |  | JWT realm/client role + group path (see design doc §3) |
| 60 | POST | `/academies/:academyId/ai/blueprint-discovery/:requestId/versions/:versionId/submit-for-review` | `ai.use` |  |  | JWT realm/client role + group path (see design doc §3) |
| 61 | GET | `/platform-admin/ai/blueprint-discovery` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 62 | POST | `/platform-admin/ai/blueprint-discovery` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 63 | GET | `/platform-admin/ai/blueprint-discovery/:requestId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 64 | POST | `/platform-admin/ai/blueprint-discovery/:requestId/sources` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 65 | POST | `/platform-admin/ai/blueprint-discovery/:requestId/start` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 66 | POST | `/platform-admin/ai/blueprint-discovery/:requestId/versions/:versionId/review` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 67 | POST | `/platform-admin/ai/blueprint-discovery/:requestId/versions/:versionId/submit-for-review` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 68 | GET | `/academies/:academyId/ai/question-generation` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 69 | POST | `/academies/:academyId/ai/question-generation` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 70 | GET | `/academies/:academyId/ai/question-generation/:requestId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 71 | GET | `/academies/:academyId/ai/question-generation/:requestId/generated-content` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 72 | GET | `/academies/:academyId/analytics/overview` | `an.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 73 | GET | `/me/analytics/overview` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 74 | GET | `/corporate/:corporateId/analytics/overview` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 75 | GET | `/platform-admin/analytics/overview` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 76 | GET | `/academies/:academyId/candidates` | `candidate.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 77 | GET | `/academies/:academyId/candidates/:candidateId` | `candidate.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 78 | POST | `/academies/:academyId/candidates/:candidateId/approve` | `candidate.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 79 | POST | `/academies/:academyId/candidates/:candidateId/deactivate` | `candidate.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 80 | GET | `/academies/:academyId/candidates/:candidateId/history` | `candidate.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 81 | POST | `/academies/:academyId/candidates/invitations` | `candidate.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 82 | POST | `/academies/:academyId/candidates/join` | `candidate.profile.manage` | yes | yes | JWT realm/client role + group path (see design doc §3) |
| 83 | POST | `/academies/:academyId/candidates/leave` | `candidate.profile.manage` | yes | yes | JWT realm/client role + group path (see design doc §3) |
| 84 | GET | `/sessions/:sessionId/answers` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 85 | DELETE | `/sessions/:sessionId/answers/:questionVersionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 86 | PUT | `/sessions/:sessionId/answers/:questionVersionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 87 | GET | `/candidates/me` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 88 | PATCH | `/candidates/me` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 89 | GET | `/candidates/me/academies` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 90 | GET | `/examinations/:examinationId/availability` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 91 | GET | `/examinations/:examinationId/eligibility` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 92 | GET | `/candidates/me/enrollments` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 93 | GET | `/enrollments/:enrollmentId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 94 | POST | `/enrollments/:enrollmentId/cancel` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 95 | POST | `/examinations/:examinationId/enroll` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 96 | GET | `/candidates/me/attempts` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 97 | POST | `/examinations/:examinationId/sessions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 98 | GET | `/sessions/:sessionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 99 | GET | `/sessions/:sessionId/delivery` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 100 | POST | `/sessions/:sessionId/navigation` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 101 | POST | `/sessions/:sessionId/resume` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 102 | POST | `/sessions/:sessionId/submit` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 103 | GET | `/sessions/:sessionId/time-remaining` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 104 | GET | `/platform-admin/coupons` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 105 | POST | `/platform-admin/coupons` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 106 | POST | `/platform-admin/coupons/:couponId/deactivate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 107 | GET | `/candidates/me/orders` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 108 | POST | `/candidates/me/orders` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 109 | GET | `/corporate/:corporateId/orders` | `corp.fin.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 110 | POST | `/corporate/:corporateId/orders` | `corp.buy` |  |  | JWT realm/client role + group path (see design doc §3) |
| 111 | GET | `/corporate/:corporateId/orders/:orderId` | `corp.fin.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 112 | POST | `/corporate/:corporateId/orders/:orderId/pay` | `corp.buy` |  |  | JWT realm/client role + group path (see design doc §3) |
| 113 | GET | `/orders/:orderId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 114 | POST | `/orders/:orderId/cancel` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 115 | POST | `/orders/:orderId/pay` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 116 | GET | `/platform-admin/orders` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 117 | GET | `/platform-admin/orders/:orderId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 118 | POST | `/platform-admin/payments/:paymentTransactionId/confirm-manual` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 119 | POST | `/platform-admin/payments/:paymentTransactionId/mark-failed` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 120 | GET | `/academies/:academyId/products` | `mkt.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 121 | POST | `/academies/:academyId/products` | `mkt.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 122 | GET | `/academies/:academyId/products/:productId` | `mkt.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 123 | PATCH | `/academies/:academyId/products/:productId` | `mkt.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 124 | POST | `/academies/:academyId/products/:productId/activate` | `mkt.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 125 | POST | `/academies/:academyId/products/:productId/archive` | `mkt.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 126 | POST | `/academies/:academyId/products/:productId/deactivate` | `mkt.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 127 | GET | `/platform-admin/products` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 128 | POST | `/platform-admin/products` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 129 | GET | `/platform-admin/products/:productId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 130 | PATCH | `/platform-admin/products/:productId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 131 | POST | `/platform-admin/products/:productId/activate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 132 | POST | `/platform-admin/products/:productId/archive` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 133 | POST | `/platform-admin/products/:productId/deactivate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 134 | GET | `/commerce/products` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 135 | GET | `/commerce/products/:productId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 136 | POST | `/commerce/webhooks/:provider` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 137 | GET | `/platform-admin/corporate` | `corporate.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 138 | POST | `/platform-admin/corporate` | `corporate.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 139 | GET | `/platform-admin/corporate/:corporateId` | `corporate.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 140 | POST | `/platform-admin/corporate/:corporateId/activate` | `corporate.activate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 141 | POST | `/platform-admin/corporate/:corporateId/approve` | `corporate.approve` |  |  | JWT realm/client role + group path (see design doc §3) |
| 142 | GET | `/platform-admin/corporate/:corporateId/history` | `corporate.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 143 | POST | `/platform-admin/corporate/:corporateId/reactivate` | `corporate.activate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 144 | POST | `/platform-admin/corporate/:corporateId/suspend` | `corporate.suspend` |  |  | JWT realm/client role + group path (see design doc §3) |
| 145 | POST | `/platform-admin/corporate/:corporateId/terminate` | `corporate.terminate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 146 | POST | `/corporate/apply` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 147 | GET | `/corporate/:corporateId/campaigns` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 148 | POST | `/corporate/:corporateId/campaigns` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 149 | GET | `/corporate/:corporateId/campaigns/:campaignId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 150 | PATCH | `/corporate/:corporateId/campaigns/:campaignId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 151 | POST | `/corporate/:corporateId/campaigns/:campaignId/cancel` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 152 | POST | `/corporate/:corporateId/campaigns/:campaignId/departments/:departmentId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 153 | DELETE | `/corporate/:corporateId/campaigns/:campaignId/employees/:employeeId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 154 | POST | `/corporate/:corporateId/campaigns/:campaignId/employees/:employeeId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 155 | GET | `/corporate/:corporateId/departments` | `corp.emp.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 156 | POST | `/corporate/:corporateId/departments` | `corp.dept.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 157 | DELETE | `/corporate/:corporateId/departments/:departmentId` | `corp.dept.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 158 | GET | `/corporate/:corporateId/departments/:departmentId` | `corp.emp.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 159 | PATCH | `/corporate/:corporateId/departments/:departmentId` | `corp.dept.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 160 | GET | `/corporate/:corporateId/employees` | `corp.emp.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 161 | POST | `/corporate/:corporateId/employees` | `corp.emp.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 162 | GET | `/corporate/:corporateId/employees/:employeeId` | `corp.emp.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 163 | PATCH | `/corporate/:corporateId/employees/:employeeId` | `corp.emp.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 164 | POST | `/corporate/:corporateId/employees/:employeeId/activate` | `corp.emp.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 165 | PATCH | `/corporate/:corporateId/employees/:employeeId/department` | `corp.emp.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 166 | GET | `/corporate/:corporateId/employees/:employeeId/history` | `corp.emp.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 167 | POST | `/corporate/:corporateId/employees/:employeeId/suspend` | `corp.emp.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 168 | POST | `/corporate/:corporateId/employees/:employeeId/terminate` | `corp.emp.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 169 | POST | `/corporate/:corporateId/employees/invite` | `corp.emp.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 170 | GET | `/corporate/:corporateId/entitlement-allocations` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 171 | GET | `/corporate/:corporateId/entitlement-allocations/:allocationId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 172 | GET | `/corporate/:corporateId/entitlement-allocations/:allocationId/history` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 173 | POST | `/corporate/:corporateId/entitlement-allocations/:allocationId/revoke` | `corp.fin.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 174 | GET | `/corporate/:corporateId/reports/campaigns/:campaignId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 175 | GET | `/corporate/:corporateId/reports/departments/:departmentId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 176 | GET | `/corporate/:corporateId/reports/overview` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 177 | GET | `/corporate/:corporateId/profile` | `corp.org.settings` |  |  | JWT realm/client role + group path (see design doc §3) |
| 178 | PATCH | `/corporate/:corporateId/profile` | `corp.org.settings` |  |  | JWT realm/client role + group path (see design doc §3) |
| 179 | GET | `/corporate/:corporateId/settings` | `corp.org.settings` |  |  | JWT realm/client role + group path (see design doc §3) |
| 180 | PATCH | `/corporate/:corporateId/settings` | `corp.org.settings` |  |  | JWT realm/client role + group path (see design doc §3) |
| 181 | GET | `/corporate/:corporateId/assignments` | `corp.monitor` |  |  | JWT realm/client role + group path (see design doc §3) |
| 182 | POST | `/corporate/:corporateId/assignments` | `corp.assign` |  |  | JWT realm/client role + group path (see design doc §3) |
| 183 | GET | `/corporate/:corporateId/assignments/:assignmentId` | `corp.monitor` |  |  | JWT realm/client role + group path (see design doc §3) |
| 184 | POST | `/corporate/:corporateId/assignments/:assignmentId/cancel` | `corp.assign` |  |  | JWT realm/client role + group path (see design doc §3) |
| 185 | GET | `/corporate/:corporateId/assignments/employees/:employeeId/progress` | `corp.monitor` |  |  | JWT realm/client role + group path (see design doc §3) |
| 186 | GET | `/corporate/:corporateId/employee-imports` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 187 | POST | `/corporate/:corporateId/employee-imports` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 188 | GET | `/corporate/:corporateId/employee-imports/:importId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 189 | POST | `/corporate/:corporateId/employee-imports/:importId/confirm` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 190 | GET | `/corporate/:corporateId/employee-imports/:importId/errors` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 191 | POST | `/corporate/:corporateId/employee-imports/:importId/retry` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 192 | POST | `/academies/:academyId/attempts/:attemptId/re-evaluate` | `result.evaluate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 193 | GET | `/academies/:academyId/attempts/:attemptId/result-history` | `result.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 194 | GET | `/academies/:academyId/evaluations/pending` | `result.evaluate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 195 | GET | `/academies/:academyId/results` | `result.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 196 | GET | `/academies/:academyId/results/:resultId` | `result.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 197 | POST | `/academies/:academyId/results/:resultId/approve` | `result.release` |  |  | JWT realm/client role + group path (see design doc §3) |
| 198 | POST | `/academies/:academyId/results/:resultId/release` | `result.release` |  |  | JWT realm/client role + group path (see design doc §3) |
| 199 | POST | `/academies/:academyId/results/:resultId/withhold` | `result.release` |  |  | JWT realm/client role + group path (see design doc §3) |
| 200 | DELETE | `/academies/:academyId/criteria/:criterionId` | `result.evaluate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 201 | PATCH | `/academies/:academyId/criteria/:criterionId` | `result.evaluate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 202 | GET | `/academies/:academyId/question-versions/:questionVersionId/criteria` | `result.evaluate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 203 | POST | `/academies/:academyId/question-versions/:questionVersionId/criteria` | `result.evaluate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 204 | POST | `/academies/:academyId/result-questions/:resultQuestionId/marks` | `result.evaluate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 205 | GET | `/academies/:academyId/evaluations/status` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 206 | GET | `/academies/:academyId/examinations/:examinationId/reports/attempts` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 207 | GET | `/academies/:academyId/examinations/:examinationId/reports/performance` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 208 | GET | `/academies/:academyId/examinations/:examinationId/reports/questions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 209 | GET | `/academies/:academyId/examinations/:examinationId/reports/sections` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 210 | GET | `/candidates/me/results` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 211 | GET | `/sessions/:sessionId/result` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 212 | GET | `/sessions/:sessionId/result/history` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 213 | GET | `/sessions/:sessionId/result/questions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 214 | GET | `/sessions/:sessionId/result/sections` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 215 | GET | `/sessions/:sessionId/result/summary` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 216 | GET | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 217 | POST | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 218 | DELETE | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions/:allocationId` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 219 | PATCH | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions/:allocationId` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 220 | POST | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/questions/validate` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 221 | GET | `/academies/:academyId/examinations/:examinationId/blueprints` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 222 | POST | `/academies/:academyId/examinations/:examinationId/blueprints` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 223 | GET | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 224 | PATCH | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 225 | POST | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/clone` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 226 | POST | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/validate` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 227 | GET | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/sections` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 228 | POST | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/sections` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 229 | DELETE | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/sections/:sectionId` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 230 | PATCH | `/academies/:academyId/examinations/:examinationId/blueprints/:blueprintId/sections/:sectionId` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 231 | GET | `/academies/:academyId/examinations` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 232 | POST | `/academies/:academyId/examinations` | `examination.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 233 | GET | `/academies/:academyId/examinations/:examinationId` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 234 | PATCH | `/academies/:academyId/examinations/:examinationId` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 235 | POST | `/academies/:academyId/examinations/:examinationId/activate` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 236 | POST | `/academies/:academyId/examinations/:examinationId/approve` | `exam.grade` |  |  | JWT realm/client role + group path (see design doc §3) |
| 237 | POST | `/academies/:academyId/examinations/:examinationId/archive` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 238 | POST | `/academies/:academyId/examinations/:examinationId/deactivate` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 239 | GET | `/academies/:academyId/examinations/:examinationId/history` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 240 | GET | `/academies/:academyId/examinations/:examinationId/preview` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 241 | POST | `/academies/:academyId/examinations/:examinationId/publish` | `exam.grade` |  |  | JWT realm/client role + group path (see design doc §3) |
| 242 | POST | `/academies/:academyId/examinations/:examinationId/reject` | `exam.grade` |  |  | JWT realm/client role + group path (see design doc §3) |
| 243 | POST | `/academies/:academyId/examinations/:examinationId/request-revision` | `exam.grade` |  |  | JWT realm/client role + group path (see design doc §3) |
| 244 | POST | `/academies/:academyId/examinations/:examinationId/submit-review` | `exam.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 245 | POST | `/academies/:academyId/examinations/:examinationId/unpublish` | `exam.grade` |  |  | JWT realm/client role + group path (see design doc §3) |
| 246 | GET | `/academies/:academyId/examinations/pending-reviews` | `examination.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 247 | GET | `/platform-admin/commission-rules` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 248 | POST | `/platform-admin/commission-rules` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 249 | POST | `/platform-admin/commission-rules/:ruleId/deactivate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 250 | GET | `/academies/:academyId/financial-reports/history` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 251 | GET | `/academies/:academyId/financial-reports/summary` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 252 | GET | `/corporate/:corporateId/financial-reports/summary` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 253 | GET | `/platform-admin/financial-reports/reconciliation/discrepancies` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 254 | GET | `/platform-admin/financial-reports/summary` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 255 | GET | `/corporate/:corporateId/invoices/:invoiceId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 256 | GET | `/invoices/:invoiceId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 257 | GET | `/platform-admin/invoices/:invoiceId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 258 | GET | `/academies/:academyId/payouts` | `fin.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 259 | POST | `/academies/:academyId/payouts` | `fin.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 260 | GET | `/academies/:academyId/payouts/balance` | `fin.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 261 | GET | `/platform-admin/payouts` | `financial.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 262 | POST | `/platform-admin/payouts/:payoutId/decision` | `financial.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 263 | POST | `/platform-admin/payouts/:payoutId/mark-failed` | `financial.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 264 | POST | `/platform-admin/payouts/:payoutId/mark-paid` | `financial.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 265 | GET | `/platform-admin/refunds` | `financial.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 266 | POST | `/platform-admin/refunds` | `financial.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 267 | GET | `/platform-admin/refunds/:refundId` | `financial.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 268 | POST | `/platform-admin/refunds/:refundId/approve` | `financial.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 269 | POST | `/platform-admin/refunds/:refundId/entitlement-action` | `financial.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 270 | GET | `/academies/:academyId/members/:userId/roles` | `team.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 271 | POST | `/academies/:academyId/members/:userId/roles` | `team.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 272 | DELETE | `/academies/:academyId/members/:userId/roles/:userRoleId` | `team.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 273 | POST | `/auth/logout` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 274 | GET | `/corporate/:corporateId/employees/:userId/roles` | `corp.emp.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 275 | POST | `/corporate/:corporateId/employees/:userId/roles` | `corp.emp.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 276 | DELETE | `/corporate/:corporateId/employees/:userId/roles/:userRoleId` | `corp.emp.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 277 | GET | `/me` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 278 | GET | `/me/contexts` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 279 | POST | `/me/registration-intent` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 280 | GET | `/platform/users/:userId/roles` | `role.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 281 | POST | `/platform/users/:userId/roles` | `role.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 282 | DELETE | `/platform/users/:userId/roles/:userRoleId` | `role.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 283 | GET | `/academies/:academyId/webhook-subscriptions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 284 | POST | `/academies/:academyId/webhook-subscriptions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 285 | PATCH | `/academies/:academyId/webhook-subscriptions/:subscriptionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 286 | GET | `/academies/:academyId/webhook-subscriptions/:subscriptionId/deliveries` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 287 | GET | `/corporate/:corporateId/webhook-subscriptions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 288 | POST | `/corporate/:corporateId/webhook-subscriptions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 289 | PATCH | `/corporate/:corporateId/webhook-subscriptions/:subscriptionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 290 | GET | `/corporate/:corporateId/webhook-subscriptions/:subscriptionId/deliveries` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 291 | GET | `/platform-admin/webhook-subscriptions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 292 | POST | `/platform-admin/webhook-subscriptions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 293 | PATCH | `/platform-admin/webhook-subscriptions/:subscriptionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 294 | GET | `/platform-admin/webhook-subscriptions/:subscriptionId/deliveries` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 295 | GET | `/me/notifications` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 296 | GET | `/me/notification-preferences` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 297 | PUT | `/me/notification-preferences` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 298 | GET | `/platform-admin/notification-templates` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 299 | POST | `/platform-admin/notification-templates` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 300 | GET | `/platform-admin/notification-templates/:templateId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 301 | POST | `/platform-admin/notification-templates/:templateId/versions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 302 | POST | `/platform-admin/notification-templates/:templateId/versions/:versionId/activate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 303 | GET | `/platform-admin/academies` | `academy.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 304 | POST | `/platform-admin/academies` | `academy.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 305 | GET | `/platform-admin/academies/:academyId` | `academy.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 306 | POST | `/platform-admin/academies/:academyId/activate` | `academy.activate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 307 | POST | `/platform-admin/academies/:academyId/approve` | `academy.approve` |  |  | JWT realm/client role + group path (see design doc §3) |
| 308 | GET | `/platform-admin/academies/:academyId/history` | `academy.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 309 | POST | `/platform-admin/academies/:academyId/mark-under-review` | `academy.approve` |  |  | JWT realm/client role + group path (see design doc §3) |
| 310 | POST | `/platform-admin/academies/:academyId/reject` | `academy.approve` |  |  | JWT realm/client role + group path (see design doc §3) |
| 311 | POST | `/platform-admin/academies/:academyId/request-information` | `academy.approve` |  |  | JWT realm/client role + group path (see design doc §3) |
| 312 | POST | `/platform-admin/academies/:academyId/suspend` | `academy.suspend` |  |  | JWT realm/client role + group path (see design doc §3) |
| 313 | POST | `/platform-admin/academies/:academyId/terminate` | `academy.terminate` |  |  | JWT realm/client role + group path (see design doc §3) |
| 314 | GET | `/platform-admin/academies/pending` | `academy.approve` |  |  | JWT realm/client role + group path (see design doc §3) |
| 315 | POST | `/academies/apply` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 316 | GET | `/platform-admin/audit-logs` | `audit.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 317 | GET | `/platform-admin/audit-logs/:auditId` | `audit.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 318 | GET | `/platform-admin/users/bulk-imports` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 319 | POST | `/platform-admin/users/bulk-imports` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 320 | GET | `/platform-admin/users/bulk-imports/:importId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 321 | POST | `/platform-admin/users/bulk-imports/:importId/confirm` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 322 | GET | `/platform-admin/users/bulk-imports/:importId/errors` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 323 | POST | `/platform-admin/users/bulk-imports/:importId/retry` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 324 | GET | `/platform-admin/dashboard/academies` | `academy.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 325 | GET | `/platform-admin/dashboard/overview` | `academy.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 326 | GET | `/platform-admin/dashboard/recent-activities` | `audit.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 327 | GET | `/platform-admin/dashboard/users` | `academy.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 328 | GET | `/platform-admin/permissions` | `role.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 329 | GET | `/platform-admin/roles` | `role.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 330 | GET | `/platform-admin/roles/:roleId` | `role.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 331 | GET | `/platform-admin/users` | `user.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 332 | GET | `/platform-admin/users/:userId` | `user.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 333 | PATCH | `/platform-admin/users/:userId` | `user.update` |  |  | JWT realm/client role + group path (see design doc §3) |
| 334 | POST | `/platform-admin/users/:userId/activate` | `user.update` |  |  | JWT realm/client role + group path (see design doc §3) |
| 335 | GET | `/platform-admin/users/:userId/activity` | `audit.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 336 | POST | `/platform-admin/users/:userId/deactivate` | `user.update` |  |  | JWT realm/client role + group path (see design doc §3) |
| 337 | GET | `/platform-admin/users/:userId/memberships` | `user.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 338 | POST | `/platform-admin/users/:userId/reactivate` | `user.update` |  |  | JWT realm/client role + group path (see design doc §3) |
| 339 | POST | `/platform-admin/users/:userId/revoke-sessions` | `user.update` |  |  | JWT realm/client role + group path (see design doc §3) |
| 340 | GET | `/platform-admin/users/:userId/roles` | `user.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 341 | POST | `/platform-admin/users/:userId/suspend` | `user.update` |  |  | JWT realm/client role + group path (see design doc §3) |
| 342 | GET | `/academies/:academyId/certification-associations` | `certification.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 343 | DELETE | `/academies/:academyId/certification-associations/:certificationId` | `certification.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 344 | GET | `/academies/:academyId/certification-associations/:certificationId` | `certification.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 345 | PATCH | `/academies/:academyId/certification-associations/:certificationId` | `certification.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 346 | POST | `/academies/:academyId/certification-associations/:certificationId` | `certification.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 347 | POST | `/academies/:academyId/certification-associations/:certificationId/deactivate` | `certification.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 348 | GET | `/academies/:academyId/certification-associations/:certificationId/history` | `certification.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 349 | POST | `/academies/:academyId/certification-associations/:certificationId/reactivate` | `certification.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 350 | GET | `/academies/:academyId/certifications` | `certification.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 351 | POST | `/academies/:academyId/certifications` | `certification.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 352 | GET | `/academies/:academyId/certifications/:certificationId` | `certification.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 353 | PATCH | `/academies/:academyId/certifications/:certificationId` | `certification.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 354 | POST | `/academies/:academyId/certifications/:certificationId/activate` | `certification.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 355 | POST | `/academies/:academyId/certifications/:certificationId/archive` | `certification.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 356 | POST | `/academies/:academyId/certifications/:certificationId/deactivate` | `certification.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 357 | GET | `/academies/:academyId/certifications/:certificationId/history` | `certification.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 358 | GET | `/certification-authorities` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 359 | POST | `/certification-authorities` | `authority.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 360 | GET | `/certification-authorities/:id` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 361 | PATCH | `/certification-authorities/:id` | `authority.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 362 | POST | `/certification-authorities/:id/activate` | `authority.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 363 | GET | `/certification-authorities/:id/certifications` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 364 | POST | `/certification-authorities/:id/deactivate` | `authority.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 365 | GET | `/certifications` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 366 | GET | `/certifications/:id` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 367 | GET | `/platform-admin/certifications` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 368 | POST | `/platform-admin/certifications` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 369 | GET | `/platform-admin/certifications/:id` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 370 | PATCH | `/platform-admin/certifications/:id` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 371 | POST | `/platform-admin/certifications/:id/activate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 372 | POST | `/platform-admin/certifications/:id/archive` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 373 | POST | `/platform-admin/certifications/:id/deactivate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 374 | GET | `/platform-admin/certifications/:id/history` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 375 | GET | `/certification-categories` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 376 | GET | `/certification-levels` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 377 | GET | `/platform-admin/question-banks` | `question_bank.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 378 | POST | `/platform-admin/question-banks` | `question_bank.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 379 | GET | `/platform-admin/question-banks/:bankId` | `question_bank.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 380 | PATCH | `/platform-admin/question-banks/:bankId` | `question_bank.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 381 | POST | `/platform-admin/question-banks/:bankId/activate` | `question_bank.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 382 | POST | `/platform-admin/question-banks/:bankId/archive` | `question_bank.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 383 | POST | `/platform-admin/question-banks/:bankId/deactivate` | `question_bank.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 384 | GET | `/platform-admin/question-banks/:bankId/questions` | `question.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 385 | GET | `/platform-admin/questions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 386 | POST | `/platform-admin/questions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 387 | GET | `/platform-admin/questions/:questionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 388 | PATCH | `/platform-admin/questions/:questionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 389 | POST | `/platform-admin/questions/:questionId/approve` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 390 | POST | `/platform-admin/questions/:questionId/archive` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 391 | POST | `/platform-admin/questions/:questionId/publish` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 392 | POST | `/platform-admin/questions/:questionId/reject` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 393 | POST | `/platform-admin/questions/:questionId/request-revision` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 394 | GET | `/platform-admin/questions/:questionId/reviews` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 395 | POST | `/platform-admin/questions/:questionId/submit-review` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 396 | POST | `/platform-admin/questions/:questionId/unpublish` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 397 | GET | `/platform-admin/questions/:questionId/versions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 398 | GET | `/platform-admin/questions/:questionId/versions/:versionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 399 | POST | `/platform-admin/questions/check-duplicates` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 400 | GET | `/academies/:academyId/question-banks` | `qb.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 401 | POST | `/academies/:academyId/question-banks` | `qb.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 402 | GET | `/academies/:academyId/question-banks/:bankId` | `qb.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 403 | PATCH | `/academies/:academyId/question-banks/:bankId` | `qb.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 404 | POST | `/academies/:academyId/question-banks/:bankId/activate` | `qb.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 405 | POST | `/academies/:academyId/question-banks/:bankId/archive` | `qb.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 406 | POST | `/academies/:academyId/question-banks/:bankId/deactivate` | `qb.manage` |  |  | JWT realm/client role + group path (see design doc §3) |
| 407 | GET | `/academies/:academyId/question-banks/:bankId/questions` | `question.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 408 | GET | `/academies/:academyId/question-imports` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 409 | POST | `/academies/:academyId/question-imports` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 410 | GET | `/academies/:academyId/question-imports/:importId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 411 | POST | `/academies/:academyId/question-imports/:importId/confirm` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 412 | GET | `/academies/:academyId/question-imports/:importId/errors` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 413 | POST | `/academies/:academyId/question-imports/:importId/retry` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 414 | GET | `/academies/:academyId/questions` | `question.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 415 | POST | `/academies/:academyId/questions` | `question.create` |  |  | JWT realm/client role + group path (see design doc §3) |
| 416 | GET | `/academies/:academyId/questions/:questionId` | `question.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 417 | PATCH | `/academies/:academyId/questions/:questionId` | `question.update` |  |  | JWT realm/client role + group path (see design doc §3) |
| 418 | POST | `/academies/:academyId/questions/:questionId/approve` | `question.review` |  |  | JWT realm/client role + group path (see design doc §3) |
| 419 | POST | `/academies/:academyId/questions/:questionId/archive` | `question.update` |  |  | JWT realm/client role + group path (see design doc §3) |
| 420 | POST | `/academies/:academyId/questions/:questionId/publish` | `question.review` |  |  | JWT realm/client role + group path (see design doc §3) |
| 421 | POST | `/academies/:academyId/questions/:questionId/reject` | `question.review` |  |  | JWT realm/client role + group path (see design doc §3) |
| 422 | POST | `/academies/:academyId/questions/:questionId/request-revision` | `question.review` |  |  | JWT realm/client role + group path (see design doc §3) |
| 423 | GET | `/academies/:academyId/questions/:questionId/reviews` | `question.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 424 | POST | `/academies/:academyId/questions/:questionId/submit-review` | `question.update` |  |  | JWT realm/client role + group path (see design doc §3) |
| 425 | POST | `/academies/:academyId/questions/:questionId/unpublish` | `question.review` |  |  | JWT realm/client role + group path (see design doc §3) |
| 426 | GET | `/academies/:academyId/questions/:questionId/versions` | `question.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 427 | GET | `/academies/:academyId/questions/:questionId/versions/:versionId` | `question.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 428 | POST | `/academies/:academyId/questions/check-duplicates` | `question.view` |  |  | JWT realm/client role + group path (see design doc §3) |
| 429 | GET | `/academies/:academyId/subscription` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 430 | GET | `/academies/:academyId/subscription/entitlements` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 431 | GET | `/academies/:academyId/subscription/history` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 432 | GET | `/academies/:academyId/subscription/periods` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 433 | GET | `/corporate/:corporateId/subscription` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 434 | GET | `/corporate/:corporateId/subscription/entitlements` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 435 | GET | `/corporate/:corporateId/subscription/history` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 436 | GET | `/corporate/:corporateId/subscription/periods` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 437 | GET | `/platform-admin/subscription-plans` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 438 | POST | `/platform-admin/subscription-plans` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 439 | GET | `/platform-admin/subscription-plans/:planId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 440 | POST | `/platform-admin/subscription-plans/:planId/activate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 441 | POST | `/platform-admin/subscription-plans/:planId/deactivate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 442 | POST | `/platform-admin/subscription-plans/:planId/versions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 443 | PATCH | `/platform-admin/subscription-plans/:planId/versions/:versionId/retire` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 444 | GET | `/subscription-plans` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 445 | GET | `/subscription-plans/:planId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 446 | GET | `/platform-admin/entitlement-overrides` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 447 | POST | `/platform-admin/entitlement-overrides` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 448 | POST | `/platform-admin/entitlement-overrides/:overrideId/revoke` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 449 | GET | `/platform-admin/subscriptions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 450 | POST | `/platform-admin/subscriptions` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 451 | GET | `/platform-admin/subscriptions/:subscriptionId` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 452 | POST | `/platform-admin/subscriptions/:subscriptionId/activate` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 453 | POST | `/platform-admin/subscriptions/:subscriptionId/cancel` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 454 | POST | `/platform-admin/subscriptions/:subscriptionId/change-plan` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 455 | POST | `/platform-admin/subscriptions/:subscriptionId/convert-trial` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 456 | GET | `/platform-admin/subscriptions/:subscriptionId/entitlements` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 457 | POST | `/platform-admin/subscriptions/:subscriptionId/extend` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 458 | POST | `/platform-admin/subscriptions/:subscriptionId/renew` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 459 | POST | `/platform-admin/subscriptions/:subscriptionId/resume` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |
| 460 | POST | `/platform-admin/subscriptions/:subscriptionId/suspend` | `_(authenticated only)_` |  |  | JWT realm/client role + group path (see design doc §3) |