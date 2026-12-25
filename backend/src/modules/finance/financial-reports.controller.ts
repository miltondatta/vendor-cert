import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { FinancialReportsService } from './financial-reports.service';
import { ReconciliationService } from './reconciliation.service';

/** Brief §18 — Platform Finance Administrator. */
@ApiTags('financial-reports')
@Controller('platform-admin/financial-reports')
@AllowCrossTenant()
@RequirePermission('financial.view')
export class PlatformFinancialReportsController {
  constructor(
    private readonly reports: FinancialReportsService,
    private readonly reconciliation: ReconciliationService,
  ) {}

  @Get('summary')
  @ApiOperation({ summary: 'Platform-wide order/refund/commission/payout/revenue summary.' })
  summary() {
    return this.reports.platformSummary();
  }

  @Get('reconciliation/discrepancies')
  @ApiOperation({ summary: 'Outstanding reconciliation discrepancies.' })
  discrepancies() {
    return this.reconciliation.listDiscrepancies();
  }
}

/** Brief §18 — Academy Finance Users, `fin.view` (seeded in Milestone 03). */
@ApiTags('academy-financial-reports')
@Controller('academies/:academyId/financial-reports')
@RequirePermission('fin.view')
export class AcademyFinancialReportsController {
  constructor(private readonly reports: FinancialReportsService) {}

  @Get('summary')
  @ApiOperation({
    summary: "This academy's own sales/commission/payout summary and available balance.",
  })
  summary(@Param('academyId') academyId: string) {
    return this.reports.academySummary(academyId);
  }

  @Get('history')
  @ApiOperation({ summary: "This academy's own order-line/commission/refund history." })
  history(@Param('academyId') academyId: string) {
    return this.reports.academyHistory(academyId);
  }
}

/** Brief §18 — Corporate Finance Users, `corp.fin.view` (seeded in Milestone 03). */
@ApiTags('corporate-financial-reports')
@Controller('corporate/:corporateId/financial-reports')
@RequirePermission('corp.fin.view')
export class CorporateFinancialReportsController {
  constructor(private readonly reports: FinancialReportsService) {}

  @Get('summary')
  @ApiOperation({ summary: "This corporate account's own order/payment/refund summary." })
  summary(@Param('corporateId') corporateId: string) {
    return this.reports.corporateSummary(corporateId);
  }
}
