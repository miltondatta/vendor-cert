import type { CorporateEmployee, Prisma } from '@prisma/client';
import { tenantScope, type Tenant } from '../../common/security/keycloak-target';
import { ACCEPTED } from '../identity/active-members';
import { INVITATION_TTL_MS, invitationExpired } from '../identity/invitation.constants';
import { personName } from '../identity/invitations.service';

type Tx = Prisma.TransactionClient;

/**
 * `academy_members` and `corporate_employees` hold the same membership
 * under slightly different words. This file is the only place that knows
 * the difference; everything above it speaks of these states.
 */
export const MEMBER_STATUSES = [
  'active',
  'suspended',
  'deactivated',
  'invited',
  'removed',
] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];
export const INVITATION_STATUSES = ['pending', 'accepted', 'expired', 'revoked'] as const;
export type InvitationState = (typeof INVITATION_STATUSES)[number];

const STORED = {
  academy: {
    active: 'active',
    suspended: 'suspended',
    deactivated: 'inactive',
    removed: 'removed',
  },
  corporate: {
    active: 'active',
    suspended: 'suspended',
    deactivated: 'inactive',
    removed: 'terminated',
  },
} as const;
const kind = (tenant: Tenant): 'academy' | 'corporate' =>
  tenantScope(tenant) === 'academy' ? 'academy' : 'corporate';

export const storedStatus = (
  tenant: Tenant,
  status: Exclude<MemberStatus, 'invited'>,
): CorporateEmployee['status'] => STORED[kind(tenant)][status] as CorporateEmployee['status'];

const PERSON = { select: { id: true, firstName: true, lastName: true, email: true } } as const;
const DETAILS = {
  user: {
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      status: true,
      emailVerifiedAt: true,
      deletedAt: true,
    },
  },
  invitedBy: PERSON,
  updatedBy: PERSON,
  invitationRole: { select: { id: true, name: true } },
} satisfies Prisma.CorporateEmployeeInclude;

export type MembershipRow = Prisma.CorporateEmployeeGetPayload<{ include: typeof DETAILS }>;

/** The two tables share every column used here, so one delegate type serves both. */
const table = (tx: Tx, tenant: Tenant): Tx['corporateEmployee'] =>
  tenant.academyId
    ? (tx.academyMember as unknown as Tx['corporateEmployee'])
    : tx.corporateEmployee;

type Where = Prisma.CorporateEmployeeWhereInput;
const inOrganization = (tenant: Tenant): Where =>
  tenant.academyId
    ? ({ academyId: tenant.academyId, memberKind: 'staff' } as Where)
    : { corporateId: tenant.corporateId };

export function findMembership(
  tx: Tx,
  tenant: Tenant,
  userId: string,
): Promise<MembershipRow | null> {
  return table(tx, tenant).findFirst({
    where: { ...inOrganization(tenant), userId },
    include: DETAILS,
  });
}

export async function findMemberships(
  tx: Tx,
  tenant: Tenant,
  where: Where,
  page: { skip: number; take: number },
  orderBy: Prisma.CorporateEmployeeOrderByWithRelationInput[],
): Promise<[MembershipRow[], number]> {
  const all: Where = { AND: [inOrganization(tenant), where] };
  return Promise.all([
    table(tx, tenant).findMany({ where: all, include: DETAILS, orderBy, ...page }),
    table(tx, tenant).count({ where: all }),
  ]);
}

export async function updateMembership(
  tx: Tx,
  tenant: Tenant,
  id: string,
  data: Prisma.CorporateEmployeeUncheckedUpdateInput,
): Promise<void> {
  await table(tx, tenant).update({ where: { id }, data });
}

/** Creates the membership, or starts the existing one over. There is only ever one per person. */
export async function writeInvitation(
  tx: Tx,
  tenant: Tenant,
  userId: string,
  existing: { id: string } | null,
  data: Omit<Prisma.CorporateEmployeeUncheckedUpdateInput, 'status'>,
): Promise<string> {
  // An invited academy member is "active" with an open invitation; see activeMembers.
  const status = tenant.academyId ? 'active' : 'invited';
  const row = { ...data, status, deletedAt: null } as Prisma.CorporateEmployeeUncheckedUpdateInput;
  if (existing) {
    await updateMembership(tx, tenant, existing.id, row);
    return existing.id;
  }
  const created = await table(tx, tenant).create({
    data: { ...row, ...tenant, userId } as Prisma.CorporateEmployeeUncheckedCreateInput,
  });
  return created.id;
}

const isAccepted = (row: Pick<MembershipRow, 'invitationStatus'>): boolean =>
  ACCEPTED.in.some((status) => status === row.invitationStatus);

export function invitationStateOf(
  row: Pick<MembershipRow, 'invitationStatus' | 'invitationExpiresAt' | 'createdAt' | 'deletedAt'>,
): InvitationState | null {
  switch (row.invitationStatus) {
    case 'not_applicable':
      return null;
    case 'invited':
      if (row.deletedAt) return 'revoked';
      return invitationExpired(row) ? 'expired' : 'pending';
    default:
      return row.invitationStatus;
  }
}

export function memberStatusOf(row: MembershipRow): MemberStatus {
  const status = row.status as string;
  if (row.deletedAt || status === 'removed' || status === 'terminated') return 'removed';
  if (!isAccepted(row)) return row.invitationStatus === 'revoked' ? 'removed' : 'invited';
  return status === 'inactive' ? 'deactivated' : (status as MemberStatus);
}

export function whereMemberStatus(tenant: Tenant, status: MemberStatus | undefined): Where {
  const accepted: Where = { deletedAt: null, invitationStatus: ACCEPTED };
  switch (status) {
    case undefined:
      return { ...accepted, status: { not: storedStatus(tenant, 'removed') } };
    case 'invited':
      return { deletedAt: null, invitationStatus: { in: ['invited', 'expired'] } };
    case 'removed':
      // Someone who never joined was not removed; they are in the invitation list.
      return { deletedAt: { not: null }, invitationStatus: ACCEPTED };
    default:
      return { ...accepted, status: storedStatus(tenant, status) };
  }
}

export function whereInvitationState(state: InvitationState | undefined, now = new Date()): Where {
  const legacyCutOff = new Date(now.getTime() - INVITATION_TTL_MS);
  const lapsed: Where = {
    OR: [
      { invitationExpiresAt: { lte: now } },
      { invitationExpiresAt: null, createdAt: { lte: legacyCutOff } },
    ],
  };
  switch (state) {
    case undefined:
      return { invitationStatus: { not: 'not_applicable' } };
    case 'pending':
      return { invitationStatus: 'invited', deletedAt: null, NOT: lapsed };
    case 'expired':
      return {
        OR: [
          { invitationStatus: 'expired' },
          { invitationStatus: 'invited', deletedAt: null, ...lapsed },
        ],
      };
    case 'accepted':
      return { invitationStatus: 'accepted' };
    case 'revoked':
      return {
        OR: [
          { invitationStatus: 'revoked' },
          { invitationStatus: 'invited', deletedAt: { not: null } },
        ],
      };
  }
}

export interface MemberView {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  title: string | null;
  status: MemberStatus;
  /** The account itself: a suspended account cannot use any membership. */
  accountActive: boolean;
  roles: { id: string; name: string }[];
  provisioning: { status: MembershipRow['provisioningStatus']; failedAttempts: number };
  statusReason: string | null;
  addedBy: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  activatedAt: Date | null;
  deactivatedAt: Date | null;
}

export const toMember = (
  row: MembershipRow,
  roles: { id: string; name: string }[],
): MemberView => ({
  membershipId: row.id,
  userId: row.userId,
  name: personName(row.user) as string,
  email: row.user.email,
  title: row.title,
  status: memberStatusOf(row),
  accountActive: row.user.status === 'active' && !row.user.deletedAt,
  roles,
  provisioning: { status: row.provisioningStatus, failedAttempts: row.provisioningAttempts },
  statusReason: row.statusReason,
  addedBy: personName(row.invitedBy),
  updatedBy: personName(row.updatedBy),
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  activatedAt: row.activatedAt ?? row.joinedAt,
  deactivatedAt: row.deactivatedAt,
});

export interface InvitationView {
  userId: string;
  name: string | null;
  email: string;
  roles: string[];
  status: InvitationState;
  invitedBy: string | null;
  createdAt: Date;
  expiresAt: Date | null;
  /** Null when no email has gone out, for example because the mail server refused it. */
  sentAt: Date | null;
  sendCount: number;
}

export const toInvitation = (row: MembershipRow, recordedRoles: string[]): InvitationView => ({
  userId: row.userId,
  name: [row.user.firstName, row.user.lastName].filter(Boolean).join(' ') || null,
  email: row.user.email,
  roles: [...new Set([...(row.invitationRole ? [row.invitationRole.name] : []), ...recordedRoles])],
  status: invitationStateOf(row) ?? 'accepted',
  invitedBy: personName(row.invitedBy),
  createdAt: row.createdAt,
  expiresAt: row.invitationExpiresAt,
  sentAt: row.invitationSentAt,
  sendCount: row.invitationSendCount,
});
