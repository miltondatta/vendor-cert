import { Module } from '@nestjs/common';
import { QueueModule } from '../../queue/queue.module';
import { CandidatesModule } from '../candidates/candidates.module';
import { CorporateModule } from '../corporate/corporate.module';
import { FinanceModule } from '../finance/finance.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { CouponsAdminController } from './coupons-admin.controller';
import { CouponsService } from './coupons.service';
import { OrderExpirationTriggerService } from './order-expiration-trigger.service';
import { OrderFulfillmentService } from './order-fulfillment.service';
import {
  CandidateOrdersController,
  CorporateOrdersController,
  PlatformOrdersController,
} from './orders.controller';
import { OrdersService } from './orders.service';
import { PaymentProvidersModule } from './payment-providers.module';
import { PaymentsAdminController } from './payments-admin.controller';
import { PaymentsService } from './payments.service';
import { AcademyProductsController, PlatformProductsController } from './products-admin.controller';
import { ProductsCatalogController } from './products-catalog.controller';
import { ProductsService } from './products.service';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';

/**
 * Milestone 12 — Commerce, Payments and Financial Management (replaces
 * the Milestone 02 structural placeholder, and is the first real
 * implementation of the plan's own M08 "Marketplace and Commerce" and M09
 * "Candidate Management and Purchases" slots — see
 * `MILESTONE_12_REPORT.md` §0 for the full renumbering reconciliation).
 * `SubscriptionsModule`/`CandidatesModule` are imported so
 * `OrderFulfillmentService` can call straight into M11's
 * `SubscriptionsAdminService`/`EntitlementsService` and M09's
 * `EnrollmentsService` rather than duplicating either (brief §9/§10).
 * `FinanceModule` supplies `CommissionService` (fulfillment-time
 * commission posting) and `InvoicesService` (payment-confirmation-time
 * invoice generation) — this import runs one-directional
 * (`FinanceModule` never imports `CommerceModule` back), so there is no
 * cycle. `CorporateModule` (Milestone 13) supplies
 * `CorporateEntitlementAllocationService` — a corporate buyer's
 * exam-package/credit purchase credits that pool instead of enrolling a
 * specific candidate (brief §9/§10); `CorporateModule` never imports
 * `CommerceModule` back either.
 */
@Module({
  imports: [
    QueueModule,
    SubscriptionsModule,
    CandidatesModule,
    CorporateModule,
    FinanceModule,
    PaymentProvidersModule,
  ],
  controllers: [
    ProductsCatalogController,
    PlatformProductsController,
    AcademyProductsController,
    CandidateOrdersController,
    CorporateOrdersController,
    PlatformOrdersController,
    PaymentsAdminController,
    WebhooksController,
    CouponsAdminController,
  ],
  providers: [
    ProductsService,
    OrdersService,
    OrderExpirationTriggerService,
    OrderFulfillmentService,
    PaymentsService,
    WebhooksService,
    CouponsService,
  ],
})
export class CommerceModule {}
