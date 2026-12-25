import { Module } from '@nestjs/common';
import { QueueModule } from '../../queue/queue.module';
import { AcademySubscriptionController } from './academy-subscription.controller';
import { CorporateSubscriptionController } from './corporate-subscription.controller';
import { EntitlementsService } from './entitlements.service';
import { OverridesAdminController } from './subscriptions-admin.controller';
import { OverridesAdminService } from './overrides-admin.service';
import { PlansAdminController } from './plans-admin.controller';
import { PlansAdminService } from './plans-admin.service';
import { PlansCatalogController } from './plans-catalog.controller';
import { SubscriptionLifecycleTriggerService } from './subscription-lifecycle-trigger.service';
import { SubscriptionSelfServiceService } from './subscription-self-service.service';
import { SubscriptionsAdminController } from './subscriptions-admin.controller';
import { SubscriptionsAdminService } from './subscriptions-admin.service';

/**
 * Milestone 11 — Subscription and Entitlement Management. API-process
 * side only, mirroring `EvaluationModule`'s own split: the lifecycle
 * *producer* (`SubscriptionLifecycleTriggerService`) lives here so
 * ordinary API-process services (`SubscriptionsAdminService`,
 * `OverridesAdminService`, and — once wired — `candidates`/`academies`
 * modules) can enqueue delayed jobs; the *consumer*
 * (`SubscriptionLifecycleProcessor`) is registered only in
 * `QueueWorkerModule`. `EntitlementsService` is exported — it is the one
 * piece every other feature module (candidates' eligibility checks,
 * academy staff-membership quota) needs to import this module for.
 * `SubscriptionsAdminService` is also exported as of Milestone 12 — its
 * own `OrderFulfillmentService` creates/activates/changes a subscription
 * through this exact service (never duplicating its lifecycle logic),
 * per brief §9 "do not duplicate subscription lifecycle logic inside
 * commerce."
 */
@Module({
  imports: [QueueModule],
  controllers: [
    PlansCatalogController,
    PlansAdminController,
    SubscriptionsAdminController,
    OverridesAdminController,
    AcademySubscriptionController,
    CorporateSubscriptionController,
  ],
  providers: [
    EntitlementsService,
    PlansAdminService,
    SubscriptionsAdminService,
    OverridesAdminService,
    SubscriptionLifecycleTriggerService,
    SubscriptionSelfServiceService,
  ],
  exports: [EntitlementsService, SubscriptionLifecycleTriggerService, SubscriptionsAdminService],
})
export class SubscriptionsModule {}
