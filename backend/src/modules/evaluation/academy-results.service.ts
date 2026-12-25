import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { EvaluationTriggerService } from './evaluation-trigger.service';
import type { ReEvaluateDto } from './dto/re-evaluate.dto';
import type { ReleaseResultDto } from './dto/release-result.dto';
import type { ResultsQueryDto } from './dto/results-query.dto';

/**
 * Milestone 10 §4.10 — Academy-scoped result management. Every method
 * runs inside `TenantContextService.withTenantContext({ userId,
 * academyId })`, RLS-scoped (`examination_results_select`'s academy_id
 * branch) exactly like every other staff-facing service added in M05-09.
 */
@Injectable()
export class AcademyResultsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly evaluationTrigger: EvaluationTriggerService,
  ) {}

  async list(actorUserId: string, academyId: string, query: ResultsQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const where = {
        academyId,
        isCurrent: true,
        ...(query.examinationId ? { examinationId: query.examinationId } : {}),
        ...(query.candidateId ? { candidateId: query.candidateId } : {}),
        ...(query.classification ? { classification: query.classification } : {}),
        ...(query.releaseStatus ? { releaseStatus: query.releaseStatus } : {}),
      };
      const [data, total] = await Promise.all([
        tx.examinationResult.findMany({
          where,
          skip,
          take,
          orderBy: { evaluatedAt: 'desc' },
          include: {
            candidate: { select: { id: true, email: true, firstName: true, lastName: true } },
          },
        }),
        tx.examinationResult.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  async getById(actorUserId: string, academyId: string, resultId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const result = await tx.examinationResult.findFirst({ where: { id: resultId, academyId } });
      if (!result) throw new NotFoundException('Result not found.');
      const [sections, questions] = await Promise.all([
        tx.resultSection.findMany({ where: { resultId: result.id } }),
        tx.resultQuestion.findMany({
          where: { resultId: result.id },
          orderBy: { sequence: 'asc' },
          include: { criterionMarks: { include: { criterion: true } } },
        }),
      ]);
      return { ...result, sections, questions };
    });
  }

  async getHistory(actorUserId: string, academyId: string, attemptId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const results = await tx.examinationResult.findMany({
        where: { attemptId, academyId },
        orderBy: { resultVersion: 'desc' },
      });
      if (results.length === 0) throw new NotFoundException('No result history for this attempt.');
      return results;
    });
  }

  async pendingManualEvaluations(
    actorUserId: string,
    academyId: string,
    query: PaginationQueryDto,
  ) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const where = {
        requiresManualReview: true,
        manualEvaluationStatus: 'pending' as const,
        result: { academyId, isCurrent: true },
      };
      const [data, total] = await Promise.all([
        tx.resultQuestion.findMany({
          where,
          skip,
          take,
          orderBy: { createdAt: 'asc' },
          include: {
            result: {
              select: {
                id: true,
                attemptId: true,
                examinationId: true,
                candidate: { select: { id: true, email: true, firstName: true, lastName: true } },
              },
            },
          },
        }),
        tx.resultQuestion.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  /** Brief §4.8 — pending_review/approved -> approved/released; any state -> withheld. The DB trigger (`check_examination_result_immutable`) is the real boundary on the scoring fields this never touches. */
  async transitionRelease(
    actorUserId: string,
    academyId: string,
    resultId: string,
    action: 'approve' | 'release' | 'withhold',
    dto: ReleaseResultDto,
  ) {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const result = await tx.examinationResult.findFirst({ where: { id: resultId, academyId } });
        if (!result) throw new NotFoundException('Result not found.');

        if (action === 'approve') {
          if (result.releaseStatus !== 'pending_review') {
            throw new BadRequestException(
              `Cannot approve a result with release status "${result.releaseStatus}".`,
            );
          }
        } else if (action === 'release') {
          if (!['pending_review', 'approved'].includes(result.releaseStatus)) {
            throw new BadRequestException(
              `Cannot release a result with release status "${result.releaseStatus}".`,
            );
          }
        }

        const data =
          action === 'approve'
            ? { releaseStatus: 'approved' as const }
            : action === 'release'
              ? { releaseStatus: 'released' as const, releasedAt: new Date() }
              : { releaseStatus: 'withheld' as const };

        const next = await tx.examinationResult.update({ where: { id: resultId }, data });
        await tx.resultReleaseEvent.create({
          data: { resultId, action: data.releaseStatus, actorId: actorUserId, reason: dto.reason },
        });
        return next;
      },
    );

    await this.audit.record({
      actorUserId,
      action: `result.${action}`,
      targetType: 'examination_result',
      targetId: resultId,
      academyId,
      metadata: { reason: dto.reason },
    });
    return updated;
  }

  /** Brief §4.7 — one pending re-evaluation request at a time per attempt; the actual re-scoring happens asynchronously via the same evaluation queue/engine as the original run. */
  async initiateReEvaluation(
    actorUserId: string,
    academyId: string,
    attemptId: string,
    dto: ReEvaluateDto,
  ) {
    const request = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const attempt = await tx.examinationAttempt.findFirst({
          where: { id: attemptId, academyId },
        });
        if (!attempt) throw new NotFoundException('Examination attempt not found.');
        const currentResult = await tx.examinationResult.findFirst({
          where: { attemptId, isCurrent: true },
        });
        if (!currentResult)
          throw new BadRequestException('This attempt has no existing result to re-evaluate.');
        const existingPending = await tx.reEvaluationRequest.findFirst({
          where: { attemptId, status: 'pending' },
        });
        if (existingPending)
          throw new ConflictException('A re-evaluation is already in progress for this attempt.');

        return tx.reEvaluationRequest.create({
          data: {
            attemptId,
            previousResultId: currentResult.id,
            requestedById: actorUserId,
            reason: dto.reason,
          },
        });
      },
    );

    await this.evaluationTrigger.enqueueReEvaluation(attemptId, request.id);
    await this.audit.record({
      actorUserId,
      action: 'result.re_evaluation_requested',
      targetType: 'examination_attempt',
      targetId: attemptId,
      academyId,
      metadata: { reason: dto.reason, reEvaluationRequestId: request.id },
    });
    return request;
  }
}
