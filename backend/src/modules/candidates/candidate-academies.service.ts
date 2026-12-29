import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AcademyMember, MembershipStatus, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import { UsersService } from '../identity/users.service';
import type { InviteCandidateDto } from './dto/invite-candidate.dto';

/**
 * Brief §7 — the Academy↔Candidate relationship. Deliberately reuses
 * `academy_members` (brief: "do not create a duplicate membership
 * system") rather than duplicating `MembershipService` (which is
 * staff-oriented: every read/write there now explicitly filters
 * `memberKind: 'staff'`, see MILESTONE_09_REPORT.md §2, so the two
 * services can never see each other's rows). A Candidate-kind row never
 * carries an academy-scope `user_roles` grant — the relationship is a
 * roster fact, not a permission grant, so `TenantGuard`'s membership
 * check (which looks at `user_roles`, not `academy_members`) correctly
 * never treats a pure Candidate as an Academy staff member.
 *
 * Approval model (brief §7: "Academy approving or rejecting a membership
 * request, where configured"): this milestone does not add a per-academy
 * "requires approval" toggle (no such field exists in the approved
 * design, and the brief hedges it as conditional) — self-join is always
 * immediate. `approve` is instead the always-useful counterpart to
 * `deactivate`: reactivating a previously deactivated candidate
 * membership. See MILESTONE_09_REPORT.md §3 for the full writeup.
 */
export interface ListCandidatesQuery extends PaginationQueryDto {
  status?: MembershipStatus;
}

@Injectable()
export class CandidateAcademiesService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  async list(actorUserId: string, academyId: string, query: ListCandidatesQuery) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const where = {
        academyId,
        memberKind: 'candidate' as const,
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

  async getById(actorUserId: string, academyId: string, candidateUserId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const member = await this.requireCandidateMember(tx, academyId, candidateUserId);
      return member;
    });
  }

  /** Brief §7: "Academy inviting a Candidate." Mirrors `MembershipService.invite`/`.add`, minus any role grant. */
  async invite(
    actorUserId: string,
    academyId: string,
    dto: InviteCandidateDto,
  ): Promise<AcademyMember> {
    const targetUserId = await this.resolveOrCreateUser(actorUserId, dto);

    const member = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const existing = await tx.academyMember.findUnique({
          where: {
            userId_academyId_memberKind: {
              userId: targetUserId,
              academyId,
              memberKind: 'candidate',
            },
          },
        });
        if (existing && existing.status !== 'removed') {
          throw new ConflictException('This candidate is already associated with this academy.');
        }
        const data = {
          status: 'active' as const,
          memberKind: 'candidate' as const,
          invitationStatus: 'invited' as const,
          invitedByUserId: actorUserId,
          joinedAt: null,
          note: dto.note,
          deletedAt: null,
        };
        if (existing) {
          return tx.academyMember.update({
            where: {
              userId_academyId_memberKind: {
                userId: targetUserId,
                academyId,
                memberKind: 'candidate',
              },
            },
            data,
          });
        }
        return tx.academyMember.create({ data: { userId: targetUserId, academyId, ...data } });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'academy.candidate.invite',
      targetType: 'user',
      targetId: targetUserId,
      academyId,
      metadata: { email: dto.email },
    });

    return member;
  }

  /** Brief §7: "Candidate joining an Academy" — self-initiated, immediate (see this file's header note on the approval model). */
  async selfJoin(candidateUserId: string, academyId: string): Promise<AcademyMember> {
    await this.requireActiveAcademy(academyId);

    // `academy_members`'s INSERT/UPDATE RLS policy requires academy_id
    // tenant context (only its SELECT policy has a self-match branch) —
    // setting it here is safe: this call is not itself permission-gated
    // (joining is deliberately open), so there is no authorization this
    // GUC could be used to bypass.
    const member = await this.tenantContext.withTenantContext(
      { userId: candidateUserId, academyId },
      async (tx) => {
        const existing = await tx.academyMember.findUnique({
          where: {
            userId_academyId_memberKind: {
              userId: candidateUserId,
              academyId,
              memberKind: 'candidate',
            },
          },
        });
        if (existing && existing.status !== 'removed') {
          throw new ConflictException('You are already associated with this academy.');
        }
        const data = {
          status: 'active' as const,
          memberKind: 'candidate' as const,
          invitationStatus: 'not_applicable' as const,
          invitedByUserId: null,
          joinedAt: new Date(),
          deletedAt: null,
        };
        if (existing) {
          return tx.academyMember.update({
            where: {
              userId_academyId_memberKind: {
                userId: candidateUserId,
                academyId,
                memberKind: 'candidate',
              },
            },
            data,
          });
        }
        return tx.academyMember.create({ data: { userId: candidateUserId, academyId, ...data } });
      },
    );

    await this.audit.record({
      actorUserId: candidateUserId,
      action: 'academy.candidate.self_join',
      targetType: 'user',
      targetId: candidateUserId,
      academyId,
    });

    return member;
  }

  /** Brief §7: "Candidate leaving an Academy." Terminal, like staff `remove` — never deletes the global user. */
  async selfLeave(candidateUserId: string, academyId: string): Promise<void> {
    await this.tenantContext.withTenantContext(
      { userId: candidateUserId, academyId },
      async (tx) => {
        const member = await tx.academyMember.findUnique({
          where: {
            userId_academyId_memberKind: {
              userId: candidateUserId,
              academyId,
              memberKind: 'candidate',
            },
          },
        });
        if (!member || member.memberKind !== 'candidate' || member.status === 'removed') {
          throw new NotFoundException('Academy relationship not found.');
        }
        await tx.academyMember.update({
          where: {
            userId_academyId_memberKind: {
              userId: candidateUserId,
              academyId,
              memberKind: 'candidate',
            },
          },
          data: { status: 'removed', deletedAt: new Date() },
        });
      },
    );

    await this.audit.record({
      actorUserId: candidateUserId,
      action: 'academy.candidate.self_leave',
      targetType: 'user',
      targetId: candidateUserId,
      academyId,
    });
  }

  /** Brief §7: "Academy approving... a membership request" — reactivates a deactivated candidate membership. */
  async approve(
    actorUserId: string,
    academyId: string,
    candidateUserId: string,
  ): Promise<AcademyMember> {
    return this.setStatus(actorUserId, academyId, candidateUserId, 'inactive', 'active', 'approve');
  }

  /** Brief §7: "Academy deactivating a Candidate's membership" — brief §6: never cascades to the global user or to any other academy's relationship. */
  async deactivate(
    actorUserId: string,
    academyId: string,
    candidateUserId: string,
  ): Promise<AcademyMember> {
    return this.setStatus(
      actorUserId,
      academyId,
      candidateUserId,
      'active',
      'inactive',
      'deactivate',
    );
  }

  async history(actorUserId: string, academyId: string, candidateUserId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      tx.auditLog.findMany({
        where: { academyId, OR: [{ targetId: candidateUserId }, { actorUserId: candidateUserId }] },
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  private async setStatus(
    actorUserId: string,
    academyId: string,
    candidateUserId: string,
    from: MembershipStatus,
    to: MembershipStatus,
    action: 'approve' | 'deactivate',
  ): Promise<AcademyMember> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const member = await this.requireCandidateMember(tx, academyId, candidateUserId);
        if (member.status !== from) {
          throw new BadRequestException(
            `Cannot ${action} a candidate membership whose current status is "${member.status}".`,
          );
        }
        return tx.academyMember.update({
          where: {
            userId_academyId_memberKind: {
              userId: candidateUserId,
              academyId,
              memberKind: 'candidate',
            },
          },
          data: { status: to },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: `academy.candidate.${action}`,
      targetType: 'user',
      targetId: candidateUserId,
      academyId,
    });

    return updated;
  }

  private async resolveOrCreateUser(actorUserId: string, dto: InviteCandidateDto): Promise<string> {
    if (dto.userId) {
      const user = await this.tenantPrisma.user.findUnique({ where: { id: dto.userId } });
      if (!user) throw new NotFoundException('No existing user matches that userId.');
      return user.id;
    }
    if (!dto.email) {
      throw new BadRequestException('Either userId or email is required.');
    }
    const { user } = await this.users.createPendingUser(actorUserId, {
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
    });
    return user.id;
  }

  private async requireActiveAcademy(academyId: string): Promise<void> {
    const academy = await this.tenantPrisma.academy.findFirst({
      where: { id: academyId, deletedAt: null },
    });
    if (!academy) throw new NotFoundException('Academy not found.');
    if (academy.status !== 'active') {
      throw new BadRequestException('This academy is not currently active.');
    }
  }

  private async requireCandidateMember(
    tx: Prisma.TransactionClient,
    academyId: string,
    candidateUserId: string,
  ): Promise<AcademyMember> {
    const member = await tx.academyMember.findUnique({
      where: {
        userId_academyId_memberKind: {
          userId: candidateUserId,
          academyId,
          memberKind: 'candidate',
        },
      },
    });
    if (!member || member.memberKind !== 'candidate') {
      throw new NotFoundException('Candidate membership not found.');
    }
    return member;
  }
}
