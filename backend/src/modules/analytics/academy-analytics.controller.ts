import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { AcademyAnalyticsService } from './academy-analytics.service';

@ApiTags('academy-analytics')
@Controller('academies/:academyId/analytics')
export class AcademyAnalyticsController {
  constructor(private readonly analytics: AcademyAnalyticsService) {}

  @Get('overview')
  @RequirePermission('an.view')
  @ApiOperation({
    summary:
      'Academy-level analytics: staff/candidate/certification counts, question-bank and examination status breakdowns, attempt/result distributions, subscription status.',
  })
  overview(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.analytics.overview(actor.id, academyId);
  }
}
