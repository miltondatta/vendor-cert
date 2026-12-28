import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '@prisma/client';
import type { Tenant } from '../../common/security/keycloak-target';
import { canManage, SUPER_ADMIN } from '../../common/security/role-policy';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { activeMembers } from './active-members';
import { AssignmentAuthorityService, ownerRole } from './assignment-authority.service';
import type { IdentityProviderOutcome } from './identity-sync.constants';
import { IdentitySyncService } from './identity-sync.service';

export type AccountAction =
  | 'edit'
  | 'activate'
  | 'deactivate'
  | 'suspend'
  | 'reactivate'
  | 'delete'
  | 'restore'
  | 'reset_password'
  | 'revoke_sessions';

/**
 * Soft deletion and recovery. Suspension and deactivation live in
 * UsersService.setStatus and follow the same rules.
 *
 * Deleting never removes a person: the row, their Keycloak identity and
 * everything that refers to them (examinations, certificates, purchases,
 * audit) stay. What ends is access: sign-in, sessions, roles, memberships
 * and open invitations, all in one transaction. The email address stays
 * taken, so the identity cannot be reused except through `restore`.
 */
@Injectable()
export class AccountLifecycleService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly authority: AssignmentAuthorityService,
    private readonly sync: IdentitySyncService,
  ) {}

  async softDelete(
    actorUserId: string,
    userId: string,
    reason: string,
  ): Promise<IdentityProviderOutcome> {
    const entry = { actorUserId, action: 'user.delete', targetType: 'user', targetId: userId };
    const roles = await this.audit.recordingRefusal(entry, () =>
      this.admin.$transaction(
        async (tx) => {
          await this.authority.lock(tx);
          const target = await tx.user.findUnique({ where: { id: userId } });
          if (!target) throw new NotFoundException('User not found.');
          const { actorRoles, targetRoles } = await this.authority.assertCanManage(
            tx,
            actorUserId,
            userId,
          );
          assertSuperAdmin(actorRoles, 'delete');
          if (target.deletedAt) throw new ConflictException('This account is already deleted.');
          if (targetRoles.has(SUPER_ADMIN)) {
            await this.authority.assertAnotherSuperAdmin(tx, userId);
          }

          const held = await tx.userRole.findMany({
            where: { userId, role: { scope: { not: 'candidate' } } },
            select: { academyId: true, corporateId: true, role: { select: { name: true } } },
          });
          const academies = await tx.academyMember.findMany({
            where: { userId, deletedAt: null, status: { not: 'removed' } },
            select: { academyId: true },
          });
          const corporates = await tx.corporateEmployee.findMany({
            where: { userId, deletedAt: null, status: { not: 'terminated' } },
            select: { corporateId: true },
          });
          // Always in the same order, so two deletions cannot deadlock.
          const academyIds = distinct([...held, ...academies].map((row) => row.academyId));
          const corporateIds = distinct([...held, ...corporates].map((row) => row.corporateId));
          const tenants: Tenant[] = [
            ...academyIds.map((academyId) => ({ academyId })),
            ...corporateIds.map((corporateId) => ({ corporateId })),
          ];
          for (const tenant of tenants) {
            await this.authority.lock(tx, tenant);
            const owns = (await this.authority.recordedRoles(tx, userId, tenant)).has(
              ownerRole(tenant),
            );
            if (owns && (await activeMembers(tx, tenant, [userId])).size > 0) {
              await this.authority.assertAnotherOwner(tx, userId, tenant);
            }
          }

          const open = { userId, invitationStatus: 'invited' as const };
          const revoked = { invitationStatus: 'revoked' as const };
          const invitations =
            (await tx.academyMember.updateMany({ where: open, data: revoked })).count +
            (await tx.corporateEmployee.updateMany({ where: open, data: revoked })).count;
          await tx.academyMember.updateMany({
            where: { userId, status: 'active' },
            data: { status: 'inactive' },
          });
          await tx.corporateEmployee.updateMany({
            where: { userId, status: { in: ['active', 'invited', 'suspended'] } },
            data: { status: 'inactive' },
          });
          await tx.userRole.deleteMany({
            where: { userId, role: { scope: { not: 'candidate' } } },
          });
          const now = new Date();
          await tx.user.update({
            where: { id: userId },
            data: {
              status: 'inactive',
              statusReason: reason,
              statusChangedAt: now,
              statusChangedBy: actorUserId,
              deletedAt: now,
              deletedBy: actorUserId,
              accessRevokedAt: now,
            },
          });
          const removed = held.map(({ academyId, corporateId, role }) => ({
            academyId: academyId ?? undefined,
            corporateId: corporateId ?? undefined,
            roleName: role.name,
          }));
          for (const { roleName, academyId, corporateId } of removed) {
            if (academyId || corporateId) continue;
            await this.audit.recordIn(tx, {
              ...entry,
              action: 'role.revoke',
              metadata: {
                roleName,
                scope: 'platform',
                privileged: true,
                reason: 'Account deleted',
              },
            });
          }
          await this.audit.recordIn(tx, {
            ...entry,
            metadata: {
              result: 'success',
              reason,
              previousStatus: target.status,
              rolesRemoved: removed,
              academyMembershipsEnded: academies.map((row) => row.academyId),
              corporateMembershipsEnded: corporates.map((row) => row.corporateId),
              invitationsRevoked: invitations,
            },
          });
          return removed;
        },
        { timeout: 20_000 },
      ),
    );
    return this.sync.push({ userId, roles, account: true, endSessions: true });
  }

  /**
   * Recovery policy (decision D7): a Super Admin only, and the account comes
   * back deactivated with no roles or active memberships. Activating it and
   * granting anything again are separate, audited decisions.
   */
  async restore(actorUserId: string, userId: string, reason: string): Promise<void> {
    const entry = { actorUserId, action: 'user.restore', targetType: 'user', targetId: userId };
    await this.audit.recordingRefusal(entry, () =>
      this.admin.$transaction(async (tx) => {
        await this.authority.lock(tx);
        const target = await tx.user.findUnique({ where: { id: userId } });
        if (!target) throw new NotFoundException('User not found.');
        const { actorRoles } = await this.authority.assertCanManage(tx, actorUserId, userId);
        assertSuperAdmin(actorRoles, 'restore');
        if (!target.deletedAt) throw new ConflictException('This account is not deleted.');
        await tx.user.update({
          where: { id: userId },
          data: {
            deletedAt: null,
            deletedBy: null,
            status: 'inactive',
            statusReason: reason,
            statusChangedAt: new Date(),
            statusChangedBy: actorUserId,
          },
        });
        await this.audit.recordIn(tx, { ...entry, metadata: { result: 'success', reason } });
      }),
    );
  }

  /** What this administrator may do to this account now. For showing buttons only: every operation decides again. */
  async allowedActions(actorUserId: string, target: User): Promise<AccountAction[]> {
    const signedUp = target.authProviderId !== null;
    if (actorUserId === target.id) return ['edit', 'revoke_sessions'];

    const actorRoles = await this.authority.activeRoles(this.admin, actorUserId);
    const targetRoles = await this.authority.recordedRoles(this.admin, target.id);
    if (!canManage('platform', actorRoles, targetRoles)) return [];
    const superAdmin = actorRoles.has(SUPER_ADMIN);
    if (target.deletedAt) return superAdmin ? ['restore'] : [];

    const actions: AccountAction[] = ['edit'];
    if (target.status === 'active') {
      if (signedUp) actions.push('reset_password');
      actions.push('deactivate', 'suspend');
    }
    if (target.status === 'inactive') actions.push('activate', 'suspend');
    if (target.status === 'pending') actions.push('suspend');
    if (target.status === 'suspended') actions.push('reactivate');
    if (signedUp) actions.push('revoke_sessions');
    if (superAdmin) actions.push('delete');
    return actions;
  }
}

function assertSuperAdmin(actorRoles: ReadonlySet<string>, verb: string): void {
  if (!actorRoles.has(SUPER_ADMIN)) {
    throw new ForbiddenException(`Only a Super Admin may ${verb} an account.`);
  }
}

const distinct = (ids: (string | null | undefined)[]): string[] =>
  [...new Set(ids.filter((id): id is string => Boolean(id)))].sort();
