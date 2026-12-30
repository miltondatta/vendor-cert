import type { Examination, ExaminationVersion } from '@prisma/client';
import { unreviewedVersions } from '../../common/security/separation-of-duties';
import type { Db } from './examination-access';

/**
 * Everyone who had a hand in what is up for review: the authors, and whoever
 * changed the settings, sections or questions of a version that nobody has
 * approved yet. The changes are read from the audit log, which each of them
 * must write to succeed.
 */
export async function preparedBy(
  tx: Db,
  examination: Examination,
  version: ExaminationVersion,
): Promise<Set<string>> {
  const history = await tx.examinationVersion.findMany({
    where: { examinationId: examination.id },
    select: { id: true, previousVersionId: true, authorId: true, status: true },
  });
  const open = unreviewedVersions(history, version.id);
  const changes = await tx.auditLog.findMany({
    where: {
      academyId: examination.academyId,
      OR: open.map(({ id }) => ({ metadata: { path: ['blueprintId'], equals: id } })),
    },
    select: { actorUserId: true },
    distinct: ['actorUserId'],
  });
  return new Set([
    examination.authorId,
    version.authorId,
    ...open.map((v) => v.authorId),
    ...changes.flatMap(({ actorUserId }) => actorUserId ?? []),
  ]);
}
