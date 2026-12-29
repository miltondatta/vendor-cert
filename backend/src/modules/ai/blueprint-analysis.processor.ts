import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { UnrecoverableError, type Job } from 'bullmq';
import { AiJobStatus, AiTaskType, AiUsageStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { isFinalAttempt, ProviderCall } from './ai-job-attempt';
import { AiUsageService } from './ai-usage.service';
import { readBlueprintResult, type BlueprintDomain } from './blueprint-result.contract';
import { CertificationSourcePolicyService } from './certification-source-policy.service';
import { AiProviderRegistry } from './provider/ai-provider-registry.service';
import type { BlueprintDomainOutput } from './provider/ai-provider.interface';
import { BLUEPRINT_ANALYSIS_QUEUE, type BlueprintAnalysisRunJobData } from './ai.constants';

/** Failures are thrown to the queue for its configured retries; see BlueprintDiscoveryProcessor. */
@Processor(BLUEPRINT_ANALYSIS_QUEUE)
export class BlueprintAnalysisProcessor extends WorkerHost {
  private readonly logger = new Logger(BlueprintAnalysisProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly usage: AiUsageService,
    private readonly registry: AiProviderRegistry,
    private readonly audit: AuditService,
    private readonly sourcePolicy: CertificationSourcePolicyService,
  ) {
    super();
  }

  async process(job: Job<BlueprintAnalysisRunJobData>): Promise<void> {
    const { analysisRunId, generationJobId } = job.data;
    const run = await this.admin.blueprintAnalysisRun.findUnique({
      where: { id: analysisRunId },
      include: { certification: { include: { authority: { select: { code: true } } } } },
    });
    if (!run) {
      this.logger.warn(`Blueprint analysis run ${analysisRunId} no longer exists; skipping.`);
      return;
    }
    if (run.status === AiJobStatus.completed) return;
    if (run.status === AiJobStatus.failed) {
      throw new UnrecoverableError(`Blueprint analysis run ${analysisRunId} is over.`);
    }
    const academyId =
      run.certification.ownerType === 'academy' ? run.certification.academyId : null;
    const correlationId = this.usage.newCorrelationId();
    const call = new ProviderCall(correlationId);
    const usage = {
      jobId: generationJobId,
      taskType: AiTaskType.blueprint_analysis,
      requestingUserId: run.requestedByUserId,
      academyId,
      relatedRecordType: 'blueprint_analysis_run',
      relatedRecordId: analysisRunId,
    };

    try {
      const policy = await this.sourcePolicy.policyFor(run.certification.authority?.code);
      if (policy.processing !== 'automated') {
        throw new UnrecoverableError(`Automated processing is not permitted. ${policy.reason}`);
      }
      await this.usage.markRunning(generationJobId);
      const version = run.blueprintVersionId
        ? await this.admin.blueprintDraftVersion.findFirst({
            where: {
              id: run.blueprintVersionId,
              discoveryRequest: { certificationId: run.certificationId, academyId },
            },
            include: { discoveryRequest: { include: { sources: true } } },
          })
        : null;
      if (run.blueprintVersionId && !version) {
        throw new UnrecoverableError(
          'The blueprint version does not belong to this certification and organization.',
        );
      }
      const blueprint = version ? readBlueprintResult(version) : null;
      if (blueprint?.state === 'invalid') {
        throw new UnrecoverableError(
          `The stored blueprint is not valid: ${blueprint.issues.join(' ')}`,
        );
      }
      const sourceTexts = (version?.discoveryRequest.sources ?? [])
        .filter((s) => s.extractedText)
        .map((s) => ({ fileName: s.fileName, text: s.extractedText! }));

      const { output, metadata } = await call.run(
        this.registry.resolve(AiTaskType.blueprint_analysis),
        (provider, model) =>
          provider.analyzeBlueprint(
            { domains: (blueprint?.domains ?? []).map(toProviderDomain), sourceTexts },
            model,
            correlationId,
          ),
      );
      const findingCount = output.findings.length;

      await this.admin.$transaction(async (tx) => {
        // Only one delivery of a job can complete the run.
        const { count } = await tx.blueprintAnalysisRun.updateMany({
          where: { id: analysisRunId, status: { notIn: [AiJobStatus.completed] } },
          data: {
            status: AiJobStatus.completed,
            findings: output.findings as never,
            providerName: metadata.provider,
            modelName: metadata.model,
          },
        });
        if (count === 0) return;
        await this.usage.recordUsage({ ...usage, metadata, status: AiUsageStatus.succeeded }, tx);
        await this.usage.markCompleted(generationJobId, { findingCount }, tx);
        await this.audit.recordIn(tx, {
          actorUserId: run.requestedByUserId,
          academyId: academyId ?? undefined,
          action: 'blueprint_analysis.process',
          targetType: 'blueprint_analysis_run',
          targetId: analysisRunId,
          metadata: { findingCount, provider: metadata.provider },
        });
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Blueprint analysis job ${generationJobId} failed: ${message}`);
      const failure = {
        ...usage,
        metadata: call.failedMetadata(),
        status: AiUsageStatus.failed,
        failureReason: message,
      };
      try {
        if (!isFinalAttempt(job, error)) {
          if (call.happened) await this.usage.recordUsage(failure);
          await this.usage.markRetrying(generationJobId, message);
        } else {
          await this.admin.$transaction(async (tx) => {
            const { count } = await tx.blueprintAnalysisRun.updateMany({
              where: { id: analysisRunId, status: { notIn: [AiJobStatus.completed] } },
              data: { status: AiJobStatus.failed },
            });
            if (count === 0) return;
            await this.usage.markFailed(generationJobId, message, tx);
            await this.usage.recordUsage(failure, tx);
            await this.audit.recordIn(tx, {
              actorUserId: run.requestedByUserId,
              academyId: academyId ?? undefined,
              action: 'blueprint_analysis.fail',
              targetType: 'blueprint_analysis_run',
              targetId: analysisRunId,
              metadata: { generationJobId, reason: message },
            });
          });
        }
      } catch (recordError) {
        this.logger.error(
          `Could not record the failure of job ${generationJobId}`,
          recordError as Error,
        );
      }
      throw error;
    }
  }
}

/** Both stored shapes reach the provider in the one shape it expects. */
function toProviderDomain(domain: BlueprintDomain): BlueprintDomainOutput {
  return {
    code: domain.code,
    name: domain.name,
    description: domain.description.value ?? undefined,
    weightPct: domain.weight.value ?? undefined,
    confidence: domain.confidence,
    inferred: domain.inferred ?? false,
    sourceEvidenceRefs: domain.topicsEvidenceIds,
    objectives: domain.topics.map((topic) => ({
      code: topic.code,
      text: topic.title,
      inferred: topic.inferred ?? false,
      confidence: topic.confidence,
      sourceEvidenceRefs: topic.evidenceIds,
      subObjectives: topic.subTopics.map((sub) => ({
        code: sub.code,
        text: sub.title,
        inferred: sub.inferred ?? false,
      })),
    })),
  };
}
