import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { EvaluationTriggerService } from '../evaluation/evaluation-trigger.service';
import { isLiveAttemptStatus } from './candidate-access';
import {
  EXAMINATION_TIMEOUT_QUEUE,
  type ExaminationTimeoutJobData,
} from './examination-timeout.constants';

/**
 * Brief §14/§21 — the *secondary, eventual* path to the same effect
 * `ExaminationSessionsService.finalizeIfExpired` already enforces inline
 * on every synchronous session operation (brief: "Timer enforcement must
 * not depend solely on a background job"). This exists only to flip a
 * session nobody ever interacts with again — e.g. the candidate simply
 * walks away — to `timed_out` without waiting for some future request.
 * Runs via `AdminPrismaService` (BYPASSRLS), like every other
 * worker-process consumer (`BulkImportProcessor`/`QuestionImportProcessor`):
 * a trusted system component acting on no particular candidate's tenant
 * context, not a convenience bypass of a request-time check. Idempotent —
 * if the session is already terminal (finalized by the time this job
 * fires, or the candidate submitted first), this is a no-op.
 *
 * Milestone 10 §4.1/§6: every path that finalizes an attempt into
 * `timed_out` must enqueue evaluation — this is one of the three (see
 * `ExaminationSessionsService.submit`/`finalizeIfExpired` for the other
 * two), so `EvaluationTriggerService` is injected here too.
 */
@Processor(EXAMINATION_TIMEOUT_QUEUE)
export class ExaminationTimeoutProcessor extends WorkerHost {
  private readonly logger = new Logger(ExaminationTimeoutProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly evaluationTrigger: EvaluationTriggerService,
  ) {
    super();
  }

  async process(job: Job<ExaminationTimeoutJobData>): Promise<void> {
    const { attemptId } = job.data;
    const attempt = await this.admin.examinationAttempt.findUnique({ where: { id: attemptId } });
    if (!attempt) {
      this.logger.warn(`Examination attempt ${attemptId} no longer exists; skipping timeout job.`);
      return;
    }
    if (!isLiveAttemptStatus(attempt.status)) {
      return;
    }
    if (attempt.deadlineAt && attempt.deadlineAt.getTime() > Date.now()) {
      // Defensive only — the job's own delay is computed from the same
      // deadline, so this should not happen outside clock skew.
      return;
    }

    await this.admin.examinationAttempt.update({
      where: { id: attemptId },
      data: { status: 'timed_out', submittedAt: attempt.deadlineAt ?? new Date() },
    });

    await this.audit.record({
      actorUserId: attempt.candidateId,
      action: 'session.timeout',
      targetType: 'examination_attempt',
      targetId: attemptId,
      academyId: attempt.academyId,
      metadata: { source: 'background_job' },
    });

    await this.evaluationTrigger.enqueueAutoEvaluation(attemptId);
  }
}
