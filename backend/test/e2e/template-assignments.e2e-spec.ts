import { randomUUID } from 'node:crypto';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@prisma/client';
import { Logger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testDatabaseUrl } from '../../scripts/test-database-url';
import { JWKS_RESOLVER, LocalJwksResolver } from '../../src/auth/jwks-resolver';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor';
import { ObjectStorageService } from '../../src/modules/storage/object-storage.service';
import { assertTestDatabase, connect } from '../support/official-template-library';
import { createTestKeySet, signTestToken } from '../support/test-jwt';

/**
 * Milestone 01 §5/§6/§7/§11 over the real HTTP API and guards, in
 * `vendor_cert_test` only: assigning a Template Reviewer to a template,
 * reassigning, the per-template unique-active-assignment rule, and the
 * authorization gap the brief asks about — a Template Reviewer may act
 * only on a template explicitly assigned to them, enforced by the backend,
 * not by what the frontend happens to show. Service- and database-level
 * detail (reassignment races, "my assignments" tab semantics) is already
 * covered, faster and without the write-rate limit below, by
 * `test/unit/template-assignment.spec.ts`; this file exists only to prove
 * the same guard is really wired into the live HTTP routes.
 *
 * Kept deliberately small: every mutating certification-template route is
 * `@SensitiveWrite()`-throttled (20 per 60s, shared across every actor —
 * NestJS's default throttler key is the caller's IP, and every token here
 * calls through the same supertest client), and a submittable draft alone
 * costs 9 of that budget (create, structure, one upload, six field
 * declarations) before any workflow step is even attempted.
 */
for (const name of ['DATABASE_URL', 'APP_DATABASE_URL', 'APP_ADMIN_DATABASE_URL']) {
  process.env[name] = testDatabaseUrl(process.env[name], name);
}
const run = `ta-${randomUUID().slice(0, 8)}`;
const PLATFORM = '/platform-admin/certification-templates';

type Verb = 'get' | 'post' | 'put' | 'delete';
type Person = 'admin' | 'reviewerA' | 'reviewerB' | 'publisher' | 'support';

let db: PrismaClient;
let app: INestApplication;
let tokens: Record<Person, string>;
let userIds: Record<Person, string>;

async function call(who: Person, verb: Verb, path: string, body?: object, status?: number) {
  const sent = request(app.getHttpServer())
    [verb](`/api/v1${path}`)
    .set('Authorization', `Bearer ${tokens[who]}`);
  const response = await (body ? sent.send(body) : sent);
  const expected = status ? [status] : [200, 201];
  if (!expected.includes(response.status)) {
    throw new Error(`${verb} ${path}: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response.body.data ?? response.body;
}

/** A bare draft — enough to test assignment, which never looks at a version's content. */
async function rawTemplate() {
  const authority = await db.certificationAuthority.create({
    data: { code: `${run}-${randomUUID().slice(0, 6)}`, name: `SYNTHETIC authority ${run}` },
  });
  const certification = await db.certification.create({
    data: { name: `SYNTHETIC certification ${run}`, ownerType: 'platform', authorityId: authority.id, status: 'active' },
  });
  const exam = await db.certificationExam.create({
    data: { name: `SYNTHETIC exam ${run}`, certificationId: certification.id, authorityId: authority.id, ownerType: 'platform', status: 'active' },
  });
  const created = await call('admin', 'post', PLATFORM, {
    title: `SYNTHETIC template ${randomUUID().slice(0, 8)}`,
    certificationExamId: exam.id,
  });
  return created.id as string;
}

const KNOWN = ['totalQuestions', 'totalMarks', 'durationMinutes', 'questionTypes', 'passingScore', 'domains'];

/** A draft with just enough structure and evidence to be submittable. */
async function newTemplate() {
  const t = await rawTemplate();
  const found = await call('admin', 'get', `${PLATFORM}/${t}`);
  const v = found.versions[0].id as string;
  const version = `${PLATFORM}/${t}/versions/${v}`;
  await request(app.getHttpServer())
    .patch(`/api/v1${version}`)
    .set('Authorization', `Bearer ${tokens.admin}`)
    .send({
      revision: 0,
      totalQuestions: 50,
      totalMarks: 50,
      durationMinutes: 60,
      questionTypes: ['single_choice'],
      passingScore: 60,
      passingScoreUnit: 'percent',
      domains: [
        { domainKey: 'd1', name: 'SYNTHETIC domain', order: 0, weightPct: 100, topics: [{ title: 'SYNTHETIC objective', order: 0 }] },
      ],
    })
    .expect(200);
  const upload = await request(app.getHttpServer())
    .post(`/api/v1${version}/source-documents`)
    .set('Authorization', `Bearer ${tokens.admin}`)
    .field('sourceType', 'official')
    .field('title', `SYNTHETIC source ${randomUUID().slice(0, 8)}`)
    .attach('file', Buffer.from('%PDF-1.7 synthetic'), 'synthetic.pdf');
  for (const path of KNOWN) {
    await call('admin', 'put', `${version}/fields/${path}/evidence`, {
      state: 'known',
      sourceDocumentId: upload.body.data.id,
      quotation: 'SYNTHETIC quotation',
    });
  }
  return { t, v };
}

beforeAll(async () => {
  db = connect('DATABASE_URL');
  await assertTestDatabase([db, connect('APP_DATABASE_URL'), connect('APP_ADMIN_DATABASE_URL')]);
  const { privateKey, jwks } = await createTestKeySet();
  const { AppModule } = await import('../../src/app.module');
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(JWKS_RESOLVER)
    .useValue(new LocalJwksResolver(jwks))
    .overrideProvider(ObjectStorageService)
    .useValue({ buildKey: () => `synthetic/${randomUUID()}`, put: async () => undefined })
    .compile();
  app = module.createNestApplication();
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());
  await app.init();

  const issuer = `${process.env.KEYCLOAK_URL!.replace(/\/+$/, '')}/realms/${process.env.KEYCLOAK_REALM}`;
  const roles: Record<Person, string> = {
    admin: 'Platform Admin',
    reviewerA: 'Template Reviewer',
    reviewerB: 'Template Reviewer',
    publisher: 'Template Publisher',
    support: 'Platform Support',
  };
  tokens = {} as Record<Person, string>;
  userIds = {} as Record<Person, string>;
  for (const [who, name] of Object.entries(roles) as [Person, string][]) {
    const role = await db.role.findFirstOrThrow({
      where: { scope: 'platform', name, academyId: null, corporateId: null },
    });
    const user = await db.user.create({
      data: { email: `${run}-${who}@example.test`, authProviderId: `${run}-${who}` },
    });
    userIds[who] = user.id;
    await db.userRole.create({ data: { userId: user.id, roleId: role.id, status: 'active' } });
    tokens[who] = await signTestToken(privateKey, {
      sub: `${run}-${who}`,
      email: `${run}-${who}@example.test`,
      issuer,
      audience: process.env.KEYCLOAK_CLIENT_ID,
      expiresInSeconds: 1200,
    });
  }
}, 90_000);
afterAll(async () => {
  await app?.close();
  await db?.$disconnect();
});

describe('assigning and reassigning a verifier', () => {
  it('lists only accounts holding Template Reviewer (or Super Admin)', async () => {
    const eligible = await call('admin', 'get', `${PLATFORM}/verifiers/eligible`);
    const ids = eligible.map((v: { id: string }) => v.id);
    expect(ids).toEqual(expect.arrayContaining([userIds.reviewerA, userIds.reviewerB]));
    expect(ids).not.toContain(userIds.publisher);
    expect(ids).not.toContain(userIds.support);
  });

  it('refuses to assign someone who is not an eligible verifier', async () => {
    const t = await rawTemplate();
    await call('admin', 'post', `${PLATFORM}/${t}/assignment`, { userId: userIds.support }, 400);
  });

  it('assigns, shows the current assignment, reassigns, and keeps history', async () => {
    const t = await rawTemplate();
    const first = await call('admin', 'post', `${PLATFORM}/${t}/assignment`, {
      userId: userIds.reviewerA,
      note: 'First pass',
    });
    expect(first).toMatchObject({ assignedToUserId: userIds.reviewerA, status: 'active' });
    await call('admin', 'post', `${PLATFORM}/${t}/assignment`, { userId: userIds.reviewerB });
    const detail = await call('admin', 'get', `${PLATFORM}/${t}/assignment`);
    expect(detail.current).toMatchObject({ assignedToUserId: userIds.reviewerB, status: 'active' });
    expect(detail.history).toHaveLength(2);
    expect(
      detail.history.find((a: { assignedToUserId: string }) => a.assignedToUserId === userIds.reviewerA),
    ).toMatchObject({ status: 'ended', endReason: 'Reassigned' });
  });

  it('refuses a second active assignment to the same reviewer, and removal leaves it unassigned', async () => {
    const t = await rawTemplate();
    await call('admin', 'post', `${PLATFORM}/${t}/assignment`, { userId: userIds.reviewerA });
    await call('admin', 'post', `${PLATFORM}/${t}/assignment`, { userId: userIds.reviewerA }, 409);
    await call('admin', 'delete', `${PLATFORM}/${t}/assignment`);
    expect((await call('admin', 'get', `${PLATFORM}/${t}/assignment`)).current).toBeNull();
  });

  it('the assignment endpoints are refused to anyone without certification.template.assign', async () => {
    const t = await rawTemplate();
    for (const who of ['reviewerA', 'publisher', 'support'] as Person[]) {
      await call(who, 'get', `${PLATFORM}/verifiers/eligible`, undefined, 403);
      await call(who, 'get', `${PLATFORM}/${t}/assignment`, undefined, 403);
      await call(who, 'post', `${PLATFORM}/${t}/assignment`, { userId: userIds.reviewerB }, 403);
    }
  });
});

describe('a Template Reviewer may act only on a template assigned to them', () => {
  it(
    'is refused by id before assignment, succeeds once assigned, and publishing stays unrestricted by it',
    { timeout: 60_000 },
    async () => {
      const { t, v } = await newTemplate();
      const version = `${PLATFORM}/${t}/versions/${v}`;
      await call('admin', 'post', `${version}/submit`);
      // Direct, unauthorized API access by id (brief §11.8) — refused before any field is even decided.
      await call('reviewerA', 'post', `${version}/verify`, undefined, 403);
      await call('admin', 'post', `${PLATFORM}/${t}/assignment`, { userId: userIds.reviewerA });
      const { fieldRecords } = await call('reviewerA', 'get', version);
      for (const { fieldPath } of fieldRecords) {
        await call('reviewerA', 'post', `${version}/field-decisions`, { fieldPath, verification: 'verified' });
      }
      await call('reviewerA', 'post', `${version}/verify`);
      // The publisher never held this assignment — publishing is a separate, unrestricted operation.
      await call('publisher', 'post', `${version}/publish`);
      expect((await call('admin', 'get', version)).status).toBe('published');
    },
  );
});
