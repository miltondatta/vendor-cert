import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { InviteMemberDto } from './dto/invite-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import type { ListMembersQuery } from './membership.service';
import { MembershipService } from './membership.service';

@ApiTags('academy-membership')
@Controller('academies/:academyId/members')
export class MembershipController {
  constructor(private readonly membership: MembershipService) {}

  @Get()
  @RequirePermission('team.view')
  @ApiOperation({ summary: 'List academy members.' })
  list(
    @Param('academyId') academyId: string,
    @Query() query: ListMembersQuery,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.list(actor.id, academyId, query);
  }

  @Get(':userId')
  @RequirePermission('team.view')
  @ApiOperation({ summary: 'View one membership.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('userId') userId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.getById(actor.id, academyId, userId);
  }

  @Get(':userId/history')
  @RequirePermission('org.view')
  @ApiOperation({ summary: "View one member's audit history within this academy." })
  history(
    @Param('academyId') academyId: string,
    @Param('userId') userId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.history(actor.id, academyId, userId);
  }

  @Post()
  @RequirePermission('team.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Add an existing global user to this academy.' })
  add(
    @Param('academyId') academyId: string,
    @Body() dto: AddMemberDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.add(actor.id, academyId, dto);
  }

  @Post('invitations')
  @RequirePermission('team.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Invite a new user through the configured identity provider.' })
  invite(
    @Param('academyId') academyId: string,
    @Body() dto: InviteMemberDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.invite(actor.id, academyId, dto);
  }

  @Patch(':userId')
  @RequirePermission('team.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: "Update a member's title/note." })
  update(
    @Param('academyId') academyId: string,
    @Param('userId') userId: string,
    @Body() dto: UpdateMemberDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.update(actor.id, academyId, userId, dto);
  }

  @Post(':userId/deactivate')
  @RequirePermission('team.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Deactivate a membership.' })
  deactivate(
    @Param('academyId') academyId: string,
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.setStatus(actor.id, academyId, userId, 'deactivate', dto.reason);
  }

  @Post(':userId/reactivate')
  @RequirePermission('team.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Reactivate an eligible (currently inactive) membership.' })
  reactivate(
    @Param('academyId') academyId: string,
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.setStatus(actor.id, academyId, userId, 'reactivate', dto.reason);
  }

  @Post(':userId/remove')
  @RequirePermission('team.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Remove a membership (terminal — does not delete the global user).' })
  remove(
    @Param('academyId') academyId: string,
    @Param('userId') userId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.membership.remove(actor.id, academyId, userId, dto.reason);
  }
}
