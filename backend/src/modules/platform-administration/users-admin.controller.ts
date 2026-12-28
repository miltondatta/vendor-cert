import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { AccountLifecycleService } from '../identity/account-lifecycle.service';
import { AccountSecurityService } from '../identity/account-security.service';
import { UpdateProfileDto } from '../identity/dto/update-profile.dto';
import type { IdentityProviderOutcome } from '../identity/identity-sync.constants';
import { UsersService } from '../identity/users.service';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';
import { RequiredReasonDto } from './dto/required-reason.dto';
import { UsersAdminService } from './users-admin.service';

/** Brief §6 (Global User Management). All of `user.view`/`user.create`/`user.update` is currently held only by Super Admin and Platform Admin (roles.catalogue.ts). */
@ApiTags('platform-admin-users')
@Controller('platform-admin/users')
export class UsersAdminController {
  constructor(
    private readonly usersAdmin: UsersAdminService,
    private readonly users: UsersService,
    private readonly lifecycle: AccountLifecycleService,
    private readonly security: AccountSecurityService,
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
  getById(@Param('userId') userId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.usersAdmin.getById(actor.id, userId);
  }

  @Patch(':userId')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update permitted profile fields.' })
  async update(
    @Param('userId') userId: string,
    @Body() dto: UpdateProfileDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const { identityProvider } = await this.users.updateProfile(actor.id, userId, dto);
    return this.detail(actor, userId, identityProvider);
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
  activity(@Param('userId') userId: string, @Query() query: PaginationQueryDto) {
    return this.usersAdmin.activity(userId, query);
  }

  @Post(':userId/activate')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({ summary: 'inactive → active.' })
  async activate(
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.changeStatus(actor, userId, 'activate', dto.reason);
  }

  @Post(':userId/deactivate')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active → inactive.' })
  async deactivate(
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.changeStatus(actor, userId, 'deactivate', dto.reason);
  }

  @Post(':userId/suspend')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Global account suspension — independent of any one Academy/Corporate membership status.',
  })
  async suspend(
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.changeStatus(actor, userId, 'suspend', dto.reason);
  }

  @Post(':userId/reactivate')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({ summary: 'suspended → active.' })
  async reactivate(
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.changeStatus(actor, userId, 'reactivate', dto.reason);
  }

  @Post(':userId/revoke-sessions')
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'End every session: issued tokens are refused and Keycloak stops renewing them.',
  })
  async revokeSessions(@Param('userId') userId: string, @CurrentUser() actor: AuthenticatedUser) {
    return { identityProvider: await this.users.revokeSessions(actor.id, userId) };
  }

  @Get(':userId/security')
  @RequirePermission('user.update')
  @ApiOperation({ summary: 'Sessions and password date, read from Keycloak.' })
  securityOverview(@Param('userId') userId: string) {
    return this.security.overview(userId);
  }

  @Post(':userId/password-reset')
  @HttpCode(202)
  @RequirePermission('user.update')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Ask Keycloak to email a password-reset link. The link is never returned.',
  })
  async passwordReset(@Param('userId') userId: string, @CurrentUser() actor: AuthenticatedUser) {
    await this.security.emailPasswordReset(actor.id, userId);
    return { requested: true };
  }

  @Delete(':userId')
  @RequirePermission('user.delete')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Soft delete. Super Admin only; history is kept.' })
  async remove(
    @Param('userId') userId: string,
    @Body() dto: RequiredReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const outcome = await this.lifecycle.softDelete(actor.id, userId, dto.reason);
    return this.detail(actor, userId, outcome);
  }

  @Post(':userId/restore')
  @RequirePermission('user.delete')
  @SensitiveWrite()
  @ApiOperation({ summary: 'deleted → inactive. Super Admin only; returns no roles.' })
  async restore(
    @Param('userId') userId: string,
    @Body() dto: RequiredReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    await this.lifecycle.restore(actor.id, userId, dto.reason);
    return this.detail(actor, userId, null);
  }

  private async changeStatus(
    actor: AuthenticatedUser,
    userId: string,
    action: 'activate' | 'deactivate' | 'suspend' | 'reactivate',
    reason?: string,
  ) {
    const { identityProvider } = await this.users.setStatus(actor.id, userId, action, reason);
    return this.detail(actor, userId, identityProvider);
  }

  /** `identityProvider` says whether Keycloak confirmed the change; null when it had no part in it. */
  private async detail(
    actor: AuthenticatedUser,
    userId: string,
    identityProvider: IdentityProviderOutcome | null,
  ) {
    return { ...(await this.usersAdmin.getById(actor.id, userId)), identityProvider };
  }
}
