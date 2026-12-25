import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { assertAttemptLive, requireOwnAttempt } from './candidate-access';
import type { SaveAnswerDto } from './dto/save-answer.dto';
import { ExaminationSessionsService } from './examination-sessions.service';

/**
 * Brief §13. Idempotent save/update is `@@unique([attemptId,
 * questionVersionId])` on `CandidateResponse` driving a Prisma `upsert`
 * — a repeated identical request simply overwrites the same row with
 * the same data, never creates a second one. The immutability trigger
 * (`check_candidate_response_writable`, migration `20261225071326`) is
 * the actual last line of defense against writing to a terminal
 * session — `assertAttemptLive` here is the clean application-level
 * error in front of it, same split Milestone 08 used.
 */
@Injectable()
export class CandidateAnswersService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly sessions: ExaminationSessionsService,
  ) {}

  async save(
    candidateId: string,
    attemptId: string,
    questionVersionId: string,
    dto: SaveAnswerDto,
  ) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const existingAttempt = await requireOwnAttempt(tx, candidateId, attemptId);
      // Brief §14: "Validate deadlines on every answer-saving operation" —
      // lazily finalize here too, not only on session-level reads.
      const found = await this.sessions.finalizeIfExpired(tx, existingAttempt);
      assertAttemptLive(found);

      const order = found.questionOrder as string[];
      if (!order.includes(questionVersionId)) {
        throw new NotFoundException('This question was not presented in this session.');
      }
      const questionVersion = await tx.questionVersion.findUnique({
        where: { id: questionVersionId },
      });
      if (!questionVersion) throw new NotFoundException('Question version not found.');

      const [response] = await Promise.all([
        tx.candidateResponse.upsert({
          where: { attemptId_questionVersionId: { attemptId, questionVersionId } },
          create: {
            attemptId,
            questionId: questionVersion.questionId,
            questionVersionId,
            response: dto.response as object,
          },
          update: { response: dto.response as object },
        }),
        tx.examinationAttempt.update({
          where: { id: attemptId },
          data: { lastActivityAt: new Date() },
        }),
      ]);
      return response;
    });
  }

  async list(candidateId: string, attemptId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      await requireOwnAttempt(tx, candidateId, attemptId);
      return tx.candidateResponse.findMany({
        where: { attemptId },
        orderBy: { answeredAt: 'asc' },
      });
    });
  }

  async clear(candidateId: string, attemptId: string, questionVersionId: string): Promise<void> {
    await this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const existingAttempt = await requireOwnAttempt(tx, candidateId, attemptId);
      const found = await this.sessions.finalizeIfExpired(tx, existingAttempt);
      assertAttemptLive(found);
      const existing = await tx.candidateResponse.findUnique({
        where: { attemptId_questionVersionId: { attemptId, questionVersionId } },
      });
      if (!existing) throw new NotFoundException('No saved answer for this question.');
      await tx.candidateResponse.delete({ where: { id: existing.id } });
      await tx.examinationAttempt.update({
        where: { id: attemptId },
        data: { lastActivityAt: new Date() },
      });
    });
  }
}
