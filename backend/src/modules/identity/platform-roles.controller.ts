import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AssignPlatformRoleDto, RoleChangeReasonDto } from './dto/assign-role.dto';
import { RoleAssignmentService } from './role-assignment.service';

/**
 * Platform-scope role assignment — assign/revoke/list only
 * (Milestone 03 §19). `role.manage` gets a caller past PermissionGuard;
 * which roles they may then give or take is decided by role-policy.ts.
 * `identityProvider` says whether Keycloak confirmed the change; it is null
 * when the person already had the role.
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
  @ApiOperation({ summary: 'Assign a platform-scope role to a user.' })
  async assign(
    @Param('userId') userId: string,
    @Body() dto: AssignPlatformRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return {
      identityProvider: await this.roleAssignment.assignPlatformRole(
        actor.id,
        userId,
        dto.roleId,
        dto.reason,
      ),
    };
  }

  @Delete(':userRoleId')
  @RequirePermission('role.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Revoke a platform-scope role assignment.' })
  async revoke(
    @Param('userId') userId: string,
    @Param('userRoleId') userRoleId: string,
    @Body() dto: RoleChangeReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return {
      identityProvider: await this.roleAssignment.revokePlatformRole(
        actor.id,
        userId,
        userRoleId,
        dto.reason,
      ),
    };
  }
}
