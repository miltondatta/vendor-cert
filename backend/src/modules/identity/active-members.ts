import type { Prisma } from '@prisma/client';
import type { Tenant } from '../../common/security/keycloak-target';

/** An invitation counts as membership only once accepted. */
export const ACCEPTED = {
  in: ['not_applicable', 'accepted'],
} satisfies Prisma.EnumInvitationStatusFilter;

/** Which of these users are active members of one organization right now. A candidate roster entry is not membership. */
export async function activeMembers(
  tx: Prisma.TransactionClient,
  { academyId, corporateId }: Tenant,
  userIds: string[],
): Promise<Set<string>> {
  const where = {
    userId: { in: userIds },
    status: 'active' as const,
    deletedAt: null,
    invitationStatus: ACCEPTED,
  };
  const rows = academyId
    ? await tx.academyMember.findMany({
        where: { ...where, academyId, memberKind: 'staff' },
        select: { userId: true },
      })
    : corporateId
      ? await tx.corporateEmployee.findMany({
          where: { ...where, corporateId },
          select: { userId: true },
        })
      : [];
  return new Set(rows.map((row) => row.userId));
}
