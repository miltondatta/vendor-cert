import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { AiJobStatus, AiTaskType, AiUsageStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiUsageService } from './ai-usage.service';
import { AiProviderRegistry } from './provider/ai-provider-registry.service';
import type { BlueprintDomainOutput } from './provider/ai-provider.interface';
import { BLUEPRINT_ANALYSIS_QUEUE, type BlueprintAnalysisRunJobData } from './ai.constants';

@Processor(BLUEPRINT_ANALYSIS_QUEUE)
export class BlueprintAnalysisProcessor extends WorkerHost {
  private readonly logger = new Logger(BlueprintAnalysisProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly usage: AiUsageService,
    private readonly registry: AiProviderRegistry,
    private readonly audit: AuditService,
  ) {
    super();
  }

  async process(job: Job<BlueprintAnalysisRunJobData>): Promise<void> {
    const { analysisRunId, generationJobId } = job.data;
    const run = await this.admin.blueprintAnalysisRun.findUnique({
      where: { id: analysisRunId },
      include: { certification: true },
    });
    if (!run) {
      this.logger.warn(`Blueprint analysis run ${analysisRunId} no longer exists; skipping.`);
      return;
    }
    const academyId =
      run.certification.ownerType === 'academy' ? run.certification.academyId : null;

    await this.usage.markRunning(generationJobId);
    const correlationId = this.usage.newCorrelationId();

    try {
      const version = run.blueprintVersionId
        ? await this.admin.blueprintDraftVersion.findUnique({
            where: { id: run.blueprintVersionId },
            include: { discoveryRequest: { include: { sources: true } } },
          })
        : null;
      const domains = (version?.domains as unknown as BlueprintDomainOutput[]) ?? [];
      const sourceTexts = (version?.discoveryRequest.sources ?? [])
        .filter((s) => s.extractedText)
        .map((s) => ({ fileName: s.fileName, text: s.extractedText! }));

      const { provider, model } = this.registry.resolve(AiTaskType.blueprint_analysis);
      const result = await provider.analyzeBlueprint(
        { domains, sourceTexts },
        model,
        correlationId,
      );

      await this.admin.blueprintAnalysisRun.update({
        where: { id: analysisRunId },
        data: {
          status: AiJobStatus.completed,
          findings: result.output.findings as never,
          providerName: result.metadata.provider,
          modelName: result.metadata.model,
        },
      });

      await this.usage.recordUsage({
        jobId: generationJobId,
        taskType: AiTaskType.blueprint_analysis,
        requestingUserId: run.requestedByUserId,
        academyId,
        metadata: result.metadata,
        status: AiUsageStatus.succeeded,
        relatedRecordType: 'blueprint_analysis_run',
        relatedRecordId: analysisRunId,
      });
      await this.usage.markCompleted(generationJobId, {
        findingCount: result.output.findings.length,
      });

      await this.audit.record({
        actorUserId: run.requestedByUserId,
        action: 'blueprint_analysis.process',
        targetType: 'blueprint_analysis_run',
        targetId: analysisRunId,
        metadata: { findingCount: result.output.findings.length },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Blueprint analysis job ${generationJobId} failed: ${message}`);
      await this.admin.blueprintAnalysisRun.update({
        where: { id: analysisRunId },
        data: { status: AiJobStatus.failed },
      });
      await this.usage.markFailed(generationJobId, message);
      await this.usage.recordUsage({
        jobId: generationJobId,
        taskType: AiTaskType.blueprint_analysis,
        requestingUserId: run.requestedByUserId,
        academyId,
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
