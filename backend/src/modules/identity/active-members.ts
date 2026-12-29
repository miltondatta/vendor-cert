import type { Prisma } from '@prisma/client';
import type { Tenant } from '../../common/security/keycloak-target';

/** An invitation counts as membership only once accepted. */
export const ACCEPTED = {
  in: ['not_applicable', 'accepted'],
} satisfies Prisma.EnumInvitationStatusFilter;

/**
 * Which of these users are active members of one organization right now. A
 * candidate roster entry is not membership, and neither is a membership
 * whose Keycloak groups are not in place yet.
 */
export async function activeMembers(
  tx: Prisma.TransactionClient,
  { academyId, corporateId }: Tenant,
  userIds: string[],
  /** Only for provisioning itself, which has to see members it is about to confirm. */
  { includeUnprovisioned = false } = {},
): Promise<Set<string>> {
  const where = {
    userId: { in: userIds },
    status: 'active' as const,
    deletedAt: null,
    invitationStatus: ACCEPTED,
    ...(includeUnprovisioned ? {} : { provisioningStatus: { not: 'pending' as const } }),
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

/**
 * Call in the transaction that changes someone's roles or membership, and
 * push to Keycloak after it commits. Until Keycloak confirms, the person
 * has no access to this organization; IdentitySyncService retries.
 */
export async function requestProvisioning(
  tx: Prisma.TransactionClient,
  tenant: Tenant,
  userId: string,
  keycloakConnected: boolean,
): Promise<void> {
  await updateMemberships(tx, tenant, userId, {
    provisioningStatus: keycloakConnected ? 'pending' : 'not_required',
    provisioningRequestedAt: new Date(),
    provisioningAttempts: 0,
  });
}

type ProvisioningColumns = Pick<
  Prisma.CorporateEmployeeUncheckedUpdateManyInput,
  'provisioningStatus' | 'provisioningRequestedAt' | 'provisioningAttempts'
>;

/** `onlyRequestedAt` limits the change to a request nobody has renewed since it was read. */
export async function updateMemberships(
  tx: Prisma.TransactionClient,
  { academyId, corporateId }: Tenant,
  userId: string,
  data: ProvisioningColumns,
  onlyRequestedAt?: Date,
): Promise<void> {
  const pending = onlyRequestedAt
    ? { provisioningStatus: 'pending' as const, provisioningRequestedAt: onlyRequestedAt }
    : {};
  if (academyId) {
    await tx.academyMember.updateMany({
      where: { userId, academyId, memberKind: 'staff', ...pending },
      data,
    });
  } else if (corporateId) {
    await tx.corporateEmployee.updateMany({ where: { userId, corporateId, ...pending }, data });
  }
}
