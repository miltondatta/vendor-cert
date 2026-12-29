# User Management Milestone 06: Completion Report

**Status on 2026-12-29: built and tested, waiting for review. The check against the real Keycloak is still open**, because this machine has no provisioning credentials. The milestone should not be called complete before that check. Nothing is committed. Milestone 07 has not been started.

## Decisions for you

1. **Provisioning credentials.** Set `KEYCLOAK_PROVISIONING_CLIENT_ID` and `KEYCLOAK_PROVISIONING_CLIENT_SECRET` in `.env`, then run the four checks in the [test report](ORGANIZATION_MEMBERSHIP_TEST_REPORT.md). Until they are set, group changes are not sent to Keycloak and VCS's own record decides access.
2. **Granting Owner directly.** The older role endpoints still let an Owner make someone an Owner without their acceptance, as decision D4 allowed. The new screens do not. Keep or close it?

## Delivered

| Area | Result |
|---|---|
| Members | List, search, filters, profile, history, role changes |
| Status | Suspend, deactivate, reactivate, remove; one organization only, effective at once |
| Invitations | New and existing people; email link, acceptance page, resend, revoke, expiry |
| Ownership | Requested by an Owner, accepted by the new one, all or nothing |
| Provisioning | No access before confirmation; visible, automatic and manual retry |
| Audit | Refusals, reasons, before and after, source address |
| Several organizations | Chosen at the top of the member pages |

Documents: [overview](ORGANIZATION_MEMBERSHIP_MANAGEMENT.md), [Academy](ACADEMY_USER_MANAGEMENT.md), [Corporate](CORPORATE_USER_MANAGEMENT.md), [invitations](ORGANIZATION_INVITATION_WORKFLOW.md), [ownership](ORGANIZATION_OWNERSHIP_TRANSFER.md), [API](ORGANIZATION_MEMBERSHIP_API.md), [tests](ORGANIZATION_MEMBERSHIP_TEST_REPORT.md).

## Changed

**Database.** Migration `20261231090000_organization_membership_management` was rehearsed in a transaction that was rolled back, then applied to the existing database. It changed no existing row. A rollback script is beside it.

**Keycloak.** No configuration change. The groups, claim and client from earlier milestones are used.

**API.** New routes under `…/team` and `/me`. The immediate `…/ownership/transfer` route is removed.

**Backend files.** New: `modules/organization-members/`, `common/request-context.ts`, `identity/dto/invitation-token.dto.ts`. Changed: the identity, academies, corporate, candidates, platform-administration, audit, notifications and authorization code that shares membership rules. Removed: `identity/ownership.controller.ts` and its DTO.

**Frontend files.** New: `features/organization-members/`. Changed: both workspaces and the app shell. Removed: the sample-data screens for Academy team and roles, and for Corporate employees, roles and bulk import.

## Configuration

- `ORGANIZATION_INVITATION_TTL_HOURS`: optional, default 168.
- `CORS_ORIGIN` must be the web address people open; emailed links use it.
- The queue worker must run, as before, for automatic retries.

## Known limits

- **Bulk import** has an API but no screen.
- **Dashboards and departments** still show sample data, including sample member counts.
- **Menu for people in several organizations of one kind:** it combines their roles, so it may show an entry the chosen organization does not allow. The backend refuses the action, and the member pages follow the chosen organization.
- **Seat limit:** a failed invitation of a new address can leave a pending account without access.

## Defects that existed before

- `validate:data` (9 checks) and `validate:workflows` fail on the last commit in the same way. They check sample data and were left alone.
