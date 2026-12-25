import { Injectable } from '@nestjs/common';
import { RoleScope } from '@prisma/client';
import { TenantContextService } from '../prisma/tenant-context.service';

export interface PermissionScope {
  academyId?: string;
  corporateId?: string;
  /** Milestone 09 — resolve the caller's candidate-scope role instead of platform scope. See `CandidateScope()`'s doc comment. */
  candidate?: boolean;
}

function scopeOf(scope: PermissionScope): RoleScope {
  if (scope.academyId) return RoleScope.academy;
  if (scope.corporateId) return RoleScope.corporate;
  if (scope.candidate) return RoleScope.candidate;
  return RoleScope.platform;
}

/**
 * Resolves a user's effective permissions for one specific, exact tenant
 * context — never "all permissions across every tenant the user belongs
 * to". This mirrors RBAC_DESIGN.md §3/§4: the Tenant guard already pins
 * down which single academy/corporate (or platform/no tenant) a request
 * targets, and this service answers only for that context.
 *
 * All reads go through TenantContextService (the RLS-bound app_user
 * connection, transaction-scoped SET LOCAL) — even though a user's own
 * user_roles rows are always visible to themselves under RLS's self-match
 * clause, routing permission checks through any other path would be an
 * unnecessary, easy-to-regress exception to "every tenant-scoped read goes
 * through RLS".
 */
@Injectable()
export class PermissionsService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async getEffectivePermissions(userId: string, scope: PermissionScope): Promise<Set<string>> {
    const roleScope = scopeOf(scope);
    return this.tenantContext.withTenantContext(
      { userId, academyId: scope.academyId, corporateId: scope.corporateId },
      async (tx) => {
        const rows = await tx.userRole.findMany({
          where: {
            userId,
            status: 'active',
            academyId: scope.academyId ?? null,
            corporateId: scope.corporateId ?? null,
            role: { scope: roleScope },
          },
          include: { role: { include: { rolePermissions: true } } },
        });

        const permissions = new Set<string>();
        for (const userRole of rows) {
          for (const rolePermission of userRole.role.rolePermissions) {
            permissions.add(rolePermission.permissionId);
          }
        }
        return permissions;
      },
    );
  }

  async hasPermission(
    userId: string,
    permission: string,
    scope: PermissionScope,
  ): Promise<boolean> {
    const permissions = await this.getEffectivePermissions(userId, scope);
    return permissions.has(permission);
  }

  /** All of a user's tenant memberships and role names, for GET /me/contexts. Relies on RLS's self-visibility clause — no explicit tenant context is set. */
  async getUserContexts(userId: string): Promise<{
    platformRoles: string[];
    academies: { academyId: string; roleNames: string[] }[];
    corporates: { corporateId: string; roleNames: string[] }[];
    isCandidate: boolean;
  }> {
    return this.tenantContext.withTenantContext({ userId }, async (tx) => {
      const rows = await tx.userRole.findMany({
        where: { userId, status: 'active' },
        include: { role: true },
      });

      const platformRoles: string[] = [];
      const academyMap = new Map<string, string[]>();
      const corporateMap = new Map<string, string[]>();
      let isCandidate = false;

      for (const userRole of rows) {
        if (userRole.role.scope === RoleScope.platform) {
          platformRoles.push(userRole.role.name);
        } else if (userRole.role.scope === RoleScope.candidate) {
          isCandidate = true;
        } else if (userRole.role.scope === RoleScope.academy && userRole.academyId) {
          const names = academyMap.get(userRole.academyId) ?? [];
          names.push(userRole.role.name);
          academyMap.set(userRole.academyId, names);
        } else if (userRole.role.scope === RoleScope.corporate && userRole.corporateId) {
          const names = corporateMap.get(userRole.corporateId) ?? [];
          names.push(userRole.role.name);
          corporateMap.set(userRole.corporateId, names);
        }
      }

      return {
        platformRoles,
        academies: [...academyMap.entries()].map(([academyId, roleNames]) => ({
          academyId,
          roleNames,
        })),
        corporates: [...corporateMap.entries()].map(([corporateId, roleNames]) => ({
          corporateId,
          roleNames,
        })),
        isCandidate,
      };
    });
  }
}
