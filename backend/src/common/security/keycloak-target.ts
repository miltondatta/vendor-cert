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
