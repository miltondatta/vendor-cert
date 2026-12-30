import { Global, type INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthorizationShadowService } from '../../src/auth/authorization-shadow.service';
import { PermissionGuard } from '../../src/auth/permission.guard';
import { PermissionResolutionService } from '../../src/auth/permission-resolution.service';
import { PermissionsService } from '../../src/auth/permissions.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { CertificationTemplatesModule } from '../../src/modules/certification-templates/certification-templates.module';
import { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import { TemplateCatalogueService } from '../../src/modules/certification-templates/template-catalogue.service';
import { TemplateSourceEvidenceService } from '../../src/modules/certification-templates/template-source-evidence.service';
import { TemplateWorkflowService } from '../../src/modules/certification-templates/template-workflow.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';

const V = '/t/versions/v';
const ROUTES: [
  verb: 'get' | 'post' | 'patch' | 'put' | 'delete',
  path: string,
  method: string,
  needs: string,
][] = [
  ['get', '', 'list', 'view'],
  ['get', '/t', 'getById', 'view'],
  ['get', V, 'getVersionById', 'view'],
  ['get', '/t/compare?from=a&to=b', 'compare', 'view'],
  ['get', `${V}/blockers`, 'readiness', 'view'],
  ['get', `${V}/history`, 'history', 'view'],
  ['get', `${V}/source-documents`, 'listUsableSourceDocuments', 'view'],
  ['get', `${V}/source-documents/d/content`, 'readSourceDocument', 'view'],
  ['post', '', 'create', 'create'],
  ['post', '/t/versions', 'createVersion', 'create'],
  ['patch', V, 'updateVersion', 'create'],
  ['put', `${V}/fields/passingScore/evidence`, 'setFieldValue', 'create'],
  ['delete', `${V}/evidence/e`, 'removeEvidence', 'create'],
  ['post', `${V}/source-documents`, 'uploadSourceDocument', 'create'],
  ['post', `${V}/submit`, 'submit', 'create'],
  ['post', `${V}/field-decisions`, 'fieldDecision', 'verify'],
  ['post', `${V}/verify`, 'verify', 'verify'],
  ['post', `${V}/request-changes`, 'requestChanges', 'verify'],
  ['post', `${V}/reject`, 'reject', 'verify'],
  ['post', `${V}/publish`, 'publish', 'publish'],
  ['post', `${V}/return`, 'returnVerified', 'publish'],
  ['post', `${V}/suspend`, 'suspend', 'publish'],
  ['post', `${V}/reinstate`, 'reinstate', 'publish'],
  ['post', `${V}/retire`, 'retire', 'publish'],
  ['post', '/t/archive', 'archive', 'publish'],
  ['post', '/t/restore', 'restore', 'publish'],
];
const ALLOWED: Record<string, string[]> = {
  'Super Admin': ['view', 'create', 'verify', 'publish'],
  'Platform Admin': ['view', 'create'],
  'Template Reviewer': ['view', 'verify'],
  'Template Publisher': ['view', 'publish'],
  'Platform Support': [],
  'Finance Administrator': [],
};

/** The real module, controllers and guard over HTTP; the services behind them and the role lookup are stand-ins. */
describe('certification templates: who may call what', () => {
  let app: INestApplication;
  let platformRole = '';
  /** Academy id → the caller's role in it. */
  let academyRoles: Record<string, string> = {};
  const resolution = new PermissionResolutionService();
  const audit = { record: vi.fn() };
  const service = Object.fromEntries(
    [...ROUTES.map((r) => r[2]), 'listPublished', 'getPublished'].map((m) => [
      m,
      vi.fn(() =>
        m === 'readSourceDocument'
          ? { name: 'a.pdf', contentType: 'application/pdf', body: Buffer.from('%PDF-') }
          : {},
      ),
    ]),
  );

  beforeAll(async () => {
    const globals = [
      { provide: AdminPrismaService, useValue: {} },
      { provide: TenantPrismaService, useValue: {} },
      { provide: TenantContextService, useValue: {} },
      { provide: AuditService, useValue: audit },
      { provide: ConfigService, useValue: { get: () => ({}) } },
      { provide: AuthorizationShadowService, useValue: { observe: () => undefined } },
      {
        provide: PermissionsService,
        useValue: {
          hasPermission: async (_u: string, permission: string, scope: { academyId?: string }) =>
            scope.academyId
              ? resolution
                  .permissionsOf('academy', [academyRoles[scope.academyId] ?? ''])
                  .has(permission)
              : resolution.permissionsOf('platform', [platformRole]).has(permission),
        },
      },
    ];
    @Global()
    @Module({ providers: globals, exports: globals.map((g) => g.provide) })
    class Globals {}

    let builder = Test.createTestingModule({
      imports: [Globals, CertificationTemplatesModule],
      providers: [{ provide: APP_GUARD, useClass: PermissionGuard }],
    });
    // Resolves every dependency of the real module first: a missing import fails here.
    await builder.compile();
    for (const token of [
      OfficialTemplatesService,
      TemplateWorkflowService,
      TemplateSourceEvidenceService,
      TemplateCatalogueService,
    ]) {
      builder = builder.overrideProvider(token).useValue(service);
    }
    app = (await builder.compile()).createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.use((req: { user?: unknown }, _res: unknown, next: () => void) => {
      req.user = { id: 'someone' };
      next();
    });
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => {
    vi.clearAllMocks();
    platformRole = '';
    academyRoles = {};
  });

  const bodies: Record<string, object> = {
    create: { title: 'T', certificationExamId: 'e' },
    updateVersion: { revision: 0 },
    setFieldValue: { state: 'unknown' },
    fieldDecision: { fieldPath: 'domains', verification: 'verified' },
  };

  it.each(Object.keys(ALLOWED))('%s', async (name) => {
    platformRole = name;
    for (const [verb, path, method, needs] of ROUTES) {
      const call = request(app.getHttpServer())[verb](
        `/platform-admin/certification-templates${path}`,
      );
      const response = await (method === 'uploadSourceDocument'
        ? call.field('sourceType', 'official').attach('file', Buffer.from('%PDF-'), 'a.pdf')
        : verb === 'get'
          ? call
          : call.send(bodies[method] ?? {}));
      const allowed = ALLOWED[name]!.includes(needs);
      const at = { verb, path };
      expect({ ...at, refused: response.status === 403, failed: response.status >= 400 }).toEqual({
        ...at,
        refused: !allowed,
        failed: !allowed,
      });
      expect({ ...at, calls: service[method]!.mock.calls.length }).toEqual({
        ...at,
        calls: allowed ? 1 : 0,
      });
    }
    const refused = ROUTES.filter((r) => !ALLOWED[name]!.includes(r[3]));
    expect(audit.record).toHaveBeenCalledTimes(refused.length);
  });

  it('an Academy role opens the catalogue of its own Academy only, and nothing of the platform’s', async () => {
    academyRoles = { mine: 'Academy Owner' };
    const get = async (path: string) => (await request(app.getHttpServer()).get(path)).status;
    expect(await get('/academies/mine/exam-templates')).toBe(200);
    expect(await get('/academies/mine/exam-templates/t')).toBe(200);
    expect(await get('/academies/other/exam-templates')).toBe(403);
    expect(await get('/academies/other/exam-templates/t')).toBe(403);
    expect(await get('/platform-admin/certification-templates')).toBe(403);
    expect(service.listPublished).toHaveBeenCalledTimes(1);
  });

  it('an Academy cannot write to an official template', async () => {
    academyRoles = { mine: 'Academy Owner' };
    for (const verb of ['post', 'patch', 'put', 'delete'] as const) {
      const response = await request(app.getHttpServer())[verb]('/academies/mine/exam-templates/t');
      expect(response.status).toBe(404);
    }
  });

  it('refuses fields a request may not set', async () => {
    platformRole = 'Super Admin';
    const patch = (body: object) =>
      request(app.getHttpServer())
        .patch(`/platform-admin/certification-templates${V}`)
        .send({ revision: 0, ...body });
    for (const body of [
      { status: 'published' },
      { verifiedByUserId: 'someone' },
      { templateId: 'x' },
    ]) {
      expect((await patch(body)).status).toBe(400);
    }
    expect(service.updateVersion).not.toHaveBeenCalled();
  });
});
