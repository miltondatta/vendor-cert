import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditService } from '../modules/audit/audit.service';
import { TenantContextService } from '../prisma/tenant-context.service';
import { ALLOW_CROSS_TENANT_KEY } from './decorators/allow-cross-tenant.decorator';
import { AuthorizationShadowService } from './authorization-shadow.service';
import { REQUIRED_PERMISSION_KEY } from './decorators/require-permission.decorator';
import { PermissionsService } from './permissions.service';
import type { RequestWithUser } from './request-with-user';
import { tenantParam } from './tenant-param';

/**
 * Layer 3 of the four-layer enforcement pattern (RBAC_DESIGN.md §4): a
 * request whose path carries `:academyId` or `:corporateId` must be backed
 * by an active, accepted membership and an effective role in that exact
 * tenant (PermissionsService) — the client-supplied id in the URL is only
 * ever a lookup key, never trusted on its own (§3.3). A non-member gets 404, not
 * 403/200, so the tenant's existence is never revealed to a non-member
 * (SECURITY_REQUIREMENTS.md §23).
 *
 * `@AllowCrossTenant()` is the only way to skip this — always a visible,
 * deliberate annotation on a route that is genuinely meant to let platform
 * roles reach any tenant (PermissionGuard's platform-scope permission
 * check is what actually gates such a route).
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenantContext: TenantContextService,
    private readonly permissions: PermissionsService,
    private readonly audit: AuditService,
    private readonly shadow: AuthorizationShadowService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const academyId = tenantParam(request.params?.academyId);
    const corporateId = tenantParam(request.params?.corporateId);

    if (!academyId && !corporateId) {
      return true;
    }

    const allowCrossTenant = this.reflector.getAllAndOverride<boolean>(ALLOW_CROSS_TENANT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowCrossTenant) {
      return true;
    }

    const userId = request.user.id;
    const roles = await this.permissions.getEffectiveRoles(
      userId,
      { academyId, corporateId },
      request.authorization,
    );
    const isMember = roles.size > 0;
    // Organization status is read only for a confirmed member, so an
    // outsider cannot learn that the organization exists.
    const { academyStatus, corporateStatus } = isMember
      ? await this.organizationStatus(userId, academyId, corporateId)
      : {};

    // A refusal here never reaches PermissionGuard, so it is compared here.
    const refused =
      !isMember ||
      (academyStatus !== undefined && academyStatus !== 'active') ||
      (corporateStatus !== undefined && corporateStatus !== 'active');
    const permission = this.reflector.getAllAndOverride<string>(REQUIRED_PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (refused && permission) {
      this.shadow.observe({
        userId,
        context: request.authorization,
        permission,
        scope: { academyId, corporateId },
        databaseAllowed: false,
      });
    }

    if (!isMember) {
      await this.audit.record({
        actorUserId: userId,
        action: 'access.denied.tenant',
        academyId,
        corporateId,
        metadata: { reason: 'not a member of the requested tenant' },
      });
      throw new NotFoundException();
    }

    // Milestone 04 §9 ("the Academy's status is considered during
    // authorization"): members can use
    // an academy only while it is active: not while it waits for approval or
    // activation, and not once it is suspended or terminated. They cannot use it for normal operations, even though their membership
    // row itself still exists and is not touched by this (global user
    // suspension and academy suspension are independent operations —
    // brief §6). Platform Admin routes never reach this far: they are all
    // `@AllowCrossTenant()`, which returns above before any of this runs.
    if (academyStatus !== undefined && academyStatus !== 'active') {
      await this.audit.record({
        actorUserId: userId,
        action: 'access.denied.academy_status',
        academyId,
        metadata: { status: academyStatus },
      });
      throw new ForbiddenException(notOpen('academy', academyStatus));
    }

    // Milestone 13 §4 — same reasoning as the academy-status check above,
    // mirrored for the Corporate tenant kind.
    if (corporateStatus !== undefined && corporateStatus !== 'active') {
      await this.audit.record({
        actorUserId: userId,
        action: 'access.denied.corporate_status',
        corporateId,
        metadata: { status: corporateStatus },
      });
      throw new ForbiddenException(notOpen('corporate workspace', corporateStatus));
    }

    return true;
  }

  private organizationStatus(userId: string, academyId?: string, corporateId?: string) {
    return this.tenantContext.withTenantContext({ userId, academyId, corporateId }, async (tx) => ({
      academyStatus: academyId
        ? (await tx.academy.findUnique({ where: { id: academyId } }))?.status
        : undefined,
      corporateStatus: corporateId
        ? (await tx.corporateAccount.findUnique({ where: { id: corporateId } }))?.status
        : undefined,
    }));
  }
}

const notOpen = (what: string, status: string): string =>
  status.startsWith('pending')
    ? `This ${what} is not open yet.`
    : `This ${what} is currently ${status}.`;
