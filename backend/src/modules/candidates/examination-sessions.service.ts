import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { ExaminationAttempt } from '@prisma/client';
import type { Queue } from 'bullmq';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { EvaluationTriggerService } from '../evaluation/evaluation-trigger.service';
import {
  type Db,
  assertAttemptLive,
  isLiveAttemptStatus,
  isPastDeadline,
  requireOwnAttempt,
} from './candidate-access';
import {
  isOptionBearingType,
  redactContent,
  shuffle,
  toDeliverableOption,
  type DeliverableOption,
} from './examination-delivery';
import type { CreateSessionDto } from './dto/create-session.dto';
import type { NavigationDto } from './dto/navigation.dto';
import { EligibilityService } from './eligibility.service';
import { EntitlementService } from './entitlement.service';
import {
  EXAMINATION_TIMEOUT_QUEUE,
  type ExaminationTimeoutJobData,
} from './examination-timeout.constants';

/**
 * Brief §11/§12/§14/§16/§17 — "the session." See
 * `candidate-access.ts`'s file header for the session/attempt naming
 * reconciliation: everything here is `Prisma.ExaminationAttempt`.
 *
 * Every public method here re-derives authoritative state before doing
 * anything else: `requireOwnAttempt` (ownership, on top of RLS) then
 * `finalizeIfExpired` (brief §14: "every session operation must
 * independently verify the authoritative deadline," not just the
 * background timeout job). Randomized question/option order is generated
 * exactly once, in `create`, and persisted on the row — never
 * regenerated.
 */
@Injectable()
export class ExaminationSessionsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly eligibility: EligibilityService,
    private readonly entitlement: EntitlementService,
    private readonly audit: AuditService,
    private readonly evaluationTrigger: EvaluationTriggerService,
    @InjectQueue(EXAMINATION_TIMEOUT_QUEUE)
    private readonly timeoutQueue: Queue<ExaminationTimeoutJobData>,
  ) {}

  async create(candidateId: string, examinationId: string, dto: CreateSessionDto) {
    await this.eligibility.assertEligible(candidateId, examinationId);

    const attempt = await this.tenantContext.withTenantContext(
      { userId: candidateId },
      async (tx) => {
        if (dto.idempotencyKey) {
          const existing = await tx.examinationAttempt.findUnique({
            where: { idempotencyKey: dto.idempotencyKey },
          });
          if (existing) {
            if (existing.candidateId !== candidateId) {
              throw new ForbiddenException(
                'This idempotency key belongs to a different candidate.',
              );
            }
            return existing;
          }
        }

        const enrollment = await tx.enrollment.findFirst({
          where: { candidateId, examinationId, status: 'active' },
        });
        if (!enrollment) {
          throw new BadRequestException('Not enrolled in this examination — enroll first.');
        }

        const activeExisting = await tx.examinationAttempt.findFirst({
          where: { candidateId, examinationId },
        });
        if (activeExisting && isLiveAttemptStatus(activeExisting.status)) {
          throw new ConflictException('An active session for this examination already exists.');
        }

        const version = await tx.examinationVersion.findUnique({
          where: { id: enrollment.examinationVersionId },
        });
        // `superseded` is still deliverable: it only means a *newer*
        // version is now current, not that this candidate's pinned,
        // already-published content stopped being valid.
        if (!version || !['published', 'superseded'].includes(version.status)) {
          throw new BadRequestException(
            'The enrolled examination version is no longer deliverable.',
          );
        }

        const attemptNumber =
          (await tx.examinationAttempt.count({ where: { candidateId, examinationId } })) + 1;
        const now = new Date();
        const deadlineAt = new Date(now.getTime() + version.totalDurationMinutes * 60_000);

        // The content-tier RLS policy (migration
        // 20261225072500_candidate_content_delivery_rls) only makes
        // `examination_questions`/`question_versions`/`question_options`
        // visible to a candidate once an attempt of theirs references
        // the version — there is deliberately no broader "any enrolled
        // candidate" visibility. The placeholder row below (empty order,
        // same examinationVersionId) is what makes the read just below
        // visible at all; it is filled in with the real, persisted order
        // a few lines later, inside the same transaction.
        const placeholder = await tx.examinationAttempt.create({
          data: {
            enrollmentId: enrollment.id,
            candidateId,
            examinationId,
            examinationVersionId: version.id,
            academyId: enrollment.academyId,
            attemptNumber,
            status: 'in_progress',
            questionOrder: [],
            optionOrder: {},
            startedAt: now,
            deadlineAt,
            lastActivityAt: now,
            idempotencyKey: dto.idempotencyKey,
          },
        });

        const examQuestions = await tx.examinationQuestion.findMany({
          where: { examinationVersionId: version.id },
          include: { section: true },
          orderBy: [{ section: { sequence: 'asc' } }, { sequence: 'asc' }],
        });
        if (examQuestions.length === 0) {
          throw new BadRequestException('This examination has no questions allocated.');
        }

        let orderedQuestionVersionIds = examQuestions.map((q) => q.questionVersionId);
        if (version.randomizeQuestionOrder) {
          orderedQuestionVersionIds = shuffle(orderedQuestionVersionIds);
        }

        const questionVersions = await tx.questionVersion.findMany({
          where: { id: { in: orderedQuestionVersionIds } },
          include: { options: true },
        });
        const qvById = new Map(questionVersions.map((qv) => [qv.id, qv]));
        const optionOrder: Record<string, string[]> = {};
        for (const qvId of orderedQuestionVersionIds) {
          const qv = qvById.get(qvId);
          if (!qv || qv.options.length === 0) continue;
          const ids = qv.options.map((o) => o.id);
          optionOrder[qvId] = version.randomizeOptionOrder ? shuffle(ids) : ids;
        }

        return tx.examinationAttempt.update({
          where: { id: placeholder.id },
          data: { questionOrder: orderedQuestionVersionIds, optionOrder },
        });
      },
    );

    await this.entitlement.consumeAttempt(examinationId, attempt.id);
    await this.scheduleTimeout(attempt);
    await this.audit.record({
      actorUserId: candidateId,
      action: 'session.create',
      targetType: 'examination_attempt',
      targetId: attempt.id,
      academyId: attempt.academyId,
      metadata: { examinationId, attemptNumber: attempt.attemptNumber },
    });

    return attempt;
  }

  async getById(candidateId: string, attemptId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const attempt = await requireOwnAttempt(tx, candidateId, attemptId);
      return this.finalizeIfExpired(tx, attempt);
    });
  }

  async delivery(candidateId: string, attemptId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const found = await requireOwnAttempt(tx, candidateId, attemptId);
      const attempt = await this.finalizeIfExpired(tx, found);
      if (!isLiveAttemptStatus(attempt.status)) {
        throw new BadRequestException(
          `This session is "${attempt.status}" and cannot be delivered.`,
        );
      }
      return this.assembleDelivery(tx, attempt);
    });
  }

  /** Brief §16 — reuses the same session, never resets the timer or regenerates randomization. */
  async resume(candidateId: string, attemptId: string) {
    const attempt = await this.tenantContext.withTenantContext(
      { userId: candidateId },
      async (tx) => {
        const found = await requireOwnAttempt(tx, candidateId, attemptId);
        const current = await this.finalizeIfExpired(tx, found);
        if (!isLiveAttemptStatus(current.status)) {
          throw new BadRequestException(`Cannot resume a session that is "${current.status}".`);
        }
        if (current.status === 'interrupted' || current.status === 'paused') {
          return tx.examinationAttempt.update({
            where: { id: current.id },
            data: { status: 'in_progress', lastActivityAt: new Date() },
          });
        }
        return current;
      },
    );

    await this.audit.record({
      actorUserId: candidateId,
      action: 'session.resume',
      targetType: 'examination_attempt',
      targetId: attempt.id,
      academyId: attempt.academyId,
    });

    return this.tenantContext.withTenantContext({ userId: candidateId }, (tx) =>
      this.assembleDelivery(tx, attempt),
    );
  }

  async timeRemaining(candidateId: string, attemptId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const found = await requireOwnAttempt(tx, candidateId, attemptId);
      const attempt = await this.finalizeIfExpired(tx, found);
      const remainingSeconds = attempt.deadlineAt
        ? Math.max(0, Math.floor((attempt.deadlineAt.getTime() - Date.now()) / 1000))
        : null;
      return {
        attemptId: attempt.id,
        status: attempt.status,
        deadlineAt: attempt.deadlineAt,
        remainingSeconds,
      };
    });
  }

  async navigate(candidateId: string, attemptId: string, dto: NavigationDto) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const found = await requireOwnAttempt(tx, candidateId, attemptId);
      const attempt = await this.finalizeIfExpired(tx, found);
      assertAttemptLive(attempt);
      return tx.examinationAttempt.update({
        where: { id: attempt.id },
        data: { navigationState: { ...dto }, lastActivityAt: new Date() },
      });
    });
  }

  /** Brief §15: explicit submission; a repeated call against an already-terminal session returns the existing outcome instead of erroring. */
  async submit(candidateId: string, attemptId: string) {
    const { attempt, justSubmitted } = await this.tenantContext.withTenantContext(
      { userId: candidateId },
      async (tx) => {
        const found = await requireOwnAttempt(tx, candidateId, attemptId);
        const current = await this.finalizeIfExpired(tx, found);
        if (!isLiveAttemptStatus(current.status)) {
          return { attempt: current, justSubmitted: false };
        }
        const updated = await tx.examinationAttempt.update({
          where: { id: current.id },
          data: { status: 'submitted', submittedAt: new Date() },
        });
        return { attempt: updated, justSubmitted: true };
      },
    );

    if (justSubmitted) {
      await this.timeoutQueue.remove(attempt.id).catch(() => undefined);
      await this.audit.record({
        actorUserId: candidateId,
        action: 'session.submit',
        targetType: 'examination_attempt',
        targetId: attempt.id,
        academyId: attempt.academyId,
      });
      // Milestone 10 §4.1 — a submitted session is immediately eligible for evaluation.
      await this.evaluationTrigger.enqueueAutoEvaluation(attempt.id);
    }

    return attempt;
  }

  async myAttempts(candidateId: string, query: PaginationQueryDto & { examinationId?: string }) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const where = {
        candidateId,
        ...(query.examinationId ? { examinationId: query.examinationId } : {}),
      };
      const [data, total] = await Promise.all([
        tx.examinationAttempt.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
        tx.examinationAttempt.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  /** Called by `ExaminationTimeoutProcessor` too (brief §21) — the background job is a second, eventual path to the same effect every synchronous operation above already enforces inline. */
  async finalizeIfExpired(tx: Db, attempt: ExaminationAttempt): Promise<ExaminationAttempt> {
    if (!isLiveAttemptStatus(attempt.status) || !isPastDeadline(attempt)) {
      return attempt;
    }
    const updated = await tx.examinationAttempt.update({
      where: { id: attempt.id },
      data: { status: 'timed_out', submittedAt: attempt.deadlineAt ?? new Date() },
    });
    await this.audit.record({
      actorUserId: attempt.candidateId,
      action: 'session.timeout',
      targetType: 'examination_attempt',
      targetId: attempt.id,
      academyId: attempt.academyId,
    });
    // Milestone 10 §4.1 — a lazily-finalized (timed-out) session is just as
    // eligible for evaluation as an explicit submit; this only fires once,
    // the same moment the audit record above does (every later call sees
    // an already-terminal status and returns early above).
    await this.evaluationTrigger.enqueueAutoEvaluation(attempt.id);
    return updated;
  }

  private async assembleDelivery(tx: Db, attempt: ExaminationAttempt) {
    const version = await tx.examinationVersion.findUniqueOrThrow({
      where: { id: attempt.examinationVersionId },
    });
    const sections = await tx.examinationSection.findMany({
      where: { examinationVersionId: attempt.examinationVersionId },
      orderBy: { sequence: 'asc' },
    });
    const examQuestions = await tx.examinationQuestion.findMany({
      where: { examinationVersionId: attempt.examinationVersionId },
    });
    const eqByQvId = new Map(examQuestions.map((eq) => [eq.questionVersionId, eq]));

    const orderedQvIds = attempt.questionOrder as string[];
    const questionVersions = await tx.questionVersion.findMany({
      where: { id: { in: orderedQvIds } },
      include: { options: true, question: { select: { type: true } } },
    });
    const qvById = new Map(questionVersions.map((qv) => [qv.id, qv]));
    const optionOrder = (attempt.optionOrder ?? {}) as Record<string, string[]>;

    const savedResponses = await tx.candidateResponse.findMany({
      where: { attemptId: attempt.id },
    });
    const savedByQvId = new Map(savedResponses.map((r) => [r.questionVersionId, r.response]));

    const questions = orderedQvIds
      .map((qvId) => {
        const qv = qvById.get(qvId);
        const examQuestion = eqByQvId.get(qvId);
        if (!qv || !examQuestion) return null;
        const type = qv.question.type;
        let options: DeliverableOption[] | undefined;
        if (isOptionBearingType(type)) {
          const orderIds = optionOrder[qvId] ?? qv.options.map((o) => o.id);
          const optionsById = new Map(qv.options.map((o) => [o.id, o]));
          options = orderIds
            .map((id) => optionsById.get(id))
            .filter((o): o is NonNullable<typeof o> => Boolean(o))
            .map(toDeliverableOption);
        }
        return {
          questionVersionId: qvId,
          sectionId: examQuestion.sectionId,
          marks: examQuestion.marks,
          type,
          content: redactContent(type, qv.content as Record<string, unknown>, options),
          savedAnswer: savedByQvId.get(qvId) ?? null,
        };
      })
      .filter((q): q is NonNullable<typeof q> => q !== null);

    const remainingSeconds = attempt.deadlineAt
      ? Math.max(0, Math.floor((attempt.deadlineAt.getTime() - Date.now()) / 1000))
      : null;

    return {
      attemptId: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      deadlineAt: attempt.deadlineAt,
      remainingSeconds,
      navigationState: attempt.navigationState,
      instructions: version.instructions,
      totalDurationMinutes: version.totalDurationMinutes,
      totalMarks: version.totalMarks,
      sections: sections.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        sequence: s.sequence,
      })),
      questions,
    };
  }

  private async scheduleTimeout(attempt: ExaminationAttempt): Promise<void> {
    if (!attempt.deadlineAt) return;
    const delay = Math.max(0, attempt.deadlineAt.getTime() - Date.now());
    await this.timeoutQueue.add('timeout', { attemptId: attempt.id }, { jobId: attempt.id, delay });
  }
}
