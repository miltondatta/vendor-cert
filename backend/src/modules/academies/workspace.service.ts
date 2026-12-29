import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { SettingsService } from './settings.service';

/**
 * Brief §7: "Do not invent entitlements/business features that do not
 * exist yet." `features`/`stats` below report only what Milestones 02-05
 * actually implemented; everything else (examinations, candidates,
 * billing, ...) is returned as an explicit `available: false` entry, never
 * a fabricated zero or count.
 */
@Injectable()
export class WorkspaceService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly settings: SettingsService,
  ) {}

  async summary(actorUserId: string, academyId: string) {
    const academy = await this.tenantPrisma.academy.findUnique({ where: { id: academyId } });
    if (!academy) throw new NotFoundException('Academy not found.');

    const [memberCounts, settings] = await Promise.all([
      this.membershipCounts(actorUserId, academyId),
      this.settings.get(actorUserId, academyId),
    ]);

    return {
      academy: { id: academy.id, name: academy.name, status: academy.status },
      membership: memberCounts,
      settings: { language: settings.language, timezone: settings.timezone },
    };
  }

  async status(academyId: string) {
    const academy = await this.tenantPrisma.academy.findUnique({ where: { id: academyId } });
    if (!academy) throw new NotFoundException('Academy not found.');
    return { academyStatus: academy.status };
  }

  async membershipSummary(actorUserId: string, academyId: string) {
    return this.membershipCounts(actorUserId, academyId);
  }

  async recentActivities(actorUserId: string, academyId: string, limit = 20) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      tx.auditLog.findMany({
        where: { academyId },
        orderBy: { createdAt: 'desc' },
        take: Math.min(limit, 100),
      }),
    );
  }

  async stats(actorUserId: string, academyId: string) {
    const memberCounts = await this.membershipCounts(actorUserId, academyId);
    return {
      members: memberCounts,
      // Milestone 05 §7: not yet implemented in this backend — reported
      // explicitly as unavailable, never fabricated.
      examinations: { available: false, reason: 'Examination engine is not implemented yet.' },
      candidates: { available: false, reason: 'Candidate exam workflows are not implemented yet.' },
      certifications: {
        available: false,
        reason: 'Certification issuance is not implemented yet.',
      },
    };
  }

  private async membershipCounts(actorUserId: string, academyId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const [active, inactive, invited] = await Promise.all([
        tx.academyMember.count({ where: { academyId, memberKind: 'staff', status: 'active' } }),
        tx.academyMember.count({ where: { academyId, memberKind: 'staff', status: 'inactive' } }),
        tx.academyMember.count({
          where: { academyId, memberKind: 'staff', invitationStatus: 'invited' },
        }),
      ]);
      return { active, inactive, pendingInvitations: invited };
    });
  }
}
