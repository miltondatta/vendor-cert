import 'reflect-metadata';
import { IDENTITY_SYNC_QUEUE } from './modules/identity/identity-sync.constants';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import configuration from './common/config/configuration';
import { validateEnvironment } from './common/config/env.validation';
import { LoggerModule } from './common/logger/logger.module';
import {
  AI_EVALUATION_SUGGESTION_QUEUE,
  AI_QUALITY_REVIEW_QUEUE,
  BLUEPRINT_ANALYSIS_QUEUE,
  BLUEPRINT_DISCOVERY_QUEUE,
  QUESTION_GENERATION_QUEUE,
} from './modules/ai/ai.constants';
import { EXAMINATION_TIMEOUT_QUEUE } from './modules/candidates/examination-timeout.constants';
import { COMMERCE_QUEUE } from './modules/commerce/commerce-queue.constants';
import { EMPLOYEE_IMPORT_QUEUE } from './modules/corporate/employee-import.constants';
import { EVALUATION_QUEUE } from './modules/evaluation/evaluation.constants';
import { NOTIFICATIONS_QUEUE } from './modules/notifications/notifications.constants';
import { WEBHOOKS_QUEUE } from './modules/integrations/webhooks.constants';
import { BULK_IMPORT_QUEUE } from './modules/platform-administration/bulk-import.constants';
import { QUESTION_IMPORT_QUEUE } from './modules/questions/question-import.constants';
import { SUBSCRIPTION_LIFECYCLE_QUEUE } from './modules/subscriptions/subscription-lifecycle.constants';
import { TEMPLATE_REVIEW_REMINDER_QUEUE } from './modules/certification-templates/template-review-reminder.constants';
import { SOURCE_MONITORING_QUEUE } from './modules/certification-templates/source-monitoring.constants';
import { QueueWorkerModule } from './queue/queue-worker.module';
import { DEMO_QUEUE } from './queue/queue.constants';

/**
 * Separate worker-process entrypoint (BACKEND_ARCHITECTURE.md §12): same
 * codebase as the API, different bootstrap, so BullMQ job processing never
 * shares a process with HTTP request handling. Deployed as its own
 * container (see backend/Dockerfile, target "worker").
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateEnvironment,
      envFilePath: ['.env', '../.env'],
    }),
    LoggerModule,
    QueueWorkerModule,
  ],
})
class WorkerModule {}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  const logger = app.get(Logger);
  app.useLogger(logger);

  app.enableShutdownHooks();

  const queues = [
    DEMO_QUEUE,
    BULK_IMPORT_QUEUE,
    QUESTION_IMPORT_QUEUE,
    EMPLOYEE_IMPORT_QUEUE,
    EXAMINATION_TIMEOUT_QUEUE,
    EVALUATION_QUEUE,
    SUBSCRIPTION_LIFECYCLE_QUEUE,
    COMMERCE_QUEUE,
    BLUEPRINT_DISCOVERY_QUEUE,
    BLUEPRINT_ANALYSIS_QUEUE,
    QUESTION_GENERATION_QUEUE,
    AI_QUALITY_REVIEW_QUEUE,
    AI_EVALUATION_SUGGESTION_QUEUE,
    NOTIFICATIONS_QUEUE,
    WEBHOOKS_QUEUE,
    IDENTITY_SYNC_QUEUE,
    TEMPLATE_REVIEW_REMINDER_QUEUE,
    SOURCE_MONITORING_QUEUE,
  ];
  logger.log(
    `Worker process started — listening on queues: ${queues.join(', ')}`,
    'WorkerBootstrap',
  );
}

bootstrap().catch((error) => {
  console.error('Fatal error during worker bootstrap', error);
  process.exit(1);
});
