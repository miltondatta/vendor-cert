import { beforeAll, describe, expect, it } from 'vitest';
import { LocalJwksResolver } from '../../src/auth/jwks-resolver';
import { resolveKeycloakAuthorization } from '../../src/auth/keycloak-role-resolver';
import { TokenVerifierService } from '../../src/auth/token-verifier.service';
import {
  ACADEMY_ROLES,
  CANDIDATE_ROLE,
  CORPORATE_ROLES,
  PLATFORM_ROLES,
} from '../../src/common/security/roles.catalogue';
import {
  createTestKeySet,
  signTestToken,
  TEST_AUDIENCE,
  TEST_ISSUER,
  type TestTokenClaims,
} from '../support/test-jwt';

const resolve = (claims: Record<string, unknown>) =>
  resolveKeycloakAuthorization({ sub: 'kc-1', aud: TEST_AUDIENCE, ...claims }, TEST_AUDIENCE);
const nothing = { platformRoles: new Set(), isCandidate: false };

describe('Keycloak role mapping', () => {
  it('uses the approved names for all 24 roles', () => {
    const names = (roles: readonly { keycloakName: string }[]) => roles.map((r) => r.keycloakName);
    expect(names(PLATFORM_ROLES)).toEqual([
      'Super Admin',
      'Platform Admin',
      'Template Reviewer',
      'Template Publisher',
      'Platform Support',
      'Finance Administrator',
    ]);
    expect(CANDIDATE_ROLE.keycloakName).toBe('Candidate');
    expect(names(ACADEMY_ROLES)).toEqual([
      'Owner',
      'Administrator',
      'Manager',
      'Question Manager',
      'Examination Manager',
      'Instructor',
      'Reviewer',
      'Finance Manager',
    ]);
    expect(names(CORPORATE_ROLES)).toEqual([
      'Owner',
      'Admin',
      'HR',
      'Training Manager',
      'Finance',
      'Department Manager',
      'Analyst',
      'Employee',
      'Read-only',
    ]);
  });

  it.each(PLATFORM_ROLES.map((r) => [r.keycloakName, r.name]))(
    'resolves the %s realm role',
    (keycloakName, name) => {
      const context = resolve({ realm_access: { roles: [keycloakName] }, vcs_groups: [] });
      expect([...context.platformRoles]).toEqual([name]);
      expect(context.isCandidate).toBe(false);
      expect(context.issues).toEqual([]);
    },
  );

  it('resolves Candidate separately from platform roles, ignoring Keycloak built-in roles', () => {
    const context = resolve({
      realm_access: { roles: ['Candidate', 'offline_access', 'default-roles-vendor-cert'] },
      vcs_groups: [],
    });
    expect(context.isCandidate).toBe(true);
    expect(context.platformRoles.size).toBe(0);
    expect(context.issues).toEqual([]);
  });

  it.each(ACADEMY_ROLES.map((r) => [r.keycloakName, r.name]))(
    'resolves the academy %s group',
    (keycloakName, name) => {
      const context = resolve({ vcs_groups: [`/academies/a1/${keycloakName}`] });
      expect([...(context.academies.get('a1') ?? [])]).toEqual([name]);
      expect(context.corporates.size).toBe(0);
    },
  );

  it.each(CORPORATE_ROLES.map((r) => [r.keycloakName, r.name]))(
    'resolves the corporate %s group',
    (keycloakName, name) => {
      const context = resolve({ vcs_groups: [`/corporates/c1/${keycloakName}`] });
      expect([...(context.corporates.get('c1') ?? [])]).toEqual([name]);
      expect(context.academies.size).toBe(0);
    },
  );

  it('keeps several organizations and several roles apart', () => {
    const context = resolve({
      vcs_groups: [
        '/academies/a1/Reviewer',
        '/academies/a1/Finance Manager',
        '/academies/a2/Owner',
        '/corporates/c1/HR',
      ],
    });
    expect(context.academies.get('a1')).toEqual(new Set(['Reviewer', 'Finance Manager']));
    expect(context.academies.get('a2')).toEqual(new Set(['Academy Owner']));
    expect(context.corporates.get('c1')).toEqual(new Set(['HR']));
  });
});

describe('Untrusted or malformed role claims grant nothing', () => {
  it.each([
    ['a missing segment', '/academies/a1', 'group_path_malformed'],
    ['an extra segment', '/academies/a1/Owner/extra', 'group_path_malformed'],
    ['an empty organization id', '/academies//Owner', 'group_path_malformed'],
    ['an organization id with odd characters', '/academies/a1%2F/Owner', 'group_path_malformed'],
    ['a role from the other organization kind', '/academies/a1/HR', 'group_role_unknown'],
    ['a different case', '/academies/a1/owner', 'group_role_unknown'],
    ['the VCS display name', '/academies/a1/Academy Owner', 'group_role_unknown'],
    ['an object property name', '/academies/a1/constructor', 'group_role_unknown'],
    ['a non-string entry', 42, 'group_path_malformed'],
  ])('%s', (_label, group, issue) => {
    const context = resolve({ vcs_groups: [group, '/academies/ok/Reviewer'] });
    expect([...context.academies.keys()]).toEqual(['ok']);
    expect(context.issues).toContain(issue);
  });

  it.each(['academies/a1/Owner', '/other/a1/Owner', '/Academies/a1/Owner', ''])(
    'ignores a group outside the VCS trees: "%s"',
    (group) => {
      const context = resolve({ vcs_groups: [group] });
      expect(context.academies.size + context.corporates.size).toBe(0);
    },
  );

  it.each([undefined, null, 'Super Admin', { roles: 'Super Admin' }, { roles: [{}] }])(
    'handles realm_access = %j',
    (realm_access) => {
      const context = resolve({ realm_access, vcs_groups: '/academies/a1/Owner' });
      expect(context).toMatchObject(nothing);
      expect(context.academies.size).toBe(0);
      expect(context.issues).toContain('groups_malformed');
      expect(context.issues.some((issue) => issue.startsWith('realm_roles_'))).toBe(true);
    },
  );

  it('reports missing claims and never reads look-alike ones', () => {
    const context = resolve({
      roles: ['Super Admin'],
      groups: ['/academies/a1/Owner', 'Super Admin'],
      resource_access: { 'vendor-cert-api': { roles: ['Super Admin'] } },
    });
    expect(context).toMatchObject(nothing);
    expect(context.academies.size).toBe(0);
    expect(context.issues).toEqual(['realm_roles_missing', 'groups_missing']);
  });

  it('does not let an organization role name act as a realm role, or the reverse', () => {
    const context = resolve({
      realm_access: { roles: ['Owner', 'Administrator'] },
      vcs_groups: ['/academies/a1/Super Admin'],
    });
    expect(context).toMatchObject(nothing);
    expect(context.academies.size).toBe(0);
  });
});

describe('TokenVerifierService role claims (real signature checks, local key)', () => {
  const extra = {
    realm_access: { roles: ['Super Admin'] },
    vcs_groups: ['/academies/a1/Owner'],
  };
  let sign: (claims: Partial<TestTokenClaims>) => Promise<string>;
  let verifier: TokenVerifierService;

  beforeAll(async () => {
    const { privateKey, jwks } = await createTestKeySet();
    sign = (claims) => signTestToken(privateKey, { sub: 'kc-1', extra, ...claims });
    const config = { 'auth.issuer': TEST_ISSUER, 'auth.audience': TEST_AUDIENCE };
    verifier = new TokenVerifierService(
      { get: (key: keyof typeof config) => config[key] } as never,
      new LocalJwksResolver(jwks),
    );
  });

  it('returns the roles of a valid token', async () => {
    const { authorization } = await verifier.verify(await sign({ azp: 'vendor-cert-web' }));
    expect(authorization.subject).toBe('kc-1');
    expect(authorization.platformRoles).toEqual(new Set(['Super Admin']));
    expect(authorization.academies.get('a1')).toEqual(new Set(['Academy Owner']));
  });

  it('still authenticates a token with no role claims, but gives it no roles', async () => {
    const { sub, authorization } = await verifier.verify(await sign({ extra: {} }));
    expect(sub).toBe('kc-1');
    expect(authorization).toMatchObject(nothing);
  });

  it('rejects a token that matches on azp but not aud', async () => {
    const token = await sign({ audience: 'account', azp: TEST_AUDIENCE });
    await expect(verifier.verify(token)).rejects.toThrow(/audience/);
  });

  it.each<[string, Partial<TestTokenClaims>]>([
    ['an expired token', { alreadyExpired: true }],
    ['another issuer', { issuer: 'http://attacker/realms/x' }],
    ['another audience', { audience: 'other-client' }],
    ['a missing subject', { omitSubject: true }],
  ])('rejects %s even when it claims Super Admin', async (_label, claims) => {
    await expect(verifier.verify(await sign(claims))).rejects.toThrow();
  });

  it('rejects a token whose role claims were edited after signing', async () => {
    const [header, payload, signature] = (await sign({ extra: {} })).split('.') as string[];
    const claims = JSON.parse(Buffer.from(payload as string, 'base64url').toString());
    const forged = Buffer.from(JSON.stringify({ ...claims, ...extra })).toString('base64url');
    await expect(verifier.verify([header, forged, signature].join('.'))).rejects.toThrow();
  });
});
