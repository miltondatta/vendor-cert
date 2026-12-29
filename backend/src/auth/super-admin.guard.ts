import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { SUPER_ADMIN } from '../common/security/role-policy';
import { AuditService } from '../modules/audit/audit.service';
import { PermissionsService } from './permissions.service';
import type { RequestWithUser } from './request-with-user';

/**
 * Stricter than any permission: the verified Keycloak token must carry the
 * Super Admin realm role *and* VCS must have it recorded as active, whatever
 * AUTHORIZATION_SOURCE says. A token issued before the role was granted has
 * to be renewed first.
 */
@Injectable()
export class SuperAdminGuard implements CanActivate {
  constructor(
    private readonly permissions: PermissionsService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (await this.holds(request)) return true;
    await this.audit.record({
      actorUserId: request.user.id,
      action: 'access.denied.super_admin',
      metadata: {
        route: `${request.method} ${String((request.route as { path?: string })?.path)}`,
        inToken: request.authorization?.platformRoles.has(SUPER_ADMIN) ?? false,
      },
    });
    throw new ForbiddenException('Only a Super Admin may do this.');
  }

  async holds({ user, authorization }: RequestWithUser): Promise<boolean> {
    if (!authorization?.platformRoles.has(SUPER_ADMIN)) return false;
    return (await this.permissions.getEffectiveRoles(user.id, {}, authorization)).has(SUPER_ADMIN);
  }
}
