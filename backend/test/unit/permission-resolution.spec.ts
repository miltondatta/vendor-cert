import { RoleScope } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import type { AuthorizationContext } from '../../src/auth/authorization-context';
import { PermissionResolutionService } from '../../src/auth/permission-resolution.service';
import { PERMISSIONS } from '../../src/common/security/permissions.catalogue';
import {
  ACADEMY_ROLES,
  CANDIDATE_ROLE,
  CORPORATE_ROLES,
  PLATFORM_ROLES,
} from '../../src/common/security/roles.catalogue';

const service = new PermissionResolutionService();
const roles = (names: string[]) => new Set(names);
const context = (parts: Partial<AuthorizationContext> = {}): AuthorizationContext => ({
  subject: 'kc-1',
  platformRoles: roles([]),
  isCandidate: false,
  academies: new Map(),
  corporates: new Map(),
  issues: [],
  ...parts,
});

describe('every catalogue role yields exactly its own permissions', () => {
  it.each(PLATFORM_ROLES)('$name (platform)', ({ name, permissions }) => {
    const held = context({ platformRoles: roles([name]) });
    expect(service.permissionsIn(held, {})).toEqual(new Set(permissions));
  });
  it('Candidate', () => {
    const held = context({ isCandidate: true });
    expect(service.permissionsIn(held, { candidate: true })).toEqual(
      new Set(CANDIDATE_ROLE.permissions),
    );
    expect(service.permissionsIn(held, {}).size).toBe(0);
  });
  it.each(ACADEMY_ROLES)('$name (academy)', ({ name, permissions }) => {
    const held = context({ academies: new Map([['a1', roles([name])]]) });
    expect(service.permissionsIn(held, { academyId: 'a1' })).toEqual(new Set(permissions));
    expect(service.permissionsIn(held, { academyId: 'a2' }).size).toBe(0);
    expect(service.permissionsIn(held, { corporateId: 'a1' }).size).toBe(0);
    expect(service.permissionsIn(held, {}).size).toBe(0);
  });
  it.each(CORPORATE_ROLES)('$name (corporate)', ({ name, permissions }) => {
    const held = context({ corporates: new Map([['c1', roles([name])]]) });
    expect(service.permissionsIn(held, { corporateId: 'c1' })).toEqual(new Set(permissions));
    expect(service.permissionsIn(held, { corporateId: 'c2' }).size).toBe(0);
    expect(service.permissionsIn(held, { academyId: 'c1' }).size).toBe(0);
    expect(service.permissionsIn(held, {}).size).toBe(0);
  });

  it('no role holds a permission of another scope or one outside the catalogue', () => {
    const scopes = new Map(PERMISSIONS.map((p) => [p.id, p.scope]));
    for (const role of [...PLATFORM_ROLES, ...ACADEMY_ROLES, ...CORPORATE_ROLES, CANDIDATE_ROLE]) {
      for (const permission of role.permissions) {
        expect(scopes.get(permission), `${role.name}: ${permission}`).toBe(role.scope);
      }
    }
    expect(new Set(scopes.values())).toEqual(new Set(Object.values(RoleScope)));
  });
});

describe('evaluate', () => {
  const questionManager = context({ academies: new Map([['a1', roles(['Question Manager'])]]) });
  const superAdmin = context({ platformRoles: roles(['Super Admin']) });

  it.each([
    ['platform, held', superAdmin, 'role.manage', {}, 'granted'],
    [
      'platform, not held',
      context({ platformRoles: roles(['Platform Support']) }),
      'role.manage',
      {},
      'permission_not_held',
    ],
    ['platform, no role', context(), 'role.manage', {}, 'role_missing'],
    ['academy, held', questionManager, 'qb.manage', { academyId: 'a1' }, 'granted'],
    [
      'academy, not held',
      questionManager,
      'team.manage',
      { academyId: 'a1' },
      'permission_not_held',
    ],
    ['another academy', questionManager, 'qb.manage', { academyId: 'a2' }, 'role_missing'],
    [
      'corporate, held',
      context({ corporates: new Map([['c1', roles(['HR'])]]) }),
      'corp.emp.manage',
      { corporateId: 'c1' },
      'granted',
    ],
    [
      'corporate, not held',
      context({ corporates: new Map([['c1', roles(['Analyst'])]]) }),
      'corp.emp.manage',
      { corporateId: 'c1' },
      'permission_not_held',
    ],
    [
      'corporate HR on an academy permission',
      context({ corporates: new Map([['c1', roles(['HR'])]]) }),
      'team.manage',
      { corporateId: 'c1' },
      'permission_out_of_scope',
    ],
    [
      'Super Admin inside an academy',
      superAdmin,
      'team.manage',
      { academyId: 'a1' },
      'role_missing',
    ],
    ['no organization in the request', questionManager, 'qb.manage', {}, 'context_missing'],
    [
      'two organizations in the request',
      questionManager,
      'qb.manage',
      { academyId: 'a1', corporateId: 'c1' },
      'context_ambiguous',
    ],
    ['unknown permission', superAdmin, 'everything.*', {}, 'permission_unknown'],
    [
      'unknown role',
      context({ platformRoles: roles(['God Mode']) }),
      'role.manage',
      {},
      'permission_not_held',
    ],
    ['no context at all', undefined, 'role.manage', {}, 'context_missing'],
  ])('%s → %s', (_label, held, permission, scope, reason) => {
    expect(service.evaluate(held, permission, scope)).toEqual({
      allowed: reason === 'granted',
      reason,
    });
  });

  it('adds up several roles in one academy without touching another', () => {
    const held = context({
      academies: new Map([
        ['a1', roles(['Question Manager', 'Finance Manager'])],
        ['a2', roles(['Reviewer'])],
      ]),
    });
    expect(service.permissionsIn(held, { academyId: 'a1' })).toEqual(
      new Set(['qb.view', 'qb.manage', 'fin.view', 'fin.manage']),
    );
    expect(service.evaluate(held, 'fin.manage', { academyId: 'a2' }).allowed).toBe(false);
  });
});
