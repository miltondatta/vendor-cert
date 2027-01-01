import { RoleScope } from '@prisma/client';
import { isCustomRole } from './custom-role-registry';
import { ACADEMY_ROLES, CORPORATE_ROLES, PLATFORM_ROLES } from './roles.catalogue';

export const SUPER_ADMIN = 'Super Admin';
/** Roles that need an extra confirmation in the UI and that only a Super Admin may give or take. */
export const PROTECTED_PLATFORM_ROLES: ReadonlySet<string> = new Set([
  SUPER_ADMIN,
  'Platform Admin',
  'Finance Administrator',
]);
export const ACADEMY_OWNER = 'Academy Owner';
export const CORPORATE_OWNER = 'Owner';

/**
 * Milestone 03 §6 — a permission nobody may deactivate, because doing so
 * would be an unrecoverable platform-wide lockout, not a reversible
 * mistake: Permission Management and Role Management are themselves gated
 * on `role.manage`, so if it were switched off nobody — not even Super
 * Admin, whose grant is as fixed-in-code as everyone else's — could ever
 * turn it or anything else back on again.
 */
export const PROTECTED_PERMISSIONS: ReadonlySet<string> = new Set(['role.manage']);

type GrantTable = Readonly<Record<string, readonly string[]>>;
const names = (roles: readonly { name: string }[]): readonly string[] => roles.map((r) => r.name);

/**
 * Who may grant, revoke or otherwise manage which role. Written out in
 * full on purpose: delegation is a decision, never something to infer from
 * a role's name or permissions. A role missing on the left manages nobody.
 *
 * role-policy.spec.ts proves that no non-owner row contains a role holding
 * a permission the grantor lacks. See docs/ROLE_HIERARCHY_ENFORCEMENT.md.
 */
export const ROLE_GRANTS: Readonly<Record<RoleScope, GrantTable>> = {
  [RoleScope.platform]: {
    [SUPER_ADMIN]: names(PLATFORM_ROLES),
    'Platform Admin': ['Platform Support'],
  },
  [RoleScope.academy]: {
    [ACADEMY_OWNER]: names(ACADEMY_ROLES),
    'Academy Administrator': [
      'Academy Manager',
      'Question Manager',
      'Examination Manager',
      'Instructor / Question Author',
      'Reviewer',
    ],
    'Academy Manager': ['Question Manager', 'Instructor / Question Author'],
  },
  [RoleScope.corporate]: {
    [CORPORATE_OWNER]: names(CORPORATE_ROLES),
    Admin: ['HR', 'Training Manager', 'Department Manager', 'Analyst', 'Employee', 'Read-only'],
    HR: ['Department Manager', 'Employee'],
  },
  // Granted automatically to everyone; nobody assigns it.
  [RoleScope.candidate]: {},
};

/**
 * A custom role (Milestone 02) has no row in `ROLE_GRANTS` — it did not
 * exist when this table was written, and a new one can be named at any
 * time. Super Admin and Platform Admin, the only two roles that may create
 * one (`CustomRolesService`), are also the only two that may grant or
 * revoke it — checked here, not by adding it to the table above, because
 * the table is deliberately exhaustive and static (see its own comment).
 */
export function canGrant(
  scope: RoleScope,
  actorRoles: ReadonlySet<string>,
  roleName: string,
): boolean {
  if (isCustomRole(scope, roleName)) {
    return (
      scope === RoleScope.platform &&
      (actorRoles.has(SUPER_ADMIN) || actorRoles.has('Platform Admin'))
    );
  }
  const table = ROLE_GRANTS[scope];
  return [...actorRoles].some(
    (actorRole) => Object.hasOwn(table, actorRole) && table[actorRole]!.includes(roleName),
  );
}

/** True only when the actor could grant every role the target already holds: nobody acts on a superior, and only the top role acts on its peers. */
export function canManage(
  scope: RoleScope,
  actorRoles: ReadonlySet<string>,
  targetRoles: ReadonlySet<string>,
): boolean {
  const managesAnyone = [...actorRoles].some((role) => Object.hasOwn(ROLE_GRANTS[scope], role));
  return managesAnyone && [...targetRoles].every((role) => canGrant(scope, actorRoles, role));
}
