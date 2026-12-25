import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { QuestionsService } from './questions.service';
import type { CreateQuestionDto } from './dto/create-question.dto';
import {
  QUESTION_IMPORT_QUEUE,
  type QuestionImportProcessJobData,
} from './question-import.constants';

/**
 * Milestone 07 §13 steps 12–14, the worker-process-only consumer of
 * `QuestionImportService.confirm`/`retry` (mirrors
 * `BulkImportProcessor`'s exact shape). Only rows still `valid` are
 * picked up, so a retried job never reprocesses an already-imported row —
 * the same idempotency guarantee. Reuses `QuestionsService.create`
 * directly rather than re-deriving the content/options-building logic.
 */
@Processor(QUESTION_IMPORT_QUEUE)
export class QuestionImportProcessor extends WorkerHost {
  private readonly logger = new Logger(QuestionImportProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly questions: QuestionsService,
    private readonly audit: AuditService,
  ) {
    super();
  }

  async process(job: Job<QuestionImportProcessJobData>): Promise<void> {
    const { jobId } = job.data;
    const importJob = await this.admin.questionImportJob.findUnique({ where: { id: jobId } });
    if (!importJob) {
      this.logger.warn(`Question import job ${jobId} no longer exists; skipping.`);
      return;
    }

    const rows = await this.admin.questionImportRow.findMany({ where: { jobId, status: 'valid' } });

    for (const row of rows) {
      try {
        const dto = { ...(row.rawData as unknown as CreateQuestionDto), bankId: importJob.bankId };
        const { question } = await this.questions.create(
          { actorUserId: importJob.createdByUserId, academyId: importJob.academyId },
          dto,
        );
        await this.admin.questionImportRow.update({
          where: { id: row.id },
          data: { status: 'imported', resultQuestionId: question.id, errorMessage: null },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        this.logger.warn(`Question import row ${row.id} (job ${jobId}) failed: ${message}`);
        await this.admin.questionImportRow.update({
          where: { id: row.id },
          data: { status: 'failed', errorMessage: message },
        });
      }
    }

    const importedTotal = await this.admin.questionImportRow.count({
      where: { jobId, status: 'imported' },
    });
    const failedTotal = await this.admin.questionImportRow.count({
      where: { jobId, status: 'failed' },
    });

    await this.admin.questionImportJob.update({
      where: { id: jobId },
      data: {
        importedRows: importedTotal,
        status: failedTotal > 0 ? 'completed_with_errors' : 'completed',
        completedAt: new Date(),
      },
    });

    await this.audit.record({
      actorUserId: importJob.createdByUserId,
      academyId: importJob.academyId,
      action: 'question_import.process',
      targetType: 'question_import_job',
      targetId: jobId,
      metadata: { processedThisRun: rows.length, importedTotal, failedTotal },
    });
  }
}
