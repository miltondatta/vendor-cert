import { ForbiddenException } from '@nestjs/common';

/**
 * Brief §10 "API Error Handling": a consistent, structured body whenever
 * an entitlement is unavailable — feature key, denial reason, current
 * limit/usage where appropriate, and whether an upgrade/admin action is
 * required. Never includes internal pricing or plan configuration beyond
 * what the subscriber's own resolved entitlement already is.
 */
export interface EntitlementDeniedBody {
  error: 'entitlement_denied';
  featureKey: string;
  reason: string;
  limit: number | null;
  usage: number | null;
  upgradeOrAdminActionRequired: boolean;
}

export class EntitlementDeniedException extends ForbiddenException {
  constructor(body: EntitlementDeniedBody) {
    super(body);
  }
}
