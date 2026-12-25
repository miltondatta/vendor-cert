import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { AiTaskType, BlueprintStatus, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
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
import type {
  ArchiveBlueprintVersionDto,
  BlueprintReviewDecisionDto,
  UploadBlueprintSourceDto,
} from './dto/blueprint-discovery.dto';
import { ObjectStorageService } from './object-storage.service';

type Db = Prisma.TransactionClient | AdminPrismaService;

/**
 * Milestone 14 §5 — Blueprint Discovery. Same `run()` academy-or-platform
 * branching `QuestionsService` uses: an academy-owned certification's
 * discovery request is written through `TenantContextService` (real RLS);
 * a platform-owned certification's goes through `AdminPrismaService`
 * (brief: platform-level discovery uses the existing controlled admin
 * access pattern).
 */
@Injectable()
export class BlueprintDiscoveryService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly usage: AiUsageService,
    private readonly storage: ObjectStorageService,
    @InjectQueue(BLUEPRINT_DISCOVERY_QUEUE)
    private readonly queue: Queue<BlueprintDiscoveryRunJobData>,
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

    const request = await this.run(ctx, (tx) =>
      tx.blueprintDiscoveryRequest.create({
        data: {
          certificationId,
          academyId: ctx.academyId ?? null,
          requestedByUserId: ctx.actorUserId,
          status: BlueprintStatus.draft,
        },
      }),
    );

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'blueprint_discovery.create',
      targetType: 'blueprint_discovery_request',
      targetId: request.id,
      metadata: { certificationId },
    });
    return request;
  }

  async list(ctx: AiActorContext) {
    return this.run(ctx, (tx) =>
      tx.blueprintDiscoveryRequest.findMany({
        where: ctx.academyId ? { academyId: ctx.academyId } : { academyId: null },
        orderBy: { createdAt: 'desc' },
        include: { sources: true },
      }),
    );
  }

  async getByIdOrThrow(ctx: AiActorContext, requestId: string) {
    const request = await this.run(ctx, (tx) =>
      tx.blueprintDiscoveryRequest.findFirst({
        where: {
          id: requestId,
          ...(ctx.academyId ? { academyId: ctx.academyId } : { academyId: null }),
        },
        include: { sources: true, versions: { orderBy: { versionNumber: 'desc' } } },
      }),
    );
    if (!request) throw new NotFoundException('Blueprint discovery request not found.');
    return request;
  }

  async uploadSource(
    ctx: AiActorContext,
    requestId: string,
    file: { buffer: Buffer; originalname: string; size: number; mimetype: string },
    dto: UploadBlueprintSourceDto,
  ) {
    const request = await this.getByIdOrThrow(ctx, requestId);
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

    const source = await this.run(ctx, (tx) =>
      tx.blueprintSourceDocument.create({
        data: {
          discoveryRequestId: request.id,
          uploadedByUserId: ctx.actorUserId,
          fileName: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          storageKey: key,
          sourceType: dto.sourceType,
        },
      }),
    );

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'blueprint_discovery.upload_source',
      targetType: 'blueprint_source_document',
      targetId: source.id,
      metadata: { requestId, fileName: file.originalname, sourceType: dto.sourceType },
    });
    return source;
  }

  async start(ctx: AiActorContext, requestId: string) {
    const request = await this.getByIdOrThrow(ctx, requestId);
    if (request.sources.length === 0) {
      throw new BadRequestException(
        'Upload at least one source document before starting discovery.',
      );
    }
    const startableFrom: BlueprintStatus[] = [
      BlueprintStatus.draft,
      BlueprintStatus.failed,
      BlueprintStatus.rejected,
    ];
    if (!startableFrom.includes(request.status)) {
      throw new BadRequestException(
        `Cannot start discovery for a request in status "${request.status}".`,
      );
    }

    if (ctx.academyId) {
      await this.usage.consumeAcademyFeature(ctx.academyId, FEATURE_KEYS.AI_BLUEPRINT_DISCOVERY);
    }

    const job = await this.usage.createJob({
      taskType: AiTaskType.blueprint_discovery,
      relatedRecordType: 'blueprint_discovery_request',
      relatedRecordId: requestId,
      requestedByUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      payload: { requestId },
    });

    await this.run(ctx, (tx) =>
      tx.blueprintDiscoveryRequest.update({
        where: { id: requestId },
        data: { status: BlueprintStatus.processing },
      }),
    );

    await this.queue.add(BlueprintDiscoveryJobName.Run, {
      discoveryRequestId: requestId,
      generationJobId: job.id,
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'blueprint_discovery.start',
      targetType: 'blueprint_discovery_request',
      targetId: requestId,
      metadata: { generationJobId: job.id },
    });
    return this.getByIdOrThrow(ctx, requestId);
  }

  async requestRegeneration(ctx: AiActorContext, requestId: string) {
    const request = await this.getByIdOrThrow(ctx, requestId);
    const regeneratableFrom: BlueprintStatus[] = [
      BlueprintStatus.generated,
      BlueprintStatus.rejected,
      BlueprintStatus.failed,
    ];
    if (!regeneratableFrom.includes(request.status)) {
      throw new BadRequestException(`Cannot regenerate a request in status "${request.status}".`);
    }
    return this.start(ctx, requestId);
  }

  async submitForReview(ctx: AiActorContext, requestId: string, versionId: string) {
    const request = await this.getByIdOrThrow(ctx, requestId);
    const version = request.versions.find((v) => v.id === versionId);
    if (!version) throw new NotFoundException('Blueprint draft version not found.');
    if (version.status !== BlueprintStatus.generated) {
      throw new BadRequestException(
        `Cannot submit a version in status "${version.status}" for review.`,
      );
    }

    await this.run(ctx, async (tx) => {
      await tx.blueprintDraftVersion.update({
        where: { id: versionId },
        data: { status: BlueprintStatus.under_review },
      });
      await tx.blueprintDiscoveryRequest.update({
        where: { id: requestId },
        data: { status: BlueprintStatus.under_review },
      });
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'blueprint_discovery.submit_for_review',
      targetType: 'blueprint_draft_version',
      targetId: versionId,
    });
    return this.getByIdOrThrow(ctx, requestId);
  }

  /** Brief §5.4 — only an authorized reviewer (`ai.review`, enforced at the controller) may call this. */
  async reviewDecision(
    ctx: AiActorContext,
    requestId: string,
    versionId: string,
    dto: BlueprintReviewDecisionDto,
  ) {
    const request = await this.getByIdOrThrow(ctx, requestId);
    const version = request.versions.find((v) => v.id === versionId);
    if (!version) throw new NotFoundException('Blueprint draft version not found.');
    if (version.status !== BlueprintStatus.under_review) {
      throw new BadRequestException(
        `Cannot approve/reject a version in status "${version.status}".`,
      );
    }

    const newStatus =
      dto.decision === 'approve' ? BlueprintStatus.approved : BlueprintStatus.rejected;

    await this.run(ctx, async (tx) => {
      await tx.blueprintDraftVersion.update({
        where: { id: versionId },
        data: {
          status: newStatus,
          reviewedByUserId: ctx.actorUserId,
          reviewedAt: new Date(),
          reviewNote: dto.note,
        },
      });
      await tx.blueprintDiscoveryRequest.update({
        where: { id: requestId },
        data: {
          status: newStatus,
          ...(newStatus === BlueprintStatus.approved ? { currentVersionId: versionId } : {}),
        },
      });
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: `blueprint_discovery.${dto.decision}`,
      targetType: 'blueprint_draft_version',
      targetId: versionId,
      metadata: { note: dto.note },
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
    const request = await this.getByIdOrThrow(ctx, requestId);
    const version = request.versions.find((v) => v.id === versionId);
    if (!version) throw new NotFoundException('Blueprint draft version not found.');
    if (version.status !== BlueprintStatus.approved) {
      throw new BadRequestException('Only an approved version may be archived.');
    }

    await this.run(ctx, (tx) =>
      tx.blueprintDraftVersion.update({
        where: { id: versionId },
        data: { status: BlueprintStatus.archived, reviewNote: dto.note ?? version.reviewNote },
      }),
    );

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'blueprint_discovery.archive_version',
      targetType: 'blueprint_draft_version',
      targetId: versionId,
    });
    return this.getByIdOrThrow(ctx, requestId);
  }
}
