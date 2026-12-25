import { BadRequestException, Injectable } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { isLiveAttemptStatus, requirePublishedExamination } from './candidate-access';
import { EntitlementService } from './entitlement.service';

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
  examinationId: string;
  examinationVersionId: string | null;
  maxAttempts: number | null;
  attemptsUsed: number;
  retakeEligible: boolean;
  hasActiveSession: boolean;
}

/**
 * Brief §8. Every check here returns a *reason*, never throws — this is
 * the one place in the module that reports "why not," rather than
 * rejecting outright; `EnrollmentsService`/`ExaminationSessionsService`
 * call this same logic (via `assertEligible`) and *do* throw, using the
 * first reason as the exception message, so the two surfaces can never
 * drift apart.
 *
 * Membership/entitlement note: the approved design has no per-examination
 * "requires an Academy relationship" or "requires a paid entitlement"
 * flag, so neither is enforced as a hard gate this milestone (brief: "Do
 * not invent subscription rules... do not bypass entitlement checks
 * silently" — the entitlement check *is* made, via `EntitlementService`,
 * it just always currently passes in its documented unrestricted mode).
 */
@Injectable()
export class EligibilityService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly entitlements: EntitlementService,
  ) {}

  async check(candidateId: string, examinationId: string): Promise<EligibilityResult> {
    const reasons: string[] = [];

    const user = await this.tenantPrisma.user.findUnique({ where: { id: candidateId } });
    if (!user || user.status !== 'active') {
      reasons.push('Candidate account is not active.');
    }

    const profile = await this.tenantContext.withTenantContext({ userId: candidateId }, (tx) =>
      tx.candidateProfile.findUnique({ where: { userId: candidateId } }),
    );
    if (profile?.status === 'deactivated') {
      reasons.push('Candidate profile has been deactivated.');
    }

    const result = await this.tenantContext.withTenantContext(
      { userId: candidateId },
      async (tx) => {
        let examinationVersionId: string | null = null;
        let maxAttempts: number | null = null;
        let retakeEligible = true;

        try {
          const { examination, version } = await requirePublishedExamination(tx, examinationId);
          examinationVersionId = version.id;
          maxAttempts = version.maxAttempts;
          retakeEligible = version.retakeEligible;

          if (examination.status !== 'active') {
            reasons.push('This examination is not currently active.');
          }
          if (version.status !== 'published') {
            reasons.push('This examination has no published version available.');
          }
          const now = Date.now();
          if (version.availabilityStart && version.availabilityStart.getTime() > now) {
            reasons.push('This examination is not yet available.');
          }
          if (version.availabilityEnd && version.availabilityEnd.getTime() < now) {
            reasons.push('This examination is no longer available.');
          }
        } catch {
          reasons.push('Examination not found or has no published version.');
        }

        const attemptsUsed = await tx.examinationAttempt.count({
          where: { candidateId, examinationId },
        });
        if (maxAttempts !== null && attemptsUsed >= maxAttempts) {
          reasons.push(`Maximum attempts (${maxAttempts}) already used.`);
        }
        if (attemptsUsed > 0 && !retakeEligible) {
          reasons.push('This examination does not allow retakes.');
        }

        const liveAttempts = await tx.examinationAttempt.findMany({
          where: { candidateId, examinationId },
          select: { status: true },
        });
        // Deliberately not pushed into `reasons`/`eligible`: a candidate
        // with one live session is still "eligible" for the exam in
        // general — they just cannot open a *second* one, which
        // `ExaminationSessionsService.create` enforces directly (409,
        // not a 400 eligibility rejection). `hasActiveSession` is
        // reported below purely as an informational flag for UI use.
        const hasActiveSession = liveAttempts.some((a) => isLiveAttemptStatus(a.status));

        return {
          examinationVersionId,
          maxAttempts,
          attemptsUsed,
          retakeEligible,
          hasActiveSession,
        };
      },
    );

    const entitlement = await this.entitlements.checkEntitlement(candidateId, examinationId);
    if (!entitlement.allowed) {
      reasons.push(entitlement.reason ?? 'No valid entitlement for this examination.');
    }

    return {
      eligible: reasons.length === 0,
      reasons,
      examinationId,
      ...result,
    };
  }

  /** Brief §10 — the standalone availability/scheduling surface, distinct from eligibility (no candidate-specific reasoning, just the version's own configured window/policy). */
  async availability(candidateId: string, examinationId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const { version } = await requirePublishedExamination(tx, examinationId);
      return {
        examinationId,
        examinationVersionId: version.id,
        availabilityStart: version.availabilityStart,
        availabilityEnd: version.availabilityEnd,
        enrollmentDeadline: version.enrollmentDeadline,
        totalDurationMinutes: version.totalDurationMinutes,
        maxAttempts: version.maxAttempts,
        retakeEligible: version.retakeEligible,
      };
    });
  }

  /** Throwing counterpart used by the mutating services — the first reason becomes the 400 message. */
  async assertEligible(candidateId: string, examinationId: string): Promise<EligibilityResult> {
    const result = await this.check(candidateId, examinationId);
    if (!result.eligible) {
      throw new BadRequestException(result.reasons[0] ?? 'Not eligible for this examination.');
    }
    return result;
  }
}
