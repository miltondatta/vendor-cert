import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AcademyMember, MembershipStatus, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import { RoleAssignmentService } from '../identity/role-assignment.service';
import { newInvitationExpiry } from '../identity/invitation.constants';
import { UsersService } from '../identity/users.service';
import { EntitlementsService } from '../subscriptions/entitlements.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import type { AddMemberDto } from './dto/add-member.dto';
import type { InviteMemberDto } from './dto/invite-member.dto';
import type { UpdateMemberDto } from './dto/update-member.dto';

export interface ListMembersQuery extends PaginationQueryDto {
  status?: MembershipStatus;
}

/**
 * Brief §8. `academy_members` is RLS-protected (unlike `academies`
 * itself), so every read/write on it goes through
 * `TenantContextService.withTenantContext` — never `AdminPrismaService`
 * (that would bypass the exact RLS this module's own tests (§18) must
 * prove holds). A plain `TenantPrismaService` call is used only for the
 * one lookup against `users`, which carries no RLS of its own.
 */
@Injectable()
export class MembershipService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly users: UsersService,
    private readonly roleAssignment: RoleAssignmentService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async list(actorUserId: string, academyId: string, query: ListMembersQuery) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const where = {
        academyId,
        memberKind: 'staff' as const,
        ...(query.status ? { status: query.status } : {}),
      };
      const [data, total] = await Promise.all([
        tx.academyMember.findMany({
          where,
          skip,
          take,
          orderBy: { createdAt: 'desc' },
          include: {
            user: {
              select: { id: true, email: true, firstName: true, lastName: true, status: true },
            },
          },
        }),
        tx.academyMember.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  async getById(actorUserId: string, academyId: string, userId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const member = await tx.academyMember.findUnique({
        where: { userId_academyId_memberKind: { userId, academyId, memberKind: 'staff' } },
        include: {
          user: {
            select: { id: true, email: true, firstName: true, lastName: true, status: true },
          },
        },
      });
      if (!member || member.memberKind !== 'staff') {
        throw new NotFoundException('Academy member not found.');
      }
      const roles = await tx.userRole.findMany({
        where: { userId, academyId, status: 'active' },
        include: { role: true },
      });
      return {
        ...member,
        roles: roles.map((r) => ({ id: r.id, roleId: r.roleId, roleName: r.role.name })),
      };
    });
  }

  /** Brief §8: "Add an existing global user to an Academy" — never creates a new global identity. They join once they accept (InvitationsService). */
  async add(actorUserId: string, academyId: string, dto: AddMemberDto): Promise<AcademyMember> {
    await this.roleAssignment.assertMayGrant(actorUserId, dto.roleId, { academyId });
    const targetUserId = await this.resolveExistingUserId(dto.userId, dto.email);
    const member = await this.withStaffSeat(academyId, () =>
      this.upsertMembership(actorUserId, academyId, targetUserId, {
        title: dto.title,
        note: dto.note,
        invitationStatus: 'invited',
        invitedByUserId: actorUserId,
        invitationExpiresAt: newInvitationExpiry(),
        joinedAt: null,
      }),
    );

    if (dto.roleId) {
      await this.roleAssignment.assignTenantRole({
        actorUserId,
        targetUserId,
        roleId: dto.roleId,
        academyId,
      });
    }

    await this.audit.record({
      actorUserId,
      action: 'academy.member.add',
      targetType: 'user',
      targetId: targetUserId,
      academyId,
      metadata: { roleId: dto.roleId },
    });

    return member;
  }

  /** Brief §8: "Invite a new user through the configured identity provider" — see InviteMemberDto's doc comment for the documented gap (no real Keycloak admin call). */
  async invite(
    actorUserId: string,
    academyId: string,
    dto: InviteMemberDto,
  ): Promise<AcademyMember> {
    await this.roleAssignment.assertMayGrant(actorUserId, dto.roleId, { academyId });
    const { user } = await this.users.createPendingUser(actorUserId, {
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
    });

    const member = await this.withStaffSeat(academyId, () =>
      this.upsertMembership(actorUserId, academyId, user.id, {
        title: dto.title,
        note: undefined,
        invitationStatus: 'invited',
        invitedByUserId: actorUserId,
        invitationExpiresAt: newInvitationExpiry(),
        joinedAt: null,
      }),
    );

    if (dto.roleId) {
      await this.roleAssignment.assignTenantRole({
        actorUserId,
        targetUserId: user.id,
        roleId: dto.roleId,
        academyId,
      });
    }

    await this.audit.record({
      actorUserId,
      action: 'academy.member.invite',
      targetType: 'user',
      targetId: user.id,
      academyId,
      metadata: { email: dto.email, roleId: dto.roleId },
    });

    return member;
  }

  async update(
    actorUserId: string,
    academyId: string,
    userId: string,
    dto: UpdateMemberDto,
  ): Promise<AcademyMember> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        await this.requireMember(tx, academyId, userId);
        await this.roleAssignment.assertCanEditMember(tx, actorUserId, userId, { academyId });
        return tx.academyMember.update({
          where: { userId_academyId_memberKind: { userId, academyId, memberKind: 'staff' } },
          data: { ...dto },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'academy.member.update',
      targetType: 'user',
      targetId: userId,
      academyId,
      metadata: { fields: Object.keys(dto) },
    });

    return updated;
  }

  async setStatus(
    actorUserId: string,
    academyId: string,
    userId: string,
    action: 'deactivate' | 'reactivate',
    reason?: string,
  ): Promise<AcademyMember> {
    const transitions: Record<typeof action, { from: MembershipStatus; to: MembershipStatus }> = {
      deactivate: { from: 'active', to: 'inactive' },
      reactivate: { from: 'inactive', to: 'active' },
    };
    const transition = transitions[action];

    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const member = await this.requireMember(tx, academyId, userId);
        await this.roleAssignment.assertCanChangeMember(
          tx,
          actorUserId,
          userId,
          { academyId },
          action === 'deactivate',
        );
        if (member.status !== transition.from) {
          throw new BadRequestException(
            `Cannot ${action} a membership whose current status is "${member.status}".`,
          );
        }
        return tx.academyMember.update({
          where: { userId_academyId_memberKind: { userId, academyId, memberKind: 'staff' } },
          data: { status: transition.to },
        });
      },
    );

    await this.roleAssignment.pushMembership(userId, { academyId });
    await this.audit.record({
      actorUserId,
      action: `academy.member.${action}`,
      targetType: 'user',
      targetId: userId,
      academyId,
      metadata: { reason },
    });

    return updated;
  }

  /**
   * Brief §8: "Removing a membership must not delete the global user" —
   * only this row changes, never `users`. The membership and every role in
   * this academy end in one transaction, or not at all.
   */
  async remove(
    actorUserId: string,
    academyId: string,
    userId: string,
    reason?: string,
  ): Promise<void> {
    const removedRoles = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const member = await this.requireMember(tx, academyId, userId);
        await this.roleAssignment.assertCanChangeMember(
          tx,
          actorUserId,
          userId,
          { academyId },
          true,
        );
        if (member.status === 'removed') {
          throw new BadRequestException('This membership has already been removed.');
        }
        await tx.academyMember.update({
          where: { userId_academyId_memberKind: { userId, academyId, memberKind: 'staff' } },
          data: {
            status: 'removed',
            deletedAt: new Date(),
            ...(member.invitationStatus === 'invited' ? { invitationStatus: 'revoked' } : {}),
          },
        });
        return this.roleAssignment.removeAllTenantRoles(tx, userId, { academyId });
      },
    );
    await this.roleAssignment.reportRemoved(actorUserId, userId, { academyId }, removedRoles);

    await this.releaseStaffSeat(academyId);

    await this.audit.record({
      actorUserId,
      action: 'academy.member.remove',
      targetType: 'user',
      targetId: userId,
      academyId,
      metadata: { reason, revokedRoleCount: removedRoles.length },
    });
  }

  async history(actorUserId: string, academyId: string, userId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      tx.auditLog.findMany({
        where: {
          academyId,
          OR: [{ targetId: userId }, { actorUserId: userId }],
        },
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  /** `users` carries no RLS (Milestone 03's schema header comment) — a direct `TenantPrismaService` lookup, no tenant context needed. */
  private async resolveExistingUserId(
    userId: string | undefined,
    email: string | undefined,
  ): Promise<string> {
    const user = userId
      ? await this.tenantPrisma.user.findUnique({ where: { id: userId } })
      : await this.tenantPrisma.user.findUnique({ where: { email: email?.trim().toLowerCase() } });
    if (!user) {
      throw new NotFoundException(
        'No existing user matches that userId/email — use the invitations endpoint to invite a new user.',
      );
    }
    return user.id;
  }

  /**
   * Brief §9 example — "Academy staff accounts" quota. Checked/consumed
   * for every genuinely new OR reactivated active membership (both
   * represent one occupied seat); released 1:1 in `remove()`. Fails open
   * (same `unrestricted_dev_access`-style precedent as
   * `candidates/entitlement.service.ts`) for an Academy with no
   * subscription record at all. `consumeQuota` runs *before* the
   * membership write so a quota-exhausted Academy never gets a partially
   * created row; if the write itself then fails (e.g. "already a
   * member"), the seat is released back immediately.
   */
  private async withStaffSeat<T>(academyId: string, fn: () => Promise<T>): Promise<T> {
    const subscriber = { subscriberType: 'academy' as const, subscriberId: academyId };
    const subscription = await this.entitlements.resolveActiveSubscription(subscriber);
    if (!subscription) {
      return fn();
    }
    await this.entitlements.consumeQuota(subscriber, FEATURE_KEYS.ACADEMY_STAFF_ACCOUNTS);
    try {
      return await fn();
    } catch (err) {
      await this.entitlements.releaseQuota(subscriber, FEATURE_KEYS.ACADEMY_STAFF_ACCOUNTS);
      throw err;
    }
  }

  private async releaseStaffSeat(academyId: string): Promise<void> {
    const subscriber = { subscriberType: 'academy' as const, subscriberId: academyId };
    const subscription = await this.entitlements.resolveActiveSubscription(subscriber);
    if (!subscription) {
      return;
    }
    await this.entitlements.releaseQuota(subscriber, FEATURE_KEYS.ACADEMY_STAFF_ACCOUNTS);
  }

  private async upsertMembership(
    actorUserId: string,
    academyId: string,
    userId: string,
    data: {
      title?: string;
      note?: string;
      invitationStatus: 'invited';
      invitedByUserId: string;
      invitationExpiresAt: Date;
      joinedAt: null;
    },
  ): Promise<AcademyMember> {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const existing = await tx.academyMember.findUnique({
        where: { userId_academyId_memberKind: { userId, academyId, memberKind: 'staff' } },
      });
      if (existing && existing.status !== 'removed') {
        throw new ConflictException('This user is already a member of this academy.');
      }
      if (existing) {
        return tx.academyMember.update({
          where: { userId_academyId_memberKind: { userId, academyId, memberKind: 'staff' } },
          data: { ...data, status: 'active', memberKind: 'staff', deletedAt: null },
        });
      }
      return tx.academyMember.create({
        data: { userId, academyId, status: 'active', memberKind: 'staff', ...data },
      });
    });
  }

  private async requireMember(
    tx: Prisma.TransactionClient,
    academyId: string,
    userId: string,
  ): Promise<AcademyMember> {
    const member = await tx.academyMember.findUnique({
      where: { userId_academyId_memberKind: { userId, academyId, memberKind: 'staff' } },
    });
    if (!member || member.memberKind !== 'staff') {
      throw new NotFoundException('Academy member not found.');
    }
    return member;
  }
}
