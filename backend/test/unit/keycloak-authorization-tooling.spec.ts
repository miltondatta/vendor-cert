import { afterEach, describe, expect, it, vi } from 'vitest';
import { KeycloakAdminClient } from '../../scripts/keycloak-authorization/admin-client';
import {
  compareAssignments,
  type DatabaseAssignment,
} from '../../scripts/keycloak-authorization/assignment-comparison';
import {
  GROUP_MAPPER,
  planConfiguration,
  type RealmState,
} from '../../scripts/keycloak-authorization/desired-state';
import { validateEnvironment } from '../../src/common/config/env.validation';

const organizations = { academyIds: ['a1'], corporateIds: ['c1'] };
const empty = (): RealmState => ({
  realmRoles: ['offline_access'],
  defaultRoles: ['offline_access'],
  groupPaths: ['/staff'],
  webClientMappers: [],
});

describe('planConfiguration', () => {
  it('creates 7 realm roles, a default role, both group trees and one mapper', () => {
    const { actions, conflicts } = planConfiguration(empty(), organizations);
    const count = (kind: string) => actions.filter((action) => action.kind === kind).length;
    expect(conflicts).toEqual([]);
    expect(count('create_realm_role')).toBe(7);
    expect(count('add_default_role')).toBe(1);
    expect(count('create_group')).toBe(2 + (1 + 8) + (1 + 9));
    expect(count('create_group_mapper')).toBe(1);
  });

  it('is idempotent: applying the plan leaves nothing to do, and parents come first', () => {
    const state = empty();
    for (const action of planConfiguration(state, organizations).actions) {
      if (action.kind === 'create_realm_role') state.realmRoles.push(action.role);
      if (action.kind === 'add_default_role') state.defaultRoles.push(action.role);
      if (action.kind === 'create_group') {
        const parent = action.path.slice(0, action.path.lastIndexOf('/'));
        if (parent) expect(state.groupPaths).toContain(parent);
        state.groupPaths.push(action.path);
      }
      if (action.kind === 'create_group_mapper') {
        state.webClientMappers.push({
          name: GROUP_MAPPER.name,
          type: GROUP_MAPPER.protocolMapper,
          config: { ...GROUP_MAPPER.config },
        });
      }
    }
    expect(planConfiguration(state, organizations)).toEqual({ actions: [], conflicts: [] });
  });

  it('stops for a person instead of overwriting something different', () => {
    const { actions, conflicts } = planConfiguration(
      {
        ...empty(),
        defaultRoles: ['Super Admin'],
        webClientMappers: [
          {
            name: 'other',
            type: 'oidc-hardcoded-claim-mapper',
            config: { 'claim.name': 'vcs_groups' },
          },
        ],
      },
      organizations,
    );
    expect(conflicts).toHaveLength(2);
    expect(actions.some((action) => action.kind === 'create_group_mapper')).toBe(false);
  });
});

describe('compareAssignments', () => {
  const row = (parts: Partial<DatabaseAssignment>): DatabaseAssignment => ({
    userId: 'u1',
    subject: 'kc-1',
    accountActive: true,
    scope: 'academy',
    roleName: 'Instructor / Question Author',
    organizationId: 'a1',
    membershipStatus: 'active',
    organizationOperational: true,
    ...parts,
  });
  const known = new Map([['kc-1', 'u1']]);
  const kinds = (
    rows: DatabaseAssignment[],
    realmRoles: string[] = [],
    groupPaths: string[] = [],
  ) =>
    compareAssignments(rows, [{ subject: 'kc-1', realmRoles, groupPaths }], known).map(
      (f) => f.kind,
    );

  it('finds nothing when both sides match', () => {
    expect(
      kinds(
        [row({}), row({ scope: 'candidate', roleName: 'Candidate', organizationId: null })],
        ['Candidate', 'offline_access'],
        ['/academies/a1/Instructor', '/staff'],
      ),
    ).toEqual([]);
  });

  it.each<[string, Partial<DatabaseAssignment>, string]>([
    ['eligible group', {}, 'missing_group_membership'],
    [
      'eligible realm role',
      { scope: 'platform', roleName: 'Super Admin', organizationId: null, membershipStatus: null },
      'missing_realm_role',
    ],
    ['never signed in', { subject: null }, 'not_migrated_no_identity'],
    ['suspended account', { accountActive: false }, 'not_migrated_account_inactive'],
    ['inactive member', { membershipStatus: 'inactive' }, 'not_migrated_membership'],
    ['invited employee', { membershipStatus: 'invited' }, 'not_migrated_membership'],
    ['no membership', { membershipStatus: null }, 'not_migrated_membership'],
    ['closed organization', { organizationOperational: false }, 'not_migrated_organization'],
    ['unknown role', { roleName: 'Custom' }, 'role_unknown'],
  ])('%s → %s', (_label, parts, expected) => {
    expect(kinds([row(parts)])).toEqual([expected]);
  });

  it('reports a Keycloak assignment that a refused row does not justify', () => {
    expect(
      kinds([row({ membershipStatus: 'inactive' })], [], ['/academies/a1/Instructor']),
    ).toEqual(['not_migrated_membership', 'extra_group_membership']);
  });

  it('reports extra, unusable and unknown-identity assignments', () => {
    expect(kinds([], ['Super Admin'], ['/academies/a1/Owner', '/academies/a1/Nope'])).toEqual([
      'extra_realm_role',
      'extra_group_membership',
      'group_unresolvable',
    ]);
    const stranger = { subject: 'kc-9', realmRoles: ['Platform Admin'], groupPaths: [] };
    expect(compareAssignments([], [stranger], known)[0]?.kind).toBe('identity_unknown_to_vcs');
  });
});

describe('KeycloakAdminClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('signs in again when its token expires, and never puts credentials in an error', async () => {
    vi.stubEnv('KEYCLOAK_ADMIN_USER', 'someone');
    vi.stubEnv('KEYCLOAK_ADMIN_PASSWORD', 'top-secret');
    let signIns = 0;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url.includes('/realms/master/')) {
        return Response.json({ access_token: `t${++signIns}` });
      }
      const { Authorization } = init.headers as Record<string, string>;
      if (Authorization === 'Bearer t1') return new Response(null, { status: 401 });
      return url.includes('/roles?')
        ? Response.json([{ id: '1', name: 'Candidate' }])
        : new Response('top-secret', { status: 500 });
    });
    const client = await KeycloakAdminClient.connect('http://kc/', 'realm');
    expect(await client.realmRoles()).toEqual(['Candidate']);
    expect(signIns).toBe(2);
    await expect(client.users()).rejects.toThrow(/^(?!.*top-secret).*failed \(500\)/);
  });

  it('offers no way to delete anything', () => {
    const methods = Object.getOwnPropertyNames(KeycloakAdminClient.prototype);
    expect(methods.filter((name) => /delete|remove|update|password/i.test(name))).toEqual([]);
  });
});

describe('AUTHORIZATION_SOURCE', () => {
  const base = { DATABASE_URL: 'postgresql://x', REDIS_HOST: 'h', REDIS_PORT: '1' };
  it('defaults to database, accepts shadow, and refuses keycloak until Milestone 03', () => {
    expect(validateEnvironment({ ...base }).AUTHORIZATION_SOURCE).toBe('database');
    expect(validateEnvironment({ ...base, AUTHORIZATION_SOURCE: 'shadow' })).toBeTruthy();
    expect(() => validateEnvironment({ ...base, AUTHORIZATION_SOURCE: 'keycloak' })).toThrow();
  });
});
