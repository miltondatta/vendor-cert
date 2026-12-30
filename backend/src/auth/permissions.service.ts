import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { TenantContextService } from '../prisma/tenant-context.service';
import { activeMembers } from '../modules/identity/active-members';
import type { AuthorizationContext, PermissionScope } from './authorization-context';
import { PermissionResolutionService, scopeOf } from './permission-resolution.service';

const NONE: ReadonlySet<string> = new Set();

/**
 * Resolves what a user may do in one exact context — never "all
 * permissions across every tenant the user belongs to" (RBAC_DESIGN.md
 * §3/§4). Read from the database on every request; nothing is cached, so
 * a revoked role or ended membership counts from the next request.
 *
 * A role gives access only when all of these agree:
 *   1. it is recorded in `user_roles` as active;
 *   2. in an organization, the membership is active and accepted;
 *   3. with AUTHORIZATION_SOURCE=keycloak, the verified token carries it.
 * Each of them can only take access away. What a role allows comes from
 * the catalogue in code, so `role_permissions` cannot widen it.
 *
 * All reads go through TenantContextService (the RLS-bound app_user
 * connection, transaction-scoped SET LOCAL).
 */
@Injectable()
export class PermissionsService {
  private readonly keycloakDecides: boolean;

  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly resolution: PermissionResolutionService,
    config: ConfigService,
  ) {
    this.keycloakDecides = config.get<string>('auth.authorizationSource') === 'keycloak';
  }

  async getEffectiveRoles(
    userId: string,
    scope: PermissionScope,
    context?: AuthorizationContext,
  ): Promise<ReadonlySet<string>> {
    // No role belongs to two organizations at once.
    if (scope.academyId && scope.corporateId) return NONE;
    return this.tenantContext.withTenantContext(
      { userId, academyId: scope.academyId, corporateId: scope.corporateId },
      async (tx) => {
        if (scope.academyId || scope.corporateId) {
          if ((await activeMembers(tx, scope, [userId])).size === 0) return NONE;
        }
        const rows = await tx.userRole.findMany({
          where: {
            ...activeRoleOf(userId),
            academyId: scope.academyId ?? null,
            corporateId: scope.corporateId ?? null,
            role: { scope: scopeOf(scope), type: 'system' },
          },
          select: { role: { select: { name: true } } },
        });
        return this.confirmed(
          rows.map(({ role }) => role.name),
          scope,
          context,
        );
      },
    );
  }

  async getEffectivePermissions(
    userId: string,
    scope: PermissionScope,
    context?: AuthorizationContext,
  ): Promise<ReadonlySet<string>> {
    const roles = await this.getEffectiveRoles(userId, scope, context);
    return this.resolution.permissionsOf(scopeOf(scope), roles);
  }

  async hasPermission(
    userId: string,
    permission: string,
    scope: PermissionScope,
    context?: AuthorizationContext,
  ): Promise<boolean> {
    return (await this.getEffectivePermissions(userId, scope, context)).has(permission);
  }

  /** The contexts the user can really enter, for GET /me/contexts — by the same rule as the guards. Relies on RLS's self-visibility clause. */
  async getUserContexts(
    userId: string,
    context?: AuthorizationContext,
  ): Promise<{
    platformRoles: string[];
    platformPermissions: string[];
    academies: { academyId: string; roleNames: string[]; permissions: string[] }[];
    corporates: { corporateId: string; roleNames: string[] }[];
    isCandidate: boolean;
  }> {
    const rows = await this.tenantContext.withTenantContext({ userId }, (tx) =>
      tx.userRole.findMany({
        where: { ...activeRoleOf(userId), role: { type: 'system' } },
        select: { academyId: true, corporateId: true },
      }),
    );
    const idsOf = (ids: (string | null)[]): string[] => [
      ...new Set(ids.filter((id): id is string => id !== null)),
    ];
    const rolesIn = async (scope: PermissionScope): Promise<string[]> => [
      ...(await this.getEffectiveRoles(userId, scope, context)),
    ];

    const academies: { academyId: string; roleNames: string[]; permissions: string[] }[] = [];
    for (const academyId of idsOf(rows.map((row) => row.academyId))) {
      const roleNames = await rolesIn({ academyId });
      if (roleNames.length > 0) {
        const permissions = [...this.resolution.permissionsOf('academy', roleNames)];
        academies.push({ academyId, roleNames, permissions });
      }
    }
    const corporates: { corporateId: string; roleNames: string[] }[] = [];
    for (const corporateId of idsOf(rows.map((row) => row.corporateId))) {
      const roleNames = await rolesIn({ corporateId });
      if (roleNames.length > 0) corporates.push({ corporateId, roleNames });
    }
    const platformRoles = await rolesIn({});
    return {
      platformRoles,
      platformPermissions: [...this.resolution.permissionsOf('platform', platformRoles)],
      academies,
      corporates,
      isCandidate: (await rolesIn({ candidate: true })).length > 0,
    };
  }

  /** Drops whatever the token does not confirm. A missing token context confirms nothing. */
  private confirmed(
    recorded: string[],
    scope: PermissionScope,
    context?: AuthorizationContext,
  ): ReadonlySet<string> {
    if (!this.keycloakDecides) return new Set(recorded);
    const held = context ? this.resolution.rolesIn(context, scope) : NONE;
    return new Set(recorded.filter((role) => held.has(role)));
  }
}

const activeRoleOf = (userId: string) =>
  ({ userId, status: 'active', deletedAt: null }) satisfies Prisma.UserRoleWhereInput;
