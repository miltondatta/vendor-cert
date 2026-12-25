import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditModule } from '../modules/audit/audit.module';
import { ExaminationTimeoutProcessor } from '../modules/candidates/examination-timeout.processor';
import { EXAMINATION_TIMEOUT_QUEUE } from '../modules/candidates/examination-timeout.constants';
import { EligibilityService } from '../modules/candidates/eligibility.service';
import { EnrollmentsService } from '../modules/candidates/enrollments.service';
import { EntitlementService } from '../modules/candidates/entitlement.service';
import { CommerceQueueProcessor } from '../modules/commerce/commerce-queue.processor';
import { COMMERCE_QUEUE } from '../modules/commerce/commerce-queue.constants';
import { OrderExpirationTriggerService } from '../modules/commerce/order-expiration-trigger.service';
import { OrderFulfillmentService } from '../modules/commerce/order-fulfillment.service';
import { OrdersService } from '../modules/commerce/orders.service';
import { EvaluationEngineService } from '../modules/evaluation/evaluation-engine.service';
import { EvaluationTriggerService } from '../modules/evaluation/evaluation-trigger.service';
import { EvaluationProcessor } from '../modules/evaluation/evaluation.processor';
import { EVALUATION_QUEUE } from '../modules/evaluation/evaluation.constants';
import { CommissionRulesService } from '../modules/finance/commission-rules.service';
import { CommissionService } from '../modules/finance/commission.service';
import { LedgerService } from '../modules/finance/ledger.service';
import { CorporateEmployeesService } from '../modules/corporate/corporate-employees.service';
import { CorporateEntitlementAllocationService } from '../modules/corporate/corporate-entitlement-allocation.service';
import { EmployeeImportProcessor } from '../modules/corporate/employee-import.processor';
import { EMPLOYEE_IMPORT_QUEUE } from '../modules/corporate/employee-import.constants';
import { NotificationEventsService } from '../modules/corporate/notification-events.service';
import { IdentityCoreModule } from '../modules/identity/identity-core.module';
import { BulkImportProcessor } from '../modules/platform-administration/bulk-import.processor';
import { BULK_IMPORT_QUEUE } from '../modules/platform-administration/bulk-import.constants';
import { DuplicateDetectionService } from '../modules/questions/duplicate-detection.service';
import { QuestionBanksService } from '../modules/questions/question-banks.service';
import { QuestionImportProcessor } from '../modules/questions/question-import.processor';
import { QUESTION_IMPORT_QUEUE } from '../modules/questions/question-import.constants';
import { QuestionsService } from '../modules/questions/questions.service';
import { SubscriptionLifecycleProcessor } from '../modules/subscriptions/subscription-lifecycle.processor';
import { SubscriptionLifecycleTriggerService } from '../modules/subscriptions/subscription-lifecycle-trigger.service';
import { SubscriptionsAdminService } from '../modules/subscriptions/subscriptions-admin.service';
import { SUBSCRIPTION_LIFECYCLE_QUEUE } from '../modules/subscriptions/subscription-lifecycle.constants';
import { EntitlementsService } from '../modules/subscriptions/entitlements.service';
import { PrismaModule } from '../prisma/prisma.module';
import { DemoProcessor } from './demo.processor';
import { DEMO_QUEUE } from './queue.constants';

/**
 * Worker-process-only queue module: this is the one place a BullMQ Worker
 * (job consumer) is registered. Imported by worker.ts, never by
 * app.module.ts / main.ts. `PrismaModule`/`AuditModule`/`IdentityCoreModule`
 * are imported here — not needed by the Milestone 02 demo queue, but
 * `BulkImportProcessor` (Milestone 04 §14) needs real database access to
 * create users and assign roles; `worker.ts`'s own bootstrap module has no
 * other route to them (it does not import `AppModule`).
 */
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
          password: config.get<string>('redis.password'),
          maxRetriesPerRequest: null,
        },
      }),
    }),
    BullModule.registerQueue(
      { name: DEMO_QUEUE },
      { name: BULK_IMPORT_QUEUE },
      { name: QUESTION_IMPORT_QUEUE },
      { name: EMPLOYEE_IMPORT_QUEUE },
      { name: EXAMINATION_TIMEOUT_QUEUE },
      {
        name: EVALUATION_QUEUE,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
      {
        name: SUBSCRIPTION_LIFECYCLE_QUEUE,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
      {
        name: COMMERCE_QUEUE,
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
    ),
    PrismaModule,
    AuditModule,
    IdentityCoreModule,
  ],
  providers: [
    DemoProcessor,
    BulkImportProcessor,
    QuestionImportProcessor,
    EmployeeImportProcessor,
    CorporateEmployeesService,
    NotificationEventsService,
    QuestionsService,
    QuestionBanksService,
    DuplicateDetectionService,
    ExaminationTimeoutProcessor,
    EvaluationTriggerService,
    EvaluationEngineService,
    EvaluationProcessor,
    SubscriptionLifecycleProcessor,
    SubscriptionLifecycleTriggerService,
    SubscriptionsAdminService,
    EntitlementsService,
    EligibilityService,
    EntitlementService,
    EnrollmentsService,
    CommissionRulesService,
    CommissionService,
    LedgerService,
    OrderExpirationTriggerService,
    OrdersService,
    OrderFulfillmentService,
    CorporateEntitlementAllocationService,
    CommerceQueueProcessor,
  ],
})
export class QueueWorkerModule {}
