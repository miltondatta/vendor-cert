import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AssignRoleDto } from './dto/assign-role.dto';
import { RoleAssignmentService } from './role-assignment.service';

/**
 * Corporate-scope role assignment — assign/revoke/list only. The
 * `:corporateId` path segment drives TenantGuard (membership) and
 * PermissionGuard's `corp.emp.manage` check for this exact corporate
 * account, before any handler runs.
 */
@ApiTags('corporate-roles')
@Controller('corporate/:corporateId/employees/:userId/roles')
export class CorporateRolesController {
  constructor(private readonly roleAssignment: RoleAssignmentService) {}

  @Get()
  @RequirePermission('corp.emp.manage')
  @ApiOperation({ summary: "List an employee's role assignments within this corporate account." })
  list(
    @Param('corporateId') corporateId: string,
    @Param('userId') userId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.roleAssignment.listTenantRoles(actor.id, userId, { corporateId });
  }

  @Post()
  @RequirePermission('corp.emp.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Assign a corporate-scope role to an employee of this corporate account.',
  })
  assign(
    @Param('corporateId') corporateId: string,
    @Param('userId') userId: string,
    @Body() dto: AssignRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.roleAssignment.assignTenantRole({
      actorUserId: actor.id,
      targetUserId: userId,
      roleId: dto.roleId,
      corporateId,
    });
  }

  @Delete(':userRoleId')
  @RequirePermission('corp.emp.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Revoke a corporate-scope role assignment.' })
  revoke(
    @Param('corporateId') corporateId: string,
    @Param('userId') userId: string,
    @Param('userRoleId') userRoleId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.roleAssignment.revokeTenantRole(actor.id, userId, userRoleId, { corporateId });
  }
}
