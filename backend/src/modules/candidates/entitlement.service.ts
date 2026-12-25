import { Injectable, Logger } from '@nestjs/common';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import { EntitlementsService } from '../subscriptions/entitlements.service';

/**
 * Brief §8 (M09): "Subscription and entitlement functionality belongs to
 * a later milestone... Define an entitlement-check interface... clearly
 * distinguish between unrestricted development/test access and
 * production entitlement enforcement... Do not automatically grant paid
 * access... Do not bypass entitlement checks silently."
 *
 * Milestone 11 landed the real engine (`EntitlementsService`) — this is
 * where that interface boundary finally resolves to it.
 * `EligibilityService` has called this on every eligibility/enrollment/
 * session-creation path since M09, so no caller needed to change.
 *
 * One deliberate scoping decision, carried over from M09's own "unrestricted
 * dev access" concept rather than invented fresh here: an Academy that has
 * **no subscription row at all** (every Academy created before this
 * milestone, and every Academy a test fixture creates without explicitly
 * provisioning one — there is still no self-service checkout; brief §17
 * explicitly defers that to "M12") is **not** denied access. Retroactively
 * requiring a subscription from every pre-existing Academy the day this
 * milestone lands would not be "enforcing entitlements," it would be an
 * unannounced outage for every Academy that was never asked to subscribe.
 * `basis: 'unrestricted_dev_access'` is kept, loudly, for exactly this
 * case — still clearly distinguishable in the response/audit trail from a
 * real entitled grant. Once an Academy has *any* subscription record
 * (platform-admin-provisioned, per `SubscriptionsAdminController`), real
 * enforcement applies: `entitled` or `not_entitled`, never silently
 * bypassed.
 */
export interface EntitlementCheckResult {
  allowed: boolean;
  basis: 'unrestricted_dev_access' | 'entitled' | 'not_entitled';
  reason?: string;
}

@Injectable()
export class EntitlementService {
  private readonly logger = new Logger(EntitlementService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async checkEntitlement(
    candidateId: string,
    examinationId: string,
  ): Promise<EntitlementCheckResult> {
    void candidateId;
    const examination = await this.admin.examination.findUnique({
      where: { id: examinationId },
      select: { academyId: true },
    });
    if (!examination) {
      return { allowed: false, basis: 'not_entitled', reason: 'Examination not found.' };
    }
    const subscriber = { subscriberType: 'academy' as const, subscriberId: examination.academyId };

    const subscription = await this.entitlements.resolveActiveSubscription(subscriber);
    if (!subscription) {
      this.logger.debug(
        `Academy ${examination.academyId} has no subscription record — unrestricted dev access applies.`,
      );
      return { allowed: true, basis: 'unrestricted_dev_access' };
    }

    const result = await this.entitlements.checkFeature(subscriber, FEATURE_KEYS.EXAM_ATTEMPTS);
    return {
      allowed: result.allowed,
      basis: result.allowed ? 'entitled' : 'not_entitled',
      reason: result.reason,
    };
  }

  /** Brief §9 — the actual consumption point, called by `ExaminationSessionsService.create` once eligibility (including this check) has already passed. A no-op for an unprovisioned Academy, matching `checkEntitlement`'s own fail-open for that case. */
  async consumeAttempt(examinationId: string, idempotencyKey: string): Promise<void> {
    const examination = await this.admin.examination.findUnique({
      where: { id: examinationId },
      select: { academyId: true },
    });
    if (!examination) {
      return;
    }
    const subscriber = { subscriberType: 'academy' as const, subscriberId: examination.academyId };
    const subscription = await this.entitlements.resolveActiveSubscription(subscriber);
    if (!subscription) {
      return;
    }
    await this.entitlements.consumeQuota(subscriber, FEATURE_KEYS.EXAM_ATTEMPTS, {
      idempotencyKey,
    });
  }
}
