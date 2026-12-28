import {
  ACADEMIES_ROOT,
  CORPORATES_ROOT,
  parseGroupPath,
} from '../../src/auth/keycloak-role-resolver';
import {
  ACADEMY_ROLES,
  CANDIDATE_ROLE,
  CORPORATE_ROLES,
  PLATFORM_ROLES,
} from '../../src/common/security/roles.catalogue';

type Scope = 'platform' | 'candidate' | 'academy' | 'corporate';

/** One `user_roles` row with everything needed to judge whether it may be carried over. */
export interface DatabaseAssignment {
  userId: string;
  subject: string | null;
  accountActive: boolean;
  scope: Scope;
  roleName: string;
  organizationId: string | null;
  /** Null when the user has no membership row at all. Ignored for platform and candidate roles. */
  membershipStatus: string | null;
  organizationOperational: boolean;
}

export interface KeycloakAssignments {
  subject: string;
  realmRoles: string[];
  groupPaths: string[];
}

export type FindingKind =
  /** Safe to add in Keycloak: every condition of the target rule already holds. */
  | 'missing_realm_role'
  | 'missing_group_membership'
  /** Must not be carried over: doing so would preserve access the target refuses. */
  | 'not_migrated_no_identity'
  | 'not_migrated_account_inactive'
  | 'not_migrated_membership'
  | 'not_migrated_organization'
  | 'role_unknown'
  /** Keycloak grants something the database does not. */
  | 'extra_realm_role'
  | 'extra_group_membership'
  | 'group_unresolvable'
  | 'identity_unknown_to_vcs';

export interface Finding {
  kind: FindingKind;
  userId: string | null;
  subject: string | null;
  /** Realm role name or full group path. */
  target: string;
}

const CATALOGUE: Record<Scope, readonly { name: string; keycloakName: string }[]> = {
  platform: PLATFORM_ROLES,
  candidate: [CANDIDATE_ROLE],
  academy: ACADEMY_ROLES,
  corporate: CORPORATE_ROLES,
};
const VCS_REALM_ROLES = new Set(
  [...PLATFORM_ROLES, CANDIDATE_ROLE].map((role) => role.keycloakName),
);

function targetOf(row: DatabaseAssignment): string | null {
  const role = CATALOGUE[row.scope].find((candidate) => candidate.name === row.roleName);
  if (!role) return null;
  if (row.scope === 'platform' || row.scope === 'candidate') return role.keycloakName;
  const root = row.scope === 'academy' ? ACADEMIES_ROOT : CORPORATES_ROOT;
  return row.organizationId ? `/${root}/${row.organizationId}/${role.keycloakName}` : null;
}

function blockedReason(row: DatabaseAssignment): FindingKind | null {
  if (!row.subject) return 'not_migrated_no_identity';
  if (!row.accountActive) return 'not_migrated_account_inactive';
  if (row.scope === 'academy' || row.scope === 'corporate') {
    if (row.membershipStatus !== 'active') return 'not_migrated_membership';
    if (!row.organizationOperational) return 'not_migrated_organization';
  }
  return null;
}

/** Compares every active `user_roles` row with Keycloak, in both directions. Pure: reads nothing, changes nothing. */
export function compareAssignments(
  database: DatabaseAssignment[],
  keycloak: KeycloakAssignments[],
  knownUsers: ReadonlyMap<string, string>,
): Finding[] {
  const findings: Finding[] = [];
  const bySubject = new Map(keycloak.map((entry) => [entry.subject, entry]));
  const expected = new Map<string, Set<string>>();

  for (const row of database) {
    const base = { userId: row.userId, subject: row.subject };
    const target = targetOf(row);
    if (!target) {
      findings.push({ ...base, kind: 'role_unknown', target: `${row.scope}:${row.roleName}` });
      continue;
    }
    const blocked = blockedReason(row);
    if (blocked) {
      findings.push({ ...base, kind: blocked, target });
      continue;
    }
    const subject = row.subject as string;
    expected.set(subject, (expected.get(subject) ?? new Set()).add(target));

    const held = bySubject.get(subject);
    const isGroup = target.startsWith('/');
    const present = isGroup ? held?.groupPaths.includes(target) : held?.realmRoles.includes(target);
    if (!present) {
      findings.push({
        ...base,
        kind: isGroup ? 'missing_group_membership' : 'missing_realm_role',
        target,
      });
    }
  }

  for (const { subject, realmRoles, groupPaths } of keycloak) {
    const userId = knownUsers.get(subject) ?? null;
    const allowed = expected.get(subject) ?? new Set<string>();
    const report = (kind: FindingKind, target: string): void => {
      findings.push({ kind: userId ? kind : 'identity_unknown_to_vcs', userId, subject, target });
    };
    for (const role of realmRoles) {
      if (VCS_REALM_ROLES.has(role) && !allowed.has(role)) report('extra_realm_role', role);
    }
    for (const path of groupPaths) {
      const parsed = parseGroupPath(path);
      if (parsed.kind === 'issue') report('group_unresolvable', path);
      if (parsed.kind === 'role' && !allowed.has(path)) report('extra_group_membership', path);
    }
  }
  return findings;
}
