import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { AiUsageAdminService } from './ai-usage-admin.service';

/** Milestone 14 §3/§13 — platform-wide AI usage/cost/provider-status reporting, read-only. */
@ApiTags('platform-admin-ai-usage')
@Controller('platform-admin/ai/usage')
@RequirePermission('ai.usage.view')
export class AiUsageAdminController {
  constructor(private readonly usageAdmin: AiUsageAdminService) {}

  @Get('provider-status')
  @ApiOperation({
    summary:
      'Configured AI provider(s), model config per task, and whether any live provider is connected.',
  })
  providerStatus() {
    return this.usageAdmin.providerStatus();
  }

  @Get('summary')
  @ApiOperation({ summary: 'Job counts by task type and status, overall usage/failure counts.' })
  summary() {
    return this.usageAdmin.summary();
  }

  @Get('by-provider-model')
  @ApiOperation({ summary: 'Usage counts grouped by provider, model and task type.' })
  byProviderModel() {
    return this.usageAdmin.byProviderModel();
  }

  @Get('failed-jobs')
  @ApiOperation({ summary: 'Failed AI generation jobs.' })
  failedJobs(@Query() query: PaginationQueryDto) {
    return this.usageAdmin.failedJobs(query);
  }

  @Get('records')
  @ApiOperation({ summary: 'Raw usage records, optionally filtered by task type / academy.' })
  records(@Query() query: PaginationQueryDto & { taskType?: string; academyId?: string }) {
    return this.usageAdmin.usageRecords(query);
  }
}
