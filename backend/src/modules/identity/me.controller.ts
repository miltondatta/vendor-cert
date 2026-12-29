import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { PermissionsService } from '../../auth/permissions.service';
import type { RequestWithUser } from '../../auth/request-with-user';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { InvitationTokenDto } from './dto/invitation-token.dto';
import { RegistrationIntentDto } from './dto/registration-intent.dto';
import { InvitationsService } from './invitations.service';
import { UsersService } from './users.service';

/**
 * Milestone 03 §11: the caller's own profile and the full list of tenant
 * contexts it may switch into. Context *selection* itself never grants a
 * new permission — it only tells the client which `:academyId`/
 * `:corporateId` it may legitimately put in a later request's path; the
 * Tenant guard (§4) re-validates that server-side on every such request.
 */
@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(
    private readonly permissions: PermissionsService,
    private readonly users: UsersService,
    private readonly invitations: InvitationsService,
  ) {}

  @Get()
  @ApiOperation({ summary: "The caller's own identity." })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Post('registration-intent')
  @ApiOperation({
    summary:
      "Record the caller's own signup choice (Candidate / Company-Academy). Self-only, no special permission required, and never grants a role — see RegistrationIntentDto.",
  })
  setRegistrationIntent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RegistrationIntentDto,
  ) {
    return this.users.setRegistrationType(user.id, dto.type);
  }

  @Get('contexts')
  @ApiOperation({
    summary:
      'Every tenant context (platform roles, academies, corporates, candidate) the caller may switch into.',
  })
  getContexts(@Req() request: RequestWithUser) {
    return this.permissions.getUserContexts(request.user.id, request.authorization);
  }

  @Get('invitations')
  @ApiOperation({ summary: "The caller's own open organization invitations." })
  getInvitations(@CurrentUser() user: AuthenticatedUser) {
    return this.invitations.listOwn(user.id);
  }

  @Post('invitations/lookup')
  @HttpCode(200)
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'The invitation an emailed link belongs to. The token travels in the body, never in a URL.',
  })
  findInvitation(@CurrentUser() user: AuthenticatedUser, @Body() dto: InvitationTokenDto) {
    return this.invitations.findByToken(user.id, dto.token);
  }

  @Post('invitations/:invitationId/accept')
  @HttpCode(204)
  @ApiOperation({ summary: 'Accept an invitation addressed to the caller. Works once.' })
  acceptInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    return this.invitations.accept(user.id, invitationId);
  }

  @Post('invitations/:invitationId/decline')
  @HttpCode(204)
  @ApiOperation({ summary: 'Decline an invitation addressed to the caller.' })
  declineInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    return this.invitations.decline(user.id, invitationId);
  }
}
