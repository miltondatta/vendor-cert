import { describe, expect, it } from 'vitest';
import { canGrant, canManage, ROLE_GRANTS } from '../../src/common/security/role-policy';
import {
  ACADEMY_ROLES,
  CORPORATE_ROLES,
  PLATFORM_ROLES,
} from '../../src/common/security/roles.catalogue';

const CATALOGUE = {
  platform: PLATFORM_ROLES,
  academy: ACADEMY_ROLES,
  corporate: CORPORATE_ROLES,
} as const;
const TOP = { platform: 'Super Admin', academy: 'Academy Owner', corporate: 'Owner' } as const;
const scopes = ['platform', 'academy', 'corporate'] as const;

/** Approved in the target architecture, §5.2. Written out again here so a change to the policy has to be made twice. */
const APPROVED = {
  platform: { 'Platform Admin': ['Platform Support'] },
  academy: {
    'Academy Administrator': [
      'Academy Manager',
      'Question Manager',
      'Examination Manager',
      'Instructor / Question Author',
      'Reviewer',
    ],
    'Academy Manager': ['Question Manager', 'Instructor / Question Author'],
  },
  corporate: {
    Admin: ['HR', 'Training Manager', 'Department Manager', 'Analyst', 'Employee', 'Read-only'],
    HR: ['Department Manager', 'Employee'],
  },
} as Record<string, Record<string, string[]>>;

describe.each(scopes)('role policy: %s', (scope) => {
  const roles = CATALOGUE[scope].map((role) => role.name);

  it('matches the approved matrix for every pair of roles', () => {
    for (const actor of roles) {
      const expected = actor === TOP[scope] ? roles : (APPROVED[scope]![actor] ?? []);
      const granted = roles.filter((role) => canGrant(scope, new Set([actor]), role));
      expect({ actor, granted: granted.sort() }).toEqual({ actor, granted: [...expected].sort() });
    }
  });

  it('names only roles that exist', () => {
    for (const [actor, granted] of Object.entries(ROLE_GRANTS[scope])) {
      for (const role of [actor, ...granted]) expect(roles).toContain(role);
    }
  });

  it('only the top role can grant or manage the top role', () => {
    for (const actor of roles) {
      const allowed = actor === TOP[scope];
      expect(canGrant(scope, new Set([actor]), TOP[scope])).toBe(allowed);
      expect(canManage(scope, new Set([actor]), new Set([TOP[scope]]))).toBe(allowed);
    }
  });

  it('nobody can hand out a permission they do not hold', () => {
    const permissionsOf = (name: string) =>
      new Set(CATALOGUE[scope].find((role) => role.name === name)!.permissions);
    const violations: string[] = [];
    for (const [actor, granted] of Object.entries(ROLE_GRANTS[scope])) {
      if (actor === TOP[scope]) continue;
      for (const role of granted) {
        for (const permission of permissionsOf(role)) {
          if (!permissionsOf(actor).has(permission))
            violations.push(`${actor}→${role}:${permission}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});

describe('role policy: edges', () => {
  it('unknown and inherited names grant nothing', () => {
    for (const name of ['Emperor', 'constructor', '__proto__', 'toString', '']) {
      expect(canGrant('platform', new Set([name]), 'Platform Support')).toBe(false);
      expect(canGrant('platform', new Set(['Super Admin']), name)).toBe(false);
      expect(canManage('platform', new Set([name]), new Set())).toBe(false);
    }
  });
  it('a role counts only in its own scope', () => {
    expect(canGrant('academy', new Set(['Owner', 'Super Admin']), 'Reviewer')).toBe(false);
    expect(canGrant('corporate', new Set(['Academy Owner']), 'Employee')).toBe(false);
  });
  it('one superior role among several protects the target', () => {
    expect(canManage('corporate', new Set(['HR']), new Set(['Employee']))).toBe(true);
    expect(canManage('corporate', new Set(['HR']), new Set(['Employee', 'Admin']))).toBe(false);
  });
  it('nobody assigns the Candidate role', () => {
    expect(canGrant('candidate', new Set(['Super Admin', 'Candidate']), 'Candidate')).toBe(false);
  });
});
