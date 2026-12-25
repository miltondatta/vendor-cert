import { Module } from '@nestjs/common';
import { PaymentProvidersModule } from '../commerce/payment-providers.module';
import { CommissionRulesController } from './commission-rules.controller';
import { CommissionRulesService } from './commission-rules.service';
import { CommissionService } from './commission.service';
import {
  AcademyFinancialReportsController,
  CorporateFinancialReportsController,
  PlatformFinancialReportsController,
} from './financial-reports.controller';
import { FinancialReportsService } from './financial-reports.service';
import {
  CandidateInvoicesController,
  CorporateInvoicesController,
  PlatformInvoicesController,
} from './invoices.controller';
import { InvoicesService } from './invoices.service';
import { LedgerService } from './ledger.service';
import { AcademyPayoutsController, PlatformPayoutsController } from './payouts.controller';
import { PayoutsService } from './payouts.service';
import { ReconciliationService } from './reconciliation.service';
import { RefundsController } from './refunds.controller';
import { RefundsService } from './refunds.service';

/**
 * Milestone 12 — Financial Management (replaces the Milestone 02
 * structural placeholder, and finally covers the commission/payout half
 * the plan's own M11 slot deferred to "the finance milestone" — see
 * MILESTONE_12_REPORT.md §0). Depends on nothing from `CommerceModule`
 * (that dependency runs the other way: `CommerceModule`'s
 * `OrderFulfillmentService` imports `FinanceModule` for `CommissionService`
 * after fulfilling an academy-owned line) — keeping this one-directional
 * avoids a module import cycle.
 */
@Module({
  imports: [PaymentProvidersModule],
  controllers: [
    CommissionRulesController,
    RefundsController,
    AcademyPayoutsController,
    PlatformPayoutsController,
    CandidateInvoicesController,
    CorporateInvoicesController,
    PlatformInvoicesController,
    PlatformFinancialReportsController,
    AcademyFinancialReportsController,
    CorporateFinancialReportsController,
  ],
  providers: [
    CommissionRulesService,
    CommissionService,
    LedgerService,
    RefundsService,
    PayoutsService,
    InvoicesService,
    ReconciliationService,
    FinancialReportsService,
  ],
  exports: [CommissionService, LedgerService, InvoicesService, ReconciliationService],
})
export class FinanceModule {}
