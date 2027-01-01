/**
 * Milestone 03 §3/§6/§7 — the database-backed counterpart to
 * `permissions.catalogue.ts`'s fixed, in-code list of 86 permissions.
 * `PermissionResolutionService` reads this, staying otherwise pure/DI-free
 * (many existing tests construct it with `new PermissionResolutionService()`,
 * no container) — this module-level registry is the one piece of mutable
 * state it consults beyond `custom-role-registry.ts`, populated once at
 * boot and kept current by `CustomPermissionsService` on every create,
 * activate/deactivate or delete.
 *
 * Two, deliberately different, things are tracked:
 * - `customPermissionIds` — which ids exist as a *custom* permission at
 *   all, so `CustomRolesService.validatePermissionIds` accepts them when a
 *   custom role is given one (the same role a `roles.catalogue.ts` id
 *   corresponds to for a system one).
 * - `inactivePermissionIds` — an id here is granted to *nobody*, by any
 *   role, system or custom, on this request or the next: filtered out of
 *   every `permissionsOf` result. This is a different, more immediate kind
 *   of "inactive" than a role's own `active` flag (which only blocks a
 *   *new* assignment) — deactivating a permission takes effect platform-
 *   wide at once, never stale because nothing here is cached in a session
 *   or JWT (brief §7.6).
 */
const customPermissionIds = new Set<string>();
const inactivePermissionIds = new Set<string>();

export function registerCustomPermission(id: string): void {
  customPermissionIds.add(id);
}

export function unregisterCustomPermission(id: string): void {
  customPermissionIds.delete(id);
}

export function isCustomPermission(id: string): boolean {
  return customPermissionIds.has(id);
}

export function setPermissionActive(id: string, active: boolean): void {
  if (active) inactivePermissionIds.delete(id);
  else inactivePermissionIds.add(id);
}

export function isPermissionActive(id: string): boolean {
  return !inactivePermissionIds.has(id);
}

/** Test-only: clears every registered custom permission and active flag. */
export function resetPermissionRegistry(): void {
  customPermissionIds.clear();
  inactivePermissionIds.clear();
}
