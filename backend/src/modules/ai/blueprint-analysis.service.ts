import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { AiJobStatus, AiTaskType, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import type { AiActorContext } from './ai-actor-context';
import { AiUsageService } from './ai-usage.service';
import {
  BLUEPRINT_ANALYSIS_QUEUE,
  BlueprintAnalysisJobName,
  type BlueprintAnalysisRunJobData,
} from './ai.constants';
import type {
  CreateBlueprintAnalysisRunDto,
  FindingDecisionDto,
} from './dto/blueprint-analysis.dto';

type Db = Prisma.TransactionClient | AdminPrismaService;

/** Milestone 14 §6 — AI-assisted analysis of an existing (typically already-approved) blueprint against its source material: duplicate/missing-objective detection, contradictions, completeness. Never auto-modifies an approved blueprint version (brief §6: "never auto-delete/merge/rewrite approved objectives") — it only ever produces findings for a human to act on through the Blueprint Discovery review workflow itself. */
@Injectable()
export class BlueprintAnalysisService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly usage: AiUsageService,
    @InjectQueue(BLUEPRINT_ANALYSIS_QUEUE)
    private readonly queue: Queue<BlueprintAnalysisRunJobData>,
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

  async create(ctx: AiActorContext, dto: CreateBlueprintAnalysisRunDto) {
    const certification = await this.admin.certification.findUnique({
      where: { id: dto.certificationId },
    });
    if (!certification) throw new NotFoundException('Certification not found.');
    if (certification.ownerType === 'academy' && certification.academyId !== ctx.academyId) {
      throw new BadRequestException(
        'This certification does not belong to the requesting Academy.',
      );
    }

    let blueprintVersionId = dto.blueprintVersionId;
    if (!blueprintVersionId) {
      const discoveryRequest = await this.admin.blueprintDiscoveryRequest.findFirst({
        where: { certificationId: dto.certificationId },
        orderBy: { createdAt: 'desc' },
      });
      blueprintVersionId = discoveryRequest?.currentVersionId ?? undefined;
    }

    const analysisRun = await this.run(ctx, (tx) =>
      tx.blueprintAnalysisRun.create({
        data: {
          certificationId: dto.certificationId,
          blueprintVersionId,
          requestedByUserId: ctx.actorUserId,
          status: AiJobStatus.pending,
        },
      }),
    );

    const job = await this.usage.createJob({
      taskType: AiTaskType.blueprint_analysis,
      relatedRecordType: 'blueprint_analysis_run',
      relatedRecordId: analysisRun.id,
      requestedByUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      payload: { certificationId: dto.certificationId, blueprintVersionId },
    });

    await this.run(ctx, (tx) =>
      tx.blueprintAnalysisRun.update({
        where: { id: analysisRun.id },
        data: { generationJobId: job.id },
      }),
    );
    await this.queue.add(BlueprintAnalysisJobName.Run, {
      analysisRunId: analysisRun.id,
      generationJobId: job.id,
    });

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'blueprint_analysis.create',
      targetType: 'blueprint_analysis_run',
      targetId: analysisRun.id,
    });
    return this.getByIdOrThrow(ctx, analysisRun.id);
  }

  async list(ctx: AiActorContext) {
    return this.run(ctx, (tx) =>
      tx.blueprintAnalysisRun.findMany({
        where: ctx.academyId ? { certification: { academyId: ctx.academyId } } : undefined,
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  async getByIdOrThrow(ctx: AiActorContext, runId: string) {
    const run = await this.run(ctx, (tx) =>
      tx.blueprintAnalysisRun.findUnique({ where: { id: runId } }),
    );
    if (!run) throw new NotFoundException('Blueprint analysis run not found.');
    return run;
  }

  /** Requires `ai.review` (enforced at the controller) — a reviewer accepting/dismissing one AI-raised finding. Never mutates the blueprint itself. */
  async decideFinding(ctx: AiActorContext, runId: string, dto: FindingDecisionDto) {
    const run = await this.getByIdOrThrow(ctx, runId);
    const findings = run.findings as { id: string }[];
    if (!findings.some((f) => f.id === dto.findingId)) {
      throw new BadRequestException(
        `Finding "${dto.findingId}" does not belong to this analysis run.`,
      );
    }
    const decisions = { ...(run.findingDecisions as Record<string, unknown>) };
    decisions[dto.findingId] = {
      decision: dto.decision,
      note: dto.note,
      decidedByUserId: ctx.actorUserId,
      decidedAt: new Date().toISOString(),
    };

    await this.run(ctx, (tx) =>
      tx.blueprintAnalysisRun.update({
        where: { id: runId },
        data: { findingDecisions: decisions as never },
      }),
    );

    await this.audit.record({
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'blueprint_analysis.decide_finding',
      targetType: 'blueprint_analysis_run',
      targetId: runId,
      metadata: { findingId: dto.findingId, decision: dto.decision },
    });
    return this.getByIdOrThrow(ctx, runId);
  }
}
