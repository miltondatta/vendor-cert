import { NotFoundException } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { requireOwnAttempt, type Db } from '../candidates/candidate-access';

/**
 * Milestone 10 §4.9 — the Candidate-facing result surface. Every method
 * runs inside `TenantContextService.withTenantContext({ userId })`, same
 * as every M09 candidate-facing service: RLS is the real boundary
 * (`examination_results_select` matches `candidate_id`), `requireOwnAttempt`
 * is the explicit second check on top of it (brief §9's "IDOR" concern),
 * and a result that exists but has not reached `releaseStatus: 'released'`
 * is reported as 404 — brief §4.8 "Candidates must not see unreleased
 * results," via the same information-hiding convention every other
 * not-yet-visible resource in this codebase uses.
 */
@Injectable()
export class ResultsService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async myResults(candidateId: string, query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const where = { candidateId, isCurrent: true, releaseStatus: 'released' as const };
      const [data, total] = await Promise.all([
        tx.examinationResult.findMany({
          where,
          skip,
          take,
          orderBy: { evaluatedAt: 'desc' },
          select: {
            id: true,
            attemptId: true,
            examinationId: true,
            totalMarksAwarded: true,
            totalMaxMarks: true,
            percentage: true,
            classification: true,
            grade: true,
            evaluatedAt: true,
            releasedAt: true,
          },
        }),
        tx.examinationResult.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  private async requireReleasedCurrentResult(tx: Db, candidateId: string, attemptId: string) {
    await requireOwnAttempt(tx, candidateId, attemptId);
    const result = await tx.examinationResult.findFirst({
      where: { attemptId, isCurrent: true, releaseStatus: 'released' },
    });
    if (!result) throw new NotFoundException('No released result for this session.');
    return result;
  }

  async getResult(candidateId: string, attemptId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const result = await this.requireReleasedCurrentResult(tx, candidateId, attemptId);
      const [sections, questions] = await Promise.all([
        tx.resultSection.findMany({ where: { resultId: result.id } }),
        tx.resultQuestion.findMany({
          where: { resultId: result.id },
          orderBy: { sequence: 'asc' },
          select: {
            questionId: true,
            sequence: true,
            maxMarks: true,
            marksAwarded: true,
            isCorrect: true,
            requiresManualReview: true,
            manualEvaluationStatus: true,
            evaluatorFeedback: true,
          },
        }),
      ]);
      return { ...result, sections, questions };
    });
  }

  async getSummary(candidateId: string, attemptId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, (tx) =>
      this.requireReleasedCurrentResult(tx, candidateId, attemptId),
    );
  }

  async getSections(candidateId: string, attemptId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const result = await this.requireReleasedCurrentResult(tx, candidateId, attemptId);
      return tx.resultSection.findMany({ where: { resultId: result.id } });
    });
  }

  async getQuestions(candidateId: string, attemptId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const result = await this.requireReleasedCurrentResult(tx, candidateId, attemptId);
      return tx.resultQuestion.findMany({
        where: { resultId: result.id },
        orderBy: { sequence: 'asc' },
        select: {
          questionId: true,
          sequence: true,
          maxMarks: true,
          marksAwarded: true,
          isCorrect: true,
          requiresManualReview: true,
          manualEvaluationStatus: true,
          evaluatorFeedback: true,
        },
      });
    });
  }

  /** Brief §4.9 "result history, where permitted" — every version that ever reached `released`, most recent first; a version the candidate never saw released stays hidden even after being superseded. */
  async getHistory(candidateId: string, attemptId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      await requireOwnAttempt(tx, candidateId, attemptId);
      const results = await tx.examinationResult.findMany({
        where: {
          attemptId,
          OR: [
            { releaseStatus: 'released' },
            { AND: [{ isCurrent: false }, { releasedAt: { not: null } }] },
          ],
        },
        orderBy: { resultVersion: 'desc' },
        select: {
          id: true,
          resultVersion: true,
          isCurrent: true,
          totalMarksAwarded: true,
          totalMaxMarks: true,
          percentage: true,
          classification: true,
          grade: true,
          evaluatedAt: true,
          releasedAt: true,
          supersededAt: true,
        },
      });
      if (results.length === 0)
        throw new NotFoundException('No released result history for this session.');
      return results;
    });
  }
}
