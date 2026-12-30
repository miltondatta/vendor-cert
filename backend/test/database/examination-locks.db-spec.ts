import { randomUUID } from 'node:crypto';
import { type Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE, testDatabaseUrl } from '../../scripts/test-database-url';
import { AuditService } from '../../src/modules/audit/audit.service';
import { ExaminationAllocationsService } from '../../src/modules/examinations/examination-allocations.service';
import { ExaminationBlueprintsService } from '../../src/modules/examinations/examination-blueprints.service';
import { ExaminationSectionsService } from '../../src/modules/examinations/examination-sections.service';
import { ExaminationsService } from '../../src/modules/examinations/examinations.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';

/**
 * Phase 3A inside PostgreSQL: the content locks and row-level security, with
 * the real database accounts and the real services. All data is synthetic and
 * named so. Published versions and audit entries are kept for good, so each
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
const [A, B, ANN, REV, PUB, BOB] = ['academy-a', 'academy-b', 'ann', 'rev', 'pub', 'bob'].map(
  id,
) as [string, string, string, string, string, string];

const tenant = new TenantContextService(app as never);
const audit = new AuditService(admin as never);
const blueprints = new ExaminationBlueprintsService(tenant, audit);
const exams = new ExaminationsService(tenant, audit, blueprints, admin as never);
const sections = new ExaminationSectionsService(tenant, audit);
const questions = new ExaminationAllocationsService(tenant, audit);

/** The change must be refused with this message. Whatever happens, it is rolled back. */
const refused = (db: PrismaClient, change: (tx: Tx) => Promise<unknown>, message: RegExp) =>
  expect(
    db.$transaction(async (tx) => {
      await change(tx);
      throw new Error('ACCEPTED');
    }),
  ).rejects.toThrow(message);
const accepted = (db: PrismaClient, change: (tx: Tx) => Promise<unknown>) =>
  refused(db, change, /ACCEPTED/);
const LOCKED = /immutable|cannot become/;

interface Ids {
  e: string;
  v: string;
  s: string;
}
async function draft(): Promise<Ids> {
  const exam = await exams.create(ANN, A, {
    certificationId: id('cert'),
    name: 'SYNTHETIC examination',
    examinationType: 'mock',
    blueprint: {
      totalQuestions: 2,
      totalMarks: 10,
      totalDurationMinutes: 30,
      passingThreshold: 60,
      passingThresholdType: 'percentage',
    },
  } as never);
  const e = exam.id as string;
  const v = exam.currentVersionId as string;
  const { id: s } = await sections.create(ANN, A, e, v, {
    name: 'SYNTHETIC section',
    sequence: 0,
    questionCount: 2,
    marks: 10,
  } as never);
  await questions.createMany(ANN, A, e, v, { sectionId: s, questionIds: [id('q1')] });
  await questions.create(ANN, A, e, v, {
    selectionMethod: 'rule_based',
    sectionId: s,
    bankIds: [id('bank-a')],
    drawCount: 1,
    marksPerQuestion: 5,
  } as never);
  return { e, v, s };
}
async function inReview() {
  const ids = await draft();
  await exams.submitForReview(ANN, A, ids.e);
  return ids;
}
async function approved() {
  const ids = await inReview();
  await exams.approve(REV, A, ids.e, {});
  return ids;
}
async function published() {
  const ids = await approved();
  await exams.publish(PUB, A, ids.e);
  return ids;
}
const setVersion = (v: string, data: Prisma.ExaminationVersionUncheckedUpdateInput) => (tx: Tx) =>
  tx.examinationVersion.update({ where: { id: v }, data });

beforeAll(async () => {
  for (const db of [owner, admin, app]) {
    const [{ name }] = await db.$queryRaw<
      [{ name: string }]
    >`SELECT current_database()::text AS name`;
    if (name !== TEST_DATABASE) throw new Error(`Refusing to run against ${name}.`);
  }
  await admin.user.createMany({
    data: [ANN, REV, PUB, BOB].map((u) => ({ id: u, email: `${u}@example.com`, firstName: u })),
  });
  await admin.academy.createMany({
    data: [A, B].map((a) => ({ id: a, name: `SYNTHETIC ${a}` })),
  });
  await admin.certification.create({
    data: {
      id: id('cert'),
      ownerType: 'academy',
      academyId: A,
      name: `SYNTHETIC ${run}`,
      status: 'active',
    },
  });
  // Roles of these Academies only, so that a later refresh of the platform's own roles meets no duplicates.
  const staff: [string, string, string][] = [
    [ANN, A, 'Examination Manager'],
    [PUB, A, 'Examination Manager'],
    [REV, A, 'Reviewer'],
    [BOB, B, 'Academy Owner'],
  ];
  for (const [userId, academyId, name] of staff) {
    const roleId = `${academyId}-${name.replace(/ /g, '-')}`;
    await admin.role.upsert({
      where: { id: roleId },
      create: { id: roleId, scope: 'academy', type: 'system', name, academyId },
      update: {},
    });
    await admin.userRole.create({ data: { userId, roleId, academyId } });
    await admin.academyMember.create({
      data: { userId, academyId, invitationStatus: 'accepted', provisioningStatus: 'confirmed' },
    });
  }
  for (const [bank, academyId, names] of [
    ['bank-a', A, ['q1', 'q2', 'q3']],
    ['bank-b', B, ['qb']],
  ] as const) {
    await admin.questionBank.create({
      data: { id: id(bank), ownerType: 'academy', academyId, name: `SYNTHETIC ${bank}` },
    });
    for (const q of names) {
      await admin.question.create({
        data: {
          id: id(q),
          bankId: id(bank),
          academyId,
          authorId: ANN,
          type: 'true_false',
          status: 'published',
          domainTag: 'D',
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
  }
});
afterAll(() => Promise.all([owner, admin, app].map((db) => db.$disconnect())));

describe('the examination lifecycle on PostgreSQL', () => {
  it('runs from draft to a second published version, with the locks in place', async () => {
    const { e, v } = await published();
    const first = await admin.examinationVersion.findUniqueOrThrow({ where: { id: v } });
    expect(first.status).toBe('published');
    const picked = await admin.examinationQuestion.findMany({ where: { examinationVersionId: v } });
    expect(picked.map((q) => q.selectionMethod).sort()).toEqual(['manual', 'rule_based']);

    const second = await blueprints.clone(ANN, A, e, v);
    await exams.submitForReview(ANN, A, e);
    await exams.requestRevision(REV, A, e, { note: 'SYNTHETIC' });
    await blueprints.update(ANN, A, e, second.id, { totalDurationMinutes: 45 });
    await exams.submitForReview(ANN, A, e);
    await exams.withdrawFromReview(ANN, A, e);
    await exams.submitForReview(ANN, A, e);
    await exams.approve(REV, A, e, {});
    await exams.publish(PUB, A, e);
    const states = await admin.examinationVersion.findMany({
      where: { examinationId: e },
      orderBy: { versionNumber: 'asc' },
      select: { status: true },
    });
    expect(states.map((s) => s.status)).toEqual(['superseded', 'published']);
    await exams.deactivate(ANN, A, e);
    await exams.activate(ANN, A, e);
    await exams.archive(ANN, A, e);
  });

  it('changes only the two dates after publication, and records them', async () => {
    const { e, v } = await published();
    const availabilityEnd = '2031-05-06T10:00:00.000Z';
    const enrollmentDeadline = '2031-05-01T10:00:00.000Z';
    await exams.changeDates(PUB, A, e, { availabilityEnd, enrollmentDeadline });
    const stored = await admin.examinationVersion.findUniqueOrThrow({ where: { id: v } });
    expect(stored.availabilityEnd?.toISOString()).toBe(availabilityEnd);
    expect(stored.enrollmentDeadline?.toISOString()).toBe(enrollmentDeadline);
    const [entry] = (await exams.history(ANN, A, e)).filter((h) => h.kind === 'dates_changed');
    expect(entry).toMatchObject({
      actor: { id: PUB },
      changes: { availabilityEnd: { to: availabilityEnd } },
    });
  });

  it('withdrawing a publication and removing a section of a draft work', async () => {
    const { e, v } = await published();
    await exams.unpublish(PUB, A, e);
    expect((await admin.examinationVersion.findUniqueOrThrow({ where: { id: v } })).status).toBe(
      'superseded',
    );
    const other = await draft();
    await sections.remove(ANN, A, other.e, other.v, other.s);
    expect(
      await admin.examinationQuestion.count({ where: { examinationVersionId: other.v } }),
    ).toBe(0);
  });

  it('nobody approves their own examination', async () => {
    const { e } = await inReview();
    await expect(exams.approve(ANN, A, e, {})).rejects.toThrow();
  });
});

/** Tried as the owner of the database: nothing but the triggers can refuse here. */
describe.each([
  ['in review', inReview],
  ['approved', approved],
  ['published', published],
])('a version that is %s', (state, make) => {
  let ids: Ids;
  let free: Ids;
  beforeAll(async () => {
    ids = await make();
    free = await draft();
  });

  it.each<[string, Prisma.ExaminationVersionUncheckedUpdateInput]>([
    ['marks', { totalMarks: 99 }],
    ['number of questions', { totalQuestions: 99 }],
    ['duration', { totalDurationMinutes: 99 }],
    ['pass mark', { passingThreshold: 1 }],
    ['negative marking', { negativeMarkingEnabled: true }],
    ['partial credit', { allowPartialCredit: true }],
    ['attempts', { maxAttempts: 9 }],
    ['question order', { randomizeQuestionOrder: true }],
    ['instructions', { instructions: 'SYNTHETIC change' }],
    ['start date', { availabilityStart: new Date('2031-01-01') }],
    ['author', { authorId: BOB }],
  ])('keeps its %s', (_name, data) => refused(owner, setVersion(ids.v, data), LOCKED));

  it('keeps its sections, questions, draw rules and scoring rule', async () => {
    const where = { examinationVersionId: ids.v };
    for (const change of [
      (tx: Tx) => tx.examinationSection.updateMany({ where, data: { marks: 1 } }),
      (tx: Tx) => tx.examinationQuestion.updateMany({ where, data: { marks: 1 } }),
      (tx: Tx) => tx.examinationQuestionPool.updateMany({ where, data: { drawCount: 9 } }),
      (tx: Tx) =>
        tx.examinationEvaluationRule.updateMany({ where, data: { method: 'weighted_domain' } }),
      (tx: Tx) => tx.examinationQuestion.deleteMany({ where }),
      (tx: Tx) => tx.examinationQuestionPool.deleteMany({ where }),
      (tx: Tx) => tx.examinationEvaluationRule.deleteMany({ where }),
      (tx: Tx) =>
        tx.examinationSection.create({
          data: { ...where, name: 'SYNTHETIC', sequence: 9, questionCount: 1, marks: 1 },
        }),
      (tx: Tx) =>
        tx.examinationQuestion.create({
          data: {
            ...where,
            sectionId: ids.s,
            questionId: id('q3'),
            questionVersionId: id('q3-v1'),
            marks: 1,
          },
        }),
    ]) {
      await refused(owner, change, LOCKED);
    }
  });

  it('lets no row be moved out of it or into it', async () => {
    for (const [from, to] of [
      [ids.v, free.v],
      [free.v, ids.v],
    ]) {
      await refused(
        owner,
        (tx) =>
          tx.examinationSection.updateMany({
            where: { examinationVersionId: from },
            data: { examinationVersionId: to },
          }),
        LOCKED,
      );
    }
  });

  it('keeps the name and certification of the examination, and its Academy', async () => {
    for (const data of [{ name: 'SYNTHETIC change' }, { language: 'fr' }, { academyId: B }]) {
      await refused(owner, (tx) => tx.examination.update({ where: { id: ids.e }, data }), LOCKED);
    }
  });

  it(`${state === 'published' ? 'allows' : 'refuses'} a new end date and enrolment deadline`, () =>
    state === 'published' ? accepted(owner, change) : refused(owner, change, LOCKED));
  const change = (tx: Tx) =>
    setVersion(ids.v, {
      availabilityEnd: new Date('2031-02-01'),
      enrollmentDeadline: new Date('2031-01-01'),
    })(tx);

  if (state === 'published') {
    it.each(['draft', 'changes_requested', 'in_review', 'approved'] as const)(
      'never becomes %s again',
      (status) => refused(owner, setVersion(ids.v, { status }), LOCKED),
    );
  }
});

it('a draft stays editable', async () => {
  const { e, v } = await draft();
  await accepted(owner, setVersion(v, { totalMarks: 20, instructions: 'SYNTHETIC' }));
  await accepted(owner, (tx) =>
    tx.examination.update({ where: { id: e }, data: { name: 'SYNTHETIC change' } }),
  );
});

describe('another Academy', () => {
  let ids: Ids;
  beforeAll(async () => {
    ids = await draft();
  });

  it('gets nothing through the services', async () => {
    expect((await exams.list(BOB, B, { page: 1, pageSize: 20 } as never)).data).toEqual([]);
    for (const call of [
      () => exams.getById(BOB, B, ids.e),
      () => exams.history(BOB, B, ids.e),
      () => exams.update(BOB, B, ids.e, { name: 'SYNTHETIC' }),
      () => exams.archive(BOB, B, ids.e),
      () => blueprints.update(BOB, B, ids.e, ids.v, { totalMarks: 1 }),
      () => questions.list(BOB, B, ids.e, ids.v),
    ]) {
      await expect(call()).rejects.toThrow(/not found/i);
    }
  });

  it('gets nothing from the database itself', async () => {
    const as = <T>(academyId: string, fn: (tx: Tx) => Promise<T>) =>
      tenant.withTenantContext({ userId: BOB, academyId }, fn);
    const rows = (tx: Tx) =>
      Promise.all([
        tx.examination.count({ where: { id: ids.e } }),
        tx.examinationVersion.count({ where: { id: ids.v } }),
        tx.examinationSection.count({ where: { id: ids.s } }),
        tx.examinationQuestion.count({ where: { examinationVersionId: ids.v } }),
        tx.examinationQuestionPool.count({ where: { examinationVersionId: ids.v } }),
        tx.question.count({ where: { id: id('q1') } }),
        tx.questionBank.count({ where: { id: id('bank-a') } }),
      ]);
    expect(await as(A, rows)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(await as(B, rows)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    const changed = await as(B, (tx) =>
      tx.examination.updateMany({ where: { id: ids.e }, data: { name: 'SYNTHETIC' } }),
    );
    expect(changed.count).toBe(0);
  });

  it('its questions are refused by the database, also for its owner', () =>
    refused(
      owner,
      (tx) =>
        tx.examinationQuestion.create({
          data: {
            examinationVersionId: ids.v,
            sectionId: ids.s,
            questionId: id('qb'),
            questionVersionId: id('qb-v1'),
            marks: 1,
          },
        }),
      /different Academy/,
    ));

  it('its questions can be neither seen nor chosen', async () => {
    const found = await questions.available(ANN, A, ids.e, ids.v, {
      page: 1,
      pageSize: 100,
    } as never);
    expect(found.data.map((q) => q.id).sort()).not.toContain(id('qb'));
    await expect(
      questions.createMany(ANN, A, ids.e, ids.v, { sectionId: ids.s, questionIds: [id('qb')] }),
    ).rejects.toThrow();
  });
});
