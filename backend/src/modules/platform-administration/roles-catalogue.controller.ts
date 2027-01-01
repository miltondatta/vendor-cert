import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RoleScope } from '@prisma/client';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';

/**
 * Brief §10: read-only visibility into the Milestone 03 RBAC catalogue, so
 * an admin UI can show what exists before assigning anything. Gated on
 * `role.manage` — the same permission that already gates the actual
 * assign/revoke endpoints (`/platform/users/:userId/roles`,
 * Milestone 03), consistent with "viewing is a subset of managing" rather
 * than inventing a separate read permission for this alone.
 */
@ApiTags('platform-admin-roles')
@Controller('platform-admin')
export class RolesCatalogueController {
  constructor(private readonly admin: AdminPrismaService) {}

  @Get('roles')
  @RequirePermission('role.manage')
  @ApiOperation({ summary: 'List role templates, optionally filtered by scope.' })
  async listRoles(@Query('scope') scope?: RoleScope) {
    return this.admin.role.findMany({
      where: scope ? { scope } : undefined,
      orderBy: [{ scope: 'asc' }, { name: 'asc' }],
    });
  }

  @Get('roles/:roleId')
  @RequirePermission('role.manage')
  @ApiOperation({ summary: 'Role detail with its permissions.' })
  async getRole(@Param('roleId') roleId: string) {
    const role = await this.admin.role.findUnique({
      where: { id: roleId },
      include: { rolePermissions: { include: { permission: true } } },
    });
    if (!role) throw new NotFoundException('Role not found.');
    return role;
  }

  @Get('permissions')
  @RequirePermission('role.manage')
  @ApiOperation({ summary: 'The full permission catalogue.' })
  async listPermissions(@Query('scope') scope?: RoleScope) {
    return this.admin.permission.findMany({
      where: { deletedAt: null, ...(scope ? { scope } : undefined) },
      orderBy: [{ category: 'asc' }, { id: 'asc' }],
    });
  }
}
