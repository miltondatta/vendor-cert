import { SetMetadata } from '@nestjs/common';

export const ALLOW_CROSS_TENANT_KEY = 'allowCrossTenant';

/**
 * Marks a route where TenantGuard must NOT require the caller to hold a
 * membership row in the path's academyId/corporateId — for endpoints that
 * are deliberately cross-tenant (e.g. a Super Admin suspending an academy
 * the Super Admin is not itself a member of). RBAC_DESIGN.md §4 requires
 * this to always be an explicit, visible annotation, never implicit.
 * This bypasses the *membership* check only — the PermissionGuard's
 * platform-scope permission check still applies.
 */
export const AllowCrossTenant = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_CROSS_TENANT_KEY, true);
