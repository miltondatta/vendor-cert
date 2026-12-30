import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type {
  Enrollment,
  Examination,
  ExaminationAttempt,
  ExaminationVersion,
  Prisma,
} from '@prisma/client';

/**
 * Shared, dependency-free lookups for the candidates module — mirrors
 * `examinations/examination-access.ts`'s own rationale: every caller
 * already runs inside the same RLS-scoped transaction, so these are an
 * explicit second check on top of RLS, not a replacement for it.
 */

export type Db = Prisma.TransactionClient;

const LIVE_ATTEMPT_STATUSES = ['created', 'ready', 'in_progress', 'paused', 'interrupted'] as const;
const TERMINAL_ATTEMPT_STATUSES = ['submitted', 'timed_out', 'cancelled'] as const;

/** Thrown as 404, not 403 — same information-hiding convention as every other module (SECURITY_REQUIREMENTS.md §23). */
export async function requireOwnAttempt(
  tx: Db,
  candidateId: string,
  attemptId: string,
): Promise<ExaminationAttempt> {
  const attempt = await tx.examinationAttempt.findFirst({
    where: { id: attemptId, candidateId },
  });
  if (!attempt) throw new NotFoundException('Examination session not found.');
  return attempt;
}

export async function requireOwnEnrollment(
  tx: Db,
  candidateId: string,
  enrollmentId: string,
): Promise<Enrollment> {
  const enrollment = await tx.enrollment.findFirst({
    where: { id: enrollmentId, candidateId },
  });
  if (!enrollment) throw new NotFoundException('Enrollment not found.');
  return enrollment;
}

/** Brief §11/§16: a candidate must never write to a submitted/timed-out/cancelled session. */
export function assertAttemptLive(attempt: ExaminationAttempt): void {
  if ((TERMINAL_ATTEMPT_STATUSES as readonly string[]).includes(attempt.status)) {
    throw new BadRequestException(
      `This examination session is "${attempt.status}" and can no longer be modified.`,
    );
  }
}

export function isLiveAttemptStatus(status: string): boolean {
  return (LIVE_ATTEMPT_STATUSES as readonly string[]).includes(status);
}

/**
 * Brief §14: "the backend must be the source of truth for session
 * timing" — never trust a client-supplied clock. Returns true (and the
 * caller must finalize) exactly when a live attempt's authoritative
 * deadline has passed. A null `deadlineAt` means the attempt has not been
 * started yet (no deadline to have passed).
 */
export function isPastDeadline(attempt: Pick<ExaminationAttempt, 'deadlineAt'>): boolean {
  return attempt.deadlineAt !== null && attempt.deadlineAt.getTime() <= Date.now();
}

/**
 * Brief §8 — the Examination/ExaminationVersion half of eligibility that
 * every attempt- and enrollment-creating path must re-check: the exam
 * must still be active, the version still published, and (brief §10)
 * "within its availability window." Throws with a specific reason on the
 * first violation, mirroring `validateBlueprint`'s "structured eligibility
 * results with specific reasons" requirement (the HTTP eligibility
 * endpoint catches and reports these instead of letting them bubble).
 */
export function assertExaminationDeliverable(
  examination: Pick<Examination, 'status'>,
  version: Pick<ExaminationVersion, 'status' | 'availabilityStart' | 'availabilityEnd'>,
): void {
  if (examination.status !== 'active') {
    throw new BadRequestException('This examination is not currently active.');
  }
  if (version.status !== 'published') {
    throw new BadRequestException('This examination has no published version available.');
  }
  const now = Date.now();
  if (version.availabilityStart && version.availabilityStart.getTime() > now) {
    throw new BadRequestException('This examination is not yet available.');
  }
  if (version.availabilityEnd && version.availabilityEnd.getTime() < now) {
    throw new BadRequestException('This examination is no longer available.');
  }
}

/** Resolves the exact academy-owned Examination + its *published* current version, or throws 404/400. Candidates never see a draft version (brief §12). */
export async function requirePublishedExamination(
  tx: Db,
  examinationId: string,
): Promise<{ examination: Examination; version: ExaminationVersion }> {
  const examination = await tx.examination.findFirst({
    where: { id: examinationId, deletedAt: null },
  });
  if (!examination) throw new NotFoundException('Examination not found.');
  // Not `currentVersionId`: that is the version being worked on, and starting
  // a new one must not take the published one away from candidates.
  const version = await tx.examinationVersion.findFirst({
    where: { examinationId, status: 'published' },
  });
  if (!version)
    throw new BadRequestException('This examination has no published version available.');
  return { examination, version };
}

/** Brief §16/§20: ownership re-asserted explicitly — never just "RLS happened to return a row." */
export function assertOwnedByCandidate(candidateId: string, ownerId: string): void {
  if (candidateId !== ownerId) {
    throw new ForbiddenException('This resource does not belong to you.');
  }
}
