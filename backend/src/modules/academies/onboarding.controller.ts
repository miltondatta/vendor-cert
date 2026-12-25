import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { OnboardingUpdateDto } from './dto/onboarding-update.dto';
import { OnboardingService } from './onboarding.service';

@ApiTags('academy-onboarding')
@Controller('academies/:academyId/onboarding')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get('status')
  @RequirePermission('org.view')
  @ApiOperation({ summary: "This academy's onboarding/application status." })
  status(@Param('academyId') academyId: string) {
    return this.onboarding.status(academyId);
  }

  @Get('missing-fields')
  @RequirePermission('org.view')
  @ApiOperation({ summary: 'Which onboarding application fields are still missing.' })
  missingFields(@Param('academyId') academyId: string) {
    return this.onboarding.missingFields(academyId);
  }

  @Patch()
  @RequirePermission('org.settings')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Update onboarding information while the application is still under review.',
  })
  update(
    @Param('academyId') academyId: string,
    @Body() dto: OnboardingUpdateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.onboarding.update(actor.id, academyId, dto);
  }

  @Post('submit')
  @RequirePermission('org.settings')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Re-submit the application after a "more information required" request.',
  })
  submit(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.onboarding.submit(actor.id, academyId);
  }

  @Post('activate')
  @RequirePermission('org.settings')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Activate the academy workspace once the application has been approved.',
  })
  activate(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.onboarding.activate(actor.id, academyId);
  }
}
