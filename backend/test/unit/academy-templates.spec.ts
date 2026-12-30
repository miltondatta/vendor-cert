import { describe, expect, it, vi } from 'vitest';
import {
  academyOrigins,
  describeChanges,
} from '../../src/modules/certification-templates/academy-template-origins';
import type { UsableTemplate } from '../../src/modules/certification-templates/template-catalogue.service';
import { TemplateNotifier } from '../../src/modules/certification-templates/template-notifier.service';
import {
  apportion,
  resolveAllocation,
  sectionsFromAllocation,
  settingsForFormat,
  shortened,
  suggestAllocation,
} from '../../src/modules/examinations/examination-allocation-plan';
import {
  settingRows,
  settingsFromTemplate,
} from '../../src/modules/examinations/examination-template-mapping';
import { templateContentOf } from '../../src/modules/examinations/examination-to-template';
import { DEFAULT_TEMPLATES } from '../../src/modules/notifications/default-templates';
import { renderNotificationTemplate } from '../../src/modules/notifications/notification-template-renderer';
import { MemoryPrisma } from '../support/memory-prisma';

/** SYNTHETIC values only. */
const OFFICIAL = { state: 'known', origin: 'official_source', verification: 'verified' };
const domain = (name: string, over: object = {}) => ({
  id: name,
  domainKey: name.toLowerCase(),
  code: null,
  name,
  description: null,
  order: 0,
  weightPct: null,
  weightMinPct: null,
  weightMaxPct: null,
  officialQuestionCount: null,
  suggestedMockCount: null,
  topics: [],
  ...over,
});
const template = (over: object = {}, version: object = {}) =>
  ({
    id: 't',
    title: 'SYNTHETIC',
    domains: [domain('Networks', { weightPct: '40' }), domain('Security', { weightPct: '60' })],
    sections: [],
    ...over,
    version: {
      id: 'v',
      totalQuestions: 60,
      totalMarks: 100,
      durationMinutes: 90,
      passingScore: '70',
      passingScoreUnit: 'percent',
      scoringMethod: 'Weighted domain',
      questionTypes: ['single_choice'],
      languages: [],
      fields: {
        totalQuestions: OFFICIAL,
        totalMarks: { ...OFFICIAL, origin: 'platform_recommendation' },
        durationMinutes: OFFICIAL,
        passingScore: OFFICIAL,
        domains: OFFICIAL,
      },
      sources: [],
      ...version,
    },
  }) as unknown as UsableTemplate;

describe('sharing questions between domains', () => {
  it('always adds up, and gives the rest to the largest fractions', () => {
    expect(apportion(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(apportion(7, [40, 60])).toEqual([3, 4]);
    expect(apportion(5, [0, 0])).toEqual([0, 0]);
    for (let total = 0; total < 200; total += 7) {
      const parts = apportion(total, [33.3, 33.3, 33.4, 0.01]);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it('a suggestion says what it rests on, and there is none when the template says too little', () => {
    expect(suggestAllocation(template(), 10)).toEqual({
      basis: 'weights',
      rows: [
        { domain: 'Networks', questions: 4 },
        { domain: 'Security', questions: 6 },
      ],
    });
    const ranges = template({
      domains: [
        domain('A', { weightMinPct: '20', weightMaxPct: '30' }),
        domain('B', { weightMinPct: '70', weightMaxPct: '80' }),
      ],
    });
    expect(suggestAllocation(ranges, 8)).toMatchObject({
      basis: 'ranges',
      rows: [{ questions: 2 }, { questions: 6 }],
    });
    const unknown = template({ domains: [domain('A', { weightPct: '40' }), domain('B')] });
    expect(suggestAllocation(unknown, 10)).toBeNull();
    expect(suggestAllocation(template({ domains: [] }), 10)).toBeNull();
  });

  const resolve = (rows: object[], own: object = {}) =>
    resolveAllocation(template(), rows as never, own);

  it('completes marks from the marks of each question, or from the total', () => {
    const rows = [
      { domain: 'Networks', questions: 4 },
      { domain: ' Security ', questions: 6 },
    ];
    expect(resolve(rows, { marksPerQuestion: 2.5 })).toEqual({
      errors: [],
      rows: [
        { domain: 'Networks', questions: 4, marks: 10 },
        { domain: 'Security', questions: 6, marks: 15 },
      ],
    });
    expect(resolve(rows, { totalMarks: 100 }).rows.map((r) => r.marks)).toEqual([40, 60]);
    // In cents, so that thirds still add up exactly.
    const thirds = resolve(
      [
        { domain: 'Networks', questions: 1 },
        { domain: 'Security', questions: 2 },
      ],
      { totalMarks: 10 },
    );
    expect(thirds.rows.map((r) => r.marks)).toEqual([3.33, 6.67]);
  });

  it('completes questions from marks, only where that is a whole number', () => {
    const marks = [{ domain: 'Networks', marks: 10 }];
    expect(resolve(marks, { marksPerQuestion: 2 }).rows[0]!.questions).toBe(5);
    expect(resolve(marks, { marksPerQuestion: 3 }).errors[0]).toMatch(
      /cannot be made of questions/,
    );
    expect(resolve(marks).errors[0]).toMatch(/need the marks of each question/);
  });

  it.each([
    [[{ domain: 'Invented', questions: 1 }], {}, /no domain “Invented”/],
    [
      [
        { domain: 'Networks', questions: 1 },
        { domain: 'Networks', questions: 1 },
      ],
      {},
      /twice/,
    ],
    [[{ domain: 'Networks' }], {}, /number of questions or the marks/],
    [[{ domain: 'Networks', questions: 3, marks: 5 }], { marksPerQuestion: 2 }, /are not 5 marks/],
    [[{ domain: 'Networks', questions: 3 }], {}, /Enter the total marks/],
    [
      [{ domain: 'Networks', questions: 3 }],
      { totalMarks: 3, totalQuestions: 4 },
      /3 questions together/,
    ],
    [[{ domain: 'Networks', questions: 3, marks: 3 }], { totalMarks: 4 }, /3 marks together/],
  ])('refuses %j', (rows, own, message) => {
    expect(resolve(rows, own).errors.join()).toMatch(message);
  });

  it('gives one section for each domain', () => {
    const { rows } = resolve([{ domain: 'Security', questions: 2 }], { marksPerQuestion: 1 });
    expect(sectionsFromAllocation(template(), rows)).toMatchObject([
      { name: 'Security', domainTag: 'Security', questionCount: 2, marks: 2, sequence: 0 },
    ]);
  });
});

describe('full, short and by domain', () => {
  const given = (
    t: UsableTemplate,
    format: 'full' | 'short' | 'domain',
    domains: string[] | null,
  ) => settingsForFormat(settingsFromTemplate(t), format, domains);

  it('full takes everything over, short leaves totals and time to the Academy', () => {
    expect(given(template(), 'full', null).settings).toMatchObject({
      totalQuestions: 60,
      totalMarks: 100,
      totalDurationMinutes: 90,
    });
    const short = given(template(), 'short', null);
    expect(short.settings).not.toHaveProperty('totalQuestions');
    expect(short.settings).not.toHaveProperty('totalMarks');
    expect(short.settings).not.toHaveProperty('totalDurationMinutes');
    expect(short.settings).toMatchObject({
      passingThreshold: 70,
      evaluationMethod: 'weighted_domain',
    });
    expect(short.notTransferred.map((n) => n.label)).toEqual(
      expect.arrayContaining(['Total questions', 'Total marks', 'Duration']),
    );
  });

  it('weights are dropped, and said to be, when a weighted domain is left out', () => {
    const partial = given(template(), 'domain', ['Networks']);
    expect(partial.settings).not.toHaveProperty('domainWeights');
    expect(partial.settings).not.toHaveProperty('evaluationMethod');
    expect(partial.notTransferred.map((n) => n.label)).toContain('Domain weights');
    expect(given(template(), 'domain', ['Networks', 'Security']).settings.domainWeights).toEqual({
      Networks: 40,
      Security: 60,
    });
  });

  it('shortens sections in proportion and drops empty ones', () => {
    const sections = [
      { name: 'One', order: 0, questionCount: 50, durationMinutes: 60 },
      { name: 'Two', order: 1, questionCount: 9, durationMinutes: 20 },
      { name: 'Three', order: 2, questionCount: 1, durationMinutes: 10 },
    ];
    expect(
      shortened(template({ sections }), 6).sections.map((s) => [
        s.questionCount,
        s.durationMinutes,
      ]),
    ).toEqual([
      [5, null],
      [1, null],
    ]);
  });
});

describe('where a value comes from', () => {
  const rows = (t: UsableTemplate, over: object = {}) =>
    Object.fromEntries(
      settingRows(
        t,
        {
          totalQuestions: 60,
          totalMarks: 100,
          totalDurationMinutes: 90,
          passingThreshold: 70,
          passingThresholdType: 'percentage',

          ...over,
        } as never,
        { method: 'simple_pass_fail', domainWeights: null } as never,
        [],
      ).map((r) => [r.key, r]),
    );

  it('official, recommended and own values stay apart', () => {
    const found = rows(template(), { totalDurationMinutes: 30 });
    expect(found.totalQuestions!.origin).toBe('official');
    expect(found.totalMarks!.origin).toBe('platform');
    expect(found.totalDurationMinutes!.origin).toBe('academy');
  });

  it('unknown and undisclosed values are neither zero nor official', () => {
    const found = rows(
      template(
        {},
        {
          totalMarks: null,
          durationMinutes: null,
          fields: {
            totalQuestions: OFFICIAL,
            totalMarks: { state: 'unknown' },
            durationMinutes: { state: 'not_disclosed' },
          },
        },
      ),
    );
    for (const key of ['totalMarks', 'totalDurationMinutes']) {
      expect(found[key]).toMatchObject({ templateValue: null, origin: 'academy' });
      expect(found[key]!.templateNote).toBeTruthy();
    }
    expect(found.totalMarks!.templateNote).not.toBe(found.totalDurationMinutes!.templateNote);
    expect(found.totalQuestions).not.toHaveProperty('templateNote');
  });

  it('in an adapted template only unchanged values keep the official origin', () => {
    const official = template();
    const own = template({ kind: 'academy_adapted' }, { durationMinutes: 45 });
    const origins = academyOrigins(own as never, official as never) as Record<
      string,
      { origin: string }
    >;
    expect(origins.totalQuestions!.origin).toBe('official_source');
    expect(origins.totalMarks!.origin).toBe('platform_recommendation');
    expect(origins.durationMinutes!.origin).toBe('academy_setting');
    expect(JSON.stringify(academyOrigins(own as never, null))).not.toContain('official_source');
  });

  it('a comparison names what was added, removed and changed', () => {
    const newer = template(
      { domains: [domain('Networks', { weightPct: '30' }), domain('Cloud', { weightPct: '70' })] },
      { durationMinutes: 100 },
    );
    const changes = describeChanges(template() as never, newer as never);
    expect(changes.fields.map((f) => [f.field, f.from, f.to])).toEqual([
      ['durationMinutes', 90, 100],
    ]);
    expect(changes.domains).toMatchObject({
      added: [{ name: 'Cloud' }],
      removed: [{ name: 'Security' }],
      changed: [{ from: { name: 'Networks' } }],
    });
  });
});

describe('an examination as a template', () => {
  const version = {
    status: 'draft',
    totalQuestions: 5,
    totalMarks: '20.00',
    totalDurationMinutes: 30,
    passingThreshold: '60',
    passingThresholdType: 'percentage',
    negativeMarkingEnabled: false,
    negativeMarkingFraction: '0.25',
    allowPartialCredit: true,
  };
  const section = (
    name: string,
    questionCount: number,
    sequence: number,
    domainTag: string | null,
  ) => ({
    name,
    sequence,
    questionCount,
    domainTag,
    durationMinutes: null,
    questionTypeRestrictions: ['true_false'],
  });
  const content = (over: object = {}) =>
    templateContentOf({
      version,
      rule: { method: 'simple_pass_fail', domainWeights: null },
      sections: [section('B', 3, 1, 'Security'), section('A', 2, 0, 'Networks')],
      questions: [],
      pools: [],
      template: null,
      ...over,
    } as never);

  it('keeps structure, settings and the number of questions of each domain', () => {
    const { values, domains, sections } = content();
    expect(values).toMatchObject({
      totalQuestions: 5,
      totalMarks: 20,
      durationMinutes: 30,
      questionTypes: ['true_false'],
      negativeMarkingFraction: null,
      partialCreditAllowed: true,
    });
    expect(sections.map((s) => [s.name, s.order, s.questionCount])).toEqual([
      ['A', 0, 2],
      ['B', 1, 3],
    ]);
    expect(domains.map((d) => [d.name, d.suggestedMockCount, d.officialQuestionCount])).toEqual([
      ['Networks', 2, null],
      ['Security', 3, null],
    ]);
  });

  it('leaves marks with decimals out rather than rounding them', () => {
    expect(content({ version: { ...version, totalMarks: '20.50' } }).values.totalMarks).toBeNull();
  });

  it('gives no question numbers when only some questions name a domain', () => {
    const { domains } = content({
      sections: [section('All', 5, 0, null)],
      questions: [{ domainTag: 'Networks' }, { domainTag: null }],
    });
    expect(domains.map((d) => [d.name, d.suggestedMockCount])).toEqual([['Networks', null]]);
  });
});

describe('notices', () => {
  const events = ['new_version', 'suspended', 'retired', 'unavailable'].map(
    (n) => `certification_template.${n}`,
  );
  it.each(events)('%s has a complete text', (event) => {
    const payload = {
      recipient: 'R',
      academy: 'Academy',
      template: 'Template',
      version: 2,
      link: 'https://example.test/x',
    };
    const texts = JSON.stringify(DEFAULT_TEMPLATES[event as keyof typeof DEFAULT_TEMPLATES]);
    expect(texts).toContain('{{link}}');
    expect(renderNotificationTemplate(texts, payload)).not.toContain('{{');
  });

  it('nobody uses the version: nothing is recorded', async () => {
    const db = new MemoryPrisma({
      certificationTemplate: {},
      certificationTemplateVersion: {},
      examinationTemplateSource: {},
      examinationVersion: {},
      examination: {},
    });
    db.tables.certificationTemplateVersion!.push({ id: 'v', templateId: 't', versionNumber: 1 });
    const record = vi.fn();
    const notifier = new TemplateNotifier({ get: () => ({}) } as never, { record } as never);
    expect(await notifier.versionChanged(db as never, 'suspended', 't', 'v')).toEqual([]);
    expect(await notifier.versionChanged(db as never, 'new_version', 't', 'v')).toEqual([]);
    expect(record).not.toHaveBeenCalled();
  });
});
