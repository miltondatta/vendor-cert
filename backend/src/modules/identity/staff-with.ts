import type { Prisma } from '@prisma/client';
import { ACADEMY_ROLES } from '../../common/security/roles.catalogue';
import { activeMembers } from './active-members';

/** The active staff of this Academy whose role includes the permission. */
export async function staffWith(
  tx: Prisma.TransactionClient,
  academyId: string,
  permission: 'exam.grade' | 'exam.manage' | 'examination.publish',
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
