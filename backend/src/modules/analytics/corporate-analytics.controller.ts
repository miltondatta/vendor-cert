import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CorporateAnalyticsService } from './corporate-analytics.service';

@ApiTags('corporate-analytics')
@Controller('corporate/:corporateId/analytics')
@RequirePermission('corp.analytics')
export class CorporateAnalyticsController {
  constructor(private readonly analytics: CorporateAnalyticsService) {}

  @Get('overview')
  @ApiOperation({
    summary:
      'Corporate-level analytics: overdue assignments, entitlement utilization, subscription usage, examination pass/fail distribution.',
  })
  overview(@Param('corporateId') corporateId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.analytics.overview(actor.id, corporateId);
  }
}
