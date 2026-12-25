import { SetMetadata } from '@nestjs/common';

export const REQUIRED_PERMISSION_KEY = 'requiredPermission';

/** Declares the permission string PermissionGuard must find in the caller's effective permissions for the request's resolved tenant context, or reject with 403. Usable on a single handler or, like `@AllowCrossTenant()`, on a whole controller when every route in it needs the same permission. */
export const RequirePermission = (permission: string): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRED_PERMISSION_KEY, permission);
