import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { PlatformAnalyticsService } from './platform-analytics.service';

@ApiTags('platform-analytics')
@Controller('platform-admin/analytics')
@AllowCrossTenant()
@RequirePermission('analytics.view')
export class PlatformAnalyticsController {
  constructor(private readonly analytics: PlatformAnalyticsService) {}

  @Get('overview')
  @ApiOperation({
    summary:
      'Platform-wide examination/corporate/subscription/AI-usage analytics and a 6-month user registration trend.',
  })
  overview() {
    return this.analytics.overview();
  }
}
