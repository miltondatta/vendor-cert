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
import type { RequestWithUser } from './request-with-user';
import { tenantParam } from './tenant-param';

/**
 * Layer 3 of the four-layer enforcement pattern (RBAC_DESIGN.md §4): a
 * request whose path carries `:academyId` or `:corporateId` must be backed
 * by a real `user_roles` row for that exact tenant id — the client-supplied
 * id in the URL is only ever used as a lookup key into a server-controlled
 * table, never trusted on its own (§3.3). A non-member gets 404, not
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
    private readonly audit: AuditService,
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
    const { isMember, academyStatus, corporateStatus } = await this.tenantContext.withTenantContext(
      { userId, academyId, corporateId },
      async (tx) => {
        const count = await tx.userRole.count({
          where: {
            userId,
            status: 'active',
            ...(academyId ? { academyId } : {}),
            ...(corporateId ? { corporateId } : {}),
          },
        });
        // `academies`/`corporate_accounts` carry no RLS of their own
        // (Milestone 03 §1.10) — reading status through the same
        // tenant-scoped connection is fine either way, but is only done
        // once membership itself is confirmed, to avoid leaking "this
        // tenant exists" to a genuine non-member.
        const academy =
          academyId && count > 0 ? await tx.academy.findUnique({ where: { id: academyId } }) : null;
        const corporate =
          corporateId && count > 0
            ? await tx.corporateAccount.findUnique({ where: { id: corporateId } })
            : null;
        return {
          isMember: count > 0,
          academyStatus: academy?.status,
          corporateStatus: corporate?.status,
        };
      },
    );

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
    // authorization"): a suspended/terminated academy's own members can no
    // longer use it for normal operations, even though their membership
    // row itself still exists and is not touched by this (global user
    // suspension and academy suspension are independent operations —
    // brief §6). Platform Admin routes never reach this far: they are all
    // `@AllowCrossTenant()`, which returns above before any of this runs.
    if (academyStatus === 'suspended' || academyStatus === 'terminated') {
      await this.audit.record({
        actorUserId: userId,
        action: 'access.denied.academy_status',
        academyId,
        metadata: { status: academyStatus },
      });
      throw new ForbiddenException(`This academy is currently ${academyStatus}.`);
    }

    // Milestone 13 §4 — same reasoning as the academy-status check above,
    // mirrored for the Corporate tenant kind.
    if (corporateStatus === 'suspended' || corporateStatus === 'terminated') {
      await this.audit.record({
        actorUserId: userId,
        action: 'access.denied.corporate_status',
        corporateId,
        metadata: { status: corporateStatus },
      });
      throw new ForbiddenException(`This corporate workspace is currently ${corporateStatus}.`);
    }

    return true;
  }
}
