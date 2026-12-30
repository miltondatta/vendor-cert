import { describe, expect, it } from 'vitest';
import { type PermissionRow, isEmpty, planRefresh } from '../../scripts/platform-permission-plan';
import { PERMISSIONS } from '../../src/common/security/permissions.catalogue';
import { ACADEMY_ROLES, PLATFORM_ROLES } from '../../src/common/security/roles.catalogue';
import { testDatabaseUrl } from '../../scripts/test-database-url';

const catalogue = { permissions: PERMISSIONS as PermissionRow[], roles: PLATFORM_ROLES };
const roles = (change: (name: string, permissions: string[]) => string[] | null) =>
  PLATFORM_ROLES.flatMap((r) => {
    const permissions = change(r.name, [...r.permissions]);
    return permissions ? [{ name: r.name, permissions }] : [];
  });

describe('platform permission refresh', () => {
  it('plans exactly the known Phase 0 differences', () => {
    const plan = planRefresh(catalogue, {
      permissions: catalogue.permissions.filter((p) => p.id !== 'certification.template.view'),
      roles: roles((name, held) =>
        name === 'Template Publisher'
          ? null
          : name === 'Template Reviewer'
            ? ['certification.template.verify', 'certification.template.publish']
            : held,
      ),
    });
    expect(plan.createPermissions.map((p) => p.id)).toEqual(['certification.template.view']);
    expect(plan).toMatchObject({
      updatePermissions: [],
      createRoles: ['Template Publisher'],
      grant: [
        { role: 'Template Reviewer', permission: 'certification.template.view' },
        { role: 'Template Publisher', permission: 'certification.template.view' },
        { role: 'Template Publisher', permission: 'certification.template.publish' },
      ],
      revoke: [{ role: 'Template Reviewer', permission: 'certification.template.publish' }],
    });
  });

  it('changes nothing when run again, and ignores roles that are not platform roles', () => {
    const stored = { permissions: catalogue.permissions, roles: roles((_name, held) => held) };
    expect(isEmpty(planRefresh(catalogue, stored))).toBe(true);
    const more = { ...stored, roles: [...stored.roles, { ...ACADEMY_ROLES[0]!, permissions: [] }] };
    expect(isEmpty(planRefresh(catalogue, more))).toBe(true);
  });

  it('the catalogue gives each role the intended template steps', () => {
    const steps = Object.fromEntries(
      PLATFORM_ROLES.map((r) => [
        r.name,
        ['view', 'create', 'verify', 'publish'].filter((s) =>
          r.permissions.includes(`certification.template.${s}`),
        ),
      ]),
    );
    expect(steps).toMatchObject({
      'Super Admin': ['view', 'create', 'verify', 'publish'],
      'Platform Admin': ['view', 'create'],
      'Template Reviewer': ['view', 'verify'],
      'Template Publisher': ['view', 'publish'],
    });
  });

  it('the test database address differs from the original only in the database', () => {
    expect(testDatabaseUrl('postgresql://u:p%40w@h:5432/live?schema=public', 'X')).toBe(
      'postgresql://u:p%40w@h:5432/vendor_cert_test?schema=public',
    );
  });
});
