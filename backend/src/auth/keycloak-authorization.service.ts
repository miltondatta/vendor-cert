import { Injectable } from '@nestjs/common';
import { ACCEPTED } from '../modules/identity/active-members';
import { TenantContextService } from '../prisma/tenant-context.service';
import type { AuthorizationContext, PermissionScope } from './authorization-context';
import {
  PermissionResolutionService,
  type PermissionReason,
} from './permission-resolution.service';

export type AccessReason =
  PermissionReason | 'membership_missing' | 'membership_inactive' | 'organization_unavailable';

export interface AccessDecision {
  allowed: boolean;
  reason: AccessReason;
  /** 404 hides an organization from people who do not belong to it, exactly as TenantGuard does. */
  httpStatus: 200 | 403 | 404;
}

const UNAVAILABLE = new Set(['suspended', 'terminated']);

/**
 * The target access rule: a Keycloak role grants, and VCS membership and
 * organization state can only take away. `user_roles` is never read, so a
 * missing Keycloak assignment cannot be made up for by a database row.
 *
 * Used only for shadow comparison (AuthorizationShadowService), to show
 * what is missing in Keycloak before AUTHORIZATION_SOURCE=keycloak is
 * switched on. The live rule is PermissionsService, which additionally
 * requires the role to be recorded in `user_roles`.
 */
@Injectable()
export class KeycloakAuthorizationService {
  constructor(
    private readonly resolution: PermissionResolutionService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async decide(
    context: AuthorizationContext | undefined,
    userId: string,
    permission: string,
    scope: PermissionScope,
  ): Promise<AccessDecision> {
    const result = this.resolution.evaluate(context, permission, scope);
    const inOrganization = Boolean(scope.academyId ?? scope.corporateId);

    if (!inOrganization) {
      return { ...result, httpStatus: result.allowed ? 200 : 403 };
    }
    if (result.reason === 'role_missing' || result.reason === 'context_missing') {
      return { ...result, httpStatus: 404 };
    }

    const blocked = await this.organizationBlock(userId, scope);
    if (blocked) {
      return {
        allowed: false,
        reason: blocked,
        httpStatus: blocked === 'organization_unavailable' ? 403 : 404,
      };
    }
    return { ...result, httpStatus: result.allowed ? 200 : 403 };
  }

  /** Reads the existing membership tables through the RLS-bound connection. */
  private async organizationBlock(
    userId: string,
    { academyId, corporateId }: PermissionScope,
  ): Promise<'membership_missing' | 'membership_inactive' | 'organization_unavailable' | null> {
    return this.tenantContext.withTenantContext({ userId, academyId, corporateId }, async (tx) => {
      const membership = academyId
        ? await tx.academyMember.findFirst({
            // A candidate roster entry is not staff membership.
            where: { userId, academyId, memberKind: 'staff', deletedAt: null },
            select: { status: true, invitationStatus: true, provisioningStatus: true },
          })
        : await tx.corporateEmployee.findFirst({
            where: { userId, corporateId, deletedAt: null },
            select: { status: true, invitationStatus: true, provisioningStatus: true },
          });
      if (!membership) return 'membership_missing';
      if (
        membership.status !== 'active' ||
        membership.provisioningStatus === 'pending' ||
        !ACCEPTED.in.some((status) => status === membership.invitationStatus)
      ) {
        return 'membership_inactive';
      }

      const organization = academyId
        ? await tx.academy.findUnique({ where: { id: academyId }, select: { status: true } })
        : await tx.corporateAccount.findUnique({
            where: { id: corporateId },
            select: { status: true },
          });
      return !organization || UNAVAILABLE.has(organization.status)
        ? 'organization_unavailable'
        : null;
    });
  }
}
