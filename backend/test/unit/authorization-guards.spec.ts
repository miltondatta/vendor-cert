import { Controller, Get, Logger, Param, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthGuard } from '../../src/auth/auth.guard';
import { AuthorizationShadowService } from '../../src/auth/authorization-shadow.service';
import { CandidateScope } from '../../src/auth/decorators/candidate-scope.decorator';
import { RequirePermission } from '../../src/auth/decorators/require-permission.decorator';
import { JWKS_RESOLVER, LocalJwksResolver } from '../../src/auth/jwks-resolver';
import { KeycloakAuthorizationService } from '../../src/auth/keycloak-authorization.service';
import { PermissionGuard } from '../../src/auth/permission.guard';
import { PermissionResolutionService } from '../../src/auth/permission-resolution.service';
import { PermissionsService } from '../../src/auth/permissions.service';
import { TenantGuard } from '../../src/auth/tenant.guard';
import { TokenVerifierService } from '../../src/auth/token-verifier.service';
import {
  ACADEMY_ROLES,
  CANDIDATE_ROLE,
  CORPORATE_ROLES,
  PLATFORM_ROLES,
} from '../../src/common/security/roles.catalogue';
import { AuditService } from '../../src/modules/audit/audit.service';
import { UsersService } from '../../src/modules/identity/users.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { createTestKeySet, signTestToken, TEST_AUDIENCE, TEST_ISSUER } from '../support/test-jwt';

@Controller()
class ProbeController {
  @Get('platform')
  @RequirePermission('role.manage')
  platform() {
    return 'ok';
  }
  @Get('candidate')
  @CandidateScope()
  @RequirePermission('exam.attempt')
  candidate() {
    return 'ok';
  }
  @Get('academies/:academyId/questions')
  @RequirePermission('qb.manage')
  academy(@Param('academyId') id: string) {
    return id;
  }
  @Get('corporate/:corporateId/employees')
  @RequirePermission('corp.emp.manage')
  corporate(@Param('corporateId') id: string) {
    return id;
  }
}

interface Row {
  role: string;
  academyId?: string;
  corporateId?: string;
}
interface World {
  rows: Row[];
  /** organization id → membership status */
  memberships: Record<string, string>;
  organizationStatus: Record<string, string>;
  invitationStatus: string;
}

const ALL_ROLES = [...PLATFORM_ROLES, ...ACADEMY_ROLES, ...CORPORATE_ROLES, CANDIDATE_ROLE];

/** Stands in for PostgreSQL only. Guards, resolver, JWT checks and HTTP layer are the real ones. */
function fakeDatabase(world: World) {
  const matches = (row: Row, where: { academyId?: string | null; corporateId?: string | null }) =>
    (where.academyId === undefined || (row.academyId ?? null) === where.academyId) &&
    (where.corporateId === undefined || (row.corporateId ?? null) === where.corporateId);
  const organization = ({ where: { id } }: { where: { id: string } }) => ({
    status: world.organizationStatus[id] ?? 'active',
  });
  const membership = ({ where }: { where: { academyId?: string; corporateId?: string } }) => {
    const status = world.memberships[(where.academyId ?? where.corporateId) as string];
    return status ? { status, invitationStatus: world.invitationStatus } : null;
  };
  // The live rule asks for active, accepted memberships only.
  const activeMemberships = async (query: {
    where: { academyId?: string; corporateId?: string; invitationStatus: { in: string[] } };
  }) =>
    membership(query)?.status === 'active' &&
    query.where.invitationStatus.in.includes(world.invitationStatus)
      ? [{ userId: 'u1' }]
      : [];
  const tx = {
    userRole: {
      findMany: async ({ where }: { where: Row & { role: { scope: string } } }) =>
        world.rows.flatMap((row) => {
          const role = ALL_ROLES.find((r) => r.name === row.role && r.scope === where.role.scope);
          return role && matches(row, where)
            ? [{ role: { name: role.name }, academyId: row.academyId ?? null }]
            : [];
        }),
    },
    academy: { findUnique: async (query: never) => organization(query) },
    corporateAccount: { findUnique: async (query: never) => organization(query) },
    academyMember: {
      findFirst: async (query: never) => membership(query),
      findMany: activeMemberships,
    },
    corporateEmployee: {
      findFirst: async (query: never) => membership(query),
      findMany: activeMemberships,
    },
  };
  return {
    withTenantContext: vi.fn(async (_: unknown, run: (t: typeof tx) => unknown) => run(tx)),
  };
}

describe('Guards with the shadow comparison (real HTTP, real JWT checks)', () => {
  let keys: Awaited<ReturnType<typeof createTestKeySet>>;
  let app: INestApplication | undefined;
  let logged: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    keys = await createTestKeySet();
  });
  beforeEach(() => {
    logged = vi.fn();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(logged);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(logged);
  });
  afterEach(async () => {
    await app?.close();
    vi.restoreAllMocks();
  });

  async function start(
    world: Partial<World>,
    source: 'database' | 'shadow' | 'keycloak' = 'shadow',
  ) {
    const settings: Record<string, string> = {
      'auth.issuer': TEST_ISSUER,
      'auth.audience': TEST_AUDIENCE,
      'auth.authorizationSource': source,
    };
    const database = fakeDatabase({
      rows: [],
      memberships: {},
      organizationStatus: {},
      invitationStatus: 'accepted',
      ...world,
    });
    const module = await Test.createTestingModule({
      controllers: [ProbeController],
      providers: [
        TokenVerifierService,
        PermissionsService,
        PermissionResolutionService,
        KeycloakAuthorizationService,
        AuthorizationShadowService,
        { provide: ConfigService, useValue: { get: (key: string) => settings[key] } },
        { provide: JWKS_RESOLVER, useValue: new LocalJwksResolver(keys.jwks) },
        { provide: TenantContextService, useValue: database },
        { provide: AuditService, useValue: { record: vi.fn() } },
        {
          provide: UsersService,
          useValue: { syncFromVerifiedIdentity: async () => ({ id: 'u1' }) },
        },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: TenantGuard },
        { provide: APP_GUARD, useClass: PermissionGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    return { service: module.get(KeycloakAuthorizationService), database };
  }

  async function call(path: string, claims: Record<string, unknown> = {}) {
    const token = await signTestToken(keys.privateKey, { sub: 'kc-1', extra: claims });
    const { status } = await request(app!.getHttpServer())
      .get(path)
      .set('Authorization', `Bearer ${token}`);
    await new Promise((done) => setTimeout(done, 20));
    return status;
  }
  const categories = () => logged.mock.calls.map(([entry]) => entry.category ?? entry.event);

  const owner = {
    rows: [{ role: 'Academy Owner', academyId: 'a1' }],
    memberships: { a1: 'active' },
  };

  it('says nothing when both sources agree', async () => {
    await start({
      rows: [{ role: 'Super Admin' }, { role: 'Candidate' }, { role: 'HR', corporateId: 'c1' }],
      memberships: { c1: 'active' },
    });
    const claims = {
      realm_access: { roles: ['Super Admin', 'Candidate'] },
      vcs_groups: ['/corporates/c1/HR'],
    };
    expect(await call('/platform', claims)).toBe(200);
    expect(await call('/candidate', claims)).toBe(200);
    expect(await call('/corporate/c1/employees', claims)).toBe(200);
    expect(await call('/corporate/c2/employees', claims)).toBe(404);
    expect(await call('/academies/a1/questions', claims)).toBe(404);
    expect(categories()).toEqual([]);
  });

  it('never lets a token role open what the database refuses, and flags it as an expansion', async () => {
    await start({ memberships: { a1: 'active' } });
    const claims = {
      realm_access: { roles: ['Super Admin'] },
      vcs_groups: ['/academies/a1/Owner'],
    };
    expect(await call('/platform', claims)).toBe(403);
    expect(await call('/academies/a1/questions', claims)).toBe(404);
    expect(categories()).toEqual(['would_expand_access', 'would_expand_access']);
  });

  it('keeps today’s access when the token has no roles, and reports what is missing', async () => {
    await start({ ...owner, rows: [...owner.rows, { role: 'Super Admin' }] });
    expect(await call('/platform')).toBe(200);
    expect(await call('/academies/a1/questions')).toBe(200);
    expect(categories()).toEqual(['missing_realm_role', 'missing_group_membership']);
  });

  it('reports a weaker Keycloak role as a missing permission', async () => {
    await start(owner);
    const claims = { vcs_groups: ['/academies/a1/Reviewer'] };
    expect(await call('/academies/a1/questions', claims)).toBe(200);
    expect(categories()).toEqual(['missing_permission']);
  });

  it.each([
    ['inactive', 'accepted'],
    ['removed', 'accepted'],
    ['suspended', 'accepted'],
    ['active', 'invited'],
    ['active', 'expired'],
    ['active', 'revoked'],
  ])('refuses a member whose membership is %s / %s, in every mode', async (status, invitation) => {
    const claims = { vcs_groups: ['/academies/a1/Owner'] };
    for (const source of ['database', 'shadow', 'keycloak'] as const) {
      await start({ ...owner, memberships: { a1: status }, invitationStatus: invitation }, source);
      expect(await call('/academies/a1/questions', claims)).toBe(404);
      await app!.close();
    }
    expect(categories()).toEqual([]);
  });

  it('an inactive membership in one organization leaves the others alone', async () => {
    await start({
      rows: [...owner.rows, { role: 'Academy Owner', academyId: 'a2' }],
      memberships: { a1: 'inactive', a2: 'active' },
    });
    const claims = { vcs_groups: ['/academies/a1/Owner', '/academies/a2/Owner'] };
    expect(await call('/academies/a1/questions', claims)).toBe(404);
    expect(await call('/academies/a2/questions', claims)).toBe(200);
  });

  describe('AUTHORIZATION_SOURCE=keycloak', () => {
    const everything = {
      rows: [
        { role: 'Super Admin' },
        { role: 'Candidate' },
        { role: 'Academy Owner', academyId: 'a1' },
        { role: 'HR', corporateId: 'c1' },
      ],
      memberships: { a1: 'active', c1: 'active' },
    };
    const claims = {
      realm_access: { roles: ['Super Admin', 'Candidate'] },
      vcs_groups: ['/academies/a1/Owner', '/corporates/c1/HR'],
    };
    const paths = ['/platform', '/candidate', '/academies/a1/questions', '/corporate/c1/employees'];
    const statuses = async (token?: Record<string, unknown>) => {
      const result: number[] = [];
      for (const path of paths) result.push(await call(path, token));
      return result;
    };

    it('allows what the token and VCS both confirm', async () => {
      await start(everything, 'keycloak');
      expect(await statuses(claims)).toEqual([200, 200, 200, 200]);
    });

    it('a user_roles row alone grants nothing', async () => {
      await start(everything, 'keycloak');
      expect(await statuses()).toEqual([403, 403, 404, 404]);
    });

    it('a Keycloak role alone grants nothing, so a revoked role in a live token is dead', async () => {
      await start({ ...everything, rows: [] }, 'keycloak');
      expect(await statuses(claims)).toEqual([403, 403, 404, 404]);
    });

    it('takes the role the token confirms, not a stronger one recorded beside it', async () => {
      await start(
        { ...owner, rows: [...owner.rows, { role: 'Reviewer', academyId: 'a1' }] },
        'keycloak',
      );
      const reviewer = { vcs_groups: ['/academies/a1/Reviewer'] };
      expect(await call('/academies/a1/questions', reviewer)).toBe(403);
    });

    it('an unknown role grants nothing', async () => {
      await start({ rows: [{ role: 'Emperor' }] }, 'keycloak');
      expect(await call('/platform', { realm_access: { roles: ['Emperor'] } })).toBe(403);
    });
  });

  it('refuses a suspended organization in both sources', async () => {
    await start({ ...owner, organizationStatus: { a1: 'suspended' } });
    const claims = { vcs_groups: ['/academies/a1/Owner'] };
    expect(await call('/academies/a1/questions', claims)).toBe(403);
    expect(categories()).toEqual([]);
  });

  it('reports a repeated difference once, with ids and codes only', async () => {
    await start(owner);
    await call('/academies/a1/questions');
    await call('/academies/a1/questions');
    expect(logged).toHaveBeenCalledTimes(1);
    expect(Object.keys(logged.mock.calls[0]![0]).sort()).toEqual([
      'academyId',
      'category',
      'claimIssues',
      'corporateId',
      'databaseAllowed',
      'event',
      'keycloakAllowed',
      'keycloakReason',
      'permission',
      'userId',
    ]);
  });

  it('a failing comparison does not affect the request', async () => {
    const { service } = await start(owner);
    vi.spyOn(service, 'decide').mockRejectedValue(new Error('database down'));
    expect(await call('/academies/a1/questions')).toBe(200);
    expect(categories()).toEqual(['authorization.shadow.failed']);
  });

  it('does no comparison at all by default', async () => {
    const { service } = await start(owner, 'database');
    const decide = vi.spyOn(service, 'decide');
    expect(await call('/academies/a1/questions')).toBe(200);
    expect(decide).not.toHaveBeenCalled();
  });

  it('answers 401 without a token', async () => {
    await start(owner);
    await request(app!.getHttpServer()).get('/platform').expect(401);
  });

  describe('KeycloakAuthorizationService.decide (the Milestone 03 rule)', () => {
    const scope = { academyId: 'a1' };
    const held = {
      subject: 'kc-1',
      platformRoles: new Set<string>(),
      isCandidate: false,
      academies: new Map([['a1', new Set(['Academy Owner'])]]),
      corporates: new Map<string, Set<string>>(),
      issues: [],
    };

    it.each([
      ['active member', { a1: 'active' }, {}, 'qb.manage', true, 'granted', 200],
      ['inactive member', { a1: 'inactive' }, {}, 'qb.manage', false, 'membership_inactive', 404],
      ['removed member', { a1: 'removed' }, {}, 'qb.manage', false, 'membership_inactive', 404],
      ['no membership', {}, {}, 'qb.manage', false, 'membership_missing', 404],
      [
        'terminated academy',
        { a1: 'active' },
        { a1: 'terminated' },
        'qb.manage',
        false,
        'organization_unavailable',
        403,
      ],
    ])(
      '%s',
      async (_l, memberships, organizationStatus, permission, allowed, reason, httpStatus) => {
        const { service } = await start({
          memberships: memberships as Record<string, string>,
          organizationStatus: organizationStatus as Record<string, string>,
        });
        const decision = await service.decide(held, 'u1', permission, scope);
        expect(decision).toEqual({ allowed, reason, httpStatus });
      },
    );

    it('has no fallback: a database role without a Keycloak role is refused', async () => {
      const { service, database } = await start(owner);
      const decision = await service.decide(
        { ...held, academies: new Map() },
        'u1',
        'qb.manage',
        scope,
      );
      expect(decision).toEqual({ allowed: false, reason: 'role_missing', httpStatus: 404 });
      expect(database.withTenantContext).not.toHaveBeenCalled();
    });
  });
});
