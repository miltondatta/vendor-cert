import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { DEMO_QUEUE, DemoJobName } from './queue.constants';

export interface DemoPingJobData {
  message: string;
  queuedAt: string;
}

export interface DemoPingJobResult {
  echoedMessage: string;
  processedAt: string;
}

/**
 * Demonstration-only processor: proves the worker process can pick up and
 * complete a job end-to-end. No business-processing job exists yet —
 * real job handlers (discovery jobs, payouts, notification fan-out, ...)
 * land in their owning domain milestones.
 */
@Processor(DEMO_QUEUE)
export class DemoProcessor extends WorkerHost {
  private readonly logger = new Logger(DemoProcessor.name);

  async process(
    job: Job<DemoPingJobData, DemoPingJobResult, DemoJobName>,
  ): Promise<DemoPingJobResult> {
    this.logger.log(`Processing job ${job.id} (${job.name}): ${JSON.stringify(job.data)}`);

    return {
      echoedMessage: job.data.message,
      processedAt: new Date().toISOString(),
    };
  }
}
