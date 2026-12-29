import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { Logger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { JWKS_RESOLVER, LocalJwksResolver } from '../../src/auth/jwks-resolver';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { createTestKeySet, signTestToken } from '../support/test-jwt';

const canRun = Boolean(
  process.env.APP_ADMIN_DATABASE_URL &&
  process.env.DATABASE_URL &&
  process.env.KEYCLOAK_URL &&
  process.env.KEYCLOAK_REALM &&
  process.env.S3_ENDPOINT,
);
const tag = 'e2e-orgapp';
const PDF = Buffer.from('%PDF-1.7\nregistration extract');
const REVIEW = 'platform-admin/organization-applications';
const MINE = 'me/organization-applications';

/**
 * User Management Milestone 07 through HTTP: the real guards, validation,
 * database and object storage. The rules themselves are covered in
 * test/support/organization-applications.suite.ts.
 */
describe.skipIf(!canRun)('Organization applications over HTTP', { timeout: 60_000 }, () => {
  let app: INestApplication;
  let sign: (name: string, realmRoles: string[]) => Promise<string>;
  const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  const email = (name: string) => `${tag}-${name}@example.com`;
  const ids: Record<string, string> = {};
  const tokens: Record<string, string> = {};

  const as = (who: string, method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
    request(app.getHttpServer())
      [method](`/api/v1/${path}`)
      .set('Authorization', `Bearer ${tokens[who]}`);

  async function person(name: string, platformRole?: string, inToken = platformRole) {
    tokens[name] = await sign(name, inToken ? ['Candidate', inToken] : ['Candidate']);
    await as(name, 'get', 'me').expect(200);
    const user = await db.user.update({
      where: { email: email(name) },
      data: { emailVerifiedAt: new Date() },
    });
    ids[name] = user.id;
    if (platformRole) {
      const role = await db.role.findFirstOrThrow({
        where: { scope: 'platform', name: platformRole, type: 'system' },
      });
      await db.userRole.create({ data: { userId: user.id, roleId: role.id } });
    }
  }

  /** An organization that is already open, with this person as its Owner. */
  async function ownerOf(name: string, kind: 'academy' | 'corporate') {
    await person(name);
    const label = `${tag}-${name}`;
    const tenant =
      kind === 'academy'
        ? { academyId: (await db.academy.create({ data: { name: label, status: 'active' } })).id }
        : {
            corporateId: (
              await db.corporateAccount.create({
                data: { code: label, legalName: label, status: 'active' },
              })
            ).id,
          };
    const role = await db.role.findFirstOrThrow({
      where: {
        scope: kind,
        name: kind === 'academy' ? 'Academy Owner' : 'Owner',
        academyId: null,
        corporateId: null,
      },
    });
    await db.userRole.create({ data: { userId: ids[name]!, roleId: role.id, ...tenant } });
  }

  const details = (kind: string, name: string) => ({
    kind,
    organizationName: `${tag}-Org ${name}`,
    ...(kind === 'corporate' ? { organizationCode: `${tag}-${name}` } : {}),
    contactName: 'Ada Lovelace',
    contactEmail: 'contact@example.com',
    contactPhone: '+31 20 000 0000',
    addressLine: 'Keizersgracht 1',
    country: 'Netherlands',
    website: '',
    businessRegistrationRef: `${tag}-${name}`,
  });

  async function submitted(who: string, kind: string): Promise<string> {
    const { body } = await as(who, 'post', MINE).send(details(kind, who)).expect(201);
    const { id } = body.data;
    await as(who, 'post', `${MINE}/${id}/documents`)
      .field('category', 'registration')
      .attach('file', PDF, { filename: 'Überblick (1).pdf', contentType: 'text/html' })
      .expect(201);
    await as(who, 'post', `${MINE}/${id}/submit`).send({}).expect(201);
    return id;
  }

  async function cleanup(): Promise<void> {
    const users = `(SELECT id FROM users WHERE email LIKE '${tag}-%')`;
    const apps = `(SELECT id FROM academy_applications WHERE organization_name LIKE '${tag}-%')`;
    const academies = `(SELECT id FROM academies WHERE name LIKE '${tag}-%')`;
    const corporates = `(SELECT id FROM corporate_accounts WHERE legal_name LIKE '${tag}-%')`;
    for (const sql of [
      `DELETE FROM notification_events WHERE recipient_user_id IN ${users}`,
      `DELETE FROM academy_application_events WHERE application_id IN ${apps}`,
      `DELETE FROM academy_application_documents WHERE application_id IN ${apps}`,
      `DELETE FROM academy_application_submissions WHERE application_id IN ${apps}`,
      `DELETE FROM academy_applications WHERE id IN ${apps}`,
      `DELETE FROM user_roles WHERE user_id IN ${users}`,
      `DELETE FROM academy_members WHERE academy_id IN ${academies}`,
      `DELETE FROM corporate_employees WHERE corporate_id IN ${corporates}`,
      `DELETE FROM academies WHERE name LIKE '${tag}-%'`,
      `DELETE FROM corporate_accounts WHERE legal_name LIKE '${tag}-%'`,
      `DELETE FROM users WHERE email LIKE '${tag}-%'`,
    ]) {
      await db.$executeRawUnsafe(sql);
    }
  }

  beforeAll(async () => {
    await cleanup();
    const keySet = await createTestKeySet();
    const issuer = `${process.env.KEYCLOAK_URL!.replace(/\/+$/, '')}/realms/${process.env.KEYCLOAK_REALM}`;
    sign = (name, roles) =>
      signTestToken(keySet.privateKey, {
        sub: `${tag}-${name}-sub`,
        email: email(name),
        issuer,
        audience: process.env.KEYCLOAK_CLIENT_ID as string,
        extra: { realm_access: { roles } },
      });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(JWKS_RESOLVER)
      .useValue(new LocalJwksResolver(keySet.jwks))
      .compile();
    app = moduleRef.createNestApplication();
    app.useLogger(app.get(Logger));
    app.setGlobalPrefix('api/v1');
    // As in main.ts: an unknown field is refused, not ignored.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();

    // Leaves real Super Admins, and those of suites running now, alone.
    const notifications = app.get(NotificationsService, { strict: false });
    const record = notifications.record.bind(notifications);
    vi.spyOn(notifications, 'record').mockImplementation(async (tx, params) =>
      Object.values(ids).includes(params.recipientUserId) ? record(tx, params) : [],
    );

    await person('super', 'Super Admin');
    await person('stale', 'Super Admin', ''); // in VCS, but not in the token
    await person('claims', undefined, 'Super Admin'); // in the token, but not in VCS
    await person('admin', 'Platform Admin');
    await person('support', 'Platform Support');
    await person('finance', 'Finance Administrator');
    await ownerOf('academyowner', 'academy');
    await ownerOf('corporateowner', 'corporate');
    await person('academy');
    await person('corporate');
    await person('stranger');
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await cleanup();
    await db.$disconnect();
  }, 30_000);

  // In keycloak mode the stand-in derives token roles from VCS, so the two cannot differ there.
  const mismatches = process.env.E2E_KEYCLOAK === '1' ? [] : ['stale', 'claims'];

  it.each(['academy', 'corporate'])('%s: from application to open workspace', async (kind) => {
    const id = await submitted(kind, kind);
    const { body: seen } = await as(kind, 'get', `${MINE}/${id}`).expect(200);
    const [document] = seen.data.documents;
    expect(document).toMatchObject({ name: 'Überblick (1).pdf', submitted: true });
    expect(JSON.stringify(seen)).not.toMatch(/storageKey|organization-applications\//);

    // Closed until it is approved.
    const { academyId, corporateId } = await db.organizationApplication.findUniqueOrThrow({
      where: { id },
    });
    const workspace =
      kind === 'academy' ? `academies/${academyId}/profile` : `corporate/${corporateId}/profile`;
    await as(kind, 'get', workspace).expect(404);

    const refused = [
      'admin',
      'support',
      'finance',
      kind,
      ...(kind === 'academy' ? ['academyowner', ...mismatches] : ['corporateowner']),
    ];
    for (const who of refused) {
      const act = (path: string, body: object) =>
        as(who, 'post', `${REVIEW}/${id}/${path}`).send(body);
      await act('approve', { version: 1 }).expect(403);
      await act('reject', { version: 1, reason: 'Should not be possible.' }).expect(403);
      await act('start-review', {}).expect(403);
      await act('request-information', { version: 1, reason: 'Should not be possible.' }).expect(
        403,
      );
      await act('activation/retry', {}).expect(403);
      await act('notes', { text: 'x' }).expect(403);
      await as(who, 'patch', `${REVIEW}/${id}/documents/${document.id}`)
        .send({ status: 'verified' })
        .expect(403);
      await as(who, 'get', `${REVIEW}/${id}/documents/${document.id}/content`).expect(403);
    }

    const act = (path: string, body: object) =>
      as('super', 'post', `${REVIEW}/${id}/${path}`).send(body);
    await act('approve', { version: 1 }).expect(409); // not under review yet
    await act('start-review', {}).expect(201);
    await as('super', 'patch', `${REVIEW}/${id}/documents/${document.id}`)
      .send({ status: 'verified' })
      .expect(200);
    await act('notes', { text: 'INTERNAL remark' }).expect(201);
    const { body: approved } = await act('approve', { version: 1 }).expect(201);
    expect(approved.data).toMatchObject({
      status: 'approved',
      activation: { status: 'completed' },
      organization: { status: 'active' },
    });
    await act('approve', { version: 1 }).expect(409); // replayed
    await act('reject', { version: 1, reason: 'Changed my mind.' }).expect(409);

    await as(kind, 'get', workspace).expect(200);
    const { body: after } = await as(kind, 'get', `${MINE}/${id}`).expect(200);
    expect(after.data).toMatchObject({ status: 'approved', activationPending: false });
    expect(JSON.stringify(after)).not.toMatch(/INTERNAL/);
  });

  it('stores documents privately and gives them only to their applicant and Super Admins', async () => {
    const application = await db.organizationApplication.findFirstOrThrow({
      where: { applicantUserId: ids.academy },
      include: { documents: true },
    });
    const { id: documentId, storageKey } = application.documents[0]!;
    const mine = `${MINE}/${application.id}/documents/${documentId}/content`;

    for (const [who, path] of [
      ['academy', mine],
      ['super', `${REVIEW}/${application.id}/documents/${documentId}/content`],
    ] as const) {
      const { headers, body } = await as(who, 'get', path).expect(200);
      expect(Buffer.compare(body as Buffer, PDF)).toBe(0);
      expect(headers['content-type']).toBe('application/pdf'); // not the text/html that was claimed
      expect(headers['content-disposition']).toBe(
        "attachment; filename*=UTF-8''%C3%9Cberblick%20%281%29.pdf",
      );
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['cache-control']).toBe('private, no-store');
    }
    for (const who of ['stranger', 'corporate', 'admin']) await as(who, 'get', mine).expect(404);
    await request(app.getHttpServer()).get(`/api/v1/${mine}`).expect(401);

    const direct = `${process.env.S3_ENDPOINT!.replace(/\/+$/, '')}/${process.env.S3_BUCKET}/${storageKey}`;
    expect((await fetch(direct)).status).toBe(403);
  });

  it('lets nobody read or change an application that is not theirs', async () => {
    const { id } = await db.organizationApplication.findFirstOrThrow({
      where: { applicantUserId: ids.corporate },
    });
    await as('stranger', 'get', `${MINE}/${id}`).expect(404);
    await as('stranger', 'patch', `${MINE}/${id}`).send({ city: 'x' }).expect(404);
    await as('stranger', 'post', `${MINE}/${id}/submit`).send({}).expect(404);
    await as('stranger', 'post', `${MINE}/${id}/withdraw`).send({}).expect(404);
    expect((await as('stranger', 'get', MINE).expect(200)).body.data).toEqual([]);
    for (const who of ['stranger', 'finance', 'support', 'academyowner', 'corporateowner']) {
      await as(who, 'get', REVIEW).expect(403);
      await as(who, 'get', `${REVIEW}/${id}`).expect(403);
      await as(who, 'get', `${REVIEW}/${id}/history`).expect(403);
    }
  });

  it('shows a Platform Admin the queue, without notes, audit entries or decisions', async () => {
    const { id } = await db.organizationApplication.findFirstOrThrow({
      where: { applicantUserId: ids.corporate },
    });
    const list = await as('admin', 'get', `${REVIEW}?search=${email('corporate')}`).expect(200);
    expect(list.body.data.data.map((a: { id: string }) => a.id)).toEqual([id]);
    expect((await as('admin', 'get', `${REVIEW}/${id}`).expect(200)).body.data.canDecide).toBe(
      false,
    );
    const { body } = await as('admin', 'get', `${REVIEW}/${id}/history`).expect(200);
    expect(body.data.audit).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('INTERNAL');
    const full = await as('super', 'get', `${REVIEW}/${id}/history`).expect(200);
    expect(full.body.data.audit.length).toBeGreaterThan(3);
    expect(JSON.stringify(full.body)).toContain('INTERNAL');
    // The source address is part of the audit trail.
    const entry = await db.auditLog.findFirstOrThrow({
      where: { targetId: id, action: 'application.approved' },
    });
    expect(entry.metadata).toMatchObject({ previousStatus: 'under_review', newStatus: 'approved' });
    expect(entry.metadata).toHaveProperty('sourceIp');
  });

  it('refuses a status, an applicant or anything else that is not the applicant’s to set', async () => {
    const base = details('academy', 'stranger');
    for (const extra of [
      { status: 'approved' },
      { applicantUserId: ids.super },
      { activationStatus: 'completed' },
      { reviewerUserId: ids.stranger },
      { website: 'javascript:alert(1)' },
    ]) {
      await as('stranger', 'post', MINE)
        .send({ ...base, ...extra })
        .expect(400);
    }
    const { body } = await as('stranger', 'post', MINE).send(base).expect(201);
    const { id, status } = body.data;
    expect(status).toBe('draft');
    await as('stranger', 'patch', `${MINE}/${id}`).send({ status: 'approved' }).expect(400);
    await as('stranger', 'patch', `${MINE}/${id}`).send({ kind: 'corporate' }).expect(400);
    await as('stranger', 'post', MINE).send(base).expect(409); // one open application of a kind
    await as('stranger', 'post', `${MINE}/${id}/submit`).send({}).expect(400);

    const upload = (file: Buffer) =>
      as('stranger', 'post', `${MINE}/${id}/documents`)
        .field('category', 'registration')
        .attach('file', file, { filename: 'a.pdf', contentType: 'application/pdf' });
    await upload(Buffer.from('<script>alert(1)</script>')).expect(400);
    await upload(Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)])).expect(413);

    await as('stranger', 'post', `${MINE}/${id}/withdraw`).send({}).expect(201);
    await as('stranger', 'post', `${MINE}/${id}/submit`).send({}).expect(409);
  });

  it('has none of the earlier ways around the review left', async () => {
    const { academyId } = await db.organizationApplication.findFirstOrThrow({
      where: { applicantUserId: ids.academy },
    });
    for (const path of [
      'academies/apply',
      'corporate/apply',
      'platform-admin/academies',
      'platform-admin/corporate',
      `platform-admin/academies/${academyId}/approve`,
      `academies/${academyId}/onboarding/activate`,
    ]) {
      await as('super', 'post', path).send({ name: 'x' }).expect(404);
    }
    const pending = await db.academy.create({ data: { name: `${tag}-p`, status: 'pending' } });
    await as('super', 'post', `platform-admin/academies/${pending.id}/activate`)
      .send({})
      .expect(400);
  });
});
