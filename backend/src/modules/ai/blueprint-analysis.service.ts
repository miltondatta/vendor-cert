import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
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
import { CertificationSourcePolicyService } from './certification-source-policy.service';
import type {
  CreateBlueprintAnalysisRunDto,
  FindingDecisionDto,
} from './dto/blueprint-analysis.dto';

type Db = Prisma.TransactionClient | AdminPrismaService;

/** Milestone 14 §6 — AI-assisted analysis of an existing (typically already-approved) blueprint against its source material: duplicate/missing-objective detection, contradictions, completeness. Never auto-modifies an approved blueprint version (brief §6: "never auto-delete/merge/rewrite approved objectives") — it only ever produces findings for a human to act on through the Blueprint Discovery review workflow itself. */
@Injectable()
export class BlueprintAnalysisService {
  private readonly logger = new Logger(BlueprintAnalysisService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly usage: AiUsageService,
    @InjectQueue(BLUEPRINT_ANALYSIS_QUEUE)
    private readonly queue: Queue<BlueprintAnalysisRunJobData>,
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

  /**
   * The certification, and a blueprint version supplied by the caller, must
   * belong to the caller's own organization — or to the platform, for a
   * platform caller. A caller's identifier is never enough on its own.
   */
  async create(ctx: AiActorContext, dto: CreateBlueprintAnalysisRunDto) {
    const entry = {
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'blueprint_analysis.create',
      targetType: 'blueprint_analysis_run',
      metadata: {
        certificationId: dto.certificationId,
        blueprintVersionId: dto.blueprintVersionId,
      },
    };
    return this.audit.recordingRefusal(entry, async () => {
      const certification = await this.admin.certification.findUnique({
        where: { id: dto.certificationId },
        include: { authority: { select: { code: true } } },
      });
      if (!certification) throw new NotFoundException('Certification not found.');
      const ownedByCaller = ctx.academyId
        ? certification.ownerType === 'academy' && certification.academyId === ctx.academyId
        : certification.ownerType === 'platform';
      if (!ownedByCaller) {
        throw new ForbiddenException(
          'This certification does not belong to the requesting organization.',
        );
      }
      const blueprintVersionId = await this.versionToAnalyze(ctx, dto);
      const policy = await this.sourcePolicy.policyFor(certification.authority?.code);
      if (policy.processing !== 'automated') {
        throw new ConflictException(
          `Automated analysis is not permitted for this certification. ${policy.reason}`,
        );
      }

      const { runId, jobId } = await this.admin.$transaction(async (tx) => {
        const run = await tx.blueprintAnalysisRun.create({
          data: {
            certificationId: dto.certificationId,
            blueprintVersionId,
            requestedByUserId: ctx.actorUserId,
            status: AiJobStatus.pending,
          },
        });
        const job = await this.usage.createJob(
          {
            taskType: AiTaskType.blueprint_analysis,
            relatedRecordType: 'blueprint_analysis_run',
            relatedRecordId: run.id,
            requestedByUserId: ctx.actorUserId,
            academyId: ctx.academyId,
            payload: { certificationId: dto.certificationId, blueprintVersionId },
          },
          tx,
        );
        await tx.blueprintAnalysisRun.update({
          where: { id: run.id },
          data: { generationJobId: job.id },
        });
        await this.audit.recordIn(tx, {
          ...entry,
          targetId: run.id,
          metadata: { ...entry.metadata, blueprintVersionId },
        });
        return { runId: run.id, jobId: job.id };
      });

      try {
        await this.queue.add(
          BlueprintAnalysisJobName.Run,
          { analysisRunId: runId, generationJobId: jobId },
          { jobId },
        );
      } catch (error) {
        this.logger.error(`Could not queue analysis job ${jobId}`, error as Error);
        await this.admin.$transaction(async (tx) => {
          await tx.blueprintAnalysisRun.update({
            where: { id: runId },
            data: { status: AiJobStatus.failed },
          });
          await this.usage.markFailed(jobId, 'The job could not be added to the queue.', tx);
        });
        throw new ServiceUnavailableException('The analysis could not be queued. Try again.');
      }
      return this.getByIdOrThrow(ctx, runId);
    });
  }

  /** The version asked for, or the current one of the newest request that has one — in the caller's organization only. */
  private async versionToAnalyze(
    ctx: AiActorContext,
    { certificationId, blueprintVersionId }: CreateBlueprintAnalysisRunDto,
  ): Promise<string | undefined> {
    const ownRequest = { certificationId, academyId: ctx.academyId ?? null };
    if (blueprintVersionId) {
      const version = await this.admin.blueprintDraftVersion.findFirst({
        where: { id: blueprintVersionId, discoveryRequest: ownRequest },
        select: { id: true },
      });
      if (!version) throw new NotFoundException('Blueprint version not found.');
      return version.id;
    }
    const request = await this.admin.blueprintDiscoveryRequest.findFirst({
      where: { ...ownRequest, currentVersionId: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { currentVersionId: true },
    });
    return request?.currentVersionId ?? undefined;
  }

  /** Runs on the caller's own certifications. Row-level security alone also shows a person the runs they asked for in another organization. */
  private ownRuns(ctx: AiActorContext): Prisma.BlueprintAnalysisRunWhereInput {
    return {
      certification: ctx.academyId
        ? { ownerType: 'academy', academyId: ctx.academyId }
        : { ownerType: 'platform' },
    };
  }

  async list(ctx: AiActorContext) {
    return this.run(ctx, (tx) =>
      tx.blueprintAnalysisRun.findMany({
        where: this.ownRuns(ctx),
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  async getByIdOrThrow(ctx: AiActorContext, runId: string) {
    const run = await this.run(ctx, (tx) =>
      tx.blueprintAnalysisRun.findFirst({ where: { id: runId, ...this.ownRuns(ctx) } }),
    );
    if (!run) throw new NotFoundException('Blueprint analysis run not found.');
    return run;
  }

  /** Requires `ai.review` (enforced at the controller) — a reviewer accepting/dismissing one AI-raised finding. Never mutates the blueprint itself. */
  async decideFinding(ctx: AiActorContext, runId: string, dto: FindingDecisionDto) {
    const entry = {
      actorUserId: ctx.actorUserId,
      academyId: ctx.academyId,
      action: 'blueprint_analysis.decide_finding',
      targetType: 'blueprint_analysis_run',
      targetId: runId,
      metadata: { findingId: dto.findingId, decision: dto.decision },
    };
    await this.audit.recordingRefusal(entry, async () => {
      await this.getByIdOrThrow(ctx, runId);
      await this.admin.$transaction(async (tx) => {
        // Decisions share one column: without the lock, two at once would lose one.
        await tx.$queryRaw`SELECT id FROM blueprint_analysis_runs WHERE id = ${runId} FOR UPDATE`;
        const run = await tx.blueprintAnalysisRun.findFirstOrThrow({
          where: { id: runId, ...this.ownRuns(ctx) },
        });
        const findings = run.findings as { id: string }[];
        if (!findings.some((f) => f.id === dto.findingId)) {
          throw new BadRequestException(
            `Finding "${dto.findingId}" does not belong to this analysis run.`,
          );
        }
        const decisions = {
          ...(run.findingDecisions as Record<string, unknown>),
          [dto.findingId]: {
            decision: dto.decision,
            note: dto.note,
            decidedByUserId: ctx.actorUserId,
            decidedAt: new Date().toISOString(),
          },
        };
        await tx.blueprintAnalysisRun.update({
          where: { id: runId },
          data: { findingDecisions: decisions as never },
        });
        await this.audit.recordIn(tx, entry);
      });
    });
    return this.getByIdOrThrow(ctx, runId);
  }
}
