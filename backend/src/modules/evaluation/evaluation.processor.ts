import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { EvaluationEngineService } from './evaluation-engine.service';
import { EVALUATION_QUEUE, type EvaluationJobData } from './evaluation.constants';

/**
 * Milestone 10 §6 — the BullMQ consumer. Mirrors
 * `ExaminationTimeoutProcessor`'s shape exactly: a thin adapter that hands
 * the job straight to the real logic (`EvaluationEngineService`, already
 * idempotent) and lets any thrown error propagate so BullMQ's own retry/
 * backoff (configured where the job is enqueued) takes over — "safe
 * retries," "controlled retry limits," "recovery after worker restart"
 * are therefore properties of the queue configuration plus the engine's
 * idempotency, not of this processor.
 */
@Processor(EVALUATION_QUEUE)
export class EvaluationProcessor extends WorkerHost {
  private readonly logger = new Logger(EvaluationProcessor.name);

  constructor(private readonly engine: EvaluationEngineService) {
    super();
  }

  async process(job: Job<EvaluationJobData>): Promise<void> {
    this.logger.log(`Evaluating attempt via evaluation ${job.data.evaluationId} (job ${job.id})`);
    await this.engine.runEvaluation(job.data);
  }
}
