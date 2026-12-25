import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { AiJobStatus, AiTaskType, AiUsageStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiUsageService } from './ai-usage.service';
import { AiProviderRegistry } from './provider/ai-provider-registry.service';
import { AI_QUALITY_REVIEW_QUEUE, type AiQualityReviewRunJobData } from './ai.constants';

@Processor(AI_QUALITY_REVIEW_QUEUE)
export class AiQualityReviewProcessor extends WorkerHost {
  private readonly logger = new Logger(AiQualityReviewProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly usage: AiUsageService,
    private readonly registry: AiProviderRegistry,
    private readonly audit: AuditService,
  ) {
    super();
  }

  async process(job: Job<AiQualityReviewRunJobData>): Promise<void> {
    const { reviewId, generationJobId } = job.data;
    const review = await this.admin.aiQualityReview.findUnique({ where: { id: reviewId } });
    if (!review) {
      this.logger.warn(`Quality review ${reviewId} no longer exists; skipping.`);
      return;
    }

    await this.usage.markRunning(generationJobId);
    const correlationId = this.usage.newCorrelationId();

    try {
      const version = await this.admin.questionVersion.findUnique({
        where: { id: review.questionVersionId },
      });
      const options = await this.admin.questionOption.findMany({
        where: { questionVersionId: review.questionVersionId },
      });
      const content = (version?.content ?? {}) as { text?: string; scenarioContent?: string };
      const questionText = content.text ?? content.scenarioContent ?? '';

      const { provider, model } = this.registry.resolve(AiTaskType.quality_review);
      const result = await provider.reviewQuality(
        {
          questionText,
          options: options.map((o) => ({ label: o.label, isCorrect: o.isCorrect })),
          explanation: version?.explanation,
          difficulty: version?.difficulty,
          marks: version?.marks ? Number(version.marks) : null,
        },
        model,
        correlationId,
      );

      await this.admin.aiQualityReview.update({
        where: { id: reviewId },
        data: {
          status: AiJobStatus.completed,
          findings: result.output.findings as never,
          providerName: result.metadata.provider,
          modelName: result.metadata.model,
        },
      });

      await this.usage.recordUsage({
        jobId: generationJobId,
        taskType: AiTaskType.quality_review,
        requestingUserId: review.requestedByUserId,
        metadata: result.metadata,
        status: AiUsageStatus.succeeded,
        relatedRecordType: 'ai_quality_review',
        relatedRecordId: reviewId,
      });
      await this.usage.markCompleted(generationJobId, {
        findingCount: result.output.findings.length,
      });

      await this.audit.record({
        actorUserId: review.requestedByUserId,
        action: 'ai_quality_review.process',
        targetType: 'ai_quality_review',
        targetId: reviewId,
        metadata: { findingCount: result.output.findings.length },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Quality review job ${generationJobId} failed: ${message}`);
      await this.admin.aiQualityReview.update({
        where: { id: reviewId },
        data: { status: AiJobStatus.failed },
      });
      await this.usage.markFailed(generationJobId, message);
      await this.usage.recordUsage({
        jobId: generationJobId,
        taskType: AiTaskType.quality_review,
        requestingUserId: review.requestedByUserId,
        metadata: {
          provider: 'simulated',
          model: 'simulated-v1',
          tokensPrompt: null,
          tokensCompletion: null,
          durationMs: 0,
          correlationId,
        },
        status: AiUsageStatus.failed,
        failureReason: message,
      });
    }
  }
}
