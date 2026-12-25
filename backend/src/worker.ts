import 'reflect-metadata';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import configuration from './common/config/configuration';
import { validateEnvironment } from './common/config/env.validation';
import { LoggerModule } from './common/logger/logger.module';
import { QueueWorkerModule } from './queue/queue-worker.module';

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

  logger.log(
    'Worker process started — listening on queues: demo, bulk-user-import',
    'WorkerBootstrap',
  );
}

bootstrap().catch((error) => {
  console.error('Fatal error during worker bootstrap', error);
  process.exit(1);
});
