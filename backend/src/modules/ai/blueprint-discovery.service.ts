import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { AiTaskType, BlueprintStatus, Prisma } from '@prisma/client';
import { assertIndependentReviewer } from '../../common/security/separation-of-duties';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { type AuditEntry, AuditService } from '../audit/audit.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import type { AiActorContext } from './ai-actor-context';
import { AiUsageService } from './ai-usage.service';
import {
  BLUEPRINT_DISCOVERY_QUEUE,
  BLUEPRINT_SOURCE_ACCEPTED_EXTENSIONS,
  BLUEPRINT_SOURCE_MAX_FILE_BYTES,
  BlueprintDiscoveryJobName,
  type BlueprintDiscoveryRunJobData,
} from './ai.constants';
import { lockDiscoveryRequest, type LockedDiscoveryRequest } from './blueprint-request-lock';
import { readBlueprintResult } from './blueprint-result.contract';
import { CertificationSourcePolicyService } from './certification-source-policy.service';
import type {
  ArchiveBlueprintVersionDto,
  BlueprintReviewDecisionDto,
  UploadBlueprintSourceDto,
} from './dto/blueprint-discovery.dto';
import { ObjectStorageService } from '../storage/object-storage.service';

type Db = Prisma.TransactionClient | AdminPrismaService;
type Version = LockedDiscoveryRequest['versions'][number];

const { draft, processing, generated, under_review, approved, rejected, failed, archived } =
  BlueprintStatus;

const STARTABLE: BlueprintStatus[] = [draft, failed, rejected];
const REGENERATABLE: BlueprintStatus[] = [generated, rejected, failed];
const ACCEPTS_SOURCES: BlueprintStatus[] = [draft, generated, rejected, failed];

/**
 * Milestone 14 §5 — Blueprint Discovery. Reads use the same `run()`
 * academy-or-platform branching `QuestionsService` uses: an academy-owned
 * certification's discovery request is read through `TenantContextService`
 * (real RLS); a platform-owned certification's goes through
 * `AdminPrismaService` (brief: platform-level discovery uses the existing
 * controlled admin access pattern).
 *
 * A change first reads the request that way, which is what proves the caller
 * may reach it, and then runs in one admin transaction (`change`) that locks
 * the request, checks its state again and writes the change together with its
 * audit entry — `app_user` cannot insert audit rows.
 */
@Injectable()
export class BlueprintDiscoveryService {
  private readonly logger = new Logger(BlueprintDiscoveryService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly usage: AiUsageService,
    private readonly storage: ObjectStorageService,
    @InjectQueue(BLUEPRINT_DISCOVERY_QUEUE)
    private readonly queue: Queue<BlueprintDiscoveryRunJobData>,
    private readonly sourcePolicy: CertificationSourcePolicyService,
  ) {}

  private async run<T>(ctx: AiActorContext, fn: (tx: Db) => Promise<T>): Promise<T> {
    if (ctx.academyId) {
      return this.tenantContext.withTenantContext(
        { userId: ctx.actorUserId, academyId: ctx.academyId },
        fn,
      );
    }
    return this.admin.$transaction(fn);
  }

  async create(ctx: AiActorContext, certificationId: string) {
    const entry = this.entry(ctx, 'create', 'blueprint_discovery_request', undefined, {
      certificationId,
    });
    return this.audit.recordingRefusal(entry, async () => {
      const certification = await this.admin.certification.findUnique({
        where: { id: certificationId },
      });
      if (!certification) throw new NotFoundException('Certification not found.');
      if (certification.ownerType === 'academy' && certification.academyId !== ctx.academyId) {
        throw new BadRequestException(
          'This certification does not belong to the requesting Academy.',
        );
      }
      if (certification.ownerType === 'platform' && ctx.academyId) {
        throw new BadRequestException(
          'Only platform administrators may discover a blueprint for a platform-owned certification.',
        );
      }

      return this.admin.$transaction(async (tx) => {
        const request = await tx.blueprintDiscoveryRequest.create({
          data: {
            certificationId,
            academyId: ctx.academyId ?? null,
            requestedByUserId: ctx.actorUserId,
            status: draft,
          },
        });
        await this.audit.recordIn(tx, { ...entry, targetId: request.id });
        return request;
      });
    });
  }

  async list(ctx: AiActorContext) {
    const requests = await this.run(ctx, (tx) =>
      tx.blueprintDiscoveryRequest.findMany({
        where: { academyId: ctx.academyId ?? null },
        orderBy: { createdAt: 'desc' },
        include: { sources: true, _count: { select: { versions: true } } },
      }),
    );
    const certifications = await this.certificationsOf(requests);
    return requests.map(({ _count, ...request }) => ({
      ...request,
      versionCount: _count.versions,
      certification: certifications.get(request.certificationId) ?? null,
    }));
  }

  /** One request as the API returns it: every version also carries `result`, the shared result contract. */
  async getByIdOrThrow(ctx: AiActorContext, requestId: string) {
    const request = await this.load(ctx, requestId);
    const certification =
      (await this.certificationsOf([request])).get(request.certificationId) ?? null;
    const preparedBy = await this.preparedBy(this.admin, request);
    return {
      ...request,
      certification,
      sourcePolicy: await this.sourcePolicy.policyFor(certification?.authority?.code),
      versions: request.versions.map((version) => ({
        ...version,
        result: readBlueprintResult(version),
        preparedByUserIds: preparedBy(version),
      })),
    };
  }

  private async load(ctx: AiActorContext, requestId: string): Promise<LockedDiscoveryRequest> {
    const request = await this.run(ctx, (tx) =>
      tx.blueprintDiscoveryRequest.findFirst({
        where: { id: requestId, academyId: ctx.academyId ?? null },
        include: { sources: true, versions: { orderBy: { versionNumber: 'desc' } } },
      }),
    );
    if (!request) throw new NotFoundException('Blueprint discovery request not found.');
    return request;
  }

  /** Named here so that a reviewer without `certification.manage` can still see what they are reviewing. */
  private async certificationsOf(requests: { certificationId: string }[]) {
    const certifications = await this.admin.certification.findMany({
      where: { id: { in: [...new Set(requests.map((r) => r.certificationId))] } },
      select: {
        id: true,
        name: true,
        code: true,
        status: true,
        authority: { select: { id: true, code: true, name: true, shortName: true } },
      },
    });
    return new Map(certifications.map((certification) => [certification.id, certification]));
  }

  async uploadSource(
    ctx: AiActorContext,
    requestId: string,
    file: { buffer: Buffer; originalname: string; size: number; mimetype: string },
    dto: UploadBlueprintSourceDto,
  ) {
    const entry = this.entry(ctx, 'upload_source', 'blueprint_source_document', undefined, {
      requestId,
      fileName: file.originalname,
      sourceType: dto.sourceType,
    });
    return this.audit.recordingRefusal(entry, async () => {
      const request = await this.load(ctx, requestId);
      this.assertAcceptsSources(request);
      const ext = file.originalname.toLowerCase().slice(file.originalname.lastIndexOf('.'));
      if (
        !BLUEPRINT_SOURCE_ACCEPTED_EXTENSIONS.includes(
          ext as (typeof BLUEPRINT_SOURCE_ACCEPTED_EXTENSIONS)[number],
        )
      ) {
        throw new BadRequestException(
          `Unsupported file type "${ext}". Accepted: ${BLUEPRINT_SOURCE_ACCEPTED_EXTENSIONS.join(', ')}.`,
        );
      }
      if (file.size > BLUEPRINT_SOURCE_MAX_FILE_BYTES) {
        throw new BadRequestException(
          `File exceeds the ${BLUEPRINT_SOURCE_MAX_FILE_BYTES / (1024 * 1024)} MiB limit.`,
        );
      }

      const key = this.storage.buildKey(requestId, file.originalname);
      await this.storage.put(key, file.buffer, file.mimetype);

      return this.change(ctx, requestId, async (tx, current) => {
        this.assertAcceptsSources(current);
        const source = await tx.blueprintSourceDocument.create({
          data: {
            discoveryRequestId: requestId,
            uploadedByUserId: ctx.actorUserId,
            fileName: file.originalname,
            mimeType: file.mimetype,
            sizeBytes: file.size,
            storageKey: key,
            sourceType: dto.sourceType,
          },
        });
        await this.audit.recordIn(tx, { ...entry, targetId: source.id });
        return source;
      });
    });
  }

  private assertAcceptsSources({ status }: { status: BlueprintStatus }): void {
    if (!ACCEPTS_SOURCES.includes(status)) {
      throw new ConflictException(
        `Source documents cannot be added while the request is "${status}".`,
      );
    }
  }

  async start(ctx: AiActorContext, requestId: string) {
    return this.enqueue(ctx, requestId, 'start', STARTABLE);
  }

  /** Runs discovery again. The result becomes a new version; existing versions stay as they are. */
  async requestRegeneration(ctx: AiActorContext, requestId: string) {
    return this.enqueue(ctx, requestId, 'regenerate', REGENERATABLE);
  }

  private async enqueue(
    ctx: AiActorContext,
    requestId: string,
    action: 'start' | 'regenerate',
    from: BlueprintStatus[],
  ) {
    const entry = this.entry(ctx, action, 'blueprint_discovery_request', requestId);
    const assertCanRun = (request: LockedDiscoveryRequest) => {
      if (request.status === processing) {
        throw new ConflictException('Discovery is already running for this request.');
      }
      if (!from.includes(request.status)) {
        throw new BadRequestException(
          `Cannot ${action} discovery for a request in status "${request.status}".`,
        );
      }
      if (request.sources.length === 0) {
        throw new BadRequestException(
          'Upload at least one source document before starting discovery.',
        );
      }
    };

    await this.audit.recordingRefusal(entry, async () => {
      const request = await this.load(ctx, requestId);
      assertCanRun(request);
      const certification = (await this.certificationsOf([request])).get(request.certificationId);
      const policy = await this.sourcePolicy.policyFor(certification?.authority?.code);
      if (policy.processing !== 'automated') {
        throw new ConflictException(
          `Automated discovery is not permitted for this certification. ${policy.reason}`,
        );
      }

      if (ctx.academyId) {
        await this.usage.consumeAcademyFeature(ctx.academyId, FEATURE_KEYS.AI_BLUEPRINT_DISCOVERY);
      }
      let started: { jobId: string; previousStatus: BlueprintStatus };
      try {
        started = await this.change(ctx, requestId, async (tx, current) => {
          assertCanRun(current);
          const job = await this.usage.createJob(
            {
              taskType: AiTaskType.blueprint_discovery,
              relatedRecordType: 'blueprint_discovery_request',
              relatedRecordId: requestId,
              requestedByUserId: ctx.actorUserId,
              academyId: ctx.academyId,
              payload: { requestId },
            },
            tx,
          );
          await tx.blueprintDiscoveryRequest.update({
            where: { id: requestId },
            data: { status: processing },
          });
          await this.audit.recordIn(tx, {
            ...entry,
            metadata: { ...entry.metadata, generationJobId: job.id },
          });
          return { jobId: job.id, previousStatus: current.status };
        });
      } catch (error) {
        await this.releaseQuota(ctx);
        throw error;
      }

      try {
        await this.queue.add(
          BlueprintDiscoveryJobName.Run,
          { discoveryRequestId: requestId, generationJobId: started.jobId },
          { jobId: started.jobId },
        );
      } catch (error) {
        this.logger.error(`Could not queue discovery job ${started.jobId}`, error as Error);
        await this.undoStart(ctx, requestId, entry, started);
        throw new ServiceUnavailableException(
          'Discovery could not be queued. The request was returned to its earlier state; try again.',
        );
      }
    });
    return this.getByIdOrThrow(ctx, requestId);
  }

  private async undoStart(
    ctx: AiActorContext,
    requestId: string,
    entry: AuditEntry,
    { jobId, previousStatus }: { jobId: string; previousStatus: BlueprintStatus },
  ): Promise<void> {
    const reason = 'The job could not be added to the queue.';
    await this.change(ctx, requestId, async (tx) => {
      await tx.blueprintDiscoveryRequest.update({
        where: { id: requestId },
        data: { status: previousStatus },
      });
      await this.usage.markFailed(jobId, reason, tx);
      await this.audit.recordIn(tx, {
        ...entry,
        action: `${entry.action}.undone`,
        metadata: { generationJobId: jobId, reason },
      });
    });
    await this.releaseQuota(ctx);
  }

  private async releaseQuota({ academyId }: AiActorContext): Promise<void> {
    if (academyId) {
      await this.usage.releaseAcademyFeature(academyId, FEATURE_KEYS.AI_BLUEPRINT_DISCOVERY);
    }
  }

  async submitForReview(ctx: AiActorContext, requestId: string, versionId: string) {
    const entry = this.entry(ctx, 'submit_for_review', 'blueprint_draft_version', versionId);
    await this.audit.recordingRefusal(entry, async () => {
      await this.load(ctx, requestId);
      await this.change(ctx, requestId, async (tx, request) => {
        const version = this.versionIn(request, versionId);
        if (version.status !== generated) {
          throw new BadRequestException(
            `Cannot submit a version in status "${version.status}" for review.`,
          );
        }
        this.assertNotOutdated(request, version);
        this.assertReadable(version);
        await tx.blueprintDraftVersion.update({
          where: { id: versionId },
          data: { status: under_review },
        });
        await tx.blueprintDiscoveryRequest.update({
          where: { id: requestId },
          data: { status: under_review },
        });
        await this.audit.recordIn(tx, entry);
      });
    });
    return this.getByIdOrThrow(ctx, requestId);
  }

  /**
   * Brief §5.4 — the verification step. The controller checks the permission
   * (`certification.template.verify` on the platform, `ai.review` in an
   * Academy); that the reviewer is somebody other than the people who prepared
   * the version is checked here, for every route. Approving verifies a
   * version; it never publishes one.
   */
  async reviewDecision(
    ctx: AiActorContext,
    requestId: string,
    versionId: string,
    dto: BlueprintReviewDecisionDto,
  ) {
    const entry = this.entry(ctx, dto.decision, 'blueprint_draft_version', versionId, {
      note: dto.note,
    });
    await this.audit.recordingRefusal(entry, async () => {
      await this.load(ctx, requestId);
      await this.change(ctx, requestId, async (tx, request) => {
        const version = this.versionIn(request, versionId);
        assertIndependentReviewer(
          ctx.actorUserId,
          (await this.preparedBy(tx, request))(version),
          'You prepared this version, so you may not verify it. Another reviewer must do this.',
        );
        if (version.status !== under_review) {
          throw new BadRequestException(
            `Cannot approve/reject a version in status "${version.status}".`,
          );
        }
        const approving = dto.decision === 'approve';
        if (approving) {
          this.assertNotOutdated(request, version);
          this.assertReadable(version);
        }

        await tx.blueprintDraftVersion.update({
          where: { id: versionId },
          data: {
            status: approving ? approved : rejected,
            reviewedByUserId: ctx.actorUserId,
            reviewedAt: new Date(),
            reviewNote: dto.note,
          },
        });
        const replaced = approving ? request.versions.filter((v) => v.status === approved) : [];
        for (const older of replaced) {
          await tx.blueprintDraftVersion.update({
            where: { id: older.id },
            data: { status: archived },
          });
          await this.audit.recordIn(tx, {
            ...this.entry(ctx, 'archive_version', 'blueprint_draft_version', older.id),
            metadata: { requestId, replacedByVersionId: versionId },
          });
        }
        await tx.blueprintDiscoveryRequest.update({
          where: { id: requestId },
          data: approving
            ? { status: approved, currentVersionId: versionId }
            : stateWithout(request, version, rejected),
        });
        await this.audit.recordIn(tx, entry);
      });
    });
    return this.getByIdOrThrow(ctx, requestId);
  }

  /** Brief §5.4 — the one allowed post-approval transition (DB-trigger-enforced too). */
  async archiveVersion(
    ctx: AiActorContext,
    requestId: string,
    versionId: string,
    dto: ArchiveBlueprintVersionDto,
  ) {
    const reason = dto.note?.trim();
    const entry = this.entry(ctx, 'archive_version', 'blueprint_draft_version', versionId, {
      requestId,
      note: reason,
    });
    await this.audit.recordingRefusal(entry, async () => {
      if (!reason) throw new BadRequestException('A reason is required to archive a version.');
      await this.load(ctx, requestId);
      await this.change(ctx, requestId, async (tx, request) => {
        const version = this.versionIn(request, versionId);
        if (version.status !== approved) {
          throw new BadRequestException('Only an approved version may be archived.');
        }
        const next = stateWithout(request, version, archived);
        await tx.blueprintDraftVersion.update({
          where: { id: versionId },
          data: { status: archived, reviewNote: reason },
        });
        await tx.blueprintDiscoveryRequest.update({ where: { id: requestId }, data: next });
        await this.audit.recordIn(tx, {
          ...entry,
          metadata: {
            ...entry.metadata,
            previousNote: version.reviewNote ?? undefined,
            requestStatus: { from: request.status, to: next.status },
            currentVersionId: { from: request.currentVersionId, to: next.currentVersionId },
          },
        });
      });
    });
    return this.getByIdOrThrow(ctx, requestId);
  }

  /** Runs one change of a request alone, in a transaction. The caller must already have been shown to reach it (`load`). */
  private async change<T>(
    ctx: AiActorContext,
    requestId: string,
    fn: (tx: Prisma.TransactionClient, request: LockedDiscoveryRequest) => Promise<T>,
  ): Promise<T> {
    return this.admin.$transaction(async (tx) => {
      const request = await lockDiscoveryRequest(tx, {
        id: requestId,
        academyId: ctx.academyId ?? null,
      });
      if (!request) throw new NotFoundException('Blueprint discovery request not found.');
      return fn(tx, request);
    });
  }

  private versionIn(request: LockedDiscoveryRequest, versionId: string): Version {
    const version = request.versions.find((v) => v.id === versionId);
    if (!version) throw new NotFoundException('Blueprint draft version not found.');
    if (request.status === processing) {
      throw new ConflictException('Discovery is running for this request. Wait until it ends.');
    }
    return version;
  }

  /** An older version may not take the place of a newer one that is approved or current. */
  private assertNotOutdated(request: LockedDiscoveryRequest, version: Version): void {
    const newer = request.versions.find(
      (v) =>
        v.versionNumber > version.versionNumber &&
        (v.status === approved || v.id === request.currentVersionId),
    );
    if (newer) {
      throw new ConflictException(
        `Version ${version.versionNumber} is older than version ${newer.versionNumber}, which is the ${newer.status === approved ? 'approved' : 'current'} one.`,
      );
    }
  }

  private assertReadable(version: Version): void {
    const { state, issues } = readBlueprintResult(version);
    if (state === 'valid') return;
    throw new BadRequestException(
      state === 'empty'
        ? 'This version has no domains to review.'
        : `This version's stored result is not valid: ${issues.join(' ')}`,
    );
  }

  /** Everyone who had a part in a version: who asked for it, who ran it and who supplied its sources. */
  private async preparedBy(
    db: Db,
    request: LockedDiscoveryRequest,
  ): Promise<(version: Version) => string[]> {
    const jobIds = request.versions.flatMap((v) => (v.generationJobId ? [v.generationJobId] : []));
    const jobs = jobIds.length
      ? await db.aiGenerationJob.findMany({
          where: { id: { in: jobIds } },
          select: { id: true, requestedByUserId: true },
        })
      : [];
    const startedBy = new Map(jobs.map((job) => [job.id, job.requestedByUserId]));
    return (version) => {
      const starter = version.generationJobId && startedBy.get(version.generationJobId);
      return [
        ...new Set([
          request.requestedByUserId,
          ...(starter ? [starter] : []),
          ...request.sources.map((source) => source.uploadedByUserId),
        ]),
      ];
    };
  }

  private entry(
    ctx: AiActorContext,
    action: string,
    targetType: string,
    targetId?: string,
    metadata?: Record<string, unknown>,
  ): AuditEntry {
    return {
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: `blueprint_discovery.${action}`,
      targetType,
      targetId,
      metadata: ctx.via ? { ...metadata, via: ctx.via } : metadata,
    };
  }
}

/** What a request becomes when one of its versions is rejected or archived: led by the versions still in use. */
function stateWithout(
  request: LockedDiscoveryRequest,
  removed: Version,
  removedStatus: BlueprintStatus,
): { status: BlueprintStatus; currentVersionId: string | null } {
  const inUse = request.versions.filter(
    (v) => v.id !== removed.id && v.status !== rejected && v.status !== archived,
  );
  const lead =
    inUse.find((v) => v.status === under_review) ??
    inUse.find((v) => v.status === approved) ??
    inUse[0];
  return {
    status: lead?.status ?? removedStatus,
    currentVersionId: request.currentVersionId === removed.id ? null : request.currentVersionId,
  };
}
