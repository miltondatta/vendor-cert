import { randomUUID } from 'node:crypto';
import { type Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE, testDatabaseUrl } from '../../scripts/test-database-url';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AcademyTemplatesService } from '../../src/modules/certification-templates/academy-templates.service';
import { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import { TemplateCatalogueService } from '../../src/modules/certification-templates/template-catalogue.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { TemplateSourceEvidenceService } from '../../src/modules/certification-templates/template-source-evidence.service';
import { TemplateValidationService } from '../../src/modules/certification-templates/template-validation.service';
import { TemplateWorkflowService } from '../../src/modules/certification-templates/template-workflow.service';
import { ExaminationAllocationsService } from '../../src/modules/examinations/examination-allocations.service';
import { ExaminationBlueprintsService } from '../../src/modules/examinations/examination-blueprints.service';
import { ExaminationTemplatesService } from '../../src/modules/examinations/examination-templates.service';
import { ExaminationsService } from '../../src/modules/examinations/examinations.service';
import { AuthoritySourcePoliciesService } from '../../src/modules/platform-governance/authority-source-policies.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';

/**
 * Examinations from official templates inside PostgreSQL, with the real
 * database accounts and the real services of both modules. All data is
 * synthetic and named so. Decisions and snapshots are kept for good, so each
 * run uses its own ids instead of cleaning up.
 */
type Tx = Prisma.TransactionClient;
const connect = (name: string) =>
  new PrismaClient({
    datasources: { db: { url: testDatabaseUrl(process.env[name], name) } },
    errorFormat: 'minimal',
    transactionOptions: { maxWait: 20_000, timeout: 25_000 },
  });
const owner = connect('DATABASE_URL');
const admin = connect('APP_ADMIN_DATABASE_URL');
const app = connect('APP_DATABASE_URL');

const run = `syn-${randomUUID().slice(0, 8)}`;
const id = (name: string) => `${run}-${name}`;
const [A, B] = [id('academy-a'), id('academy-b')];
const [ANN, REV, PUB, BOB] = [id('ann'), id('rev'), id('pub'), id('bob')];
const [AUTHOR, VERIFIER, PUBLISHER] = [id('author'), id('verifier'), id('publisher')];

const audit = new AuditService(admin as never);
const shared = new TemplateSharedQueries(admin as never);
const policies = new AuthoritySourcePoliciesService(admin as never, audit);
const templates = new OfficialTemplatesService(admin as never, audit, shared);
// Assignment gating (Milestone 01) is an application-layer concern on top of these database
// rules — exempt every actor here, same as before this module existed.
const assignments = { assertMayActOnAssignedTemplate: async () => undefined } as never;
const workflow = new TemplateWorkflowService(
  admin as never,
  audit,
  shared,
  new TemplateValidationService(),
  policies,
  { versionChanged: async () => [], deliver: async () => undefined } as never,
  assignments,
);
const evidence = new TemplateSourceEvidenceService(
  admin as never,
  { buildKey: () => `synthetic/${randomUUID()}`, put: async () => undefined } as never,
  audit,
  shared,
  policies,
);
const catalogue = new TemplateCatalogueService(app as never, shared);
const tenant = new TenantContextService(app as never);
const blueprints = new ExaminationBlueprintsService(tenant, audit);
const exams = new ExaminationsService(tenant, audit, blueprints, admin as never);
const questions = new ExaminationAllocationsService(tenant, audit);
const own = new AcademyTemplatesService(
  tenant,
  audit,
  shared,
  new TemplateValidationService(),
  catalogue,
);
const service = new ExaminationTemplatesService(tenant, audit, exams, catalogue, own);

const refused = (db: PrismaClient, change: (tx: Tx) => Promise<unknown>, message: RegExp) =>
  expect(
    db.$transaction(async (tx) => {
      await change(tx);
      throw new Error('ACCEPTED');
    }),
  ).rejects.toThrow(message);
const as = <T>(academyId: string, fn: (tx: Tx) => Promise<T>) =>
  tenant.withTenantContext({ userId: ANN, academyId }, fn);

interface Ids {
  t: string;
  v: string;
}
const KNOWN = [
  'totalQuestions',
  'totalMarks',
  'durationMinutes',
  'questionTypes',
  'passingScore',
  'domains',
  'sections',
];
async function release({ t, v }: Ids) {
  await workflow.submit(AUTHOR, t, v);
  for (const fieldPath of KNOWN) {
    await workflow.fieldDecision(VERIFIER, t, v, { fieldPath, verification: 'verified' });
  }
  await workflow.verify(VERIFIER, t, v);
  await workflow.publish(PUBLISHER, t, v);
}
let made = 0;
async function template({ publish = true } = {}): Promise<Ids> {
  const examId = id(`exam-${++made}`);
  await admin.certificationExam.create({
    data: {
      id: examId,
      certificationId: id('cert'),
      ownerType: 'platform',
      authorityId: id('authority'),
      name: `SYNTHETIC exam ${made}`,
      status: 'active',
    },
  });
  const created = await templates.create(AUTHOR, {
    title: `SYNTHETIC template ${run} ${made}`,
    certificationExamId: examId,
  });
  const ids = { t: created.id, v: created.versions[0]!.id };
  await templates.updateVersion(AUTHOR, ids.t, ids.v, {
    revision: 0,
    totalQuestions: 2,
    totalMarks: 10,
    durationMinutes: 30,
    questionTypes: ['true_false'],
    passingScore: 60,
    passingScoreUnit: 'percent',
    domains: [{ domainKey: 'd1', name: `SYNTHETIC ${run}`, order: 0, weightPct: 100 }],
    sections: [
      { name: 'SYNTHETIC one', order: 0, questionCount: 1 },
      { name: 'SYNTHETIC two', order: 1, questionCount: 1 },
    ],
  });
  const doc = await evidence.uploadSourceDocument(
    AUTHOR,
    ids.t,
    ids.v,
    { originalname: 'synthetic.pdf', size: 9, buffer: Buffer.from('%PDF-1.7 ') },
    { sourceType: 'official', title: 'SYNTHETIC source' },
  );
  for (const path of KNOWN) {
    await evidence.setFieldValue(AUTHOR, ids.t, ids.v, path, {
      state: 'known',
      sourceDocumentId: doc.id,
      quotation: 'SYNTHETIC quotation',
    });
  }
  if (publish) await release(ids);
  return ids;
}
/** Publishes a revised version of the template, which replaces the present one. */
async function revise({ t }: Ids): Promise<Ids> {
  const next = await templates.createVersion(AUTHOR, t);
  await templates.updateVersion(AUTHOR, t, next.id, {
    revision: next.revisionCounter,
    durationMinutes: 45,
  });
  await release({ t, v: next.id });
  return { t, v: next.id };
}
async function exam({ t, v }: Ids, settings?: object) {
  const created = await service.create(ANN, A, {
    templateId: t,
    templateVersionId: v,
    name: 'SYNTHETIC examination',
    examinationType: 'mock',
    settings,
  } as never);
  return { e: created.id, ev: created.currentVersionId! };
}
const stored = (ev: string) =>
  admin.examinationTemplateSource.findUniqueOrThrow({ where: { examinationVersionId: ev } });

let first: Ids;
beforeAll(async () => {
  for (const db of [owner, admin, app]) {
    const [{ name }] = await db.$queryRaw<
      [{ name: string }]
    >`SELECT current_database()::text AS name`;
    if (name !== TEST_DATABASE) throw new Error(`Refusing to run against ${name}.`);
  }
  await admin.user.createMany({
    data: [ANN, REV, PUB, BOB, AUTHOR, VERIFIER, PUBLISHER].map((u) => ({
      id: u,
      email: `${u}@example.test`,
    })),
  });
  await admin.academy.createMany({ data: [A, B].map((a) => ({ id: a, name: `SYNTHETIC ${a}` })) });
  await admin.certificationAuthority.create({
    data: { id: id('authority'), code: id('authority'), name: 'SYNTHETIC authority' },
  });
  await admin.certification.createMany({
    data: ['cert', 'cert-2'].map((c) => ({
      id: id(c),
      ownerType: 'platform' as const,
      authorityId: id('authority'),
      name: `SYNTHETIC ${c}`,
      status: 'active' as const,
    })),
  });
  await admin.questionBank.create({
    data: { id: id('bank'), ownerType: 'academy', academyId: A, name: 'SYNTHETIC bank' },
  });
  for (const [q, type] of [
    ['q1', 'true_false'],
    ['q2', 'true_false'],
    ['q3', 'short_answer'],
  ] as const) {
    await admin.question.create({
      data: {
        id: id(q),
        bankId: id('bank'),
        academyId: A,
        authorId: ANN,
        type,
        status: 'published',
      },
    });
    await admin.questionVersion.create({
      data: {
        id: id(`${q}-v1`),
        questionId: id(q),
        versionNumber: 1,
        authorId: ANN,
        status: 'published',
        marks: 5,
        content: { text: `SYNTHETIC ${q}`, correctAnswer: true },
      },
    });
    await admin.question.update({
      where: { id: id(q) },
      data: { currentVersionId: id(`${q}-v1`) },
    });
  }
  first = await template();
}, 120_000);
afterAll(() => Promise.all([owner, admin, app].map((db) => db.$disconnect())));

describe('browsing', () => {
  it('finds the published template by every filter, and offers its version', async () => {
    const filters = {
      q: run.toUpperCase(),
      authorityId: id('authority'),
      certificationId: id('cert'),
      domain: `SYNTHETIC ${run}`,
    };
    for (const query of [filters, ...Object.entries(filters).map(([k, v]) => ({ [k]: v }))]) {
      const found = await catalogue.listPublished({ pageSize: 100, ...query });
      expect(found.data.find((row) => row.id === first.t)).toMatchObject({ selectable: true });
    }
    expect((await catalogue.listPublished({ categoryId: 'none' })).data).toEqual([]);
    expect(await catalogue.filters()).toMatchObject({
      domains: expect.arrayContaining([`SYNTHETIC ${run}`]),
      authorities: expect.arrayContaining([{ id: id('authority'), name: 'SYNTHETIC authority' }]),
    });
    expect((await catalogue.getPublished(first.t)).versions).toMatchObject([
      { id: first.v, versionNumber: 1, selectable: true },
    ]);
  });
  it('an unreleased version does not exist for an Academy', async () => {
    const { t, v } = await template({ publish: false });
    await expect(service.preview(ANN, A, t, v)).rejects.toThrow(/not found/);
    await expect(exam({ t, v })).rejects.toThrow(/not found/);
  });
});

describe('an examination from a template', () => {
  it('goes through review and publication like any other, and keeps its template', async () => {
    const chosen = await template();
    const { e, ev } = await exam(chosen);
    const version = await admin.examinationVersion.findUniqueOrThrow({ where: { id: ev } });
    expect(version).toMatchObject({ totalQuestions: 2, totalDurationMinutes: 30, status: 'draft' });
    expect(Number(version.passingThreshold)).toBe(60);
    const sections = await admin.examinationSection.findMany({
      where: { examinationVersionId: ev },
      orderBy: { sequence: 'asc' },
    });
    expect(sections.map((s) => [s.name, Number(s.marks), s.questionTypeRestrictions])).toEqual([
      ['SYNTHETIC one', 5, ['true_false']],
      ['SYNTHETIC two', 5, ['true_false']],
    ]);
    const before = await stored(ev);
    expect(before).toMatchObject({ templateId: chosen.t, templateVersionId: chosen.v });
    expect(JSON.stringify(before.templateSnapshot)).not.toMatch(
      new RegExp(`SYNTHETIC quotation|"(${AUTHOR}|${VERIFIER}|${PUBLISHER})"|synthetic/`),
    );

    // The official question types bind the choice of questions.
    await expect(
      questions.createMany(ANN, A, e, ev, { sectionId: sections[0]!.id, questionIds: [id('q3')] }),
    ).rejects.toThrow();
    for (const [i, q] of ['q1', 'q2'].entries()) {
      await questions.createMany(ANN, A, e, ev, {
        sectionId: sections[i]!.id,
        questionIds: [id(q)],
      });
    }
    await exams.submitForReview(ANN, A, e);
    await expect(exams.approve(ANN, A, e, {})).rejects.toThrow(/cannot review/);
    await exams.approve(REV, A, e, {});
    await exams.publish(PUB, A, e);

    // The platform revises the template: the examination does not change.
    const revised = await revise(chosen);
    expect(await stored(ev)).toEqual(before);
    const source = await service.source(ANN, A, e, ev);
    expect(source).toMatchObject({
      linked: true,
      templateVersionId: chosen.v,
      currentStatus: 'superseded',
      template: { version: { id: chosen.v, durationMinutes: 30 } },
    });
    if (source.linked) {
      expect(new Set(source.settings.map((s) => [s.key, s.origin].join()))).toContain(
        'totalDurationMinutes,official',
      );
    }

    // The replaced version cannot be chosen any more, and is not exchanged silently.
    await expect(exam(chosen)).rejects.toThrow(/cannot be used/);
    expect((await stored((await exam(revised)).ev)).templateVersionId).toBe(revised.v);

    // A new version of the examination keeps the template version it came from.
    const next = await blueprints.clone(ANN, A, e, ev);
    expect((await stored(next.id)).templateSnapshot).toEqual(before.templateSnapshot);
  }, 90_000);

  it('the Academy’s own value is kept apart from the official one', async () => {
    const { e, ev } = await exam(first, { totalDurationMinutes: 20 });
    const source = await service.source(ANN, A, e, ev);
    expect(source.linked && source.settings).toContainEqual({
      key: 'totalDurationMinutes',
      label: 'Duration',
      value: '20 minutes',
      templateValue: '30 minutes',
      origin: 'academy',
    });
    expect(
      (await admin.certificationTemplateVersion.findUniqueOrThrow({ where: { id: first.v } }))
        .durationMinutes,
    ).toBe(30);
  });

  it('is refused once the version is suspended', async () => {
    const ids = await template();
    await workflow.suspend(PUBLISHER, ids.t, ids.v, 'SYNTHETIC reason');
    await expect(exam(ids)).rejects.toThrow(/suspended/);
  });
});

describe('the database itself', () => {
  let linked: { e: string; ev: string };
  let free: string;
  const link = (over: object = {}) => ({
    examinationVersionId: free,
    templateId: first.t,
    templateVersionId: first.v,
    templateSnapshot: { id: first.t, version: { id: first.v } },
    ...over,
  });
  const insert = (over: object) => (tx: Tx) =>
    tx.examinationTemplateSource.create({ data: link(over) as never });

  beforeAll(async () => {
    linked = await exam(first);
    const own = await exams.create(ANN, A, {
      certificationId: id('cert'),
      name: 'SYNTHETIC own',
      examinationType: 'mock',
      blueprint: {
        totalQuestions: 1,
        totalMarks: 1,
        totalDurationMinutes: 1,
        passingThreshold: 1,
        passingThresholdType: 'percentage',
      },
    } as never);
    free = own.currentVersionId!;
  });

  it('changes and deletes no snapshot, not even for the owner, and not in a draft', async () => {
    const where = { examinationVersionId: linked.ev };
    for (const [db, message] of [
      [owner, /immutable/],
      [admin, /permission denied/],
    ] as const) {
      await refused(
        db,
        (tx) =>
          tx.examinationTemplateSource.update({ where, data: { templateSnapshot: { id: 'x' } } }),
        message,
      );
      await refused(db, (tx) => tx.examinationTemplateSource.delete({ where }), message);
    }
    for (const change of [
      (tx: Tx) => tx.examinationTemplateSource.updateMany({ where, data: { templateId: 'x' } }),
      (tx: Tx) => tx.examinationTemplateSource.deleteMany({ where }),
    ]) {
      await expect(as(A, change)).rejects.toThrow(/permission denied/);
    }
  });

  it('links only a published version of that template, for the same certification', async () => {
    const draft = await template({ publish: false });
    const snapshotOf = ({ t, v }: Ids) => ({
      templateId: t,
      templateVersionId: v,
      templateSnapshot: { id: t, version: { id: v } },
    });
    await refused(owner, insert({}), /ACCEPTED/);
    await refused(owner, insert(snapshotOf(draft)), /only a published/);
    await refused(owner, insert({ templateId: draft.t }), /does not belong/);
    await refused(owner, insert({ templateSnapshot: {} }), /snapshot is of another/);
    await refused(
      owner,
      async (tx) => {
        await tx.examination.updateMany({
          where: { currentVersionId: free },
          data: { certificationId: id('cert-2') },
        });
        await insert({})(tx);
      },
      /another certification/,
    );
    await refused(
      owner,
      async (tx) => {
        await tx.examinationVersion.update({ where: { id: free }, data: { status: 'in_review' } });
        await insert({})(tx);
      },
      /only when a draft/,
    );
  });

  it('shows and accepts a link only within the Academy of the examination', async () => {
    const where = { examinationVersionId: linked.ev };
    expect(await as(A, (tx) => tx.examinationTemplateSource.count({ where }))).toBe(1);
    expect(await as(B, (tx) => tx.examinationTemplateSource.count({ where }))).toBe(0);
    expect(await app.examinationTemplateSource.count({ where })).toBe(0);
    await expect(as(B, insert({}))).rejects.toThrow();
    expect(
      await admin.examinationTemplateSource.count({ where: { examinationVersionId: free } }),
    ).toBe(0);
    await expect(service.source(BOB, B, linked.e, linked.ev)).rejects.toThrow(/not found/i);
  });
});
