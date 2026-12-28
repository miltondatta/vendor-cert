import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { IDENTITY_SYNC_QUEUE, type IdentitySyncJobData } from './identity-sync.constants';
import { IdentitySyncService } from './identity-sync.service';

/** Worker process only. Retries what IdentitySyncService could not finish; a throw schedules the next attempt. */
@Processor(IDENTITY_SYNC_QUEUE)
export class IdentitySyncProcessor extends WorkerHost {
  constructor(private readonly sync: IdentitySyncService) {
    super();
  }

  async process(job: Job<IdentitySyncJobData>): Promise<void> {
    await this.sync.run(job.data);
  }
}
