import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { ReviewDashboardQueryDto } from './dto/review-dashboard-query.dto';
import { TemplateReviewMonitoringService } from './template-review-monitoring.service';

/** Phase 5A §7 — the Platform Admin review monitoring overview. Read-only; `certification.template.verify` gates the same actions it already gates (scheduling/completing a review). */
@ApiTags('platform-admin-template-reviews')
@Controller('platform-admin/certification-template-reviews')
@RequirePermission('certification.template.verify')
export class PlatformTemplateReviewsController {
  constructor(private readonly monitoring: TemplateReviewMonitoringService) {}

  @Get()
  @ApiOperation({ summary: 'Counts and a filterable list of published templates by review status.' })
  dashboard(@Query() query: ReviewDashboardQueryDto) {
    return this.monitoring.dashboard(query);
  }
}
