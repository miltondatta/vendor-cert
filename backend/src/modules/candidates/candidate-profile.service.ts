import { Injectable, NotFoundException } from '@nestjs/common';
import type { CandidateProfile } from '@prisma/client';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { UpdateCandidateProfileDto } from './dto/update-candidate-profile.dto';

export interface CandidateProfileView {
  id: string;
  userId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  displayName: string | null;
  profileImageUrl: string | null;
  phone: string | null;
  country: string | null;
  preferredLanguage: string;
  timeZone: string | null;
  professionalBackground: string | null;
  status: CandidateProfile['status'];
  profileCompletionStatus: 'incomplete' | 'complete';
  createdAt: Date;
  updatedAt: Date;
}

const COMPLETION_REQUIRED = ['displayName', 'country', 'preferredLanguage'] as const;

/**
 * Brief §6. One-to-one with `users`; never duplicates a field already
 * global there (`email`/`firstName`/`lastName` are read straight off
 * `users`, which carries no RLS — Milestone 03's "Global" scope — so a
 * plain `TenantPrismaService` lookup is correct and needs no tenant
 * context, same precedent `MembershipService.resolveExistingUserId` set).
 * `CandidateProfile` itself is fully self-scoped RLS (migration
 * `20261225071326`), so every read/write on it goes through
 * `withTenantContext({ userId })` with no academy/corporate context at all.
 */
@Injectable()
export class CandidateProfileService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  /** "Create or initialize" (brief §6) — idempotent: returns the existing profile if one already exists. */
  async getOrInit(userId: string): Promise<CandidateProfileView> {
    const profile = await this.tenantContext.withTenantContext({ userId }, async (tx) => {
      const existing = await tx.candidateProfile.findUnique({ where: { userId } });
      if (existing) return existing;
      return tx.candidateProfile.create({ data: { userId } });
    });
    return this.toView(userId, profile);
  }

  async update(userId: string, dto: UpdateCandidateProfileDto): Promise<CandidateProfileView> {
    const profile = await this.tenantContext.withTenantContext({ userId }, async (tx) => {
      const existing = await tx.candidateProfile.findUnique({ where: { userId } });
      if (!existing) {
        return tx.candidateProfile.create({ data: { userId, ...dto } });
      }
      return tx.candidateProfile.update({ where: { userId }, data: { ...dto } });
    });

    await this.audit.record({
      actorUserId: userId,
      action: 'candidate.profile.update',
      targetType: 'candidate_profile',
      targetId: profile.id,
      metadata: { fields: Object.keys(dto) },
    });

    return this.toView(userId, profile);
  }

  /** Academies this candidate has a (candidate-kind) membership with — brief §6 "View associated Academies." */
  async myAcademies(userId: string) {
    return this.tenantContext.withTenantContext({ userId }, async (tx) => {
      const memberships = await tx.academyMember.findMany({
        where: { userId, memberKind: 'candidate' },
        orderBy: { createdAt: 'desc' },
        include: { academy: { select: { id: true, name: true, status: true } } },
      });
      return memberships.map((m) => ({
        academyId: m.academyId,
        academyName: m.academy.name,
        academyStatus: m.academy.status,
        status: m.status,
        invitationStatus: m.invitationStatus,
        joinedAt: m.joinedAt,
      }));
    });
  }

  private async toView(userId: string, profile: CandidateProfile): Promise<CandidateProfileView> {
    const user = await this.tenantPrisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');
    const complete = COMPLETION_REQUIRED.every((field) => Boolean(profile[field]));
    return {
      id: profile.id,
      userId: profile.userId,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      displayName: profile.displayName,
      profileImageUrl: profile.profileImageUrl,
      phone: profile.phone,
      country: profile.country,
      preferredLanguage: profile.preferredLanguage,
      timeZone: profile.timeZone,
      professionalBackground: profile.professionalBackground,
      status: profile.status,
      profileCompletionStatus: complete ? 'complete' : 'incomplete',
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }
}
