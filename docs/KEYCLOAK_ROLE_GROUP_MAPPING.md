# Keycloak Role and Group Mapping

The source of truth is `backend/src/common/security/roles.catalogue.ts` (`keycloakName`). Names are case-sensitive. Created in the live realm on 2026-12-28 for the one active Corporate; there is no Academy yet.

## Realm roles

| Keycloak realm role | VCS role |
|---|---|
| Super Admin | Super Admin |
| Platform Admin | Platform Admin |
| Template Reviewer | Template Reviewer |
| Platform Support | Platform Support |
| Finance Administrator | Finance Administrator |
| Candidate | Candidate (also added to the realm's default roles) |

A platform role found among the default roles is reported as a conflict, because every new user would receive it.

## Academy groups: `/academies/{academyId}/{role}`

| Group | VCS role |
|---|---|
| Owner | Academy Owner |
| Administrator | Academy Administrator |
| Manager | Academy Manager |
| Question Manager | Question Manager |
| Examination Manager | Examination Manager |
| Instructor | Instructor / Question Author |
| Reviewer | Reviewer |
| Finance Manager | Finance Manager |

## Corporate groups: `/corporates/{corporateId}/{role}`

Owner, Admin, HR, Training Manager, Finance, Department Manager, Analyst, Employee and Read-only. Each maps to the VCS role of the same name.

`{academyId}` and `{corporateId}` are the immutable database ids, never names or codes. The tool creates groups for active organizations only.

## Token claims

| Claim | Content | Source |
|---|---|---|
| `sub` | Keycloak user id | Built in |
| `aud` | Must include the API client | Existing configuration; to be verified live |
| `realm_access.roles` | Realm role names | Built in |
| `vcs_groups` | Full group paths | New mapper `vcs-groups` on the web client, access token only |

```json
{
  "realm_access": { "roles": ["Candidate"] },
  "vcs_groups": ["/academies/<academyId>/Owner", "/corporates/<corporateId>/HR"]
}
```

The claim is not called `groups` because Keycloak's `microprofile-jwt` scope uses that name for realm roles.

## How bad claims are handled

Nothing below causes an error, and none of it grants a role.

| Situation | Issue code |
|---|---|
| Token does not name the API in `aud` | `audience_not_granted` (all role claims ignored) |
| `realm_access.roles` absent / wrong type | `realm_roles_missing` / `realm_roles_malformed` |
| `vcs_groups` absent / wrong type | `groups_missing` / `groups_malformed` |
| Wrong number of segments, or an invalid id | `group_path_malformed` |
| Unknown role, wrong case, or a role of the other organization type | `group_role_unknown` |
| Group outside the two trees; Keycloak's own realm roles | Ignored silently |
