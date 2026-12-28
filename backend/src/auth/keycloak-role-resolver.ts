import type { JWTPayload } from 'jose';
import {
  ACADEMY_ROLES,
  CANDIDATE_ROLE,
  CORPORATE_ROLES,
  PLATFORM_ROLES,
  type SystemRoleDefinition,
} from '../common/security/roles.catalogue';
import type { AuthorizationContext, ClaimIssue } from './authorization-context';

/**
 * The claim carrying full Keycloak group paths. Deliberately not `groups`:
 * Keycloak's built-in `microprofile-jwt` scope emits a `groups` claim that
 * holds *realm roles*, and the two must never be confused.
 */
export const GROUPS_CLAIM = 'vcs_groups';
export const ACADEMIES_ROOT = 'academies';
export const CORPORATES_ROOT = 'corporates';

const ORGANIZATION_ID = /^[A-Za-z0-9_-]{1,64}$/;

const byKeycloakName = (roles: readonly SystemRoleDefinition[]): ReadonlyMap<string, string> =>
  new Map(roles.map((role) => [role.keycloakName, role.name]));

const PLATFORM_BY_KEYCLOAK_NAME = byKeycloakName(PLATFORM_ROLES);
const ORGANIZATION_ROLES: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
  [ACADEMIES_ROOT, byKeycloakName(ACADEMY_ROLES)],
  [CORPORATES_ROOT, byKeycloakName(CORPORATE_ROLES)],
]);

export type ParsedGroup =
  | { kind: 'role'; root: string; organizationId: string; roleName: string }
  | { kind: 'ignored' }
  | { kind: 'issue'; issue: ClaimIssue };

/**
 * Strict: `/academies/{id}/{role}` or `/corporates/{id}/{role}`, exact case,
 * exactly three segments. A group outside those two trees is not ours and is
 * ignored silently; anything malformed inside them grants nothing.
 */
export function parseGroupPath(path: unknown): ParsedGroup {
  if (typeof path !== 'string') return { kind: 'issue', issue: 'group_path_malformed' };
  const [lead, root, organizationId, role, ...rest] = path.split('/');
  const roles = lead === '' ? ORGANIZATION_ROLES.get(root ?? '') : undefined;
  if (!roles) return { kind: 'ignored' };
  if (
    organizationId === undefined ||
    role === undefined ||
    rest.length > 0 ||
    !ORGANIZATION_ID.test(organizationId)
  ) {
    return { kind: 'issue', issue: 'group_path_malformed' };
  }
  const roleName = roles.get(role);
  return roleName
    ? { kind: 'role', root: root as string, organizationId, roleName }
    : { kind: 'issue', issue: 'group_role_unknown' };
}

/**
 * Turns the payload of an already-verified access token into an
 * AuthorizationContext. Never throws and never falls back to another
 * source: anything missing, malformed or unknown results in *fewer* roles.
 *
 * Roles are honoured only when the token's `aud` names this API.
 * TokenVerifierService still authenticates a token on `azp` alone, which is
 * enough to say who someone is but not to accept role claims from it.
 */
export function resolveKeycloakAuthorization(
  payload: JWTPayload,
  audience: string | undefined,
): AuthorizationContext {
  const issues = new Set<ClaimIssue>();
  const platformRoles = new Set<string>();
  const academies = new Map<string, Set<string>>();
  const corporates = new Map<string, Set<string>>();
  let isCandidate = false;

  const result = (): AuthorizationContext => ({
    subject: payload.sub ?? '',
    platformRoles,
    isCandidate,
    academies,
    corporates,
    issues: [...issues],
  });

  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!payload.sub || !audience || !audiences.includes(audience)) {
    issues.add('audience_not_granted');
    return result();
  }

  const realmAccess = payload.realm_access as { roles?: unknown } | null | undefined;
  const realmRoles = realmAccess?.roles;
  if (realmRoles === undefined) {
    issues.add('realm_roles_missing');
  } else if (!Array.isArray(realmRoles)) {
    issues.add('realm_roles_malformed');
  } else {
    for (const role of realmRoles as unknown[]) {
      // Keycloak's own roles (offline_access, default-roles-…) are normal here.
      if (typeof role !== 'string') {
        issues.add('realm_roles_malformed');
      } else if (role === CANDIDATE_ROLE.keycloakName) {
        isCandidate = true;
      } else {
        const name = PLATFORM_BY_KEYCLOAK_NAME.get(role);
        if (name) platformRoles.add(name);
      }
    }
  }

  const groups = payload[GROUPS_CLAIM];
  if (groups === undefined) {
    issues.add('groups_missing');
  } else if (!Array.isArray(groups)) {
    issues.add('groups_malformed');
  } else {
    for (const group of groups as unknown[]) {
      const parsed = parseGroupPath(group);
      if (parsed.kind === 'issue') issues.add(parsed.issue);
      if (parsed.kind !== 'role') continue;
      const organizations = parsed.root === ACADEMIES_ROOT ? academies : corporates;
      const held = organizations.get(parsed.organizationId) ?? new Set<string>();
      held.add(parsed.roleName);
      organizations.set(parsed.organizationId, held);
    }
  }

  return result();
}
