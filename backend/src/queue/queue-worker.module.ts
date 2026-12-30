import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditModule } from '../modules/audit/audit.module';
import { AiEvaluationSuggestionsProcessor } from '../modules/ai/ai-evaluation-suggestions.processor';
import { AiQualityReviewProcessor } from '../modules/ai/ai-quality-review.processor';
import { AiUsageService } from '../modules/ai/ai-usage.service';
import {
  AI_EVALUATION_SUGGESTION_QUEUE,
  AI_QUALITY_REVIEW_QUEUE,
  BLUEPRINT_ANALYSIS_QUEUE,
  BLUEPRINT_DISCOVERY_QUEUE,
  QUESTION_GENERATION_QUEUE,
} from '../modules/ai/ai.constants';
import { BlueprintAnalysisProcessor } from '../modules/ai/blueprint-analysis.processor';
import { BlueprintDiscoveryProcessor } from '../modules/ai/blueprint-discovery.processor';
import { CertificationSourcePolicyService } from '../modules/ai/certification-source-policy.service';
import { DocumentExtractionService } from '../modules/ai/document-extraction.service';
import { AiProviderRegistry } from '../modules/ai/provider/ai-provider-registry.service';
import { SimulatedAiProvider } from '../modules/ai/provider/simulated-ai-provider.service';
import { QuestionGenerationProcessor } from '../modules/ai/question-generation.processor';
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
import { IdentitySyncProcessor } from '../modules/identity/identity-sync.processor';
import { IdentityCoreModule } from '../modules/identity/identity-core.module';
import { PlatformGovernanceModule } from '../modules/platform-governance/platform-governance.module';
import { StorageModule } from '../modules/storage/storage.module';
import { BulkImportProcessor } from '../modules/platform-administration/bulk-import.processor';
import { BULK_IMPORT_QUEUE } from '../modules/platform-administration/bulk-import.constants';
import { DuplicateDetectionService } from '../modules/questions/duplicate-detection.service';
import { QuestionBanksService } from '../modules/questions/question-banks.service';
import { QuestionImportProcessor } from '../modules/questions/question-import.processor';
import { QUESTION_IMPORT_QUEUE } from '../modules/questions/question-import.constants';
import { QuestionsService } from '../modules/questions/questions.service';
import { NotificationPreferencesService } from '../modules/notifications/notification-preferences.service';
import { NotificationProviderRegistry } from '../modules/notifications/notification-provider-registry.service';
import { NotificationTemplatesService } from '../modules/notifications/notification-templates.service';
import { NotificationsProcessor } from '../modules/notifications/notifications.processor';
import { NotificationsService } from '../modules/notifications/notifications.service';
import {
  NOTIFICATIONS_QUEUE,
  MAX_NOTIFICATION_ATTEMPTS,
} from '../modules/notifications/notifications.constants';
import { EmailNotificationProvider } from '../modules/notifications/providers/email-notification-provider.service';
import { InAppNotificationProvider } from '../modules/notifications/providers/in-app-notification-provider.service';
import { ApplicationNotifier } from '../modules/organization-applications/application-notifier.service';
import { ApplicationRecords } from '../modules/organization-applications/application-records.service';
import { OrganizationActivationService } from '../modules/organization-applications/organization-activation.service';
import { WebhooksProcessor } from '../modules/integrations/webhooks.processor';
import { WebhooksDispatchService } from '../modules/integrations/webhooks-dispatch.service';
import { MAX_WEBHOOK_ATTEMPTS, WEBHOOKS_QUEUE } from '../modules/integrations/webhooks.constants';
import { SubscriptionLifecycleProcessor } from '../modules/subscriptions/subscription-lifecycle.processor';
import { SubscriptionLifecycleTriggerService } from '../modules/subscriptions/subscription-lifecycle-trigger.service';
import { SubscriptionsAdminService } from '../modules/subscriptions/subscriptions-admin.service';
import { SUBSCRIPTION_LIFECYCLE_QUEUE } from '../modules/subscriptions/subscription-lifecycle.constants';
import { EntitlementsService } from '../modules/subscriptions/entitlements.service';
import { TemplateReviewReminderProcessor } from '../modules/certification-templates/template-review-reminder.processor';
import { TemplateReviewReminderService } from '../modules/certification-templates/template-review-reminder.service';
import { TEMPLATE_REVIEW_REMINDER_QUEUE } from '../modules/certification-templates/template-review-reminder.constants';
import { TemplateSharedQueries } from '../modules/certification-templates/template-shared-queries.service';
import { SourceMonitoringProcessor } from '../modules/certification-templates/source-monitoring.processor';
import { SourceMonitoringService } from '../modules/certification-templates/source-monitoring.service';
import { SOURCE_MONITORING_QUEUE } from '../modules/certification-templates/source-monitoring.constants';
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
        prefix: config.get<string>('redis.queuePrefix'),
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
      {
        name: BLUEPRINT_DISCOVERY_QUEUE,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
      {
        name: BLUEPRINT_ANALYSIS_QUEUE,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
      {
        name: QUESTION_GENERATION_QUEUE,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
      {
        name: AI_QUALITY_REVIEW_QUEUE,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
      {
        name: AI_EVALUATION_SUGGESTION_QUEUE,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
      {
        name: NOTIFICATIONS_QUEUE,
        defaultJobOptions: {
          attempts: MAX_NOTIFICATION_ATTEMPTS,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
      {
        name: WEBHOOKS_QUEUE,
        defaultJobOptions: {
          attempts: MAX_WEBHOOK_ATTEMPTS,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
      { name: TEMPLATE_REVIEW_REMINDER_QUEUE, defaultJobOptions: { attempts: 1 } },
      { name: SOURCE_MONITORING_QUEUE, defaultJobOptions: { attempts: 1 } },
    ),
    PrismaModule,
    AuditModule,
    IdentityCoreModule,
    PlatformGovernanceModule,
    StorageModule,
  ],
  providers: [
    DemoProcessor,
    BulkImportProcessor,
    QuestionImportProcessor,
    EmployeeImportProcessor,
    SimulatedAiProvider,
    AiProviderRegistry,
    CertificationSourcePolicyService,
    DocumentExtractionService,
    AiUsageService,
    BlueprintDiscoveryProcessor,
    BlueprintAnalysisProcessor,
    QuestionGenerationProcessor,
    AiQualityReviewProcessor,
    AiEvaluationSuggestionsProcessor,
    CorporateEmployeesService,
    InAppNotificationProvider,
    EmailNotificationProvider,
    NotificationProviderRegistry,
    NotificationTemplatesService,
    NotificationPreferencesService,
    NotificationsService,
    NotificationsProcessor,
    WebhooksProcessor,
    WebhooksDispatchService,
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
    ApplicationRecords,
    ApplicationNotifier,
    OrganizationActivationService,
    IdentitySyncProcessor,
    TemplateSharedQueries,
    TemplateReviewReminderService,
    TemplateReviewReminderProcessor,
    SourceMonitoringService,
    SourceMonitoringProcessor,
  ],
})
export class QueueWorkerModule {}
