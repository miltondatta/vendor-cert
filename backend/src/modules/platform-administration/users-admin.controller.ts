import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { UsersService } from '../identity/users.service';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersAdminService } from './users-admin.service';

/** Brief §6 (Global User Management). All of `user.view`/`user.create`/`user.update` is currently held only by Super Admin and Platform Admin (roles.catalogue.ts). */
@ApiTags('platform-admin-users')
@Controller('platform-admin/users')
export class UsersAdminController {
  constructor(
    private readonly usersAdmin: UsersAdminService,
    private readonly users: UsersService,
  ) {}

  @Get()
  @RequirePermission('user.view')
  @ApiOperation({ summary: 'List/search users.' })
  list(@Query() query: ListUsersQueryDto) {
    return this.usersAdmin.list(query);
  }

  @Get(':userId')
  @RequirePermission('user.view')
  @ApiOperation({ summary: 'User detail.' })
  getById(@Param('userId') userId: string) {
    return this.usersAdmin.getById(userId);
  }

  @Patch(':userId')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update permitted profile fields.' })
  update(
    @Param('userId') userId: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.usersAdmin.update(actor.id, userId, dto);
  }

  @Get(':userId/memberships')
  @RequirePermission('user.view')
  @ApiOperation({ summary: "A user's Academy/Corporate memberships." })
  memberships(@Param('userId') userId: string) {
    return this.usersAdmin.memberships(userId);
  }

  @Get(':userId/roles')
  @RequirePermission('user.view')
  @ApiOperation({ summary: "A user's assigned roles across every scope." })
  roles(@Param('userId') userId: string) {
    return this.usersAdmin.roles(userId);
  }

  @Get(':userId/activity')
  @RequirePermission('audit.view')
  @ApiOperation({ summary: "A user's recent account activity (audit trail)." })
  activity(@Param('userId') userId: string, @Query('take') take?: string) {
    return this.usersAdmin.activity(userId, take ? Number(take) : undefined);
  }

  @Post(':userId/activate')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({ summary: 'inactive → active.' })
  activate(
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.setStatus(actor.id, userId, 'activate', dto.reason);
  }

  @Post(':userId/deactivate')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active → inactive.' })
  deactivate(
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.setStatus(actor.id, userId, 'deactivate', dto.reason);
  }

  @Post(':userId/suspend')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Global account suspension — independent of any one Academy/Corporate membership status.',
  })
  suspend(
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.setStatus(actor.id, userId, 'suspend', dto.reason);
  }

  @Post(':userId/reactivate')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({ summary: 'suspended → active.' })
  reactivate(
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.setStatus(actor.id, userId, 'reactivate', dto.reason);
  }

  @Post(':userId/revoke-sessions')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Revoke every tracked local session for this user (see service doc comment for the Keycloak-admin-API limitation).',
  })
  revokeSessions(@Param('userId') userId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.usersAdmin.revokeSessions(actor.id, userId);
  }
}
