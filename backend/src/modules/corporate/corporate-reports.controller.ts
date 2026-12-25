import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CorporateReportsService } from './corporate-reports.service';

@ApiTags('corporate-reports')
@Controller('corporate/:corporateId/reports')
@RequirePermission('corp.reports')
export class CorporateReportsController {
  constructor(private readonly reports: CorporateReportsService) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Organization-level rollup (employees/departments/campaigns/assignments by status).',
  })
  overview(@Param('corporateId') corporateId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.reports.orgOverview(actor.id, corporateId);
  }

  @Get('departments/:departmentId')
  @ApiOperation({ summary: 'Department-level rollup.' })
  department(
    @Param('corporateId') corporateId: string,
    @Param('departmentId') departmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reports.departmentReport(actor.id, corporateId, departmentId);
  }

  @Get('campaigns/:campaignId')
  @ApiOperation({ summary: 'Campaign-level rollup.' })
  campaign(
    @Param('corporateId') corporateId: string,
    @Param('campaignId') campaignId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reports.campaignReport(actor.id, corporateId, campaignId);
  }
}
