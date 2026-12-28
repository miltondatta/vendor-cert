import { Body, Controller, Get, HttpCode, Patch, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { RequestWithUser } from '../../auth/request-with-user';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AccountSecurityService } from './account-security.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';

/**
 * The caller's own account. No route takes a user id, so none can reach
 * another person's. Changing the password happens on Keycloak's page.
 */
@ApiTags('me')
@Controller('me')
export class AccountController {
  constructor(
    private readonly users: UsersService,
    private readonly security: AccountSecurityService,
  ) {}

  @Get('profile')
  @ApiOperation({ summary: "The caller's own editable profile." })
  profile(@CurrentUser() user: AuthenticatedUser) {
    return this.users.profileOf(user.id);
  }

  @Patch('profile')
  @SensitiveWrite()
  @ApiOperation({ summary: "Update the caller's own name, display name or picture." })
  async updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    await this.users.updateProfile(user.id, user.id, dto);
    return this.users.profileOf(user.id);
  }

  @Get('security')
  @ApiOperation({ summary: 'Own sessions and password date, read from Keycloak.' })
  overview(@Req() request: RequestWithUser) {
    return this.security.overview(request.user.id, request.sessionId);
  }

  @Post('security/password-changed')
  @HttpCode(200)
  @SensitiveWrite()
  @ApiOperation({ summary: 'Record a password change, if Keycloak confirms there was one.' })
  passwordChanged(@CurrentUser() user: AuthenticatedUser) {
    return this.security.recordPasswordChange(user.id);
  }

  @Post('sessions/revoke')
  @HttpCode(200)
  @SensitiveWrite()
  @ApiOperation({ summary: 'Sign the caller out everywhere, this session included.' })
  async revokeSessions(@CurrentUser() user: AuthenticatedUser) {
    return { identityProvider: await this.users.revokeSessions(user.id, user.id) };
  }
}
