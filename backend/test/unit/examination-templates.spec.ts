import { BadRequestException, ConflictException, Module, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AcademyTemplatesService } from '../../src/modules/certification-templates/academy-templates.service';
import {
  selectionBlocker,
  TemplateCatalogueService,
  type ReleasedTemplate,
} from '../../src/modules/certification-templates/template-catalogue.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { TemplateValidationService } from '../../src/modules/certification-templates/template-validation.service';
import { NotificationsModule } from '../../src/modules/notifications/notifications.module';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { ExaminationBlueprintsService } from '../../src/modules/examinations/examination-blueprints.service';
import {
  sectionsFromTemplate,
  settingsFromTemplate,
} from '../../src/modules/examinations/examination-template-mapping';
import { ExaminationTemplatesService } from '../../src/modules/examinations/examination-templates.service';
import { ExaminationsModule } from '../../src/modules/examinations/examinations.module';
import { ExaminationsService } from '../../src/modules/examinations/examinations.service';
import { MemoryPrisma, type Row } from '../support/memory-prisma';

const A = 'academy-a';
const OFFICIAL = { state: 'known', origin: 'official_source', verification: 'verified' };
const ADVICE = { ...OFFICIAL, origin: 'platform_recommendation' };
/** SYNTHETIC values only. */
const VERSION = {
  id: 'v2',
  templateId: 't',
  academyId: null,
  versionNumber: 2,
  status: 'published',
  totalQuestions: 60,
  totalMarks: 100,
  durationMinutes: 90,
  passingScore: '70.00',
  passingScoreUnit: 'percent',
  negativeMarkingEnabled: true,
  negativeMarkingFraction: '0.250',
  partialCreditAllowed: false,
  scoringMethod: 'Weighted domain',
  questionTypes: ['single_choice', 'multiple_select'],
  languages: ['English'],
  deliveryMode: 'Test centre',
  frozenFields: {
    totalQuestions: OFFICIAL,
    totalMarks: ADVICE,
    durationMinutes: OFFICIAL,
    passingScore: OFFICIAL,
    questionTypes: OFFICIAL,
    sections: OFFICIAL,
    domains: OFFICIAL,
  },
  frozenSources: [{ title: 'Outline' }],
};

let db: MemoryPrisma;
let catalogue: TemplateCatalogueService;
let blueprints: ExaminationBlueprintsService;
let service: ExaminationTemplatesService;
const t = (name: string) => db.tables[name]!;
const by = (name: string, id: unknown) => t(name).find((row) => row.id === id)!;

beforeEach(() => {
  db = new MemoryPrisma({
    certificationTemplate: { certification: (r) => by('certification', r.certificationId) },
    certificationTemplateVersion: {},
    templateDomain: {},
    templateTopic: {},
    templateSection: {},
    certification: {},
    certificationExam: {},
    certificationAuthority: {},
    category: {},
    examination: {},
    examinationVersion: {},
    examinationSection: {},
    examinationQuestion: {},
    examinationQuestionPool: {},
    examinationEvaluationRule: {},
    examinationTemplateSource: {},
    questionVersion: {},
    auditLog: {},
  });
  t('category').push({ id: 'cat', name: 'Sample category' });
  for (const n of ['1', '2']) {
    t('certificationAuthority').push({ id: `auth-${n}`, name: `Authority ${n}`, status: 'active' });
    t('certification').push({
      id: `cert-${n}`,
      name: `Certification ${n}`,
      ownerType: 'platform',
      status: 'active',
      categoryId: n === '1' ? 'cat' : null,
    });
    t('certificationExam').push({ id: `exam-${n}`, name: `Exam ${n}`, status: 'active' });
  }
  const template = { kind: 'official', status: 'active' };
  t('certificationTemplate').push(
    {
      ...template,
      id: 't',
      title: 'Sample template',
      code: 'S-1',
      certificationId: 'cert-1',
      certificationExamId: 'exam-1',
      authorityId: 'auth-1',
    },
    {
      ...template,
      id: 'u',
      title: 'Another',
      code: null,
      certificationId: 'cert-2',
      certificationExamId: 'exam-2',
      authorityId: 'auth-2',
    },
  );
  t('certificationTemplateVersion').push(
    structuredClone(VERSION),
    { ...structuredClone(VERSION), id: 'v1', versionNumber: 1, status: 'superseded' },
    { ...structuredClone(VERSION), id: 'v3', versionNumber: 3, status: 'draft' },
    { ...structuredClone(VERSION), id: 'u1', templateId: 'u', versionNumber: 1 },
  );
  t('templateDomain').push(
    { id: 'd1', templateVersionId: 'v2', name: 'Networks', order: 0, weightPct: '40.00' },
    { id: 'd2', templateVersionId: 'v2', name: 'Security', order: 1, weightPct: '60.00' },
    { id: 'd3', templateVersionId: 'v3', name: 'Unreleased', order: 0, weightPct: '100' },
  );
  t('templateSection').push(
    { id: 's1', templateVersionId: 'v2', name: 'One', order: 0, questionCount: 20 },
    {
      id: 's2',
      templateVersionId: 'v2',
      name: 'Two',
      order: 1,
      questionCount: 40,
      durationMinutes: 50,
    },
  );
  const tenant = {
    withTenantContext: (_c: unknown, fn: (tx: MemoryPrisma) => Promise<unknown>) =>
      db.$transaction(fn),
  } as never;
  const audit = new AuditService(db as never);
  blueprints = new ExaminationBlueprintsService(tenant, audit);
  const exams = new ExaminationsService(tenant, audit, blueprints, db as never);
  const shared = new TemplateSharedQueries(db as never);
  catalogue = new TemplateCatalogueService(db as never, shared);
  service = new ExaminationTemplatesService(
    tenant,
    audit,
    exams,
    catalogue,
    new AcademyTemplatesService(tenant, audit, shared, new TemplateValidationService(), catalogue),
  );
});

const create = (settings?: Row, over: Row = {}) =>
  service.create('ann', A, {
    templateId: 't',
    templateVersionId: 'v2',
    name: 'Exam',
    examinationType: 'mock',
    settings,
    ...over,
  } as never);
const sourceOf = async (exam: Row) => {
  const found = await service.source('ann', A, exam.id, exam.currentVersionId);
  if (!found.linked) throw new Error('not linked');
  return found;
};

describe('browsing', () => {
  const ids = async (query: object) =>
    (await catalogue.listPublished(query as never)).data.map((row) => row.id).sort();

  it('narrows by text, authority, certification, category and domain', async () => {
    expect(await ids({})).toEqual(['t', 'u']);
    expect(await ids({ q: 'SAMPLE' })).toEqual(['t']);
    expect(await ids({ q: 's-1' })).toEqual(['t']);
    expect(await ids({ authorityId: 'auth-2' })).toEqual(['u']);
    expect(await ids({ certificationId: 'cert-1' })).toEqual(['t']);
    expect(await ids({ categoryId: 'cat' })).toEqual(['t']);
    expect(await ids({ domain: 'Networks' })).toEqual(['t']);
    expect(await ids({ domain: 'Networks', authorityId: 'auth-2' })).toEqual([]);
  });
  it('a domain of an unpublished version is neither offered nor found', async () => {
    expect((await catalogue.filters()).domains).toEqual(['Networks', 'Security']);
    expect(await ids({ domain: 'Unreleased' })).toEqual([]);
  });
  it('offers only filters that lead somewhere', async () => {
    by('certificationTemplateVersion', 'u1').status = 'suspended';
    expect(await catalogue.filters()).toMatchObject({
      authorities: [{ id: 'auth-1', name: 'Authority 1' }],
      certifications: [{ id: 'cert-1', name: 'Certification 1' }],
      categories: [{ id: 'cat', name: 'Sample category' }],
    });
  });
  it('names the versions that can be chosen, and why one cannot', async () => {
    expect((await catalogue.getPublished('t')).versions).toMatchObject([
      { id: 'v2', versionNumber: 2, selectable: true, notSelectableReason: null },
    ]);
    by('certificationExam', 'exam-1').status = 'retired';
    expect((await catalogue.getPublished('t')).versions).toMatchObject([
      { selectable: false, notSelectableReason: expect.stringContaining('retired') },
    ]);
    expect((await catalogue.listPublished({ q: 'sample' })).data[0]!.selectable).toBe(false);
  });
});

describe('which version may be selected', () => {
  const now = new Date('2030-06-01');
  const [past, future] = [new Date('2030-01-01'), new Date('2031-01-01')];
  const ok = {
    exam: { status: 'active' },
    certification: { status: 'active' },
    authority: { status: 'active' },
  };
  const why = (version: object, context: object = {}) =>
    selectionBlocker(
      { status: 'published', ...version } as never,
      { ...ok, ...context } as never,
      now,
    );

  it('a published one in effect', () => {
    expect(why({})).toBeNull();
    expect(why({ effectiveFrom: past, effectiveTo: future })).toBeNull();
    expect(why({}, { exam: { status: 'retiring', retiresOn: future } })).toBeNull();
    expect(why({}, { authority: undefined })).toBeNull();
  });
  it.each([
    ['replaced', { status: 'superseded' }, {}],
    ['suspended', { status: 'suspended' }, {}],
    ['retired', { status: 'retired' }, {}],
    ['not in effect yet', { effectiveFrom: future }, {}],
    ['no longer in effect', { effectiveTo: past }, {}],
    ['of a retired exam', {}, { exam: { status: 'retired' } }],
    ['of an exam whose last day has passed', {}, { exam: { status: 'retiring', retiresOn: past } }],
    ['of an inactive certification', {}, { certification: { status: 'inactive' } }],
    ['of an inactive authority', {}, { authority: { status: 'inactive' } }],
  ])('not one that is %s', (_name, version, context) => {
    expect(why(version, context)).toEqual(expect.any(String));
  });
});

describe('creating an examination from a template', () => {
  it('takes over the settings, the scoring and the sections', async () => {
    const exam = await create();
    expect(exam).toMatchObject({ certificationId: 'cert-1', academyId: A, status: 'draft' });
    expect(by('examinationVersion', exam.currentVersionId)).toMatchObject({
      status: 'draft',
      totalQuestions: 60,
      totalMarks: 100,
      totalDurationMinutes: 90,
      passingThreshold: 70,
      passingThresholdType: 'percentage',
      negativeMarkingEnabled: true,
      negativeMarkingFraction: 0.25,
      allowPartialCredit: false,
    });
    expect(t('examinationEvaluationRule')).toMatchObject([
      { method: 'weighted_domain', domainWeights: { Networks: 40, Security: 60 } },
    ]);
    const types = ['single_choice', 'multiple_select'];
    expect(t('examinationSection')).toMatchObject([
      { name: 'One', questionCount: 20, marks: 33.33, questionTypeRestrictions: types },
      { name: 'Two', questionCount: 40, marks: 66.67, durationMinutes: 50 },
    ]);
    expect(t('auditLog')).toMatchObject([
      { action: 'examination.create', metadata: { templateId: 't', templateVersionId: 'v2' } },
    ]);
  });

  it('stores the exact template and version, with a copy of it', async () => {
    const exam = await create();
    expect(t('examinationTemplateSource')).toMatchObject([
      {
        examinationVersionId: exam.currentVersionId,
        templateId: 't',
        templateVersionId: 'v2',
        templateSnapshot: {
          id: 't',
          authorityName: 'Authority 1',
          version: {
            id: 'v2',
            versionNumber: 2,
            totalQuestions: 60,
            sources: [{ title: 'Outline' }],
          },
          domains: [{ name: 'Networks' }, { name: 'Security' }],
          sections: [{ name: 'One' }, { name: 'Two' }],
        },
      },
    ]);
  });

  it.each([
    ['replaced', 'v1', ConflictException],
    ['unreleased', 'v3', NotFoundException],
    ['of another template', 'u1', NotFoundException],
    ['unknown', 'x', NotFoundException],
  ])(
    'refuses a version that is %s and creates nothing',
    async (_name, templateVersionId, error) => {
      await expect(create(undefined, { templateVersionId })).rejects.toThrow(error);
      await expect(service.preview('ann', A, 't', templateVersionId)).rejects.toThrow(error);
      for (const name of ['examination', 'examinationVersion', 'examinationTemplateSource']) {
        expect(t(name)).toHaveLength(0);
      }
    },
  );

  it.each(['suspended', 'retired', 'superseded'])(
    'refuses the version once it is %s, and does not take a newer one instead',
    async (status) => {
      by('certificationTemplateVersion', 'v2').status = status;
      by('certificationTemplateVersion', 'v3').status = 'published';
      await expect(create()).rejects.toThrow(ConflictException);
      expect(t('examination')).toHaveLength(0);
    },
  );

  it('refuses an archived template and an Academy’s own', async () => {
    by('certificationTemplate', 't').status = 'archived';
    await expect(create()).rejects.toThrow(NotFoundException);
    Object.assign(by('certificationTemplate', 't'), { status: 'active', kind: 'academy_custom' });
    await expect(create()).rejects.toThrow(NotFoundException);
  });

  it('asks for what the template does not state, instead of filling it in', async () => {
    Object.assign(by('certificationTemplateVersion', 'v2'), {
      totalMarks: null,
      passingScore: null,
      frozenFields: { passingScore: { state: 'not_disclosed' } },
    });
    const preview = await service.preview('ann', A, 't', 'v2');
    expect(preview.missing.map((m) => m.key)).toEqual([
      'totalMarks',
      'passingThreshold',
      'passingThresholdType',
    ]);
    expect(preview.notTransferred).toContainEqual({
      label: 'Pass mark',
      value: null,
      reason: 'The authority does not disclose it.',
    });
    await expect(create()).rejects.toThrow(/Total marks, Pass mark/);
    expect(t('examination')).toHaveLength(0);
    await create({ totalMarks: 50, passingThreshold: 60, passingThresholdType: 'percentage' });
    expect(t('examination')).toHaveLength(1);
  });

  it('leaves nothing behind when the copy cannot be stored', async () => {
    db.broken.add('examinationTemplateSource');
    await expect(create()).rejects.toThrow();
    expect(t('examination')).toHaveLength(0);
    expect(t('examinationVersion')).toHaveLength(0);
  });

  it('checks the Academy’s own values like any others', async () => {
    await expect(create({ passingThreshold: 170 })).rejects.toThrow(BadRequestException);
  });
});

describe('the origin of each setting', () => {
  const origins = async (exam: Row) =>
    Object.fromEntries((await sourceOf(exam)).settings.map((s) => [s.key, s.origin]));

  it('official, recommended by the platform, or the Academy’s own', async () => {
    const exam = await create({ totalDurationMinutes: 45 });
    expect(await origins(exam)).toMatchObject({
      totalQuestions: 'official',
      totalMarks: 'platform',
      totalDurationMinutes: 'academy',
      passingThreshold: 'official',
      sections: 'official',
      questionTypes: 'official',
    });
    expect((await sourceOf(exam)).settings).toContainEqual({
      key: 'totalDurationMinutes',
      label: 'Duration',
      value: '45 minutes',
      templateValue: '90 minutes',
      origin: 'academy',
    });
  });
  it('follows later changes to the draft, and the template stays as it was', async () => {
    const exam = await create();
    const before = structuredClone(t('certificationTemplateVersion'));
    await blueprints.update('ann', A, exam.id, exam.currentVersionId!, { passingThreshold: 80 });
    t('examinationSection')[0]!.questionTypeRestrictions = [];
    expect(await origins(exam)).toMatchObject({
      passingThreshold: 'academy',
      questionTypes: 'academy',
    });
    expect(t('certificationTemplateVersion')).toEqual(before);
    expect((await sourceOf(exam)).template.version.passingScore).toBe('70.00');
  });
  it('a value nobody verified is not called official', async () => {
    by('certificationTemplateVersion', 'v2').frozenFields.totalQuestions.verification = 'conflict';
    expect((await origins(await create())).totalQuestions).toBe('platform');
  });
});

describe('the snapshot', () => {
  it('stays the same when the template is revised, and says that the version was replaced', async () => {
    const exam = await create();
    const before = structuredClone((await sourceOf(exam)).template);
    Object.assign(by('certificationTemplateVersion', 'v2'), { status: 'superseded' });
    Object.assign(by('certificationTemplateVersion', 'v3'), {
      status: 'published',
      totalQuestions: 99,
    });
    by('certificationTemplate', 't').title = 'Renamed';
    const after = await sourceOf(exam);
    expect(after.template).toEqual(before);
    expect(after).toMatchObject({ templateVersionId: 'v2', currentStatus: 'superseded' });
  });
  it('goes along to a new version of the examination, even after the template was withdrawn', async () => {
    const exam = await create();
    by('certificationTemplateVersion', 'v2').status = 'retired';
    by('examinationVersion', exam.currentVersionId).status = 'published';
    const next = await blueprints.clone('ann', A, exam.id, exam.currentVersionId!);
    const [first, second] = t('examinationTemplateSource');
    expect(second).toMatchObject({
      ...first,
      id: expect.anything(),
      examinationVersionId: next.id,
    });
  });
  it('is not shown to another Academy', async () => {
    const exam = await create();
    await expect(
      service.source('bob', 'academy-b', exam.id, exam.currentVersionId!),
    ).rejects.toThrow(NotFoundException);
  });
  it('an examination without a template says so', async () => {
    t('examination').push({ id: 'e', academyId: A, deletedAt: null });
    t('examinationVersion').push({ id: 'ev', examinationId: 'e' });
    expect(await service.source('ann', A, 'e', 'ev')).toEqual({ linked: false });
  });
});

describe('what is taken over', () => {
  const read = async (version: Row = {}) => {
    Object.assign(by('certificationTemplateVersion', 'v2'), version);
    return catalogue.requireSelectable('t', 'v2');
  };
  const skipped = (template: ReleasedTemplate) =>
    settingsFromTemplate(template).notTransferred.map((n) => n.label);

  it('no pass mark in a unit that examinations do not have', async () => {
    const template = await read({ passingScore: '700', passingScoreUnit: 'scaled' });
    const { settings, notTransferred } = settingsFromTemplate(template);
    expect(settings.passingThreshold).toBeUndefined();
    expect(notTransferred).toContainEqual(expect.objectContaining({ value: '700 scaled' }));
  });
  it('a pass mark in marks', async () => {
    const template = await read({ passingScore: '65', passingScoreUnit: 'marks' });
    expect(settingsFromTemplate(template).settings).toMatchObject({
      passingThreshold: 65,
      passingThresholdType: 'marks',
    });
  });
  it('no scoring method that is only described in words', async () => {
    const template = await read({ scoringMethod: 'Compensatory scaled model' });
    expect(settingsFromTemplate(template).settings.evaluationMethod).toBeUndefined();
    expect(skipped(template)).toContain('Scoring method');
  });
  it('no weights from ranges, and then no weighted scoring', async () => {
    Object.assign(by('templateDomain', 'd1'), {
      weightPct: null,
      weightMinPct: 30,
      weightMaxPct: 50,
    });
    const template = await read();
    const { settings } = settingsFromTemplate(template);
    expect(settings).not.toHaveProperty('domainWeights');
    expect(settings).not.toHaveProperty('evaluationMethod');
  });
  it('no negative marking of unknown size; an unknown value is not “no”', async () => {
    expect(
      settingsFromTemplate(await read({ negativeMarkingFraction: null })).settings,
    ).not.toHaveProperty('negativeMarkingEnabled');
    const unknown = settingsFromTemplate(
      await read({ negativeMarkingEnabled: null, partialCreditAllowed: null }),
    ).settings;
    expect(unknown).not.toHaveProperty('negativeMarkingEnabled');
    expect(unknown).not.toHaveProperty('allowPartialCredit');
  });
  it('delivery and language are listed as not applied', async () => {
    expect(skipped(await read())).toEqual(expect.arrayContaining(['Delivery', 'Languages']));
  });
  it('section marks always add up to the total', async () => {
    t('templateSection').push({
      id: 's3',
      templateVersionId: 'v2',
      name: 'Three',
      order: 2,
      questionCount: 7,
    });
    const template = await read();
    for (const totalMarks of [100, 99.99, 1, 33.33]) {
      const parts = sectionsFromTemplate(template, { totalQuestions: 67, totalMarks });
      const cents = parts.reduce((sum, s) => sum + Math.round(s.marks * 100), 0);
      expect(cents).toBe(Math.round(totalMarks * 100));
    }
  });
  it('one section when their sizes are not stated, and that is said', async () => {
    by('templateSection', 's1').questionCount = null;
    const template = await read();
    expect(sectionsFromTemplate(template, { totalQuestions: 60, totalMarks: 100 })).toEqual([
      {
        name: 'All questions',
        sequence: 0,
        questionCount: 60,
        marks: 100,
        durationMinutes: null,
        questionTypeRestrictions: ['single_choice', 'multiple_select'],
      },
    ]);
    expect(skipped(template)).toContain('Sections');
  });
});

@Module({
  providers: [{ provide: NotificationsService, useValue: {} }],
  exports: [NotificationsService],
})
class NoNotifications {}

it('the examinations module gets the real catalogue from the template module', async () => {
  const module = await Test.createTestingModule({ imports: [ExaminationsModule] })
    // Its queue would connect to Redis.
    .overrideModule(NotificationsModule)
    .useModule(NoNotifications)
    .useMocker(() => ({ get: () => ({}) }))
    .compile();
  const found = module.get(ExaminationTemplatesService, { strict: false });
  expect(found['catalogue']).toBeInstanceOf(TemplateCatalogueService);
  expect(found['exams']).toBeInstanceOf(ExaminationsService);
});
