import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { UnrecoverableError, type Job } from 'bullmq';
import { AiJobStatus, AiTaskType, AiUsageStatus, BlueprintStatus, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { isFinalAttempt, ProviderCall } from './ai-job-attempt';
import { AiUsageService } from './ai-usage.service';
import { lockDiscoveryRequest } from './blueprint-request-lock';
import { readBlueprintResult } from './blueprint-result.contract';
import { CertificationSourcePolicyService } from './certification-source-policy.service';
import type { AiCallResult, BlueprintDiscoveryOutput } from './provider/ai-provider.interface';
import { AiProviderRegistry } from './provider/ai-provider-registry.service';
import { DocumentExtractionService } from './document-extraction.service';
import { ObjectStorageService } from '../storage/object-storage.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import { BLUEPRINT_DISCOVERY_QUEUE, type BlueprintDiscoveryRunJobData } from './ai.constants';

type LoadedRequest = Prisma.BlueprintDiscoveryRequestGetPayload<{
  include: {
    sources: true;
    certification: { include: { authority: { select: { code: true; name: true } } } };
  };
}>;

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
 *
 * A failure is thrown to the queue, which retries as its configuration says.
 * A retry cannot add a second version: the version, the request's status, the
 * usage record and the job's completion commit together, and a job that is
 * already completed is not run again.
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
    private readonly sourcePolicy: CertificationSourcePolicyService,
  ) {
    super();
  }

  async process(job: Job<BlueprintDiscoveryRunJobData>): Promise<void> {
    const { discoveryRequestId, generationJobId } = job.data;
    const request = await this.admin.blueprintDiscoveryRequest.findUnique({
      where: { id: discoveryRequestId },
      include: {
        sources: true,
        certification: { include: { authority: { select: { code: true, name: true } } } },
      },
    });
    if (!request) {
      this.logger.warn(
        `Blueprint discovery request ${discoveryRequestId} no longer exists; skipping.`,
      );
      return;
    }
    const generationJob = await this.admin.aiGenerationJob.findUniqueOrThrow({
      where: { id: generationJobId },
    });
    if (generationJob.status === AiJobStatus.completed) return;
    if (
      generationJob.status === AiJobStatus.failed ||
      request.status !== BlueprintStatus.processing
    ) {
      throw new UnrecoverableError(
        `Blueprint discovery job ${generationJobId} is over; the request must be started again.`,
      );
    }

    const correlationId = this.usage.newCorrelationId();
    const call = new ProviderCall(correlationId);
    try {
      const policy = await this.sourcePolicy.policyFor(request.certification.authority?.code);
      if (policy.processing !== 'automated') {
        throw new UnrecoverableError(`Automated processing is not permitted. ${policy.reason}`);
      }
      await this.usage.markRunning(generationJobId);
      const sourceTexts = await this.extractSources(request);
      const result = await call.run(
        this.registry.resolve(AiTaskType.blueprint_discovery),
        (provider, model) =>
          provider.discoverBlueprint(
            {
              certificationName: request.certification.name,
              certificationCode: request.certification.code,
              authorityName: request.certification.authority?.name,
              sourceTexts,
            },
            model,
            correlationId,
          ),
      );
      await this.saveVersion(request, generationJobId, result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Blueprint discovery job ${generationJobId} failed: ${message}`);
      try {
        await this.recordFailure(
          request,
          generationJobId,
          call,
          message,
          isFinalAttempt(job, error),
        );
      } catch (recordError) {
        this.logger.error(
          `Could not record the failure of job ${generationJobId}`,
          recordError as Error,
        );
      }
      throw error;
    }
  }

  /** A document that cannot be read is marked and left out; storage that cannot be reached fails the attempt. */
  private async extractSources(
    request: LoadedRequest,
  ): Promise<{ fileName: string; text: string }[]> {
    const sourceTexts: { fileName: string; text: string }[] = [];
    for (const source of request.sources) {
      const buffer = await this.storage.get(source.storageKey);
      let text: string;
      try {
        text = await this.extraction.extractText(source.fileName, buffer);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown extraction error';
        await this.admin.blueprintSourceDocument.update({
          where: { id: source.id },
          data: { extractionStatus: 'failed', extractionError: message },
        });
        this.logger.warn(`Extraction failed for source ${source.id}: ${message}`);
        continue;
      }
      await this.admin.blueprintSourceDocument.update({
        where: { id: source.id },
        data: { extractionStatus: 'processed', extractedText: text, extractionError: null },
      });
      sourceTexts.push({ fileName: source.fileName, text });
    }
    if (sourceTexts.length === 0) {
      throw new Error('None of the source documents could be read.');
    }
    return sourceTexts;
  }

  private async saveVersion(
    request: LoadedRequest,
    generationJobId: string,
    { output, metadata }: AiCallResult<BlueprintDiscoveryOutput>,
  ): Promise<void> {
    const result = readBlueprintResult(output);
    if (result.state === 'invalid') {
      throw new Error(`The provider returned an unusable result: ${result.issues.join(' ')}`);
    }

    await this.admin.$transaction(async (tx) => {
      const current = await lockDiscoveryRequest(tx, {
        id: request.id,
        academyId: request.academyId,
      });
      // The same job delivered twice: the other delivery has already finished it.
      if (current?.versions.some((v) => v.generationJobId === generationJobId)) return;
      if (current?.status !== BlueprintStatus.processing) {
        throw new UnrecoverableError('The request is no longer waiting for this result.');
      }

      const versionNumber = (current.versions[0]?.versionNumber ?? 0) + 1;
      const version = await tx.blueprintDraftVersion.create({
        data: {
          discoveryRequestId: request.id,
          versionNumber,
          status: BlueprintStatus.generated,
          domains: result.domains as unknown as Prisma.InputJsonValue,
          flags: result.flags as unknown as Prisma.InputJsonValue,
          weightingComplete: result.weightingComplete,
          weightingTotal: result.weightingTotal,
          providerName: metadata.provider,
          modelName: metadata.model,
          generationJobId,
        },
      });
      await tx.blueprintDiscoveryRequest.update({
        where: { id: request.id },
        data: { status: BlueprintStatus.generated },
      });
      await this.usage.recordUsage(
        {
          jobId: generationJobId,
          taskType: AiTaskType.blueprint_discovery,
          requestingUserId: request.requestedByUserId,
          academyId: request.academyId,
          metadata,
          status: AiUsageStatus.succeeded,
          relatedRecordType: 'blueprint_draft_version',
          relatedRecordId: version.id,
        },
        tx,
      );
      await this.usage.markCompleted(generationJobId, { versionId: version.id, versionNumber }, tx);
      await this.audit.recordIn(tx, {
        actorUserId: request.requestedByUserId,
        academyId: request.academyId ?? undefined,
        action: 'blueprint_discovery.process',
        targetType: 'blueprint_draft_version',
        targetId: version.id,
        metadata: { discoveryRequestId: request.id, versionNumber, provider: metadata.provider },
      });
    });
  }

  private async recordFailure(
    request: LoadedRequest,
    generationJobId: string,
    call: ProviderCall,
    message: string,
    final: boolean,
  ): Promise<void> {
    const usage = {
      jobId: generationJobId,
      taskType: AiTaskType.blueprint_discovery,
      requestingUserId: request.requestedByUserId,
      academyId: request.academyId,
      metadata: call.failedMetadata(),
      status: AiUsageStatus.failed,
      failureReason: message,
    };
    if (!final) {
      if (call.happened) await this.usage.recordUsage(usage);
      await this.usage.markRetrying(generationJobId, message);
      return;
    }

    const ended = await this.admin.$transaction(async (tx) => {
      const current = await lockDiscoveryRequest(tx, {
        id: request.id,
        academyId: request.academyId,
      });
      if (
        current?.status !== BlueprintStatus.processing ||
        current.versions.some((v) => v.generationJobId === generationJobId)
      ) {
        return false;
      }
      await tx.blueprintDiscoveryRequest.update({
        where: { id: request.id },
        data: { status: BlueprintStatus.failed },
      });
      await this.usage.recordUsage(usage, tx);
      await this.usage.markFailed(generationJobId, message, tx);
      await this.audit.recordIn(tx, {
        actorUserId: request.requestedByUserId,
        academyId: request.academyId ?? undefined,
        action: 'blueprint_discovery.fail',
        targetType: 'blueprint_discovery_request',
        targetId: request.id,
        metadata: { generationJobId, reason: message },
      });
      return true;
    });
    if (ended && request.academyId) {
      await this.usage.releaseAcademyFeature(
        request.academyId,
        FEATURE_KEYS.AI_BLUEPRINT_DISCOVERY,
      );
    }
  }
}
