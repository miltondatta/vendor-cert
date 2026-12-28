import {
  ACADEMIES_ROOT,
  CORPORATES_ROOT,
  GROUPS_CLAIM,
} from '../../src/auth/keycloak-role-resolver';
import {
  ACADEMY_ROLES,
  CANDIDATE_ROLE,
  CORPORATE_ROLES,
  PLATFORM_ROLES,
} from '../../src/common/security/roles.catalogue';

/** What exists in the realm today, reduced to the parts this milestone touches. */
export interface RealmState {
  realmRoles: string[];
  /** Realm roles every new user receives. */
  defaultRoles: string[];
  /** Full paths of every group under the two VCS roots. */
  groupPaths: string[];
  webClientMappers: { name: string; type: string; config: Record<string, string> }[];
}

export interface Organizations {
  academyIds: string[];
  corporateIds: string[];
}

export type ConfigurationAction =
  | { kind: 'create_realm_role'; role: string }
  | { kind: 'add_default_role'; role: string }
  | { kind: 'create_group'; path: string }
  | { kind: 'create_group_mapper' };

export interface ConfigurationPlan {
  actions: ConfigurationAction[];
  /** Existing configuration that disagrees with the target. Never changed automatically. */
  conflicts: string[];
}

export const GROUP_MAPPER_TYPE = 'oidc-group-membership-mapper';
export const GROUP_MAPPER = {
  name: 'vcs-groups',
  protocol: 'openid-connect',
  protocolMapper: GROUP_MAPPER_TYPE,
  config: {
    'claim.name': GROUPS_CLAIM,
    'full.path': 'true',
    'access.token.claim': 'true',
    'id.token.claim': 'false',
    'userinfo.token.claim': 'false',
  },
} as const;

export const REALM_ROLES = [...PLATFORM_ROLES, CANDIDATE_ROLE].map((role) => role.keycloakName);

export function desiredGroupPaths({ academyIds, corporateIds }: Organizations): string[] {
  const tree = (root: string, ids: string[], roles: { keycloakName: string }[]): string[] => [
    `/${root}`,
    ...[...ids]
      .sort()
      .flatMap((id) => [
        `/${root}/${id}`,
        ...roles.map((role) => `/${root}/${id}/${role.keycloakName}`),
      ]),
  ];
  return [
    ...tree(ACADEMIES_ROOT, academyIds, [...ACADEMY_ROLES]),
    ...tree(CORPORATES_ROOT, corporateIds, [...CORPORATE_ROLES]),
  ];
}

/** Pure and additive: the only possible outputs are "create this" and "a person must look at this". */
export function planConfiguration(
  state: RealmState,
  organizations: Organizations,
): ConfigurationPlan {
  const actions: ConfigurationAction[] = [];
  const conflicts: string[] = [];

  for (const role of REALM_ROLES) {
    if (!state.realmRoles.includes(role)) actions.push({ kind: 'create_realm_role', role });
  }
  for (const role of state.defaultRoles) {
    if (PLATFORM_ROLES.some((platform) => platform.keycloakName === role)) {
      conflicts.push(`Default roles include "${role}": every new user would receive it.`);
    }
  }
  if (!state.defaultRoles.includes(CANDIDATE_ROLE.keycloakName)) {
    actions.push({ kind: 'add_default_role', role: CANDIDATE_ROLE.keycloakName });
  }

  // Parents come before children, so applying in order always works.
  for (const path of desiredGroupPaths(organizations)) {
    if (!state.groupPaths.includes(path)) actions.push({ kind: 'create_group', path });
  }

  const sameClaim = state.webClientMappers.filter(
    (mapper) => mapper.config['claim.name'] === GROUPS_CLAIM || mapper.name === GROUP_MAPPER.name,
  );
  if (sameClaim.length === 0) {
    actions.push({ kind: 'create_group_mapper' });
  } else {
    for (const mapper of sameClaim) {
      const matches =
        mapper.type === GROUP_MAPPER_TYPE &&
        mapper.config['claim.name'] === GROUPS_CLAIM &&
        mapper.config['full.path'] === 'true' &&
        mapper.config['access.token.claim'] === 'true';
      if (!matches) {
        conflicts.push(`Mapper "${mapper.name}" already uses this name or claim differently.`);
      }
    }
  }
  return { actions, conflicts };
}
