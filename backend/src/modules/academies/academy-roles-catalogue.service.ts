import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';

/**
 * Brief §9: "View available academy roles and their permissions." Read-
 * only. Assign/revoke/list-assignments already exist from Milestone 03
 * (`AcademyRolesController` — `GET/POST /academies/:academyId/members/
 * :userId/roles`, `DELETE .../roles/:userRoleId`) and are not duplicated
 * here; this is only the role *catalogue* (which roles exist and what
 * each one grants), not a list of who holds them.
 */
@Injectable()
export class AcademyRolesCatalogueService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async list(actorUserId: string, academyId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      tx.role.findMany({
        where: { scope: 'academy', deletedAt: null },
        orderBy: { name: 'asc' },
      }),
    );
  }

  async permissions(actorUserId: string, academyId: string, roleId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const role = await tx.role.findFirst({
        where: { id: roleId, scope: 'academy', deletedAt: null },
      });
      if (!role) throw new NotFoundException('Academy role not found.');
      const rolePermissions = await tx.rolePermission.findMany({
        where: { roleId },
        include: { permission: true },
      });
      return {
        role: { id: role.id, name: role.name, type: role.type },
        permissions: rolePermissions.map((rp) => rp.permission),
      };
    });
  }
}
