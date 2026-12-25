import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AssignRoleDto } from './dto/assign-role.dto';
import { RoleAssignmentService } from './role-assignment.service';

/**
 * Academy-scope role assignment — assign/revoke/list only. The `:academyId`
 * path segment drives both TenantGuard (caller must already hold some
 * active role in this exact academy) and PermissionGuard's `team.manage`
 * check, resolved for this exact academy, before any handler runs.
 */
@ApiTags('academy-roles')
@Controller('academies/:academyId/members/:userId/roles')
export class AcademyRolesController {
  constructor(private readonly roleAssignment: RoleAssignmentService) {}

  @Get()
  @RequirePermission('team.manage')
  @ApiOperation({ summary: "List a member's role assignments within this academy." })
  list(
    @Param('academyId') academyId: string,
    @Param('userId') userId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.roleAssignment.listTenantRoles(actor.id, userId, { academyId });
  }

  @Post()
  @RequirePermission('team.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Assign an academy-scope role to a member of this academy.' })
  assign(
    @Param('academyId') academyId: string,
    @Param('userId') userId: string,
    @Body() dto: AssignRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.roleAssignment.assignTenantRole({
      actorUserId: actor.id,
      targetUserId: userId,
      roleId: dto.roleId,
      academyId,
    });
  }

  @Delete(':userRoleId')
  @RequirePermission('team.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Revoke an academy-scope role assignment.' })
  revoke(
    @Param('academyId') academyId: string,
    @Param('userId') userId: string,
    @Param('userRoleId') userRoleId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.roleAssignment.revokeTenantRole(actor.id, userId, userRoleId, { academyId });
  }
}
