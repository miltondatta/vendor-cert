import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { CustomRolesService } from './custom-roles.service';
import { CreateCustomRoleDto } from './dto/create-custom-role.dto';
import { RoleHistoryQueryDto } from './dto/role-history-query.dto';
import { SetRoleActiveDto } from './dto/set-role-active.dto';
import { UpdateCustomRoleDto } from './dto/update-custom-role.dto';
import { PlatformRolesAdminService } from './platform-roles-admin.service';

/**
 * Role directory/assignment reads, plus Milestone 02's custom-role
 * definition writes (create/update/delete a custom role; activate or
 * deactivate any role). Assigning/revoking *who holds* a role is still at
 * `/platform/users/:userId/roles` — unchanged, a different concern.
 */
@ApiTags('platform-admin-roles')
@Controller('platform-admin/platform-roles')
@RequirePermission('role.manage')
export class PlatformRolesAdminController {
  constructor(
    private readonly roles: PlatformRolesAdminService,
    private readonly customRoles: CustomRolesService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a new platform-scope custom role.' })
  create(@Body() dto: CreateCustomRoleDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.customRoles.create(actor.id, dto);
  }

  @Patch(':roleId')
  @ApiOperation({ summary: 'Edit a custom role’s name, description, category or permissions.' })
  update(
    @Param('roleId') roleId: string,
    @Body() dto: UpdateCustomRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.customRoles.update(actor.id, roleId, dto);
  }

  @Patch(':roleId/active')
  @ApiOperation({ summary: 'Activate or deactivate a role, system or custom.' })
  setActive(
    @Param('roleId') roleId: string,
    @Body() dto: SetRoleActiveDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.customRoles.setActive(actor.id, roleId, dto.active);
  }

  @Delete(':roleId')
  @ApiOperation({ summary: 'Delete a custom role. Refused while anyone still holds it.' })
  remove(@Param('roleId') roleId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.customRoles.remove(actor.id, roleId);
  }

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

  @Get(':roleId/definition-history')
  @ApiOperation({ summary: 'Created, edited, activated, deactivated or deleted — this role’s own history.' })
  definitionHistory(@Param('roleId') roleId: string) {
    return this.roles.definitionHistory(roleId);
  }
}
