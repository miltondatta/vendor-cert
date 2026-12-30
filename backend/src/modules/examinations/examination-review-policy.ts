import type { Examination, ExaminationVersion } from '@prisma/client';
import { unreviewedVersions } from '../../common/security/separation-of-duties';
import { ACADEMY_ROLES } from '../../common/security/roles.catalogue';
import { activeMembers } from '../identity/active-members';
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

/** The active staff of this Academy whose role includes the permission. */
export async function staffWith(
  tx: Db,
  academyId: string,
  permission: 'exam.grade' | 'examination.publish',
): Promise<string[]> {
  const roles = ACADEMY_ROLES.filter((role) =>
    (role.permissions as readonly string[]).includes(permission),
  ).map((role) => role.name);
  const rows = await tx.userRole.findMany({
    where: {
      academyId,
      status: 'active',
      deletedAt: null,
      role: { scope: 'academy', type: 'system', name: { in: roles } },
      user: { status: 'active', deletedAt: null },
    },
    select: { userId: true },
  });
  const ids = [...new Set(rows.map((row) => row.userId))];
  const members = await activeMembers(tx, { academyId }, ids);
  return ids.filter((id) => members.has(id));
}
