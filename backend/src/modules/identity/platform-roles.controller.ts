import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AssignRoleDto } from './dto/assign-role.dto';
import { RoleAssignmentService } from './role-assignment.service';

/**
 * Platform-scope role assignment — assign/revoke/list only
 * (Milestone 03 §19). `role.manage` gets a caller past PermissionGuard;
 * RoleAssignmentService then additionally requires the caller to hold
 * Super Admin specifically, because Platform Admin may never assign a
 * platform role at all (RBAC_DESIGN.md §1.1).
 */
@ApiTags('platform-roles')
@Controller('platform/users/:userId/roles')
export class PlatformRolesController {
  constructor(private readonly roleAssignment: RoleAssignmentService) {}

  @Get()
  @RequirePermission('role.manage')
  @ApiOperation({ summary: "List a user's platform-scope role assignments." })
  list(@Param('userId') userId: string) {
    return this.roleAssignment.listPlatformRoles(userId);
  }

  @Post()
  @RequirePermission('role.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Assign a platform-scope role to a user (Super Admin only).' })
  assign(
    @Param('userId') userId: string,
    @Body() dto: AssignRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.roleAssignment.assignPlatformRole(actor.id, userId, dto.roleId);
  }

  @Delete(':userRoleId')
  @RequirePermission('role.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Revoke a platform-scope role assignment (Super Admin only).' })
  revoke(
    @Param('userId') userId: string,
    @Param('userRoleId') userRoleId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.roleAssignment.revokePlatformRole(actor.id, userId, userRoleId);
  }
}
