# Platform Role and Permission Matrix

Generated from `backend/src/common/security/roles.catalogue.ts` and `permissions.catalogue.ts` on 2026-12-29; Template Publisher added 2026-12-30. Those files decide access; the screen at `/admin/roles/matrix` reads them live, so trust it over this copy if they differ. An automated test compares the screen's data with the catalogue.

- Read-only: roles and permissions change only in code. There are no custom roles.
- Nothing is inherited. A role allows exactly what is marked.
- Holding `role.manage` opens role administration; [which roles may be assigned](PLATFORM_ROLE_ADMINISTRATION.md) is a separate rule.

| Role | Category | Keycloak role | Protected | Permissions |
|---|---|---|---|---|
| Super Admin | Administration | Super Admin | Yes | 37 |
| Platform Admin | Administration | Platform Admin | Yes | 32 |
| Template Reviewer | Review | Template Reviewer | No | 2 |
| Template Publisher | Review | Template Publisher | No | 2 |
| Platform Support | Support | Platform Support | No | 6 |
| Finance Administrator | Finance | Finance Administrator | Yes | 3 |
| Candidate | Personal | Candidate | No | 3 |

| Permission | Super Admin | Platform Admin | Template Reviewer | Template Publisher | Platform Support | Finance Administrator | Candidate |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| **Users** | | | | | | | |
| `user.view` | ✓ | ✓ |  |  | ✓ |  |  |
| `user.create` | ✓ | ✓ |  |  |  |  |  |
| `user.update` | ✓ | ✓ |  |  |  |  |  |
| `user.delete` | ✓ | ✓ |  |  |  |  |  |
| `user.bulk_import` | ✓ | ✓ |  |  |  |  |  |
| **Roles** | | | | | | | |
| `role.manage` | ✓ | ✓ |  |  |  |  |  |
| **Academies** | | | | | | | |
| `academy.view` | ✓ | ✓ |  |  | ✓ |  |  |
| `academy.manage` | ✓ | ✓ |  |  |  |  |  |
| `academy.approve` | ✓ | ✓ |  |  |  |  |  |
| `academy.suspend` | ✓ | ✓ |  |  |  |  |  |
| `academy.activate` | ✓ | ✓ |  |  |  |  |  |
| `academy.terminate` | ✓ | ✓ |  |  |  |  |  |
| **Corporate** | | | | | | | |
| `corporate.view` | ✓ | ✓ |  |  | ✓ |  |  |
| `corporate.manage` | ✓ | ✓ |  |  |  |  |  |
| `corporate.approve` | ✓ | ✓ |  |  |  |  |  |
| `corporate.suspend` | ✓ | ✓ |  |  |  |  |  |
| `corporate.activate` | ✓ | ✓ |  |  |  |  |  |
| `corporate.terminate` | ✓ | ✓ |  |  |  |  |  |
| **Taxonomy** | | | | | | | |
| `taxonomy.manage` | ✓ | ✓ |  |  |  |  |  |
| **Authorities** | | | | | | | |
| `authority.manage` | ✓ | ✓ |  |  |  |  |  |
| **Certifications** | | | | | | | |
| `certification.manage` | ✓ | ✓ |  |  |  |  |  |
| **Certification templates** | | | | | | | |
| `certification.template.view` | ✓ | ✓ | ✓ | ✓ |  |  |  |
| `certification.template.create` | ✓ | ✓ |  |  |  |  |  |
| `certification.template.verify` | ✓ |  | ✓ |  |  |  |  |
| `certification.template.publish` | ✓ |  |  | ✓ |  |  |  |
| **Question banks** | | | | | | | |
| `question_bank.manage` | ✓ | ✓ |  |  |  |  |  |
| **Questions** | | | | | | | |
| `question.manage` | ✓ | ✓ |  |  |  |  |  |
| **Candidates** | | | | | | | |
| `candidate.profile.manage` |  |  |  |  |  |  | ✓ |
| `exam.attempt` |  |  |  |  |  |  | ✓ |
| `candidate.purchase.manage` |  |  |  |  |  |  | ✓ |
| **Finance (platform)** | | | | | | | |
| `financial.view` | ✓ |  |  |  |  | ✓ |  |
| `financial.manage` | ✓ |  |  |  |  | ✓ |  |
| `plan.manage` | ✓ |  |  |  |  | ✓ |  |
| **Moderation** | | | | | | | |
| `moderation.manage` | ✓ | ✓ |  |  |  |  |  |
| **Audit** | | | | | | | |
| `audit.view` | ✓ | ✓ |  |  | ✓ |  |  |
| **AI** | | | | | | | |
| `ai.prompt_template.manage` | ✓ | ✓ |  |  |  |  |  |
| `ai.usage.view` | ✓ | ✓ |  |  | ✓ |  |  |
| **Notifications** | | | | | | | |
| `notification.template.manage` | ✓ | ✓ |  |  |  |  |  |
| **Analytics** | | | | | | | |
| `analytics.view` | ✓ | ✓ |  |  | ✓ |  |  |
| **Integrations** | | | | | | | |
| `integration.manage` | ✓ | ✓ |  |  |  |  |  |
