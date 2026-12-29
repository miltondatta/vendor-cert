# Corporate User Management

Rules shared with Academies are in [Organization Membership Management](ORGANIZATION_MEMBERSHIP_MANAGEMENT.md).

## Permissions and roles

| Permission | Allows |
|---|---|
| `corp.emp.view` | Member list, profiles, roles |
| `corp.emp.manage` | Everything else here, within the role hierarchy |

Roles: Owner, Admin, HR, Training Manager, Finance, Department Manager, Analyst, Employee, Read-only. They are the same in every Corporate and cannot be edited. See [Role Hierarchy Enforcement](ROLE_HIERARCHY_ENFORCEMENT.md).

## Screens

| Address | Shows |
|---|---|
| `/corporate/employees` | Members, Invitations and Ownership tabs |
| `/corporate/employees/new` | The same page with "Add a person" open |
| `/corporate/employees/:id` | Profile, status, role, history, actions |
| `/corporate/roles` | Which role holds which permission, read only |

They behave like the [Academy screens](ACADEMY_USER_MANAGEMENT.md).

## Limits

- **Bulk import has no screen.** The former one only simulated an import and was removed. The API `/corporate/:corporateId/employee-imports` works; `/corporate/employees/import` now opens the member list.
- **Departments still show sample data.** They were not part of this milestone.
- **Seat limit:** if inviting a new address fails because no seat is free, a pending account without access may remain. Inviting that address later uses it.
- The older `/corporate/:corporateId/employees` endpoints still work and follow the same hierarchy and provisioning rules. "Terminated" there is "Removed" here.
