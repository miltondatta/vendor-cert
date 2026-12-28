import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { LoggerModule } from 'nestjs-pino';
import { describe, expect, it } from 'vitest';
import configuration from '../../src/common/config/configuration';
import { IdentitySyncProcessor } from '../../src/modules/identity/identity-sync.processor';
import { QueueWorkerModule } from '../../src/queue/queue-worker.module';

/** The worker is a separate process with its own module graph, which no other suite builds. */
describe.skipIf(!process.env.REDIS_HOST)('Worker module', () => {
  it('resolves every dependency, including the identity retry job', async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [configuration] }),
        LoggerModule.forRoot(),
        QueueWorkerModule,
      ],
    }).compile(); // not init(): no job is consumed here
    expect(module.get(IdentitySyncProcessor, { strict: false })).toBeDefined();
    await module.close();
  });
});
