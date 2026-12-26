import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { PermissionsService } from '../../auth/permissions.service';
import { RegistrationIntentDto } from './dto/registration-intent.dto';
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
  ) {}

  @Get()
  @ApiOperation({ summary: "The caller's own identity." })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Post('registration-intent')
  @ApiOperation({
    summary:
      'Record the caller\'s own signup choice (Candidate / Company-Academy). Self-only, no special permission required, and never grants a role — see RegistrationIntentDto.',
  })
  setRegistrationIntent(@CurrentUser() user: AuthenticatedUser, @Body() dto: RegistrationIntentDto) {
    return this.users.setRegistrationType(user.id, dto.type);
  }

  @Get('contexts')
  @ApiOperation({
    summary:
      'Every tenant context (platform roles, academies, corporates, candidate) the caller may switch into.',
  })
  getContexts(@CurrentUser() user: AuthenticatedUser) {
    return this.permissions.getUserContexts(user.id);
  }
}
