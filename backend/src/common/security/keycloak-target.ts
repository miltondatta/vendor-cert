import { RoleScope } from '@prisma/client';
import { ACADEMY_ROLES, CORPORATE_ROLES, PLATFORM_ROLES } from './roles.catalogue';

/** An organization, or neither id for platform scope. */
export interface Tenant {
  academyId?: string;
  corporateId?: string;
}

export const tenantScope = (tenant: Tenant): RoleScope =>
  tenant.academyId
    ? RoleScope.academy
    : tenant.corporateId
      ? RoleScope.corporate
      : RoleScope.platform;

/**
 * Where a VCS role lives in Keycloak: `{ realmRole }` for platform roles,
 * `{ groupPath }` for organization roles. Undefined for a role that is not
 * in the catalogue, which therefore can never be provisioned.
 */
export type KeycloakTarget = { realmRole: string } | { groupPath: string };

/** Whether a Keycloak group is one of this organization's role groups. */
export function isCatalogueGroup(tenant: Tenant, groupPath: string): boolean {
  const roles = tenant.academyId ? ACADEMY_ROLES : CORPORATE_ROLES;
  return roles.some(({ name }) => {
    const target = keycloakTarget(tenant, name);
    return target !== undefined && 'groupPath' in target && target.groupPath === groupPath;
  });
}

export function keycloakTarget(tenant: Tenant, roleName: string): KeycloakTarget | undefined {
  const [catalogue, root] = tenant.academyId
    ? [ACADEMY_ROLES, `/academies/${tenant.academyId}`]
    : tenant.corporateId
      ? [CORPORATE_ROLES, `/corporates/${tenant.corporateId}`]
      : [PLATFORM_ROLES, ''];
  const role = catalogue.find(({ name }) => name === roleName);
  if (!role) return undefined;
  return root ? { groupPath: `${root}/${role.keycloakName}` } : { realmRole: role.keycloakName };
}
