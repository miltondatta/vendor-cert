# Role Hierarchy Enforcement

The single source is `ROLE_GRANTS` in `backend/src/common/security/role-policy.ts`. It is written out in full. Nothing is inferred from a role's name. A role not listed on the left manages nobody.

## Who may grant and revoke what

| Scope | Role | May grant and revoke |
|---|---|---|
| Platform | Super Admin | Every platform role |
| Platform | Platform Admin | Platform Support |
| Academy | Academy Owner | Every Academy role |
| Academy | Academy Administrator | Academy Manager, Question Manager, Examination Manager, Instructor / Question Author, Reviewer |
| Academy | Academy Manager | Question Manager, Instructor / Question Author |
| Corporate | Owner | Every Corporate role |
| Corporate | Admin | HR, Training Manager, Department Manager, Analyst, Employee, Read-only |
| Corporate | HR | Department Manager, Employee |
| Candidate | – | Granted automatically; nobody assigns it |

## Rules

- **Managing a person** (suspend, remove, edit, sign out) requires being able to grant every role that person holds. So nobody acts on a superior, and only the top role acts on its peers.
- **Nobody changes their own roles, status or membership**, Owners and Super Admins included. The exceptions are ending one's own sessions and ownership transfer.
- **Authority is current**: the actor's account, membership and role are read inside the transaction that makes the change.
- **Scope is fixed**: a role is granted only in the organization named in the request, to an active member of it. An Owner of one organization has no say in another.
- **Only a Super Admin decides** Academy and Corporate applications.

## Ownership

Since Milestone 06 the new Owner must accept: see [Organization Ownership Transfer](ORGANIZATION_OWNERSHIP_TRANSFER.md). The conditions below are checked both when it is requested and when it is accepted.

| Condition | Result |
|---|---|
| Caller is not a current, active Owner | 403 (404 if not a member) |
| New Owner is the caller | 400 |
| New Owner is not an active, accepted member with an active account | 400 |
| Keycloak cannot confirm the new Owner (when provisioning is on) | Nothing changes |

The former Owner becomes Academy Administrator or Corporate Admin in the same transaction. Several Owners may exist (decision D4). The older role endpoints still let an Owner make another member an Owner directly, without that person accepting; the member screens do not offer it. The last active Owner cannot be removed, suspended or demoted.

## Concurrency

All role and membership changes for one organization, or for the platform, take the same PostgreSQL advisory lock and run one at a time. The tests race them on purpose. With the lock removed, all six of those tests fail, so they do detect the problem.

## Changing the hierarchy

Edit `ROLE_GRANTS`. `role-policy.spec.ts` fails if a non-owner role could grant a role with a permission it lacks.
