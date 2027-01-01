import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@prisma/client';
import { Logger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { importRecoveredBlueprints } from '../../scripts/import-recovered-blueprints';
import {
  type BackupSource,
  type BackupVersion,
  convertVersion,
} from '../../scripts/recovered-blueprints';
import { testDatabaseUrl } from '../../scripts/test-database-url';
import { JWKS_RESOLVER, LocalJwksResolver } from '../../src/auth/jwks-resolver';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor';
import { ObjectStorageService } from '../../src/modules/storage/object-storage.service';
import { assertTestDatabase, connect } from '../support/official-template-library';
import { createTestKeySet, signTestToken } from '../support/test-jwt';

/**
 * Exam blueprints over the real HTTP API and guards, in `vendor_cert_test` only:
 * the recovered records as a Platform Admin sees them, and the way of a
 * blueprint from draft to an Academy's own mock exam.
 *
 * The recovered PMP and CCNA drafts are only read here. Publishing needs three
 * real people who checked the sources, so the whole way is walked with a copy
 * that says in every name that it is a test and not official. Needs the roles
 * (`db:seed`) and the import in the test database. Published versions cannot be
 * deleted, so each run has its own names.
 */
for (const name of ['DATABASE_URL', 'APP_DATABASE_URL', 'APP_ADMIN_DATABASE_URL']) {
  process.env[name] = testDatabaseUrl(process.env[name], name);
}
const run = `bp-${randomUUID().slice(0, 8)}`;
const COPY = `TEST COPY, not official ${run}`;
const PLATFORM = '/platform-admin/certification-templates';
const BACKUP = resolve(__dirname, '../../../demo-seed-backup-2026-12-27/certifications');
const backup = <T>(name: string) =>
  JSON.parse(readFileSync(resolve(BACKUP, `${name}.json`), 'utf8')) as T[];

type Verb = 'get' | 'post' | 'patch' | 'put';
type Person = 'admin' | 'verifier' | 'publisher' | 'owner' | 'reader';

let db: PrismaClient;
let app: INestApplication;
let start: () => Promise<INestApplication>;
let academyId: string;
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
const listed = async (who: Person, path: string): Promise<any[]> => {
  const found = await call(who, 'get', path);
  return Array.isArray(found) ? found : found.data;
};

beforeAll(async () => {
  db = connect('DATABASE_URL');
  await assertTestDatabase([db, connect('APP_DATABASE_URL'), connect('APP_ADMIN_DATABASE_URL')]);
  const { privateKey, jwks } = await createTestKeySet();
  // Only now, so that the application reads the addresses set above.
  const { AppModule } = await import('../../src/app.module');
  start = async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(JWKS_RESOLVER)
      .useValue(new LocalJwksResolver(jwks))
      .overrideProvider(ObjectStorageService)
      .useValue({ buildKey: () => `synthetic/${randomUUID()}`, put: async () => undefined })
      .compile();
    const started = module.createNestApplication();
    started.useLogger(started.get(Logger));
    started.setGlobalPrefix('api/v1');
    started.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    started.useGlobalFilters(new AllExceptionsFilter());
    started.useGlobalInterceptors(new ResponseInterceptor());
    await started.init();
    return started;
  };
  app = await start();

  const academy = await db.academy.create({ data: { name: `SYNTHETIC ${run}`, status: 'active' } });
  academyId = academy.id;
  const issuer = `${process.env.KEYCLOAK_URL!.replace(/\/+$/, '')}/realms/${process.env.KEYCLOAK_REALM}`;
  const roles: Record<Person, [scope: 'platform' | 'academy', name: string]> = {
    admin: ['platform', 'Platform Admin'],
    verifier: ['platform', 'Template Reviewer'],
    publisher: ['platform', 'Template Publisher'],
    owner: ['academy', 'Academy Owner'],
    reader: ['academy', 'Instructor / Question Author'],
  };
  tokens = {} as Record<Person, string>;
  userIds = {} as Record<Person, string>;
  for (const [who, [scope, name]] of Object.entries(roles) as [Person, [any, string]][]) {
    const role = await db.role.findFirstOrThrow({
      where: { scope, name, academyId: null, corporateId: null },
    });
    const user = await db.user.create({
      data: { email: `${run}-${who}@example.test`, authProviderId: `${run}-${who}` },
    });
    userIds[who] = user.id;
    const place = scope === 'academy' ? { academyId } : {};
    if (scope === 'academy') {
      await db.academyMember.create({ data: { userId: user.id, academyId, status: 'active' } });
    }
    await db.userRole.create({
      data: { userId: user.id, roleId: role.id, status: 'active', ...place },
    });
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

describe('the recovered blueprints', () => {
  const find = async (query: string) => (await listed('admin', `${PLATFORM}?${query}`)) as any[];
  const codes = (rows: any[]) => rows.map((r) => r.code);

  it('are found by certification, exam code, authority and status', async () => {
    const [pmp] = await find('q=Project%20Management%20Professional');
    expect(pmp).toMatchObject({
      authorityName: 'Project Management Institute',
      versions: [{ status: 'draft' }, { status: 'draft' }],
      information: { verifiedOfficial: 0 },
    });
    expect(pmp.information.unverified).toBeGreaterThan(0);
    const [ccna] = await find('q=200-301');
    expect(ccna).toMatchObject({ examCode: '200-301' });
    expect(codes(await find(`authorityId=${ccna.authorityId}`))).toEqual([ccna.code]);
    expect(codes(await find(`certificationId=${pmp.certificationId}`))).toEqual([pmp.code]);
    expect(await find(`q=200-301&versionStatus=published`)).toEqual([]);
    expect(await find(`q=${run}-nothing`)).toEqual([]);
  });

  it('show structure, rules, status and citations', async () => {
    const [{ id }] = await find('q=Project%20Management%20Professional');
    const template = await call('admin', 'get', `${PLATFORM}/${id}`);
    const v = template.versions[0];
    expect(v).toMatchObject({ versionNumber: 2, importRef: 'BPV-PMP-2026', totalQuestions: 180 });
    const detail = await call('admin', 'get', `${PLATFORM}/${id}/versions/${v.id}`);
    expect(detail.domains.map((d: any) => Number(d.weightPct))).toEqual([33, 41, 26]);
    expect(detail.examDetails.questionFormats).toMatch(/Case or Scenario/);
    const field = (path: string) => detail.fieldRecords.find((f: any) => f.fieldPath === path);
    expect(field('breakPolicy').verification).toBe('conflict');
    expect(field('attemptLimits').state).toBe('unknown');
    expect(field('durationMinutes').citations[0].webAddress).toMatch(/^https:\/\//);
    const { blockers } = await call('admin', 'get', `${PLATFORM}/${id}/versions/${v.id}/blockers`);
    expect(blockers.length).toBeGreaterThan(0);
  });

  it('are not there for an Academy while unpublished', async () => {
    const [{ id }] = await find('q=Project%20Management%20Professional');
    await call('owner', 'get', `/academies/${academyId}/exam-templates/${id}`, undefined, 404);
    const seen = await listed('owner', `/academies/${academyId}/exam-templates?q=Professional`);
    expect(seen.map((t) => t.id)).not.toContain(id);
  });

  it('are not duplicated or overwritten by another import', async () => {
    const undo = new Error('undo');
    await expect(
      db.$transaction(
        async (tx) => {
          const { id } = await tx.certificationTemplate.findFirstOrThrow({
            where: { versions: { some: { importRef: 'BPV-PMP-2026' } } } as never,
          });
          await tx.certificationTemplate.update({ where: { id }, data: { title: 'Edited' } });
          const counts = await importRecoveredBlueprints(tx);
          for (const what of [
            'authorities',
            'certifications',
            'exams',
            'templates',
            'versions',
          ] as const) {
            expect([what, counts[what].added]).toEqual([what, 0]);
          }
          const after = await tx.certificationTemplate.findUniqueOrThrow({ where: { id } });
          expect(after.title).toBe('Edited');
          throw undo;
        },
        { timeout: 20_000 },
      ),
    ).rejects.toBe(undo);
  });
});

describe('from a draft to an Academy’s mock exam', () => {
  const pmp = backup<{ id: string; versions: BackupVersion[] }>('blueprints').find(
    (b) => b.id === 'BP-PMP',
  )!;
  const sources = new Map(backup<BackupSource>('blueprint-sources').map((s) => [s.id, s]));
  const {
    values,
    examDetails: all,
    domains,
  } = convertVersion(
    pmp.versions.find((v) => v.id === 'BPV-PMP-2026')!,
    sources,
  );
  // A few of them are enough here, and keep the number of declarations small.
  const examDetails = { breakPolicy: all.breakPolicy!, questionFormats: all.questionFormats! };
  let t: string;
  let v: string;
  let authorityId: string;
  const library = () => `/academies/${academyId}/exam-templates`;
  const version = () => `${PLATFORM}/${t}/versions/${v}`;
  const visible = async () =>
    (await listed('owner', `${library()}?q=${run}`)).map((row) => row.id).includes(t);

  it('a Platform Admin adds authority, certification, exam and blueprint by hand', async () => {
    const authority = await call('admin', 'post', '/certification-authorities', {
      code: run,
      name: `SYNTHETIC authority ${run}`,
      type: 'professional_body',
      officialWebsite: 'https://example.com',
      description: 'Only for tests.',
    });
    expect(authority).toMatchObject({
      officialWebsite: 'https://example.com',
      description: 'Only for tests.',
    });
    authorityId = authority.id;
    const certification = await call('admin', 'post', '/platform-admin/certifications', {
      name: `SYNTHETIC certification ${run}`,
      authorityId,
    });
    await call('admin', 'post', `/platform-admin/certifications/${certification.id}/activate`);
    const exams = `/platform-admin/certifications/${certification.id}/exams`;
    const exam = await call('admin', 'post', exams, { name: `SYNTHETIC exam ${run}`, code: run });
    await call('admin', 'post', `${exams}/${exam.id}/activate`);
    const created = await call('admin', 'post', PLATFORM, {
      title: COPY,
      certificationExamId: exam.id,
    });
    [t, v] = [created.id, created.versions[0].id];
  });

  it('enters the structure and declares where it comes from', { timeout: 60_000 }, async () => {
    await call('admin', 'patch', version(), {
      revision: 0,
      ...values,
      totalMarks: 180,
      passingScore: 60,
      passingScoreUnit: 'percent',
      examDetails,
      domains,
    });
    const upload = await request(app.getHttpServer())
      .post(`/api/v1${version()}/source-documents`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .field('sourceType', 'official')
      .field('title', `SYNTHETIC source ${run}`)
      .attach('file', Buffer.from('%PDF-1.7 synthetic'), 'synthetic.pdf');
    expect(upload.status).toBe(201);
    const content = { ...values, ...examDetails } as Record<string, unknown>;
    const known = [
      'totalQuestions', 'scoredQuestions', 'unscoredQuestions', 'durationMinutes', 'questionTypes',
      'domains', 'totalMarks', 'passingScore', 'sections', 'languages', 'deliveryMode',
      'navigationMode', 'scoringMethod', ...Object.keys(examDetails),
    ].filter(
      (p) => ['domains', 'totalMarks', 'passingScore', 'sections'].includes(p) || content[p] != null,
    ); // prettier-ignore
    for (const path of known) {
      await call('admin', 'put', `${version()}/fields/${path}/evidence`, {
        state: 'known',
        sourceDocumentId: upload.body.data.id,
      });
    }
    await call('admin', 'put', `${version()}/fields/attemptLimits/evidence`, {
      state: 'not_disclosed',
      note: 'SYNTHETIC',
    });
    expect((await call('admin', 'get', `${version()}/blockers`)).blockers).toEqual([]);
  });

  it(
    'stays hidden from Academies until three people have released it',
    { timeout: 60_000 },
    async () => {
      expect(await visible()).toBe(false);
      await call('admin', 'post', `${version()}/submit`);
      await call('admin', 'patch', version(), { revision: 1, examDetails: {} }, 409);
      expect(await visible()).toBe(false);
      // Milestone 01 §5/§6 — a plain Template Reviewer may only act on a template
      // explicitly assigned to them; a Platform Admin assigns it first.
      await call('admin', 'post', `${PLATFORM}/${t}/assignment`, { userId: userIds.verifier });
      const { fieldRecords } = await call('verifier', 'get', version());
      for (const { fieldPath } of fieldRecords) {
        await call('verifier', 'post', `${version()}/field-decisions`, {
          fieldPath,
          verification: 'verified',
        });
      }
      await call('verifier', 'post', `${version()}/verify`);
      expect(await visible()).toBe(false);
      await call('publisher', 'post', `${version()}/publish`);
      expect(await visible()).toBe(true);
    },
  );

  it('an Academy finds it by authority and sees the whole structure', async () => {
    const rows = await listed('owner', `${library()}?authorityId=${authorityId}`);
    expect(rows.map((r) => r.title)).toEqual([COPY]);
    const seen = await call('owner', 'get', `${library()}/${t}`);
    expect(seen.version).toMatchObject({ totalQuestions: 180, durationMinutes: 240, examDetails });
    expect(seen.version.fields.attemptLimits.state).toBe('not_disclosed');
    expect(seen.domains.map((d: any) => Number(d.weightPct))).toEqual([33, 41, 26]);
  });

  it('nobody in an Academy can change it', async () => {
    for (const who of ['owner', 'reader'] as const) {
      await call(who, 'patch', version(), { revision: 0, durationMinutes: 1 }, 403);
      await call(who, 'get', PLATFORM, undefined, 403);
    }
    await call('reader', 'post', `/academies/${academyId}/examinations/from-template`, {
      templateId: t, templateVersionId: v, name: 'x', examinationType: 'mock',
    }, 403); // prettier-ignore
  });

  let exam: { id: string; currentVersionId: string };
  const source = () =>
    call(
      'owner',
      'get',
      `/academies/${academyId}/examinations/${exam.id}/blueprints/${exam.currentVersionId}/template`,
    );

  it('fills in a mock exam that the Academy changes without changing the blueprint', async () => {
    const before = await call('admin', 'get', version());
    const plan = await call(
      'owner',
      'get',
      `/academies/${academyId}/examinations/from-template/${t}/versions/${v}`,
    );
    expect(plan.settings).toMatchObject({ totalQuestions: 180, totalDurationMinutes: 240 });
    expect(Object.values(plan.settings.domainWeights)).toEqual([33, 41, 26]);
    expect(plan.notTransferred.map((n: any) => n.label)).toContain('Break policy');
    exam = await call('owner', 'post', `/academies/${academyId}/examinations/from-template`, {
      templateId: t,
      templateVersionId: v,
      name: `SYNTHETIC mock ${run}`,
      examinationType: 'mock',
      settings: { totalDurationMinutes: 200 },
    });
    const made = await db.examination.findUniqueOrThrow({ where: { id: exam.id } });
    expect(made.academyId).toBe(academyId);
    const kept = await source();
    expect(kept).toMatchObject({
      templateId: t,
      templateVersionId: v,
      template: { version: { durationMinutes: 240, examDetails } },
    });
    expect(kept.settings.find((s: any) => s.key === 'totalDurationMinutes').origin).toBe('academy');
    expect(await call('admin', 'get', version())).toEqual(before);
  });

  it('a new version starts with the same details and notes', async () => {
    const next = await call('admin', 'post', `${PLATFORM}/${t}/versions`, { fromVersionId: v });
    const copy = await call('admin', 'get', `${PLATFORM}/${t}/versions/${next.id}`);
    expect(copy).toMatchObject({ versionNumber: 2, status: 'draft', importRef: null, examDetails });
    expect(copy.fieldRecords.find((f: any) => f.fieldPath === 'attemptLimits').note).toBe(
      'SYNTHETIC',
    );
    const { changedFields } = await call(
      'admin',
      'get',
      `${PLATFORM}/${t}/compare?from=${v}&to=${next.id}`,
    );
    expect(changedFields).toEqual([]);
    await call('admin', 'patch', `${PLATFORM}/${t}/versions/${next.id}`, {
      revision: next.revisionCounter,
      examDetails: { ...examDetails, breakPolicy: 'SYNTHETIC change' },
    });
    const changed = await call('admin', 'get', `${PLATFORM}/${t}/compare?from=${v}&to=${next.id}`);
    expect(changed.changedFields.map((c: any) => c.field)).toEqual(['breakPolicy']);
  });

  it('the database itself keeps released details and the import reference', async () => {
    const change = (data: object) =>
      db.certificationTemplateVersion.update({ where: { id: v }, data });
    await expect(change({ examDetails: {} })).rejects.toThrow(/immutable/);
    await expect(change({ importRef: 'other' })).rejects.toThrow(/never changes/);
    const record = await db.templateFieldRecord.findFirstOrThrow({
      where: { templateVersionId: v },
    });
    await expect(
      db.templateFieldRecord.update({ where: { id: record.id }, data: { citations: [] } }),
    ).rejects.toThrow(/immutable/);
  });

  it('all of it is still there after a restart', async () => {
    await app.close();
    app = await start();
    expect((await call('admin', 'get', version())).examDetails).toEqual(examDetails);
    expect(await visible()).toBe(true);
  });

  it('unpublishing hides it, and the exam keeps its source', async () => {
    await call('publisher', 'post', `${version()}/suspend`, { reason: 'SYNTHETIC' });
    expect(await visible()).toBe(false);
    await call('owner', 'get', `${library()}/${t}`, undefined, 404);
    expect(await source()).toMatchObject({ templateVersionId: v, currentStatus: 'suspended' });
  });

  it('an exam can still be created without a blueprint', async () => {
    const certification = await call('owner', 'post', `/academies/${academyId}/certifications`, {
      name: `SYNTHETIC own ${run}`,
    });
    const own = await call('owner', 'post', `/academies/${academyId}/examinations`, {
      name: `SYNTHETIC own exam ${run}`,
      certificationId: certification.id,
      examinationType: 'mock',
      blueprint: {
        totalQuestions: 1, totalMarks: 10, totalDurationMinutes: 60, evaluationMethod: 'simple_pass_fail',
        passingThreshold: 60, passingThresholdType: 'percentage',
      },
    }); // prettier-ignore
    expect(own.id).toBeTruthy();
  });
});
