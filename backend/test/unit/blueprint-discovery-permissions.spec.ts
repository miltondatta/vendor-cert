import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthorizationShadowService } from '../../src/auth/authorization-shadow.service';
import { PermissionGuard } from '../../src/auth/permission.guard';
import { PermissionResolutionService } from '../../src/auth/permission-resolution.service';
import { PermissionsService } from '../../src/auth/permissions.service';
import { BlueprintDiscoveryService } from '../../src/modules/ai/blueprint-discovery.service';
import { PlatformBlueprintDiscoveryController } from '../../src/modules/ai/platform-blueprint-discovery.controller';
import { AuditService } from '../../src/modules/audit/audit.service';

const ROUTES = [
  ['get', '', 'list', 'view'],
  ['get', '/r', 'getByIdOrThrow', 'view'],
  ['post', '', 'create', 'create'],
  ['post', '/r/start', 'start', 'create'],
  ['post', '/r/regenerate', 'requestRegeneration', 'create'],
  ['post', '/r/versions/v/submit-for-review', 'submitForReview', 'create'],
  ['post', '/r/versions/v/review', 'reviewDecision', 'verify'],
  ['post', '/r/versions/v/archive', 'archiveVersion', 'verify'],
] as const;
const ALLOWED: Record<string, string[]> = {
  'Super Admin': ['view', 'create', 'verify'],
  'Platform Admin': ['view', 'create'],
  'Template Reviewer': ['view', 'verify'],
  'Platform Support': [],
  'Finance Administrator': [],
};

/** The real controller and guard over HTTP; only the role lookup and the service behind them are stand-ins. */
describe('platform blueprint discovery: who may call what', () => {
  let app: INestApplication;
  let role = '';
  const resolution = new PermissionResolutionService();
  const audit = { record: vi.fn() };
  const service = Object.fromEntries(ROUTES.map(([, , method]) => [method, vi.fn(() => ({}))]));

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PlatformBlueprintDiscoveryController],
      providers: [
        { provide: BlueprintDiscoveryService, useValue: service },
        { provide: AuditService, useValue: audit },
        { provide: AuthorizationShadowService, useValue: { observe: () => undefined } },
        {
          provide: PermissionsService,
          useValue: {
            hasPermission: async (_user: string, permission: string) =>
              resolution.permissionsOf('platform', [role]).has(permission),
          },
        },
        { provide: APP_GUARD, useClass: PermissionGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((req: { user?: unknown }, _res: unknown, next: () => void) => {
      req.user = { id: 'someone' };
      next();
    });
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it.each(Object.keys(ALLOWED))('%s', async (name) => {
    role = name;
    for (const [verb, path, method, needs] of ROUTES) {
      const response = await request(app.getHttpServer())
        [verb](`/platform-admin/ai/blueprint-discovery${path}`)
        .send(verb === 'post' ? { decision: 'approve' } : undefined);
      const allowed = ALLOWED[name]!.includes(needs);
      expect({ path, verb, refused: response.status === 403 }).toEqual({
        path,
        verb,
        refused: !allowed,
      });
      expect(service[method]!.mock.calls.length).toBe(allowed ? 1 : 0);
    }
    const refused = ROUTES.filter(([, , , needs]) => !ALLOWED[name]!.includes(needs));
    expect(audit.record).toHaveBeenCalledTimes(refused.length);
  });
});
