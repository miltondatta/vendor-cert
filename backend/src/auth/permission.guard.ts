import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditService } from '../modules/audit/audit.service';
import type { PermissionScope } from './authorization-context';
import { AuthorizationShadowService } from './authorization-shadow.service';
import { ALLOW_CROSS_TENANT_KEY } from './decorators/allow-cross-tenant.decorator';
import { CANDIDATE_SCOPE_KEY } from './decorators/candidate-scope.decorator';
import { REQUIRED_PERMISSION_KEY } from './decorators/require-permission.decorator';
import { PermissionsService } from './permissions.service';
import type { RequestWithUser } from './request-with-user';
import { tenantParam } from './tenant-param';

/**
 * Layer 2 of the four-layer enforcement pattern (RBAC_DESIGN.md §4): a
 * route with `@RequirePermission('x.y')` is rejected with 403 unless the
 * caller's effective permissions, resolved for the request's tenant
 * context (the path's `:academyId`/`:corporateId`, or platform scope if
 * neither is present), include that exact permission. A route with no
 * `@RequirePermission` only needs AuthGuard's authentication — this guard
 * is then a no-op pass-through.
 *
 * `@AllowCrossTenant()` routes (Milestone 04's platform-admin endpoints,
 * e.g. `/platform-admin/academies/:academyId/approve`) always resolve at
 * platform scope instead, even though `:academyId` is present in the
 * path — there, the id names which tenant the action targets, not which
 * tenant's own membership is authorizing it (TenantGuard's doc comment:
 * "PermissionGuard's platform-scope permission check is what actually
 * gates such a route"). Without this, a Super Admin/Platform Admin's
 * platform-scope permissions (academy.approve, academy.activate, ...)
 * would be invisible to `getEffectivePermissions`, which only looks at
 * academy-scope roles once an academyId is in play.
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionsService,
    private readonly audit: AuditService,
    private readonly shadow: AuthorizationShadowService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string>(REQUIRED_PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const allowCrossTenant = this.reflector.getAllAndOverride<boolean>(ALLOW_CROSS_TENANT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const candidateScope = this.reflector.getAllAndOverride<boolean>(CANDIDATE_SCOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const pathAcademyId = tenantParam(request.params?.academyId);
    const pathCorporateId = tenantParam(request.params?.corporateId);
    const academyId = allowCrossTenant ? undefined : pathAcademyId;
    const corporateId = allowCrossTenant ? undefined : pathCorporateId;

    const scope: PermissionScope = { academyId, corporateId, candidate: candidateScope };
    const granted = await this.permissions.hasPermission(
      request.user.id,
      required,
      scope,
      request.authorization,
    );
    this.shadow.observe({
      userId: request.user.id,
      context: request.authorization,
      permission: required,
      scope,
      databaseAllowed: granted,
    });
    if (!granted) {
      await this.audit.record({
        actorUserId: request.user.id,
        action: 'access.denied.permission',
        academyId: pathAcademyId,
        corporateId: pathCorporateId,
        metadata: { requiredPermission: required },
      });
      throw new ForbiddenException(`Missing permission: ${required}`);
    }
    return true;
  }
}
