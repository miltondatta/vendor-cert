import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { AiTaskType, AiUsageStatus, BlueprintStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiUsageService } from './ai-usage.service';
import { AiProviderRegistry } from './provider/ai-provider-registry.service';
import { DocumentExtractionService } from './document-extraction.service';
import { ObjectStorageService } from './object-storage.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import { BLUEPRINT_DISCOVERY_QUEUE, type BlueprintDiscoveryRunJobData } from './ai.constants';

/**
 * Milestone 14 §5.2 steps 5–11 — the worker-process-only consumer that
 * actually runs discovery: extract each source's text, call the resolved
 * `AiProvider`, validate the structured output, persist a new
 * `BlueprintDraftVersion` (status `generated` — a human must still submit
 * it for review and approve it; no code path here can reach `approved`).
 * Writes via `AdminPrismaService` only — matching `QuestionImportProcessor`
 * (the worker has no inbound HTTP request to derive a tenant context
 * from); the request's own `academyId` is read from the row itself and
 * carried through to every record this job writes, so RLS still protects
 * reads of the result.
 */
@Processor(BLUEPRINT_DISCOVERY_QUEUE)
export class BlueprintDiscoveryProcessor extends WorkerHost {
  private readonly logger = new Logger(BlueprintDiscoveryProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly usage: AiUsageService,
    private readonly registry: AiProviderRegistry,
    private readonly extraction: DocumentExtractionService,
    private readonly storage: ObjectStorageService,
    private readonly audit: AuditService,
  ) {
    super();
  }

  async process(job: Job<BlueprintDiscoveryRunJobData>): Promise<void> {
    const { discoveryRequestId, generationJobId } = job.data;
    const request = await this.admin.blueprintDiscoveryRequest.findUnique({
      where: { id: discoveryRequestId },
      include: { sources: true, certification: true },
    });
    if (!request) {
      this.logger.warn(
        `Blueprint discovery request ${discoveryRequestId} no longer exists; skipping.`,
      );
      return;
    }

    await this.usage.markRunning(generationJobId);
    const correlationId = this.usage.newCorrelationId();

    try {
      const sourceTexts: { fileName: string; text: string }[] = [];
      for (const source of request.sources) {
        try {
          const buffer = await this.storage.get(source.storageKey);
          const text = await this.extraction.extractText(source.fileName, buffer);
          await this.admin.blueprintSourceDocument.update({
            where: { id: source.id },
            data: { extractionStatus: 'processed', extractedText: text },
          });
          sourceTexts.push({ fileName: source.fileName, text });
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown extraction error';
          await this.admin.blueprintSourceDocument.update({
            where: { id: source.id },
            data: { extractionStatus: 'failed', extractionError: message },
          });
          this.logger.warn(`Extraction failed for source ${source.id}: ${message}`);
        }
      }

      const { provider, model } = this.registry.resolve(AiTaskType.blueprint_discovery);
      const result = await provider.discoverBlueprint(
        {
          certificationName: request.certification.name,
          certificationCode: request.certification.code,
          sourceTexts,
        },
        model,
        correlationId,
      );

      const lastVersion = await this.admin.blueprintDraftVersion.findFirst({
        where: { discoveryRequestId },
        orderBy: { versionNumber: 'desc' },
      });
      const versionNumber = (lastVersion?.versionNumber ?? 0) + 1;

      const version = await this.admin.blueprintDraftVersion.create({
        data: {
          discoveryRequestId,
          versionNumber,
          status: BlueprintStatus.generated,
          domains: result.output.domains as never,
          flags: result.output.flags as never,
          weightingComplete: result.output.weightingComplete,
          weightingTotal: result.output.weightingTotal,
          providerName: result.metadata.provider,
          modelName: result.metadata.model,
          generationJobId,
        },
      });

      await this.admin.blueprintDiscoveryRequest.update({
        where: { id: discoveryRequestId },
        data: { status: BlueprintStatus.generated },
      });

      await this.usage.recordUsage({
        jobId: generationJobId,
        taskType: AiTaskType.blueprint_discovery,
        requestingUserId: request.requestedByUserId,
        academyId: request.academyId,
        metadata: result.metadata,
        status: AiUsageStatus.succeeded,
        relatedRecordType: 'blueprint_draft_version',
        relatedRecordId: version.id,
      });
      await this.usage.markCompleted(generationJobId, { versionId: version.id, versionNumber });

      await this.audit.record({
        actorUserId: request.requestedByUserId,
        academyId: request.academyId ?? undefined,
        action: 'blueprint_discovery.process',
        targetType: 'blueprint_draft_version',
        targetId: version.id,
        metadata: { discoveryRequestId, versionNumber },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Blueprint discovery job ${generationJobId} failed: ${message}`);
      await this.admin.blueprintDiscoveryRequest.update({
        where: { id: discoveryRequestId },
        data: { status: BlueprintStatus.failed },
      });
      await this.usage.markFailed(generationJobId, message);
      await this.usage.recordUsage({
        jobId: generationJobId,
        taskType: AiTaskType.blueprint_discovery,
        requestingUserId: request.requestedByUserId,
        academyId: request.academyId,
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
      if (request.academyId) {
        await this.usage.releaseAcademyFeature(
          request.academyId,
          FEATURE_KEYS.AI_BLUEPRINT_DISCOVERY,
        );
      }
    }
  }
}
