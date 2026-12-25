import { BadRequestException, NotFoundException } from '@nestjs/common';
import type {
  Examination,
  ExaminationQuestionPool,
  ExaminationVersion,
  Prisma,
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

/** Mirrors the DB trigger's own lock condition, for a clean app-level error instead of a raw Postgres exception. */
export function assertVersionEditable(version: ExaminationVersion): void {
  if (['published', 'superseded', 'archived'].includes(version.status)) {
    throw new BadRequestException(
      `This blueprint's version is "${version.status}" and can no longer be edited — clone it to start a new revision.`,
    );
  }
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
): Promise<string[]> {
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
    ...(pool.types.length ? { type: { in: pool.types } } : {}),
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
