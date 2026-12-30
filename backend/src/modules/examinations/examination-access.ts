import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type {
  Examination,
  ExaminationQuestionPool,
  ExaminationVersion,
  Prisma,
  QuestionType,
} from '@prisma/client';

/**
 * Shared, dependency-free lookups used by every service in this module —
 * plain functions (not an injectable service) so none of
 * `ExaminationsService`/`ExaminationBlueprintsService`/
 * `ExaminationSectionsService`/`ExaminationAllocationsService` need to
 * depend on one another just to re-check ownership; each already runs
 * inside the same RLS-scoped transaction (`tx`), so these are a thin,
 * explicit second check on top of RLS, not a replacement for it.
 */

export type Db = Prisma.TransactionClient;

/** Thrown as 404, not 403 — same information-hiding convention as every other module. */
export async function requireExamination(
  tx: Db,
  academyId: string,
  examinationId: string,
): Promise<Examination> {
  const examination = await tx.examination.findFirst({
    where: { id: examinationId, academyId, deletedAt: null },
  });
  if (!examination) throw new NotFoundException('Examination not found.');
  return examination;
}

export async function requireVersion(
  tx: Db,
  academyId: string,
  examinationId: string,
  versionId: string,
): Promise<ExaminationVersion> {
  await requireExamination(tx, academyId, examinationId);
  const version = await tx.examinationVersion.findFirst({
    where: { id: versionId, examinationId },
  });
  if (!version) throw new NotFoundException('Blueprint (examination version) not found.');
  return version;
}

/** The states whose content may change. From submission on it is what was reviewed. */
export const EDITABLE: readonly ExaminationVersion['status'][] = ['draft', 'changes_requested'];

export function assertVersionEditable(version: Pick<ExaminationVersion, 'status'>): void {
  if (EDITABLE.includes(version.status)) return;
  throw new BadRequestException(
    version.status === 'in_review'
      ? 'This version is being reviewed and cannot be changed. Withdraw it from review first.'
      : `This version is "${version.status}" and can no longer be changed. Start a new version instead.`,
  );
}

/**
 * Reads the examination and holds it until the transaction ends, so that
 * two people cannot change, review or publish it at the same moment.
 */
export async function lockExamination(
  tx: Db,
  academyId: string,
  examinationId: string,
): Promise<Examination> {
  await tx.$queryRaw`SELECT id FROM examinations WHERE id = ${examinationId} AND academy_id = ${academyId} FOR UPDATE`;
  return requireExamination(tx, academyId, examinationId);
}

/** Refuses a change that was prepared on an older state than the stored one. */
export function assertUnchanged(row: { updatedAt: Date }, expectedUpdatedAt?: string): void {
  if (expectedUpdatedAt && new Date(expectedUpdatedAt).getTime() !== row.updatedAt.getTime()) {
    throw new ConflictException(
      'Someone else changed this examination in the meantime. Reload it and try again.',
    );
  }
}

/** The start of every change to an examination's content. */
export async function openForEditing(
  tx: Db,
  academyId: string,
  examinationId: string,
  versionId: string,
  expectedUpdatedAt?: string,
): Promise<ExaminationVersion> {
  const examination = await lockExamination(tx, academyId, examinationId);
  const version = await requireVersion(tx, academyId, examinationId, versionId);
  if (examination.status === 'archived') {
    throw new BadRequestException('This examination is archived and cannot be changed.');
  }
  assertVersionEditable(version);
  if (examination.currentVersionId !== versionId) {
    throw new BadRequestException('Only the latest version can be changed.');
  }
  assertUnchanged(version, expectedUpdatedAt);
  return version;
}

/** A change to sections or questions is a change to the version: whoever has the old state open is told. */
export async function touchVersion(tx: Db, versionId: string): Promise<void> {
  await tx.examinationVersion.update({
    where: { id: versionId },
    data: { updatedAt: new Date() },
  });
}

/**
 * Candidate questions a rule-based pool could draw from: published, owned
 * by this academy or platform-shared, matching the rule's bank/domain/
 * difficulty/type/tag filters, and not already manually (or by another
 * pool's prior resolution) pinned into this same blueprint version.
 */
export async function countEligiblePoolCandidates(
  tx: Db,
  academyId: string,
  pool: Pick<ExaminationQuestionPool, 'bankIds' | 'domainTags' | 'difficulties' | 'types' | 'tags'>,
  examinationVersionId: string,
  /** The types the section allows; empty means any. */
  allowedTypes: QuestionType[] = [],
): Promise<string[]> {
  const types = pool.types.length
    ? pool.types.filter((type) => !allowedTypes.length || allowedTypes.includes(type))
    : allowedTypes;
  if (pool.types.length && !types.length) return [];
  const alreadyAllocated = await tx.examinationQuestion.findMany({
    where: { examinationVersionId },
    select: { questionId: true },
  });
  const excludeIds = alreadyAllocated.map((a) => a.questionId);

  const where: Record<string, unknown> = {
    bankId: { in: pool.bankIds },
    status: 'published',
    deletedAt: null,
    OR: [{ academyId }, { academyId: null }],
    ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}),
    ...(types.length ? { type: { in: types } } : {}),
    ...(pool.domainTags.length ? { domainTag: { in: pool.domainTags } } : {}),
  };
  const currentVersionFilters: Record<string, unknown> = {};
  if (pool.difficulties.length) currentVersionFilters.difficulty = { in: pool.difficulties };
  if (pool.tags.length) currentVersionFilters.tags = { hasSome: pool.tags };
  if (Object.keys(currentVersionFilters).length) {
    where.currentVersion = { is: currentVersionFilters };
  }

  const candidates = await tx.question.findMany({ where, select: { id: true } });
  return candidates.map((c) => c.id);
}
