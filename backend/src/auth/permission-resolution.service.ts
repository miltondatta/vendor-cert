import { Injectable } from '@nestjs/common';
import { RoleScope } from '@prisma/client';
import { customRolePermissions } from '../common/security/custom-role-registry';
import { isPermissionActive } from '../common/security/permission-registry';
import { PERMISSIONS } from '../common/security/permissions.catalogue';
import {
  ACADEMY_ROLES,
  CANDIDATE_ROLE,
  CORPORATE_ROLES,
  PLATFORM_ROLES,
  type SystemRoleDefinition,
} from '../common/security/roles.catalogue';
import type { AuthorizationContext, PermissionScope } from './authorization-context';

export type PermissionReason =
  | 'granted'
  | 'context_missing'
  | 'context_ambiguous'
  | 'permission_unknown'
  | 'permission_out_of_scope'
  | 'role_missing'
  | 'permission_not_held';

export interface PermissionResult {
  allowed: boolean;
  reason: PermissionReason;
}

const permissionsByRole = (
  roles: readonly SystemRoleDefinition[],
): ReadonlyMap<string, readonly string[]> =>
  new Map(roles.map((role) => [role.name, role.permissions]));

// One table per scope: "Owner", "Finance" and similar names must never be
// looked up outside the scope they were assigned in.
const ROLE_PERMISSIONS: Readonly<Record<RoleScope, ReadonlyMap<string, readonly string[]>>> = {
  [RoleScope.platform]: permissionsByRole(PLATFORM_ROLES),
  [RoleScope.academy]: permissionsByRole(ACADEMY_ROLES),
  [RoleScope.corporate]: permissionsByRole(CORPORATE_ROLES),
  [RoleScope.candidate]: permissionsByRole([CANDIDATE_ROLE]),
};
const PERMISSION_SCOPE: ReadonlyMap<string, RoleScope> = new Map(
  PERMISSIONS.map((permission) => [permission.id, permission.scope]),
);

const NONE: ReadonlySet<string> = new Set();

export function scopeOf(scope: PermissionScope): RoleScope {
  if (scope.academyId) return RoleScope.academy;
  if (scope.corporateId) return RoleScope.corporate;
  if (scope.candidate) return RoleScope.candidate;
  return RoleScope.platform;
}

/**
 * The single place where Keycloak roles become VCS permissions, using only
 * the catalogues in code. Pure policy: no database, no request, no state.
 * Every unresolved case is a denial.
 */
@Injectable()
export class PermissionResolutionService {
  /** Roles held in exactly this scope — never merged across organizations or scopes. */
  rolesIn(context: AuthorizationContext, scope: PermissionScope): ReadonlySet<string> {
    if (scope.academyId && scope.corporateId) return NONE;
    if (scope.academyId) return context.academies.get(scope.academyId) ?? NONE;
    if (scope.corporateId) return context.corporates.get(scope.corporateId) ?? NONE;
    if (scope.candidate) return context.isCandidate ? new Set([CANDIDATE_ROLE.name]) : NONE;
    return context.platformRoles;
  }

  permissionsIn(context: AuthorizationContext, scope: PermissionScope): ReadonlySet<string> {
    return this.permissionsOf(scopeOf(scope), this.rolesIn(context, scope));
  }

  permissionsOf(scope: RoleScope, roles: Iterable<string>): ReadonlySet<string> {
    const table = ROLE_PERMISSIONS[scope];
    const permissions = new Set<string>();
    for (const role of roles) {
      const held = table.get(role) ?? customRolePermissions(scope, role);
      for (const permission of held ?? []) permissions.add(permission);
    }
    // Milestone 03 §3/§6/§7: a deactivated permission is granted to nobody,
    // at once, whatever role lists it — checked last, after every role's
    // own grants are combined, never cached.
    for (const permission of permissions) {
      if (!isPermissionActive(permission)) permissions.delete(permission);
    }
    return permissions;
  }

  evaluate(
    context: AuthorizationContext | undefined,
    permission: string,
    scope: PermissionScope,
  ): PermissionResult {
    const deny = (reason: PermissionReason): PermissionResult => ({ allowed: false, reason });

    if (!context) return deny('context_missing');
    if (scope.academyId && scope.corporateId) return deny('context_ambiguous');

    const requiredScope = PERMISSION_SCOPE.get(permission);
    if (!requiredScope) return deny('permission_unknown');
    if (requiredScope !== scopeOf(scope)) {
      // An organization permission with no organization in the request.
      const organizationNeeded =
        requiredScope === RoleScope.academy || requiredScope === RoleScope.corporate;
      return deny(
        organizationNeeded && !scope.academyId && !scope.corporateId
          ? 'context_missing'
          : 'permission_out_of_scope',
      );
    }

    if (this.rolesIn(context, scope).size === 0) return deny('role_missing');
    return this.permissionsIn(context, scope).has(permission)
      ? { allowed: true, reason: 'granted' }
      : deny('permission_not_held');
  }
}
