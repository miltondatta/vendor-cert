import type { RoleScope } from '@prisma/client';

export interface PermissionRow {
  id: string;
  category: string;
  label: string;
  description?: string | null;
  scope: RoleScope;
}
export interface RolePermissions {
  name: string;
  permissions: readonly string[];
}
export interface RefreshPlan {
  createPermissions: PermissionRow[];
  updatePermissions: PermissionRow[];
  createRoles: string[];
  grant: { role: string; permission: string }[];
  revoke: { role: string; permission: string }[];
}

/** What differs between the database and the code catalogue, for platform roles and the permissions they use. */
export function planRefresh(
  catalogue: { permissions: readonly PermissionRow[]; roles: readonly RolePermissions[] },
  stored: { permissions: readonly PermissionRow[]; roles: readonly RolePermissions[] },
): RefreshPlan {
  const used = new Set(catalogue.roles.flatMap((r) => r.permissions));
  const permissions = catalogue.permissions
    .filter((p) => used.has(p.id))
    .map(({ id, category, label, description, scope }) => ({
      id,
      category,
      label,
      description: description ?? null,
      scope,
    }));
  const known = new Map(stored.permissions.map((p) => [p.id, p]));
  const held = new Map(stored.roles.map((r) => [r.name, r.permissions]));
  const pairs = (role: string, ids: readonly string[], without: readonly string[]) =>
    ids.filter((id) => !without.includes(id)).map((permission) => ({ role, permission }));
  return {
    createPermissions: permissions.filter((p) => !known.has(p.id)),
    updatePermissions: permissions.filter((p) => {
      const now = known.get(p.id);
      return (
        now &&
        (['category', 'label', 'description', 'scope'] as const).some(
          (k) => (now[k] ?? null) !== p[k],
        )
      );
    }),
    createRoles: catalogue.roles.filter((r) => !held.has(r.name)).map((r) => r.name),
    grant: catalogue.roles.flatMap((r) => pairs(r.name, r.permissions, held.get(r.name) ?? [])),
    revoke: catalogue.roles.flatMap((r) => pairs(r.name, held.get(r.name) ?? [], r.permissions)),
  };
}

export const isEmpty = (plan: RefreshPlan): boolean =>
  Object.values(plan).every((changes: unknown[]) => changes.length === 0);
