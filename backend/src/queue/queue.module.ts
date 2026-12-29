import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AI_EVALUATION_SUGGESTION_QUEUE,
  AI_QUALITY_REVIEW_QUEUE,
  BLUEPRINT_ANALYSIS_QUEUE,
  BLUEPRINT_DISCOVERY_QUEUE,
  QUESTION_GENERATION_QUEUE,
} from '../modules/ai/ai.constants';
import { EXAMINATION_TIMEOUT_QUEUE } from '../modules/candidates/examination-timeout.constants';
import { COMMERCE_QUEUE } from '../modules/commerce/commerce-queue.constants';
import { EVALUATION_QUEUE } from '../modules/evaluation/evaluation.constants';
import { EMPLOYEE_IMPORT_QUEUE } from '../modules/corporate/employee-import.constants';
import {
  MAX_NOTIFICATION_ATTEMPTS,
  NOTIFICATIONS_QUEUE,
} from '../modules/notifications/notifications.constants';
import { MAX_WEBHOOK_ATTEMPTS, WEBHOOKS_QUEUE } from '../modules/integrations/webhooks.constants';
import { BULK_IMPORT_QUEUE } from '../modules/platform-administration/bulk-import.constants';
import { QUESTION_IMPORT_QUEUE } from '../modules/questions/question-import.constants';
import { SUBSCRIPTION_LIFECYCLE_QUEUE } from '../modules/subscriptions/subscription-lifecycle.constants';
import { QueueHealthService } from './queue-health.service';
import { QueueController } from './queue.controller';
import { DEMO_QUEUE } from './queue.constants';

/**
 * BullMQ/Redis background-processing foundation for the API process:
 * registers the shared Redis connection and the demonstration queue so the
 * API can enqueue jobs and report queue health. Job *consumption* happens
 * only in the separate worker process (see QueueWorkerModule / worker.ts) —
 * the API process must never also run a Worker loop, or a traffic spike in
 * job processing would starve request handling (BACKEND_ARCHITECTURE.md §12).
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
    ),
  ],
  controllers: [QueueController],
  providers: [QueueHealthService],
  exports: [BullModule, QueueHealthService],
})
export class QueueModule {}
