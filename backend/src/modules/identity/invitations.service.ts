import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { tenantScope, type Tenant } from '../../common/security/keycloak-target';
import { canManage } from '../../common/security/role-policy';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { requestProvisioning } from './active-members';
import { AssignmentAuthorityService } from './assignment-authority.service';
import { IdentitySyncService } from './identity-sync.service';
import { invitationExpired } from './invitation.constants';
import { KeycloakProvisioningService } from './keycloak-provisioning.service';

type Tx = Prisma.TransactionClient;

export interface PendingInvitation extends Tenant {
  id: string;
  organizationName: string;
  roles: string[];
  invitedBy: string | null;
  expiresAt: Date | null;
}

/** Only this is stored. The token is random, so a plain hash is enough. */
export const hashInvitationToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/**
 * An invitation is a membership row waiting for its owner. It is bound to
 * one VCS user, works once, and gives no access until accepted. Accepting
 * re-checks the inviter, so an invitation never outlives the authority it
 * was made with. The role is recorded, and sent to Keycloak, on acceptance.
 *
 * Uses `AdminPrismaService` because the invitee has no membership yet and
 * therefore no tenant context; every query is pinned to their own user id.
 */
@Injectable()
export class InvitationsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly authority: AssignmentAuthorityService,
    private readonly audit: AuditService,
    private readonly sync: IdentitySyncService,
    private readonly keycloak: KeycloakProvisioningService,
  ) {}

  async listOwn(userId: string): Promise<PendingInvitation[]> {
    const pending = { userId, invitationStatus: 'invited' as const, deletedAt: null };
    const members = await this.admin.academyMember.findMany({
      where: { ...pending, memberKind: 'staff', status: 'active' },
      include: { academy: { select: { name: true } }, ...INVITATION_DETAILS },
    });
    const employees = await this.admin.corporateEmployee.findMany({
      where: { ...pending, status: 'invited' },
      include: { corporate: { select: { legalName: true } }, ...INVITATION_DETAILS },
    });
    const rows = [
      ...members.map((row) => ({
        row,
        tenant: { academyId: row.academyId },
        name: row.academy.name,
      })),
      ...employees.map((row) => ({
        row,
        tenant: { corporateId: row.corporateId },
        name: row.corporate.legalName,
      })),
    ].filter(({ row }) => !invitationExpired(row));
    return Promise.all(
      rows.map(async ({ row, tenant, name }) => ({
        id: row.id,
        ...tenant,
        organizationName: name,
        roles: await this.rolesOffered(this.admin, userId, tenant, row.invitationRole),
        invitedBy: personName(row.invitedBy),
        expiresAt: row.invitationExpiresAt,
      })),
    );
  }

  /**
   * What the emailed link opens. The token only finds the invitation: the
   * caller has to be signed in as the person it was sent to, and accepting
   * is a separate step.
   */
  async findByToken(userId: string, token: string): Promise<PendingInvitation> {
    const where = { invitationTokenHash: hashInvitationToken(token) };
    const row =
      (await this.admin.academyMember.findUnique({ where })) ??
      (await this.admin.corporateEmployee.findUnique({ where }));
    if (!row) {
      throw new NotFoundException('This link is not valid. A newer email may have replaced it.');
    }
    if (row.userId !== userId) {
      throw new ForbiddenException(
        'This invitation was sent to a different email address. Sign in with that address.',
      );
    }
    if (row.invitationStatus === 'accepted' && !row.deletedAt) {
      throw new ConflictException('You have already accepted this invitation.');
    }
    if (
      row.invitationStatus === 'expired' ||
      (row.invitationStatus === 'invited' && !row.deletedAt && invitationExpired(row))
    ) {
      throw new GoneException('This invitation has expired. Ask for a new one.');
    }
    const own = (await this.listOwn(userId)).find(({ id }) => id === row.id);
    if (!own) throw new ConflictException('This invitation has already been used or withdrawn.');
    return own;
  }

  async accept(userId: string, invitationId: string): Promise<void> {
    const outcome = await this.admin.$transaction(async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (!user.emailVerifiedAt) {
        throw new ForbiddenException('Verify your email address before accepting an invitation.');
      }
      const invitation = await this.find(tx, userId, invitationId);
      await this.authority.lock(tx, invitation.tenant);
      // Read again now that nobody else can be changing it.
      const { row, tenant } = await this.find(tx, userId, invitationId);
      if (row.invitationStatus === 'expired') {
        throw new GoneException('This invitation has expired.');
      }
      if (row.invitationStatus !== 'invited') {
        throw new ConflictException('This invitation has already been used or withdrawn.');
      }
      if (invitationExpired(row)) {
        await this.settle(tx, tenant, row.id, { invitationStatus: 'expired' });
        return { tenant, refused: new GoneException('This invitation has expired.') };
      }
      const role = row.invitationRoleId
        ? await tx.role.findUnique({ where: { id: row.invitationRoleId } })
        : null;
      const offered = await this.rolesOffered(tx, userId, tenant, role);
      if (!(await this.inviterStillAuthorized(tx, row.invitedByUserId, offered, tenant))) {
        await this.settle(tx, tenant, row.id, { invitationStatus: 'revoked' });
        return {
          tenant,
          refused: new ConflictException('This invitation is no longer valid. Ask for a new one.'),
        };
      }
      await this.settle(tx, tenant, row.id, {
        invitationStatus: 'accepted',
        status: 'active',
        joinedAt: new Date(),
        activatedAt: new Date(),
      });
      if (role) {
        const assignment = { userId, roleId: role.id, ...tenant };
        const held = await tx.userRole.findFirst({ where: assignment });
        if (!held) await tx.userRole.create({ data: assignment });
      }
      await requestProvisioning(tx, tenant, userId, this.keycloak.enabled);
      return { tenant, refused: undefined, offered };
    });

    await this.audit.record({
      actorUserId: userId,
      action: outcome.refused ? 'invitation.refused' : 'invitation.accept',
      targetType: 'user',
      targetId: userId,
      ...outcome.tenant,
      metadata: outcome.refused
        ? { result: 'refused', reason: outcome.refused.message }
        : { result: 'success', next: { status: 'active', roles: outcome.offered } },
    });
    if (outcome.refused) throw outcome.refused;
    await this.sync.push({ userId, roles: [], organizations: [outcome.tenant] });
  }

  async decline(userId: string, invitationId: string): Promise<void> {
    const tenant = await this.admin.$transaction(async (tx) => {
      const { tenant: organization } = await this.find(tx, userId, invitationId);
      await this.authority.lock(tx, organization);
      const { row } = await this.find(tx, userId, invitationId);
      if (row.invitationStatus !== 'invited') {
        throw new ConflictException('This invitation has already been used or withdrawn.');
      }
      await this.settle(tx, organization, row.id, { invitationStatus: 'revoked' });
      return organization;
    });
    await this.audit.record({
      actorUserId: userId,
      action: 'invitation.decline',
      targetType: 'user',
      targetId: userId,
      ...tenant,
    });
  }

  /**
   * First sign-in of someone who was invited before they had an account:
   * signing in with the verified, invited address is their acceptance.
   * Expired or no longer authorized invitations are left closed.
   */
  async acceptOnFirstSignIn(userId: string): Promise<void> {
    for (const { id } of await this.listOwn(userId)) {
      try {
        await this.accept(userId, id);
      } catch (error) {
        if (!(error instanceof ConflictException) && !(error instanceof GoneException)) throw error;
      }
    }
  }

  private async find(tx: Tx, userId: string, id: string) {
    const member = await tx.academyMember.findFirst({
      where: { id, userId, memberKind: 'staff', status: { not: 'removed' }, deletedAt: null },
    });
    if (member) return { row: member, tenant: { academyId: member.academyId } as Tenant };
    const employee = await tx.corporateEmployee.findFirst({
      where: { id, userId, status: { not: 'terminated' }, deletedAt: null },
    });
    if (employee) return { row: employee, tenant: { corporateId: employee.corporateId } as Tenant };
    throw new NotFoundException('Invitation not found.');
  }

  private async settle(
    tx: Tx,
    tenant: Tenant,
    id: string,
    data: {
      invitationStatus: 'accepted' | 'expired' | 'revoked';
      status?: 'active';
      joinedAt?: Date;
      activatedAt?: Date;
    },
  ): Promise<void> {
    if (tenant.academyId) await tx.academyMember.update({ where: { id }, data });
    else await tx.corporateEmployee.update({ where: { id }, data });
  }

  private async inviterStillAuthorized(
    tx: Tx,
    inviterUserId: string | null,
    offeredRoles: string[],
    tenant: Tenant,
  ): Promise<boolean> {
    if (!inviterUserId) return false;
    return canManage(
      tenantScope(tenant),
      await this.authority.activeRoles(tx, inviterUserId, tenant),
      new Set(offeredRoles),
    );
  }

  /** Invitations made through the older endpoints recorded their role straight away. */
  private async rolesOffered(
    tx: Tx,
    userId: string,
    tenant: Tenant,
    invitationRole: { name: string } | null,
  ): Promise<string[]> {
    const recorded = await this.authority.recordedRoles(tx, userId, tenant);
    if (invitationRole) recorded.add(invitationRole.name);
    return [...recorded];
  }
}

const INVITATION_DETAILS = {
  invitationRole: { select: { name: true } },
  invitedBy: { select: { firstName: true, lastName: true, email: true } },
} satisfies Prisma.CorporateEmployeeInclude;

export function personName(
  person: { firstName: string | null; lastName: string | null; email: string } | null,
): string | null {
  if (!person) return null;
  return [person.firstName, person.lastName].filter(Boolean).join(' ') || person.email;
}
