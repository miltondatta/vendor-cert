import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AcademyTemplatesService } from '../../src/modules/certification-templates/academy-templates.service';
import { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import { TemplateCatalogueService } from '../../src/modules/certification-templates/template-catalogue.service';
import { TemplateNotifier } from '../../src/modules/certification-templates/template-notifier.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { TemplateSourceEvidenceService } from '../../src/modules/certification-templates/template-source-evidence.service';
import { TemplateUpdatesService } from '../../src/modules/certification-templates/template-updates.service';
import { TemplateValidationService } from '../../src/modules/certification-templates/template-validation.service';
import { TemplateWorkflowService } from '../../src/modules/certification-templates/template-workflow.service';
import { ExaminationAllocationsService } from '../../src/modules/examinations/examination-allocations.service';
import { ExaminationBlueprintsService } from '../../src/modules/examinations/examination-blueprints.service';
import { ExaminationTemplatesService } from '../../src/modules/examinations/examination-templates.service';
import { ExaminationsService } from '../../src/modules/examinations/examinations.service';
import { NotificationPreferencesService } from '../../src/modules/notifications/notification-preferences.service';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { AuthoritySourcePoliciesService } from '../../src/modules/platform-governance/authority-source-policies.service';
import { CertificationAuthoritiesService } from '../../src/modules/platform-governance/certification-authorities.service';
import { CertificationsService } from '../../src/modules/platform-governance/certifications.service';
import { CertificationExamsService } from '../../src/modules/platform-governance/certification-exams.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import {
  assertTestDatabase,
  connect,
  library,
  refused,
  type Tx,
} from '../support/official-template-library';

/**
 * Phase 3B inside PostgreSQL: two Academies with separate data, the real
 * database accounts and the real services. All data is synthetic and named
 * so; each run uses its own ids and removes nothing. Only the job queue is a
 * stand-in, so no message leaves.
 */
const owner = connect('DATABASE_URL');
const admin = connect('APP_ADMIN_DATABASE_URL');
const app = connect('APP_DATABASE_URL');

const run = `syn-${randomUUID().slice(0, 8)}`;
const id = (name: string) => `${run}-${name}`;
const [A, B] = [id('academy-a'), id('academy-b')];
/** ann manages in A, rev only reviews there, bob manages in B. */
const [ANN, REV, PUB, BOB] = [id('ann'), id('rev'), id('pub'), id('bob')];
const [AUTHOR, VERIFIER, PUBLISHER] = [id('author'), id('verifier'), id('publisher')];
const [NET, SEC] = [`SYNTHETIC networks ${run}`, `SYNTHETIC security ${run}`];

const audit = new AuditService(admin as never);
const shared = new TemplateSharedQueries(admin as never);
const policies = new AuthoritySourcePoliciesService(admin as never, audit);
const validation = new TemplateValidationService();
const tenant = new TenantContextService(app as never);
const queued: string[] = [];
const notifications = new NotificationsService(
  admin as never,
  tenant,
  new NotificationPreferencesService(tenant),
  { add: async (_n: string, d: { eventId: string }) => queued.push(d.eventId) } as never,
);
const notifier = new TemplateNotifier(
  { get: () => 'https://vcs.example.test/' } as never,
  notifications,
);
const templates = new OfficialTemplatesService(admin as never, audit, shared);
// Assignment gating (Milestone 01) is an application-layer concern on top of these database
// rules — exempt every actor here, same as before this module existed.
const assignments = { assertMayActOnAssignedTemplate: async () => undefined } as never;
const workflow = new TemplateWorkflowService(
  admin as never,
  audit,
  shared,
  validation,
  policies,
  notifier,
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
const own = new AcademyTemplatesService(tenant, audit, shared, validation, catalogue);
const updates = new TemplateUpdatesService(tenant, catalogue);
const blueprints = new ExaminationBlueprintsService(tenant, audit);
const exams = new ExaminationsService(tenant, audit, blueprints, admin as never);
const questions = new ExaminationAllocationsService(tenant, audit);
const service = new ExaminationTemplatesService(tenant, audit, exams, catalogue, own);
const governance = new CertificationExamsService(admin as never, app as never, audit, notifier);
const official = library(
  { templates, workflow, evidence },
  { author: AUTHOR, verifier: VERIFIER, publisher: PUBLISHER },
);

const as = <T>(academyId: string, fn: (tx: Tx) => Promise<T>) =>
  tenant.withTenantContext({ userId: academyId === A ? ANN : BOB, academyId }, fn);

const CONTENT = {
  totalQuestions: 10,
  totalMarks: 100,
  durationMinutes: 60,
  questionTypes: ['true_false'],
  passingScore: 70,
  passingScoreUnit: 'percent',
  scoringMethod: 'Weighted domain',
  domains: [
    {
      domainKey: 'net',
      name: NET,
      order: 0,
      weightPct: 40,
      topics: [
        { title: 'SYNTHETIC topic', order: 0, children: [{ title: 'SYNTHETIC part', order: 0 }] },
      ],
    },
    { domainKey: 'sec', name: SEC, order: 1, weightPct: 60 },
  ],
};
let made = 0;
async function template() {
  const certificationExamId = id(`exam-${++made}`);
  await admin.certificationExam.create({
    data: {
      id: certificationExamId,
      certificationId: id('cert'),
      ownerType: 'platform',
      authorityId: id('authority'),
      name: `SYNTHETIC exam ${made}`,
      status: 'active',
    },
  });
  const found = await official.publish(`SYNTHETIC ${run} ${made}`, certificationExamId, CONTENT);
  return { ...found, exam: certificationExamId };
}
const adapt = (
  academyId: string,
  { t, v }: { t: string; v: string },
  title = 'SYNTHETIC adapted',
) =>
  own.adapt(academyId === A ? ANN : BOB, academyId, { templateId: t, templateVersionId: v, title });
const from = (t: string, v: string, over: object = {}) =>
  ({
    templateId: t,
    templateVersionId: v,
    name: 'SYNTHETIC examination',
    examinationType: 'mock',
    ...over,
  }) as never;
/** Two questions for each domain are all there is. */
const SMALL = {
  format: 'domain',
  allocation: [
    { domain: NET, questions: 2 },
    { domain: SEC, questions: 2 },
  ],
  marksPerQuestion: 5,
  settings: { totalDurationMinutes: 20 },
};
const noticesOf = (academyId: string, versionId: string) =>
  admin.notificationEvent.findMany({
    where: { academyId, referenceId: versionId, channel: 'in_app' },
  });
const officialRow = (v: string) =>
  admin.certificationTemplateVersion.findUniqueOrThrow({
    where: { id: v },
    include: { domains: { include: { topics: true } }, sections: true },
  });

let first: Awaited<ReturnType<typeof template>>;
beforeAll(async () => {
  await assertTestDatabase([owner, admin, app]);
  await admin.user.createMany({
    data: [ANN, REV, PUB, BOB, AUTHOR, VERIFIER, PUBLISHER, id('second-publisher')].map((u) => ({
      id: u,
      email: `${u}@example.test`,
    })),
  });
  await admin.academy.createMany({ data: [A, B].map((a) => ({ id: a, name: `SYNTHETIC ${a}` })) });
  for (const [userId, academyId, name] of [
    [ANN, A, 'Examination Manager'],
    [REV, A, 'Reviewer'],
    [BOB, B, 'Academy Owner'],
  ] as const) {
    const roleId = `${academyId}-${name.replace(/ /g, '-')}`;
    await admin.role.create({
      data: { id: roleId, scope: 'academy', type: 'system', name, academyId },
    });
    await admin.userRole.create({ data: { userId, roleId, academyId } });
    await admin.academyMember.create({
      data: { userId, academyId, invitationStatus: 'accepted', provisioningStatus: 'confirmed' },
    });
  }
  await admin.certificationAuthority.create({
    data: { id: id('authority'), code: id('authority'), name: 'SYNTHETIC authority' },
  });
  await admin.certification.createMany({
    data: [
      {
        id: id('cert'),
        ownerType: 'platform' as const,
        authorityId: id('authority'),
        name: 'SYNTHETIC cert',
        status: 'active' as const,
      },
      {
        id: id('cert-b'),
        ownerType: 'academy' as const,
        academyId: B,
        name: 'SYNTHETIC cert of B',
        status: 'active' as const,
      },
    ],
  });
  await admin.questionBank.create({
    data: { id: id('bank'), ownerType: 'academy', academyId: A, name: 'SYNTHETIC bank' },
  });
  for (const [q, domainTag] of [
    ['q1', NET],
    ['q2', NET],
    ['q3', SEC],
    ['q4', SEC],
  ] as const) {
    const versionId = id(`${q}-v1`);
    await admin.question.create({
      data: {
        id: id(q),
        bankId: id('bank'),
        academyId: A,
        authorId: ANN,
        type: 'true_false',
        status: 'published',
        domainTag,
      },
    });
    await admin.questionVersion.create({
      data: {
        id: versionId,
        questionId: id(q),
        versionNumber: 1,
        authorId: ANN,
        status: 'published',
        marks: 5,
        content: { text: `SYNTHETIC ${q}`, correctAnswer: true },
      },
    });
    await admin.question.update({ where: { id: id(q) }, data: { currentVersionId: versionId } });
  }
  first = await template();
}, 120_000);
afterAll(() => Promise.all([owner, admin, app].map((db) => db.$disconnect())));

describe('adapting an official template', () => {
  it('copies it into the Academy, names its exact source and leaves it unchanged', async () => {
    const before = await officialRow(first.v);
    const mine = await adapt(A, first);
    const row = await admin.certificationTemplate.findUniqueOrThrow({ where: { id: mine.id } });
    expect(row).toMatchObject({
      kind: 'academy_adapted',
      academyId: A,
      certificationId: id('cert'),
    });

    const draft = await own.getVersion(ANN, A, mine.id, mine.versionId);
    expect(draft).toMatchObject({
      version: {
        totalQuestions: 10,
        status: 'draft',
        fields: { totalQuestions: { origin: 'official_source' } },
      },
      basedOn: { id: first.t, version: { id: first.v } },
    });
    expect(draft.domains[0]!.topics[0]!.children).toHaveLength(1);

    await own.updateVersion(ANN, A, mine.id, mine.versionId, {
      revision: 0,
      durationMinutes: 30,
      domains: [{ domainKey: 'net', name: NET, order: 0, weightPct: 100 }],
    });
    const edited = await own.getVersion(ANN, A, mine.id, mine.versionId);
    expect(edited.version.fields).toMatchObject({
      totalQuestions: { origin: 'official_source' },
      durationMinutes: { origin: 'academy_setting' },
      domains: { origin: 'academy_setting' },
    });
    await expect(
      own.updateVersion(ANN, A, mine.id, mine.versionId, { revision: 0, durationMinutes: 31 }),
    ).rejects.toThrow(/changed since/);
    expect(await officialRow(first.v)).toEqual(before);
  }, 60_000);

  it('versions: published ones are fixed, a new one replaces the old, the source stays', async () => {
    const { id: t, versionId: v1 } = await adapt(A, first);
    await own.publish(ANN, A, t, v1);
    await expect(
      own.updateVersion(ANN, A, t, v1, { revision: 0, durationMinutes: 1 }),
    ).rejects.toThrow(/Start a new version/);
    const { id: v2 } = await own.createVersion(ANN, A, t);
    await expect(own.createVersion(ANN, A, t)).rejects.toThrow(/still a draft/);
    await own.updateVersion(ANN, A, t, v2, { revision: 0, durationMinutes: 45 });
    await own.publish(ANN, A, t, v2);
    const { versions } = await own.getById(ANN, A, t);
    expect(versions.map((v) => [v.versionNumber, v.status])).toEqual([
      [2, 'published'],
      [1, 'superseded'],
    ]);
    expect(
      (await admin.certificationTemplateVersion.findMany({ where: { templateId: t } })).map(
        (v) => v.copiedFromVersionId,
      ),
    ).toEqual([first.v, first.v]);
    expect((await own.history(ANN, A, t)).map((h) => h.kind)).toEqual([
      'published',
      'edited',
      'version_started',
      'published',
      'adapted',
    ]);
  }, 60_000);

  it('archive and restore', async () => {
    const { id: t, versionId: v } = await adapt(A, first);
    await own.publish(ANN, A, t, v);
    await own.archive(ANN, A, t, 'SYNTHETIC reason');
    await expect(service.create(ANN, A, from(t, v))).rejects.toThrow(/archived/);
    await expect(own.createVersion(ANN, A, t)).rejects.toThrow(/archived/);
    await own.restore(ANN, A, t);
    expect((await service.create(ANN, A, from(t, v))).id).toBeTruthy();
  }, 60_000);
});

describe('examinations', () => {
  it('by domain: refuses what the questions cannot fill, and draws the rest', async () => {
    const short = {
      ...SMALL,
      allocation: [
        { domain: NET, questions: 3 },
        { domain: SEC, questions: 2 },
      ],
    };
    const plan = await service.plan(ANN, A, from(first.t, first.v, short));
    expect(plan.valid).toBe(false);
    expect(plan.domains).toEqual([
      { domain: NET, questions: 3, marks: 15, eligible: 2, missing: 1 },
      { domain: SEC, questions: 2, marks: 10, eligible: 2, missing: 0 },
    ]);
    const count = () => admin.examination.count({ where: { academyId: A } });
    const before = await count();
    await expect(service.create(ANN, A, from(first.t, first.v, short))).rejects.toThrow(
      /1 are missing/,
    );
    expect(await count()).toBe(before);
    // Another Academy's questions do not count.
    expect((await service.plan(BOB, B, from(first.t, first.v, SMALL))).domains[0]!.eligible).toBe(
      0,
    );

    const { id: e, currentVersionId: ev } = await service.create(
      ANN,
      A,
      from(first.t, first.v, { ...SMALL, drawFromBankIds: [id('bank')] }),
    );
    const submitted = await exams.submitForReview(ANN, A, e);
    expect(submitted.id).toBe(e);
    await exams.approve(REV, A, e, {});
    await exams.publish(PUB, A, e);
    const chosen = await admin.examinationQuestion.findMany({
      where: { examinationVersionId: ev! },
      include: { section: true },
    });
    expect(chosen).toHaveLength(4);
    expect(chosen.every((q) => q.domainTag === q.section.domainTag)).toBe(true);
    expect(
      await admin.examinationTemplateSource.findUniqueOrThrow({
        where: { examinationVersionId: ev! },
      }),
    ).toMatchObject({
      templateId: first.t,
      templateVersionId: first.v,
      officialTemplateVersionId: null,
    });
  }, 90_000);

  it('full takes the template as it is; short needs the Academy’s own totals', async () => {
    const count = () =>
      admin.examinationVersion.count({ where: { examination: { academyId: A } } });
    const { currentVersionId: full } = await service.create(ANN, A, from(first.t, first.v));
    expect(
      await admin.examinationVersion.findUniqueOrThrow({ where: { id: full! } }),
    ).toMatchObject({ totalQuestions: 10, totalDurationMinutes: 60, status: 'draft' });

    const before = await count();
    await expect(
      service.create(ANN, A, from(first.t, first.v, { format: 'short' })),
    ).rejects.toThrow(/Enter: /);
    const settings = { totalQuestions: 4, totalMarks: 20, totalDurationMinutes: 15 };
    await expect(
      service.create(
        ANN,
        A,
        from(first.t, first.v, { format: 'short', settings: { ...settings, totalQuestions: 10 } }),
      ),
    ).rejects.toThrow(/fewer than the 10 questions/);
    expect(await count()).toBe(before);
    const { id: e, currentVersionId: short } = await service.create(
      ANN,
      A,
      from(first.t, first.v, { format: 'short', settings }),
    );
    expect(
      await admin.examinationVersion.findUniqueOrThrow({ where: { id: short! } }),
    ).toMatchObject({ totalQuestions: 4, totalDurationMinutes: 15 });
    const source = await service.source(ANN, A, e, short!);
    const origins =
      source.linked && Object.fromEntries(source.settings.map((s) => [s.key, s.origin]));
    expect(origins).toMatchObject({
      totalQuestions: 'academy',
      totalDurationMinutes: 'academy',
      passingThreshold: 'official',
    });
  }, 60_000);

  it('a question of another domain does not belong in a section by domain', async () => {
    const { id: e, currentVersionId: ev } = await service.create(
      ANN,
      A,
      from(first.t, first.v, SMALL),
    );
    const sections = await admin.examinationSection.findMany({
      where: { examinationVersionId: ev! },
      orderBy: { sequence: 'asc' },
    });
    await questions.createMany(ANN, A, e, ev!, {
      sectionId: sections[0]!.id,
      questionIds: [id('q1'), id('q3')],
    });
    await questions.createMany(ANN, A, e, ev!, {
      sectionId: sections[1]!.id,
      questionIds: [id('q2'), id('q4')],
    });
    await expect(exams.submitForReview(ANN, A, e)).rejects.toThrow(/belong to another domain/);
  }, 60_000);

  it('from an adapted template: keeps the own version and the official one', async () => {
    const { id: t, versionId: v } = await adapt(A, first);
    await expect(service.create(ANN, A, from(t, v))).rejects.toThrow(/draft/);
    await own.updateVersion(ANN, A, t, v, { revision: 0, durationMinutes: 25 });
    await own.publish(ANN, A, t, v);
    const { id: e, currentVersionId: ev } = await service.create(ANN, A, from(t, v));
    const row = await admin.examinationTemplateSource.findUniqueOrThrow({
      where: { examinationVersionId: ev! },
    });
    expect(row).toMatchObject({
      templateId: t,
      templateVersionId: v,
      officialTemplateVersionId: first.v,
      templateSnapshot: {
        id: t,
        basedOn: { id: first.t, version: { id: first.v, durationMinutes: 60 } },
      },
    });
    const source = await service.source(ANN, A, e, ev!);
    const origins =
      source.linked && Object.fromEntries(source.settings.map((s) => [s.key, s.origin]));
    expect(origins).toMatchObject({ totalQuestions: 'official', totalDurationMinutes: 'academy' });
    await expect(service.source(BOB, B, e, ev!)).rejects.toThrow(/not found/i);

    // A further version keeps both, even after the own template was archived.
    await admin.examinationVersion.update({ where: { id: ev! }, data: { status: 'rejected' } });
    await own.archive(ANN, A, t);
    const next = await blueprints.clone(ANN, A, e, ev!);
    expect(
      await admin.examinationTemplateSource.findUniqueOrThrow({
        where: { examinationVersionId: next.id },
      }),
    ).toMatchObject({ templateVersionId: v, officialTemplateVersionId: first.v });
  }, 60_000);

  it('from a custom template, and saved back as another one; the examination stays as it is', async () => {
    const mine = await own.create(ANN, A, {
      title: 'SYNTHETIC custom',
      certificationId: id('cert'),
    });
    await expect(own.publish(ANN, A, mine.id, mine.versionId)).rejects.toThrow(/not ready/);
    await expect(
      own.updateVersion(ANN, A, mine.id, mine.versionId, {
        revision: 0,
        domains: [{ domainKey: 'a', name: NET, order: 0, officialQuestionCount: 5 }],
      }),
    ).rejects.toThrow(/only the official template/);
    await own.updateVersion(ANN, A, mine.id, mine.versionId, {
      revision: 0,
      totalQuestions: 4,
      totalMarks: 20,
      durationMinutes: 15,
      passingScore: 50,
      passingScoreUnit: 'percent',
      domains: [
        { domainKey: 'a', name: NET, order: 0, suggestedMockCount: 2 },
        { domainKey: 'b', name: SEC, order: 1, suggestedMockCount: 2 },
      ],
    });
    await own.publish(ANN, A, mine.id, mine.versionId);
    const view = await own.getVersion(ANN, A, mine.id, mine.versionId);
    expect(JSON.stringify(view.version.fields)).not.toMatch(/official/);
    expect(view.basedOn).toBeNull();

    const { id: e, currentVersionId: ev } = await service.create(
      ANN,
      A,
      from(mine.id, mine.versionId, SMALL),
    );
    const state = async () =>
      JSON.stringify([
        await admin.examination.findUnique({ where: { id: e } }),
        await admin.examinationVersion.findUnique({ where: { id: ev! } }),
        await admin.examinationSection.findMany({ where: { examinationVersionId: ev! } }),
      ]);
    const before = await state();
    const saved = await service.saveAsTemplate(ANN, A, e, ev!, 'SYNTHETIC from exam');
    expect(await state()).toBe(before);
    expect(saved.kind).toBe('academy_custom');
    const copy = await own.getVersion(ANN, A, saved.id, saved.versionId);
    expect(copy).toMatchObject({
      version: { totalQuestions: 4, totalMarks: 20, durationMinutes: 20 },
    });
    expect(copy.domains.map((d) => [d.name, d.suggestedMockCount])).toEqual([
      [NET, 2],
      [SEC, 2],
    ]);
    const [entry] = await own.history(ANN, A, saved.id);
    expect(entry).toMatchObject({
      kind: 'created_from_examination',
      details: { examinationId: e, examinationVersionId: ev },
    });
    await own.publish(ANN, A, saved.id, saved.versionId);
    expect((await service.create(ANN, A, from(saved.id, saved.versionId))).id).toBeTruthy();
    await expect(service.saveAsTemplate(BOB, B, e, ev!, 'X')).rejects.toThrow(/not found/i);
  }, 90_000);
});

describe('one Academy and another', () => {
  let theirs: Awaited<ReturnType<typeof adapt>>;
  beforeAll(async () => {
    theirs = await adapt(B, first, 'SYNTHETIC of B');
    await own.publish(BOB, B, theirs.id, theirs.versionId);
  });

  it('nothing of the other is listed, read, changed or used', async () => {
    const { id: t, versionId: v } = theirs;
    expect((await own.list(ANN, A, { pageSize: 100 })).data.map((r) => r.id)).not.toContain(t);
    expect((await own.list(BOB, B, {})).data.map((r) => r.id)).toEqual([t]);
    for (const attempt of [
      () => own.getById(ANN, A, t),
      () => own.getVersion(ANN, A, t, v),
      () => own.history(ANN, A, t),
      () => own.compareWithOfficial(ANN, A, t),
      () => own.rename(ANN, A, t, 'x'),
      () => own.updateVersion(ANN, A, t, v, { revision: 0 }),
      () => own.createVersion(ANN, A, t),
      () => own.publish(ANN, A, t, v),
      () => own.archive(ANN, A, t),
      () => own.restore(ANN, A, t),
      () => service.preview(ANN, A, t, v),
      () => service.create(ANN, A, from(t, v)),
    ]) {
      await expect(attempt()).rejects.toThrow(/not found/i);
    }
    await expect(own.create(ANN, A, { title: 'x', certificationId: id('cert-b') })).rejects.toThrow(
      /does not exist/,
    );
    expect(
      (await updates.impact(ANN, A, first.t)).used.flatMap((u) => u.usedBy).map((u) => u.id),
    ).not.toContain(t);
  });

  it('the database itself refuses it too', async () => {
    const { id: t, versionId: v } = theirs;
    expect(await as(A, (tx) => tx.certificationTemplate.count({ where: { id: t } }))).toBe(0);
    expect(
      await as(A, (tx) =>
        tx.certificationTemplate.updateMany({ where: { id: t }, data: { title: 'x' } }),
      ),
    ).toEqual({ count: 0 });
    expect(
      await as(A, (tx) =>
        tx.certificationTemplateVersion.updateMany({ where: { id: v }, data: { label: 'x' } }),
      ),
    ).toEqual({ count: 0 });
    for (const academyId of [B, null]) {
      await expect(
        as(A, (tx) =>
          tx.certificationTemplate.create({
            data: { kind: 'academy_custom', academyId, certificationId: id('cert'), title: 'x' },
          }),
        ),
      ).rejects.toThrow();
    }
    await expect(
      as(A, (tx) =>
        tx.templateSection.create({ data: { templateVersionId: v, name: 'x', order: 0 } }),
      ),
    ).rejects.toThrow();
    await expect(
      app.certificationTemplate.create({
        data: { kind: 'academy_custom', academyId: A, certificationId: id('cert'), title: 'x' },
      }),
    ).rejects.toThrow();
  });
});

describe('the database itself', () => {
  it('an Academy cannot write anything official', async () => {
    await expect(
      as(A, (tx) =>
        tx.certificationTemplate.create({
          data: { kind: 'official', certificationExamId: first.exam, title: 'x' },
        }),
      ),
    ).rejects.toThrow();
    for (const change of [
      (tx: Tx) =>
        tx.certificationTemplate.updateMany({ where: { id: first.t }, data: { title: 'x' } }),
      (tx: Tx) =>
        tx.certificationTemplateVersion.updateMany({
          where: { id: first.v },
          data: { totalQuestions: 1 },
        }),
      (tx: Tx) => tx.templateDomain.deleteMany({ where: { templateVersionId: first.v } }),
    ]) {
      expect(await as(A, change)).toEqual({ count: 0 });
    }
    for (const change of [
      (tx: Tx) =>
        tx.certificationTemplateVersion.create({
          data: { templateId: first.t, versionNumber: 99, createdByUserId: ANN },
        }),
      (tx: Tx) =>
        tx.templateDomain.create({
          data: { templateVersionId: first.v, domainKey: 'x', name: 'x', order: 9 },
        }),
      (tx: Tx) => tx.templateFieldRecord.findMany(),
    ]) {
      await expect(as<unknown>(A, change)).rejects.toThrow();
    }
  });

  it('owner, kind and source are fixed, for every account', async () => {
    const mine = await adapt(A, first);
    const other = await template();
    const [t, v] = [{ id: mine.id }, { id: mine.versionId }];
    for (const [data, message] of [
      [{ academyId: B }, /never change/],
      [{ kind: 'academy_custom' }, /never change/],
      [{ kind: 'official', academyId: null }, /never change/],
      [{ authorityId: null }, /never changes/],
    ] as const) {
      await refused(
        owner,
        (tx) => tx.certificationTemplate.update({ where: t, data: data as never }),
        message,
      );
    }
    for (const [data, message] of [
      [{ copiedFromVersionId: other.v }, /never changes/],
      [{ createdByUserId: BOB }, /never changes/],
      [{ verifiedByUserId: BOB, verifiedAt: new Date() }, /not verified/],
      [{ frozenSources: [] }, /no official sources/],
      [{ status: 'in_review' }, /cannot go from/],
      [{ status: 'published' }, /recorded by publishing/],
      [{ publishedAt: new Date() }, /recorded by publishing/],
    ] as const) {
      await refused(
        owner,
        (tx) => tx.certificationTemplateVersion.update({ where: v, data: data as never }),
        message,
      );
    }
    const add = (data: object) => (tx: Tx) =>
      tx.certificationTemplateVersion.create({
        data: {
          templateId: mine.id,
          academyId: A,
          versionNumber: 2,
          createdByUserId: ANN,
          copiedFromVersionId: first.v,
          ...data,
        },
      });
    await refused(owner, add({}), /ACCEPTED/);
    await refused(owner, add({ copiedFromVersionId: other.v }), /same official source/);
    await refused(owner, add({ status: 'published' }), /starts as a draft/);
    await expect(
      as(A, (tx) => tx.certificationTemplate.updateMany({ where: t, data: { academyId: B } })),
    ).rejects.toThrow(/permission denied/);
    await expect(as(A, (tx) => tx.certificationTemplate.deleteMany({ where: t }))).rejects.toThrow(
      /permission denied/,
    );

    await own.publish(ANN, A, mine.id, mine.versionId);
    await refused(
      owner,
      (tx) => tx.certificationTemplateVersion.update({ where: v, data: { totalQuestions: 1 } }),
      /immutable/,
    );
    await refused(
      owner,
      (tx) => tx.templateDomain.deleteMany({ where: { templateVersionId: mine.versionId } }),
      /immutable/,
    );
  }, 90_000);

  it('links an examination only to an own template, with its true official version', async () => {
    const mine = await adapt(A, first);
    const theirs = await adapt(B, first);
    await own.publish(ANN, A, mine.id, mine.versionId);
    await own.publish(BOB, B, theirs.id, theirs.versionId);
    const exam = await exams.create(ANN, A, {
      certificationId: id('cert'),
      name: 'SYNTHETIC without template',
      examinationType: 'mock',
      blueprint: {
        totalQuestions: 1,
        totalMarks: 1,
        totalDurationMinutes: 1,
        passingThreshold: 1,
        passingThresholdType: 'percentage',
      },
    } as never);
    expect(await service.source(ANN, A, exam.id, exam.currentVersionId!)).toEqual({
      linked: false,
    });
    const link =
      (over: object, basedOn: object | undefined = { version: { id: first.v } }) =>
      (tx: Tx) =>
        tx.examinationTemplateSource.create({
          data: {
            examinationVersionId: exam.currentVersionId!,
            templateId: mine.id,
            templateVersionId: mine.versionId,
            officialTemplateVersionId: first.v,
            templateSnapshot: { id: mine.id, version: { id: mine.versionId }, basedOn },
            ...over,
          } as never,
        });
    await refused(owner, link({}), /ACCEPTED/);
    await refused(
      owner,
      link({ officialTemplateVersionId: null }),
      /not the one this template is based on/,
    );
    await refused(owner, link({}, { version: { id: 'x' } }), /snapshot is of another/);
    await refused(
      owner,
      link({
        templateId: theirs.id,
        templateVersionId: theirs.versionId,
        templateSnapshot: {
          id: theirs.id,
          version: { id: theirs.versionId },
          basedOn: { version: { id: first.v } },
        },
      }),
      /another Academy/,
    );
  }, 60_000);
});

describe('what becomes of an official template', () => {
  it('a new version: tells only who uses it, once, and changes nothing of theirs', async () => {
    const chosen = await template();
    // A has an examination and an adapted template, B has nothing of this one.
    const { id: e, currentVersionId: ev } = await service.create(ANN, A, from(chosen.t, chosen.v));
    const mine = await adapt(A, chosen);
    await own.publish(ANN, A, mine.id, mine.versionId);
    const snapshot = await admin.examinationTemplateSource.findUniqueOrThrow({
      where: { examinationVersionId: ev! },
    });
    const copy = await own.getVersion(ANN, A, mine.id, mine.versionId);

    const v2 = await official.revise(chosen.t, {
      durationMinutes: 75,
      domains: [
        { domainKey: 'net', name: NET, order: 0, weightPct: 30 },
        { domainKey: 'new', name: 'SYNTHETIC new', order: 1, weightPct: 70 },
      ],
    });
    const notices = await noticesOf(A, v2);
    expect(notices).toMatchObject([
      {
        recipientUserId: ANN,
        eventType: 'certification_template.new_version',
        payload: {
          version: 2,
          examinations: 1,
          templates: 1,
          link: `https://vcs.example.test/academy/examinations/updates/${chosen.t}`,
        },
      },
    ]);
    expect(queued).toContain(notices[0]!.id);
    expect(await noticesOf(B, v2)).toEqual([]);
    expect((await notifications.listMine(ANN, {})).data.map((n) => n.id)).toContain(notices[0]!.id);
    expect((await notifications.listMine(BOB, {})).data.map((n) => n.id)).not.toContain(
      notices[0]!.id,
    );
    await expect(workflow.publish(PUBLISHER, chosen.t, v2)).rejects.toThrow();
    expect(await noticesOf(A, v2)).toHaveLength(1);

    expect(
      await admin.examinationTemplateSource.findUniqueOrThrow({
        where: { examinationVersionId: ev! },
      }),
    ).toEqual(snapshot);
    const after = await own.getVersion(ANN, A, mine.id, mine.versionId);
    expect({ ...after, basedOn: null }).toEqual({ ...copy, basedOn: null });

    const { newest, used } = await updates.impact(ANN, A, chosen.t);
    expect(newest).toMatchObject({ id: v2, versionNumber: 2, selectable: true });
    expect(used).toMatchObject([{ id: chosen.v, status: 'superseded' }]);
    expect(used[0]!.usedBy.map((u) => [u.kind, u.id]).sort()).toEqual([
      ['examination', e],
      ['template', mine.id],
    ]);
    expect(used[0]!.changes).toMatchObject({
      fields: [
        {
          field: 'durationMinutes',
          from: 60,
          to: 75,
          fromOrigin: { origin: 'official_source' },
          toOrigin: { origin: 'official_source' },
        },
      ],
      domains: {
        added: [{ name: 'SYNTHETIC new' }],
        removed: [{ name: SEC }],
        changed: [{ from: { name: NET } }],
      },
    });
    expect((await updates.impact(BOB, B, chosen.t)).used).toEqual([]);

    const compared = await own.compareWithOfficial(ANN, A, mine.id);
    expect(compared).toMatchObject({
      adapted: true,
      official: { newerVersion: { id: v2 }, dismissed: false },
      customised: { fields: [] },
      againstNewest: { fields: [{ field: 'durationMinutes' }] },
    });
    await own.dismissUpdate(ANN, A, mine.id, v2);
    expect((await own.getById(ANN, A, mine.id)).official).toMatchObject({ dismissed: true });
    // The own template still works, and the new version can be adapted next to it.
    expect((await service.create(ANN, A, from(mine.id, mine.versionId))).id).toBeTruthy();
    expect((await adapt(A, { t: chosen.t, v: v2 })).id).not.toBe(mine.id);
    await expect(adapt(A, chosen)).rejects.toThrow(/cannot be used/);
  }, 90_000);

  it('suspended: told, nothing new, and drafts wait until it is back', async () => {
    const chosen = await template();
    const mine = await adapt(A, chosen);
    await own.publish(ANN, A, mine.id, mine.versionId);
    const { id: e } = await service.create(
      ANN,
      A,
      from(mine.id, mine.versionId, { ...SMALL, drawFromBankIds: [id('bank')] }),
    );
    await workflow.suspend(PUBLISHER, chosen.t, chosen.v, 'SYNTHETIC internal reason');
    const notices = await noticesOf(A, chosen.v);
    expect(notices.map((n) => n.eventType)).toEqual(['certification_template.suspended']);
    expect(JSON.stringify(notices)).not.toContain('internal reason');
    for (const [t, v] of [
      [chosen.t, chosen.v],
      [mine.id, mine.versionId],
    ] as const) {
      await expect(service.create(ANN, A, from(t, v))).rejects.toThrow(/suspended/);
    }
    await expect(adapt(A, chosen)).rejects.toThrow(/suspended/);
    await expect(exams.submitForReview(ANN, A, e)).rejects.toThrow(
      /suspended the official template/,
    );
    await workflow.reinstate(id('second-publisher'), chosen.t, chosen.v);
    await exams.submitForReview(ANN, A, e);
  }, 90_000);

  it('retired: told, drafts go on; an exam that ends reports it too', async () => {
    const chosen = await template();
    const { id: e } = await service.create(
      ANN,
      A,
      from(chosen.t, chosen.v, { ...SMALL, drawFromBankIds: [id('bank')] }),
    );
    await governance.setStatus(AUTHOR, id('cert'), chosen.exam, 'retire');
    expect((await noticesOf(A, chosen.v)).map((n) => n.eventType)).toEqual([
      'certification_template.unavailable',
    ]);
    await expect(service.create(ANN, A, from(chosen.t, chosen.v))).rejects.toThrow(/retired/);
    await workflow.retire(PUBLISHER, chosen.t, chosen.v, 'SYNTHETIC reason');
    expect((await noticesOf(A, chosen.v)).map((n) => n.eventType).sort()).toEqual([
      'certification_template.retired',
      'certification_template.unavailable',
    ]);
    expect(await noticesOf(B, chosen.v)).toEqual([]);
    await exams.submitForReview(ANN, A, e);
  }, 90_000);

  it('a certification or authority that is no longer active is reported once', async () => {
    const [cert, authority] = [id('cert-2'), id('authority-2')];
    await admin.certificationAuthority.create({
      data: { id: authority, code: authority, name: 'SYNTHETIC authority 2' },
    });
    await admin.certification.create({
      data: {
        id: cert,
        ownerType: 'platform',
        authorityId: authority,
        name: 'S',
        status: 'active',
      },
    });
    const certificationExamId = id('exam-of-2');
    await admin.certificationExam.create({
      data: {
        id: certificationExamId,
        certificationId: cert,
        ownerType: 'platform',
        authorityId: authority,
        name: 'SYNTHETIC exam',
        status: 'active',
      },
    });
    const chosen = await official.publish(`SYNTHETIC ${run} 2nd`, certificationExamId, CONTENT);
    await adapt(B, chosen);
    const deps = [admin as never, app as never, audit, notifier] as const;
    const certifications = new CertificationsService(...deps);
    const authorities = new CertificationAuthoritiesService(...deps);
    const told = async () =>
      (await noticesOf(B, chosen.v)).map((n) => [n.eventType, n.recipientUserId]);
    const once = ['certification_template.unavailable', BOB];

    await authorities.setStatus(AUTHOR, authority, 'deactivate');
    expect(await told()).toEqual([once]);
    // Already unusable: closing the certification as well is no news.
    await certifications.setStatus(AUTHOR, cert, 'deactivate');
    expect(await told()).toEqual([once]);
    await authorities.setStatus(AUTHOR, authority, 'activate');
    await certifications.setStatus(AUTHOR, cert, 'activate');
    expect(await told()).toEqual([once]);
    await certifications.setStatus(AUTHOR, cert, 'deactivate');
    expect(await told()).toEqual([once, once]);
    expect(await noticesOf(A, chosen.v)).toEqual([]);
  }, 90_000);
});
