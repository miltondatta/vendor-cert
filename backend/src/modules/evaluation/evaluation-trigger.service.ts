import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Queue } from 'bullmq';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { EVALUATION_QUEUE, type EvaluationJobData } from './evaluation.constants';

/**
 * Milestone 10 §4.1/§6 — the producer half, used by three call sites that
 * each independently transition an attempt into a terminal evaluable
 * state (`ExaminationSessionsService.submit`/`finalizeIfExpired`,
 * `ExaminationTimeoutProcessor`): creates the `Evaluation` row via
 * `AdminPrismaService` (the `evaluations` table grants INSERT to
 * `app_admin` only — see the migration — because evaluation processing is
 * a trusted system action, never a candidate- or staff-initiated write),
 * then enqueues the job with `jobId: evaluation.id` for BullMQ-level
 * dedup on top of it. If the partial unique index
 * (`evaluations_one_active_per_attempt`) rejects the insert because a run
 * is already active for this attempt, that is treated as success, not an
 * error — exactly the "duplicate-job protection" brief §6 asks for.
 */
@Injectable()
export class EvaluationTriggerService {
  private readonly logger = new Logger(EvaluationTriggerService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    @InjectQueue(EVALUATION_QUEUE) private readonly queue: Queue<EvaluationJobData>,
  ) {}

  async enqueueAutoEvaluation(attemptId: string): Promise<void> {
    let evaluationId: string;
    try {
      const evaluation = await this.admin.evaluation.create({
        data: { attemptId, status: 'pending', trigger: 'auto' },
      });
      evaluationId = evaluation.id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        this.logger.log(
          `Evaluation already active for attempt ${attemptId}; not enqueuing a second one.`,
        );
        return;
      }
      throw err;
    }
    await this.queue.add('evaluate', { evaluationId }, { jobId: evaluationId });
  }

  async enqueueReEvaluation(attemptId: string, reEvaluationRequestId: string): Promise<void> {
    const evaluation = await this.admin.evaluation.create({
      data: { attemptId, status: 'pending', trigger: 're_evaluation' },
    });
    await this.queue.add(
      'evaluate',
      { evaluationId: evaluation.id, reEvaluationRequestId },
      { jobId: evaluation.id },
    );
  }
}
