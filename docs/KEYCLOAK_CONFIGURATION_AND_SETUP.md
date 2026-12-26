# Keycloak Configuration and Setup

The brief (2026-12-26) asked for this file by name. The content it asks for
— realm/client configuration, environment variables, local setup, Super
Admin provisioning, how to grant/revoke access — already exists in full,
written during the original Keycloak integration audit, at
[`KEYCLOAK_SETUP_AND_CONFIGURATION.md`](./KEYCLOAK_SETUP_AND_CONFIGURATION.md).
Rather than fork a second, slightly different copy of the same material
that could quietly drift out of sync, this file points there and adds only
what changed in this task.

## What's new in this task (2026-12-26)

No new environment variables, no new Keycloak realm/client configuration,
no new infrastructure. Everything added this task runs on the existing
realm/clients described in the file above:

- One new, additive Prisma migration
  (`20261226084111_add_user_registration_type`): a nullable
  `registration_type` enum column on `users`. No Keycloak-side change.
- Two new backend endpoints with no new permission model:
  `POST /me/registration-intent` (self-only), `POST /academies/apply` and
  `POST /corporate/apply` (any authenticated user). All three require only
  a valid Keycloak-issued access token, exactly like every other endpoint —
  see `KEYCLOAK_AUTHENTICATION_AND_AUTHORIZATION.md` §2 for what they do.

## Where to actually grant/revoke access

See `KEYCLOAK_AUTHENTICATION_AND_AUTHORIZATION.md` §4 for the full
explanation (role/permission administration happens in the application's
own database, not Keycloak's admin console, by the user's explicit
decision). In short:

- First Super Admin: `cd backend && npm run db:bootstrap-super-admin -- <email>` (one-time, manual, documented in the linked setup file's §6).
- Any further platform role grant/revoke: an existing Super Admin, signed in, at `/admin/real-roles`.
- Any Academy/Corporate-scoped role: an existing Owner/admin of that tenant, or automatically on application approval (see `KEYCLOAK_AUTHENTICATION_AND_AUTHORIZATION.md` §2).
