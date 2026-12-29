# Organization Ownership Transfer

## Steps

1. A current Owner chooses an active member and confirms.
2. The member gets an email and sees the request on `/invitations`.
3. They accept or decline. Until they accept, nothing changes.
4. On acceptance they become Owner and the former Owner becomes Academy Administrator or Corporate Admin, in one transaction.

Several Owners may exist (decision D4). A transfer replaces only the Owner who asked.

## Conditions

| Condition | Otherwise |
|---|---|
| The caller is a current, active Owner | 403 |
| The new Owner is another person | 400 |
| They are an active, accepted member with an active account and a verified address | 400 |
| No other request is open for the organization | 409 (also enforced by a database index) |
| Only the chosen member answers | 404 for anyone else |
| The request has not expired | 410 |
| The Owner who asked is still Owner when it is accepted | 409, and the request is closed |

An Owner can withdraw an open request.

## Failures

Keycloak must confirm the new Owner before the change is saved. If it does not, the transaction is undone, the request stays open, the failed attempt is counted and shown to both sides, and the member can accept again. An organization is therefore never without an Owner, and a request completes only once.

Request, withdrawal, refusal, failure and completion are all audited.

## Changed

The former `POST …/ownership/transfer`, which transferred at once without asking the new Owner, is removed. The new address is `…/team/ownership/transfer`. A platform administrator's own ownership tools are unchanged.
