# Super Admin Protection

## Who can act on a Super Admin

Only another Super Admin. A Platform Admin is refused (403) on suspend, deactivate, edit, session revocation, and granting or revoking the role. Nobody can grant, revoke, suspend or deactivate themselves, so a Super Admin cannot lock themselves out by accident.

Template Reviewer and Finance Administrator are granted by Super Admins only (decision D3).

## The last active Super Admin

Two independent layers:

1. **Service.** Takes the platform lock, then refuses the change (409) unless another active Super Admin remains.
2. **Database trigger** `protect_last_super_admin()` on `users` and `user_roles`. It refuses the transaction whatever caused it: a service, a script or a manual edit.

| Path | Service | Trigger |
|---|---|---|
| Revoke the role | Yes | Yes |
| Suspend or deactivate the account | Yes | Yes |
| Soft-delete (no route exists yet) | – | Yes |
| Change or delete the role row directly | – | Yes |

The trigger was checked against the live database inside rolled-back transactions. Suspending, soft-deleting and removing the role from the only Super Admin were all refused; an ordinary update was allowed.

Both layers share one lock. When two Super Admins remove each other at the same moment, one always remains.

## With Keycloak as the source

"Another Super Admin" must then also hold the realm role and be enabled in Keycloak. If Keycloak cannot be reached, the change is refused.

## Limits

- Someone with Keycloak admin access can still disable or strip the last Super Admin in Keycloak itself. VCS cannot prevent that.
- A PostgreSQL superuser can disable the trigger.
- **There is only one Super Admin today**, who is also the only Corporate Owner. Losing access to that account means recovery through the database. Appoint a second one.

## Recovery

`npm run db:bootstrap-super-admin -- <email>` grants the role in the database to someone who has signed in once. With Keycloak as the source, assign the realm role there too.
