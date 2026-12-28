import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RoleScope } from '@prisma/client';
import type { AuthorizationContext, PermissionScope } from './authorization-context';
import {
  KeycloakAuthorizationService,
  type AccessDecision,
} from './keycloak-authorization.service';
import { scopeOf } from './permission-resolution.service';

export type DiscrepancyCategory =
  /** Keycloak would allow what is refused today. Blocks cutover: it would expand access. */
  | 'would_expand_access'
  | 'missing_realm_role'
  | 'missing_group_membership'
  | 'missing_permission'
  /** Today's guard ignores membership status; the target does not (SEC-03, SEC-04, SEC-14). */
  | 'membership_not_active'
  | 'organization_state'
  | 'scope_mismatch';

export interface ShadowObservation {
  userId: string;
  context: AuthorizationContext | undefined;
  permission: string;
  scope: PermissionScope;
  /** What the live guards decided from `user_roles`. */
  databaseAllowed: boolean;
}

export function categorize(
  databaseAllowed: boolean,
  decision: AccessDecision,
  scope: PermissionScope,
): DiscrepancyCategory | null {
  if (databaseAllowed === decision.allowed) return null;
  if (decision.allowed) return 'would_expand_access';
  switch (decision.reason) {
    case 'role_missing':
    case 'context_missing': {
      const kind = scopeOf(scope);
      return kind === RoleScope.academy || kind === RoleScope.corporate
        ? 'missing_group_membership'
        : 'missing_realm_role';
    }
    case 'membership_missing':
    case 'membership_inactive':
      return 'membership_not_active';
    case 'organization_unavailable':
      return 'organization_state';
    case 'permission_not_held':
      return 'missing_permission';
    default:
      return 'scope_mismatch';
  }
}

const REPEAT_WINDOW_MS = 10 * 60 * 1000;
const MAX_REMEMBERED = 5000;

/**
 * Compares each live decision with the one Keycloak claims would produce
 * and logs the differences. Observation only: it runs after the live
 * decision, returns nothing, and can neither delay, change nor fail a
 * request. Off unless AUTHORIZATION_SOURCE=shadow.
 */
@Injectable()
export class AuthorizationShadowService {
  private readonly logger = new Logger(AuthorizationShadowService.name);
  private readonly enabled: boolean;
  private readonly lastReported = new Map<string, number>();

  constructor(
    config: ConfigService,
    private readonly authorization: KeycloakAuthorizationService,
  ) {
    this.enabled = config.get<string>('auth.authorizationSource') === 'shadow';
  }

  observe(observation: ShadowObservation): void {
    if (!this.enabled) return;
    void this.compare(observation).catch((error: unknown) => {
      this.logger.warn({
        event: 'authorization.shadow.failed',
        error: error instanceof Error ? error.name : 'unknown',
      });
    });
  }

  private async compare({
    userId,
    context,
    permission,
    scope,
    databaseAllowed,
  }: ShadowObservation): Promise<void> {
    const decision = await this.authorization.decide(context, userId, permission, scope);
    const category = categorize(databaseAllowed, decision, scope);
    if (!category) return;

    const { academyId, corporateId } = scope;
    const key = [userId, academyId, corporateId, permission, category].join('|');
    if (!this.shouldReport(key)) return;

    // Internal ids and codes only: no token, email or claim value.
    const entry = {
      event: 'authorization.shadow.discrepancy',
      category,
      userId,
      academyId,
      corporateId,
      permission,
      databaseAllowed,
      keycloakAllowed: decision.allowed,
      keycloakReason: decision.reason,
      claimIssues: context?.issues ?? ['context_missing'],
    };
    if (category === 'would_expand_access') this.logger.error(entry);
    else this.logger.warn(entry);
  }

  /** One report per distinct difference per window, so one open browser tab cannot flood the log. */
  private shouldReport(key: string): boolean {
    const now = Date.now();
    const last = this.lastReported.get(key);
    if (last !== undefined && now - last < REPEAT_WINDOW_MS) return false;
    if (this.lastReported.size >= MAX_REMEMBERED) this.lastReported.clear();
    this.lastReported.set(key, now);
    return true;
  }
}
