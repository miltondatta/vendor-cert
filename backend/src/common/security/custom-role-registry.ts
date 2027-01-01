import { RoleScope } from '@prisma/client';

/**
 * What every `type: 'custom'` role currently means, in memory — the
 * database-backed counterpart to `roles.catalogue.ts`'s fixed, in-code
 * table for system roles (Milestone 02 §3/§4). `PermissionResolutionService`
 * and `role-policy.ts` both read this, staying otherwise pure/DI-free (many
 * existing tests construct them with `new ...()`, with no container) —
 * this module-level registry is the one piece of mutable state either of
 * them consults, populated once at boot and kept current by
 * `CustomRolesService` on every create/update/delete.
 *
 * Platform-scope only this milestone (Milestone 02 §3 scopes "Role Scope" as
 * a field, but only platform custom roles are built — Academy/Corporate
 * custom roles are not requested and are out of scope here).
 */
const permissionsByName = new Map<string, ReadonlySet<string>>();

const key = (scope: RoleScope, name: string): string => `${scope}:${name}`;

export function registerCustomRole(
  scope: RoleScope,
  name: string,
  permissions: ReadonlySet<string>,
): void {
  permissionsByName.set(key(scope, name), permissions);
}

export function unregisterCustomRole(scope: RoleScope, name: string): void {
  permissionsByName.delete(key(scope, name));
}

export function isCustomRole(scope: RoleScope, name: string): boolean {
  return permissionsByName.has(key(scope, name));
}

export function customRolePermissions(
  scope: RoleScope,
  name: string,
): ReadonlySet<string> | undefined {
  return permissionsByName.get(key(scope, name));
}

/** Test-only: clears every registered custom role, whatever its scope. */
export function resetCustomRoleRegistry(): void {
  permissionsByName.clear();
}
