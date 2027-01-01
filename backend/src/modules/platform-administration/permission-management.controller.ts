import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CustomPermissionsService } from './custom-permissions.service';
import { CreateCustomPermissionDto } from './dto/create-custom-permission.dto';
import { SetRoleActiveDto } from './dto/set-role-active.dto';
import { UpdateCustomPermissionDto } from './dto/update-custom-permission.dto';

/**
 * Milestone 03 — Permission Management: the directory/detail/create/edit/
 * activate/delete side of the centralized permission system, over every
 * row of `permissions` (the 86 system ones and any custom one). Gated on
 * `role.manage`, the same permission `PlatformRolesAdminController` already
 * requires — "viewing is a subset of managing," same reasoning
 * `RolesCatalogueController` already uses, rather than a second permission
 * string for the same Access Control area.
 */
@ApiTags('platform-admin-permissions')
@Controller('platform-admin/permission-management')
@RequirePermission('role.manage')
export class PermissionManagementController {
  constructor(private readonly permissions: CustomPermissionsService) {}

  @Get()
  @ApiOperation({ summary: 'Every permission, system and custom, with its role count and route enforcement.' })
  list() {
    return this.permissions.list();
  }

  @Post()
  @ApiOperation({ summary: 'Create a new platform-scope custom permission.' })
  create(@Body() dto: CreateCustomPermissionDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.permissions.create(actor.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One permission with its associated roles.' })
  detail(@Param('id') id: string) {
    return this.permissions.detail(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a custom permission\u2019s name, description, module or action type.' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCustomPermissionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.permissions.update(actor.id, id, dto);
  }

  @Patch(':id/active')
  @ApiOperation({ summary: 'Activate or deactivate a permission, system or custom.' })
  setActive(
    @Param('id') id: string,
    @Body() dto: SetRoleActiveDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.permissions.setActive(actor.id, id, dto.active);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a custom permission. Refused while any role still grants it.' })
  remove(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.permissions.remove(actor.id, id);
  }

  @Get(':id/definition-history')
  @ApiOperation({ summary: 'Created, edited, activated, deactivated or deleted \u2014 this permission\u2019s own history.' })
  definitionHistory(@Param('id') id: string) {
    return this.permissions.definitionHistory(id);
  }
}
