import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DemoProcessor } from './demo.processor';
import { DEMO_QUEUE } from './queue.constants';

/**
 * Worker-process-only queue module: this is the one place a BullMQ Worker
 * (job consumer) is registered. Imported by worker.ts, never by
 * app.module.ts / main.ts.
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
    BullModule.registerQueue({ name: DEMO_QUEUE }),
  ],
  providers: [DemoProcessor],
})
export class QueueWorkerModule {}
