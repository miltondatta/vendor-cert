import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditModule } from '../modules/audit/audit.module';
import { IdentityCoreModule } from '../modules/identity/identity-core.module';
import { BulkImportProcessor } from '../modules/platform-administration/bulk-import.processor';
import { BULK_IMPORT_QUEUE } from '../modules/platform-administration/bulk-import.constants';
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
    BullModule.registerQueue({ name: DEMO_QUEUE }, { name: BULK_IMPORT_QUEUE }),
    PrismaModule,
    AuditModule,
    IdentityCoreModule,
  ],
  providers: [DemoProcessor, BulkImportProcessor],
})
export class QueueWorkerModule {}
