import { type INestApplication, Global, Module, ValidationPipe } from '@nestjs/common';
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
import { ExaminationAllocationsService } from '../../src/modules/examinations/examination-allocations.service';
import { ExaminationBlueprintsService } from '../../src/modules/examinations/examination-blueprints.service';
import { ExaminationSectionsService } from '../../src/modules/examinations/examination-sections.service';
import { ExaminationTemplatesService } from '../../src/modules/examinations/examination-templates.service';
import { ExaminationsModule } from '../../src/modules/examinations/examinations.module';
import { ExaminationsService } from '../../src/modules/examinations/examinations.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { NotificationsModule } from '../../src/modules/notifications/notifications.module';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';

type Need = 'view' | 'create' | 'manage' | 'review' | 'publish';
const BLUEPRINT = {
  totalQuestions: 1,
  totalMarks: 1,
  totalDurationMinutes: 1,
  passingThreshold: 1,
  passingThresholdType: 'percentage',
};
const EXAM = { certificationId: 'c', name: 'E', examinationType: 'mock', blueprint: BLUEPRINT };
const FROM_TEMPLATE = {
  templateId: 't',
  templateVersionId: 'tv',
  name: 'E',
  examinationType: 'mock',
};
const V = '/e/blueprints/v';
const ROUTES: [
  verb: 'get' | 'post' | 'patch' | 'delete',
  path: string,
  needs: Need,
  body?: object,
][] = [
  ['get', '', 'view'],
  ['get', '/summary', 'view'],
  ['get', '/pending-reviews', 'view'],
  ['get', '/e', 'view'],
  ['get', '/e/preview', 'view'],
  ['get', '/e/history', 'view'],
  ['get', '/e/review-readiness', 'view'],
  ['get', '/e/blueprints', 'view'],
  ['get', V, 'view'],
  ['post', `${V}/validate`, 'view'],
  ['get', `${V}/validation`, 'view'],
  ['get', `${V}/sections`, 'view'],
  ['get', `${V}/questions`, 'view'],
  ['get', '/options', 'create'],
  ['post', '', 'create', EXAM],
  ['get', '/from-template/t/versions/tv', 'create'],
  ['post', '/from-template', 'create', FROM_TEMPLATE],
  ['post', '/from-template/plan', 'create', { templateId: 't', templateVersionId: 'tv' }],
  ['get', `${V}/template`, 'view'],
  ['post', `${V}/save-as-template`, 'manage', { title: 'T' }],
  ['patch', '/e', 'manage', { name: 'N' }],
  ['post', '/e/activate', 'manage'],
  ['post', '/e/deactivate', 'manage'],
  ['post', '/e/archive', 'manage'],
  ['post', '/e/submit-review', 'manage'],
  ['post', '/e/withdraw-review', 'manage'],
  ['post', '/e/blueprints', 'manage', BLUEPRINT],
  ['patch', V, 'manage', { totalMarks: 2 }],
  ['post', `${V}/clone`, 'manage'],
  ['post', `${V}/sections`, 'manage', { name: 'S', sequence: 0, questionCount: 1, marks: 1 }],
  ['patch', `${V}/sections/s`, 'manage', { name: 'S' }],
  ['delete', `${V}/sections/s`, 'manage'],
  ['get', `${V}/questions/available`, 'manage'],
  ['get', `${V}/questions/sources`, 'manage'],
  ['post', `${V}/questions/bulk`, 'manage', { sectionId: 's', questionIds: ['q'] }],
  ['patch', `${V}/questions/q`, 'manage', { marks: 2 }],
  ['delete', `${V}/questions/q`, 'manage'],
  ['post', '/e/approve', 'review', { note: 'ok' }],
  ['post', '/e/reject', 'review', { note: 'no' }],
  ['post', '/e/request-revision', 'review', { note: 'more' }],
  ['post', '/e/publish', 'publish'],
  ['post', '/e/unpublish', 'publish'],
  ['patch', '/e/dates', 'publish', { availabilityEnd: '2031-01-01T00:00:00.000Z' }],
];
/** Decision Q8: Reviewers decide on a review and cannot publish; Examination Managers create and publish. */
const ALLOWED: Record<string, Need[]> = {
  'Academy Owner': ['view', 'create', 'manage', 'review', 'publish'],
  'Academy Administrator': ['view', 'create', 'manage', 'review', 'publish'],
  'Examination Manager': ['view', 'create', 'manage', 'publish'],
  Reviewer: ['view', 'review'],
  'Finance Manager': [],
  Candidate: [],
};

/** The real module, controllers, validation and guard over HTTP; the services behind them are stand-ins. */
describe('Academy examinations: who may call what', () => {
  let app: INestApplication;
  /** Academy id → the caller's role in it. */
  let roles: Record<string, string> = {};
  const resolution = new PermissionResolutionService();
  const called = vi.fn();
  const service = new Proxy(
    {},
    {
      get: (_target, method) =>
        // Nest asks every provider for these; a function would be taken for a promise or a hook.
        typeof method === 'symbol' || method === 'then' || /^(on[A-Z]|before)/.test(method)
          ? undefined
          : async (...args: unknown[]) => {
              called(method, ...args);
              return {};
            },
    },
  );
  const send = (
    verb: (typeof ROUTES)[number][0],
    path: string,
    body: object = {},
    academy = 'mine',
  ) => {
    const call = request(app.getHttpServer())[verb](`/academies/${academy}/examinations${path}`);
    return verb === 'get' ? call : call.send(body);
  };

  beforeAll(async () => {
    const globals = [
      { provide: AdminPrismaService, useValue: {} },
      { provide: TenantPrismaService, useValue: {} },
      { provide: TenantContextService, useValue: {} },
      { provide: AuditService, useValue: { record: vi.fn() } },
      { provide: ConfigService, useValue: { get: () => ({}) } },
      { provide: AuthorizationShadowService, useValue: { observe: () => undefined } },
      {
        provide: PermissionsService,
        useValue: {
          hasPermission: async (_u: string, permission: string, scope: { academyId?: string }) =>
            resolution
              .permissionsOf('academy', [roles[scope.academyId ?? ''] ?? ''])
              .has(permission),
        },
      },
    ];
    @Global()
    @Module({ providers: globals, exports: globals.map((g) => g.provide) })
    class Globals {}
    // Its queue would connect to Redis.
    @Module({
      providers: [{ provide: NotificationsService, useValue: {} }],
      exports: [NotificationsService],
    })
    class NoNotifications {}

    let builder = Test.createTestingModule({
      imports: [Globals, ExaminationsModule],
      providers: [{ provide: APP_GUARD, useClass: PermissionGuard }],
    })
      .overrideModule(NotificationsModule)
      .useModule(NoNotifications);
    // Resolves every dependency of the real module first: a missing import fails here.
    await builder.compile();
    for (const token of [
      ExaminationsService,
      ExaminationBlueprintsService,
      ExaminationSectionsService,
      ExaminationAllocationsService,
      ExaminationTemplatesService,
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
    roles = {};
  });

  it.each(Object.keys(ALLOWED))('%s', async (role) => {
    roles = { mine: role };
    for (const [verb, path, needs, body] of ROUTES) {
      called.mockClear();
      const { status } = await send(verb, path, body);
      const allowed = ALLOWED[role]!.includes(needs);
      const at = { verb, path };
      expect({ ...at, refused: status === 403, failed: status >= 400 }).toEqual({
        ...at,
        refused: !allowed,
        failed: !allowed,
      });
      expect({ ...at, calls: called.mock.calls.length }).toEqual({ ...at, calls: allowed ? 1 : 0 });
    }
  });

  it('a role in one Academy opens nothing in another', async () => {
    roles = { mine: 'Academy Owner' };
    for (const [verb, path, , body] of ROUTES) {
      expect((await send(verb, path, body, 'other')).status).toBe(403);
    }
    expect(called).not.toHaveBeenCalled();
  });

  it.each(['patch', 'post', 'delete'] as const)(
    'no %s on a template snapshot exists',
    async (verb) => {
      roles = { mine: 'Academy Owner' };
      expect((await send(verb, `${V}/template`)).status).toBe(404);
    },
  );

  it.each<[string, 'post' | 'patch', string, object]>([
    ['another Academy', 'post', '', { ...EXAM, academyId: 'other' }],
    [
      'a template without its version',
      'post',
      '/from-template',
      { ...FROM_TEMPLATE, templateVersionId: undefined },
    ],
    [
      'an empty template version',
      'post',
      '/from-template',
      { ...FROM_TEMPLATE, templateVersionId: '' },
    ],
    ['template content', 'post', '/from-template', { ...FROM_TEMPLATE, templateSnapshot: {} }],
    [
      'another certification than the template’s',
      'post',
      '/from-template',
      { ...FROM_TEMPLATE, certificationId: 'c' },
    ],
    [
      'another Academy with a template',
      'post',
      '/from-template',
      { ...FROM_TEMPLATE, academyId: 'other' },
    ],
    ['a changed snapshot', 'patch', V, { templateSnapshot: {} }],
    ['a changed template version', 'patch', V, { templateVersionId: 'x' }],
    [
      'a wrong own value',
      'post',
      '/from-template',
      { ...FROM_TEMPLATE, settings: { totalQuestions: 0 } },
    ],
    ['a status', 'patch', '/e', { status: 'active' }],
    ['the certification of an existing examination', 'patch', '/e', { certificationId: 'x' }],
    ['a version status', 'patch', V, { status: 'published' }],
    ['a scoring method that is not implemented', 'patch', V, { evaluationMethod: 'grade_based' }],
    ['no questions', 'patch', V, { totalQuestions: 0 }],
    ['a date that is none', 'patch', V, { availabilityEnd: 'soon' }],
    ['marks after publication', 'patch', '/e/dates', { totalMarks: 5 }],
    ['the start date after publication', 'patch', '/e/dates', { availabilityStart: '2031-01-01' }],
    ['a review state that is not a date', 'post', '/e/approve', { expectedUpdatedAt: 'x' }],
    ['no questions to add', 'post', `${V}/questions/bulk`, { sectionId: 's', questionIds: [] }],
  ])('refuses %s', async (_name, verb, path, body) => {
    roles = { mine: 'Academy Owner' };
    expect((await send(verb, path, body)).status).toBe(400);
    expect(called).not.toHaveBeenCalled();
  });
});
