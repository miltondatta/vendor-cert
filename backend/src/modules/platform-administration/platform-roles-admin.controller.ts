import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { RoleHistoryQueryDto } from './dto/role-history-query.dto';
import { PlatformRolesAdminService } from './platform-roles-admin.service';

/** Read-only. Roles are assigned and revoked at `/platform/users/:userId/roles`. */
@ApiTags('platform-admin-roles')
@Controller('platform-admin/platform-roles')
@RequirePermission('role.manage')
export class PlatformRolesAdminController {
  constructor(private readonly roles: PlatformRolesAdminService) {}

  @Get()
  @ApiOperation({ summary: 'Platform role directory.' })
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.roles.list(actor.id);
  }

  @Get('matrix')
  @ApiOperation({ summary: 'Which role holds which permission, from the catalogue in code.' })
  matrix() {
    return this.roles.matrix();
  }

  @Get('history')
  @ApiOperation({ summary: 'Assigned, revoked and refused platform role changes.' })
  history(@Query() query: RoleHistoryQueryDto) {
    return this.roles.history(query);
  }

  @Get('users/:userId')
  @ApiOperation({ summary: "A person's platform roles and what the caller may change." })
  options(@Param('userId') userId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.roles.assignmentOptions(actor.id, userId);
  }

  @Get(':roleId')
  @ApiOperation({ summary: 'One role with its permissions and restrictions.' })
  detail(@Param('roleId') roleId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.roles.detail(actor.id, roleId);
  }

  @Get(':roleId/users')
  @ApiOperation({ summary: 'Accounts holding the role, each checked against Keycloak.' })
  holders(@Param('roleId') roleId: string, @Query() query: PaginationQueryDto) {
    return this.roles.holders(roleId, query);
  }
}
