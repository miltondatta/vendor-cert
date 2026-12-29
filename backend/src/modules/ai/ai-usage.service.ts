import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  AiJobStatus,
  AiTaskType,
  AiUsageStatus,
  type Prisma,
  SubscriberType,
} from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import type { AiCallMetadata } from './provider/ai-provider.interface';
import { EntitlementsService } from '../subscriptions/entitlements.service';

/** Pass a transaction to commit the write together with the change it describes. */
type Db = Prisma.TransactionClient | AdminPrismaService;

export interface CreateJobParams {
  taskType: AiTaskType;
  relatedRecordType: string;
  relatedRecordId: string;
  requestedByUserId: string;
  academyId?: string | null;
  payload: Record<string, unknown>;
}

/**
 * Milestone 14 §4.3/§10/§12 — the one place AI background jobs and usage
 * events are written, and the one place Milestone 11 entitlements are
 * checked/consumed/released for an AI operation. Writes always go through
 * `AdminPrismaService` — matching `AuditService`'s own rationale: a job
 * frequently spans or is read outside of any single tenant request's own
 * transaction (a BullMQ worker has no HTTP request to inherit tenant
 * context from), and RLS (not this service) is what actually protects
 * read access to these rows for ordinary `app_user` queries.
 */
@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly entitlements: EntitlementsService,
  ) {}

  newCorrelationId(): string {
    return randomUUID();
  }

  async createJob(params: CreateJobParams, db: Db = this.admin) {
    return db.aiGenerationJob.create({
      data: {
        taskType: params.taskType,
        status: AiJobStatus.pending,
        relatedRecordType: params.relatedRecordType,
        relatedRecordId: params.relatedRecordId,
        requestedByUserId: params.requestedByUserId,
        academyId: params.academyId ?? null,
        payload: params.payload as never,
      },
    });
  }

  async markRunning(jobId: string) {
    await this.admin.aiGenerationJob.update({
      where: { id: jobId },
      data: { status: AiJobStatus.running, startedAt: new Date() },
    });
  }

  async markCompleted(jobId: string, resultSummary: Record<string, unknown>, db: Db = this.admin) {
    await db.aiGenerationJob.update({
      where: { id: jobId },
      data: {
        status: AiJobStatus.completed,
        resultSummary: resultSummary as never,
        completedAt: new Date(),
      },
    });
  }

  /** This attempt failed and the queue will run the job again. */
  async markRetrying(jobId: string, errorMessage: string) {
    await this.admin.aiGenerationJob.update({
      where: { id: jobId },
      data: { status: AiJobStatus.pending, errorMessage, attemptCount: { increment: 1 } },
    });
  }

  async markFailed(jobId: string, errorMessage: string, db: Db = this.admin) {
    const job = await db.aiGenerationJob.findUnique({ where: { id: jobId } });
    const attemptCount = (job?.attemptCount ?? 0) + 1;
    await db.aiGenerationJob.update({
      where: { id: jobId },
      data: {
        status: AiJobStatus.failed,
        errorMessage,
        attemptCount,
        completedAt: new Date(),
      },
    });
  }

  /** Brief §4.3/§12 — one usage ledger row per AI call, success or failure; never invents token/cost figures. */
  async recordUsage(
    params: {
      jobId: string;
      taskType: AiTaskType;
      requestingUserId: string;
      academyId?: string | null;
      corporateId?: string | null;
      metadata: AiCallMetadata;
      status: AiUsageStatus;
      failureReason?: string;
      relatedRecordType?: string;
      relatedRecordId?: string;
    },
    db: Db = this.admin,
  ) {
    await db.aiUsageRecord.create({
      data: {
        jobId: params.jobId,
        taskType: params.taskType,
        requestingUserId: params.requestingUserId,
        academyId: params.academyId ?? null,
        corporateId: params.corporateId ?? null,
        provider: params.metadata.provider,
        model: params.metadata.model,
        tokensPrompt: params.metadata.tokensPrompt,
        tokensCompletion: params.metadata.tokensCompletion,
        durationMs: params.metadata.durationMs,
        status: params.status,
        failureReason: params.failureReason,
        relatedRecordType: params.relatedRecordType,
        relatedRecordId: params.relatedRecordId,
      },
    });
  }

  /** Brief §12 — checked before starting a billable/quota-bound AI operation. Throws EntitlementDeniedException if denied. */
  async consumeAcademyFeature(academyId: string, featureKey: string, idempotencyKey?: string) {
    return this.entitlements.consumeQuota(
      { subscriberType: SubscriberType.academy, subscriberId: academyId },
      featureKey,
      { idempotencyKey },
    );
  }

  /** Brief §12 "document a quota-reversal policy for failed operations" — released only when the operation itself fails before producing usable output. */
  async releaseAcademyFeature(academyId: string, featureKey: string, amount = 1) {
    try {
      await this.entitlements.releaseQuota(
        { subscriberType: SubscriberType.academy, subscriberId: academyId },
        featureKey,
        amount,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to release quota for academy ${academyId}/${featureKey}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}
