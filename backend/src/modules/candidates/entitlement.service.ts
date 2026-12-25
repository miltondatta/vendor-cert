import { Injectable, Logger } from '@nestjs/common';

/**
 * Brief §8: "Subscription and entitlement functionality belongs to a
 * later milestone... Define an entitlement-check interface... clearly
 * distinguish between unrestricted development/test access and
 * production entitlement enforcement... Do not automatically grant paid
 * access... Do not bypass entitlement checks silently."
 *
 * This is that interface boundary. `DATABASE_DESIGN.md §7`'s real
 * `entitlements` table (purchase/subscription/access-code/organization-
 * grant driven) is deferred to the commerce milestone — it does not exist
 * yet, so there is nothing real to check against. `EligibilityService`
 * calls this on every eligibility/enrollment/session-creation path, so
 * the wiring is already correct the day a real implementation lands here;
 * nothing about `EligibilityService` itself will need to change.
 *
 * Today this always returns `allowed: true` with `basis: 'unrestricted_dev_access'`
 * — loudly distinguishable in the response/audit trail from a real,
 * production entitlement grant, per the brief's explicit instruction not
 * to let this look like paid access was actually verified.
 */
export interface EntitlementCheckResult {
  allowed: boolean;
  basis: 'unrestricted_dev_access' | 'entitled' | 'not_entitled';
  reason?: string;
}

@Injectable()
export class EntitlementService {
  private readonly logger = new Logger(EntitlementService.name);
  private warned = false;

  async checkEntitlement(
    candidateId: string,
    examinationId: string,
  ): Promise<EntitlementCheckResult> {
    if (!this.warned) {
      this.logger.warn(
        'EntitlementService is running in unrestricted development/test mode — no real entitlement/subscription table exists yet (deferred to the commerce milestone). Every candidate currently passes this check.',
      );
      this.warned = true;
    }
    void candidateId;
    void examinationId;
    return { allowed: true, basis: 'unrestricted_dev_access' };
  }
}
