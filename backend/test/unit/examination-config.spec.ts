import { EvaluationMethod } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { scoreExamination } from '../../src/modules/evaluation/scoring/scoring-engine';
import {
  validateBlueprint,
  type BlueprintValidationInput,
} from '../../src/modules/examinations/examination-blueprint-validation';
import { shuffled } from '../../src/modules/examinations/examination-blueprints.service';
import {
  configErrors,
  EVALUATION_METHOD_VALUES,
  type ExaminationConfig,
} from '../../src/modules/examinations/examination-config';
import { stageOf } from '../../src/modules/examinations/examinations.service';

const simple: ExaminationConfig = {
  totalMarks: 10,
  passingThreshold: 60,
  passingThresholdType: 'percentage',
  negativeMarkingEnabled: false,
  negativeMarkingFraction: null,
  availabilityStart: null,
  availabilityEnd: null,
  enrollmentDeadline: null,
  evaluationMethod: 'simple_pass_fail',
  domainWeights: null,
};
const weighted: ExaminationConfig = {
  ...simple,
  evaluationMethod: 'weighted_domain',
  domainWeights: { A: 80, B: 20 },
};
const at = (day: number) => new Date(Date.UTC(2030, 0, day));

describe('examination settings', () => {
  it.each([simple, weighted, { ...simple, passingThresholdType: 'marks', passingThreshold: 10 }])(
    'accepts settings that agree with each other',
    (config) => expect(configErrors(config as ExaminationConfig)).toEqual([]),
  );
  it.each<[string, Partial<ExaminationConfig>, RegExp]>([
    ['no marks', { totalMarks: 0 }, /Total marks/],
    ['no pass mark', { passingThreshold: 0 }, /more than 0/],
    ['over 100 percent', { passingThreshold: 101 }, /100 percent/],
    ['over the marks', { passingThresholdType: 'marks', passingThreshold: 11 }, /total marks/],
    ['negative marking without its size', { negativeMarkingEnabled: true }, /Negative marking/],
    ['end before start', { availabilityStart: at(2), availabilityEnd: at(1) }, /after the start/],
    ['deadline after end', { availabilityEnd: at(1), enrollmentDeadline: at(2) }, /deadline/],
  ])('refuses %s', (_name, change, message) => {
    expect(configErrors({ ...simple, ...change }).join()).toMatch(message);
  });
  it.each<[string, Partial<ExaminationConfig>, RegExp]>([
    ['a pass mark in marks', { passingThresholdType: 'marks', passingThreshold: 5 }, /percent/],
    ['no weights', { domainWeights: null }, /weight for each domain/],
    ['weights that are not 100', { domainWeights: { A: 50, B: 40 } }, /add up to 100/],
    ['a weight of 0', { domainWeights: { A: 100, B: 0 } }, /above 0/],
    ['a weight that is text', { domainWeights: { A: '100' as never } }, /above 0/],
  ])('weighted scoring refuses %s', (_name, change, message) => {
    expect(configErrors({ ...weighted, ...change }).join()).toMatch(message);
  });
});

describe('evaluation methods', () => {
  it('offers every stored method, and each really changes the score', () => {
    expect([...EVALUATION_METHOD_VALUES].sort()).toEqual(Object.values(EvaluationMethod).sort());
    const question = { sectionId: 's', maxMarks: 5, requiresManualReview: false };
    const score = (method: EvaluationMethod) =>
      scoreExamination(
        [
          { ...question, questionVersionId: '1', domainTag: 'A', marksAwarded: 5 },
          { ...question, questionVersionId: '2', domainTag: 'B', marksAwarded: 0 },
        ],
        [],
        { passingThreshold: 60, passingThresholdType: 'percentage' },
        { method, domainWeights: weighted.domainWeights },
      );
    expect(score('simple_pass_fail')).toMatchObject({ percentage: 50, classification: 'fail' });
    expect(score('weighted_domain')).toMatchObject({ percentage: 80, classification: 'pass' });
  });
});

describe('readiness for review', () => {
  const input = (change: Partial<BlueprintValidationInput> = {}): BlueprintValidationInput => ({
    version: { totalQuestions: 2, totalMarks: 10, totalDurationMinutes: 30 },
    sections: [
      {
        id: 's',
        name: 'Section',
        questionCount: 2,
        marks: 10,
        durationMinutes: null,
        difficultyDistribution: null,
        questionTypeRestrictions: [],
      },
    ],
    allocations: [
      { sectionId: 's', marks: 5, difficulty: null, type: 'true_false', domainTag: 'A' },
      { sectionId: 's', marks: 5, difficulty: null, type: 'true_false', domainTag: 'B' },
    ],
    pools: [],
    config: weighted,
    now: at(1),
    ...change,
  });
  const pool = (domainTags: string[]) => ({
    id: 'p',
    sectionId: 's',
    drawCount: 1,
    marksPerQuestion: 5,
    eligibleCount: 9,
    domainTags,
  });
  const errors = (change: Partial<BlueprintValidationInput>) =>
    validateBlueprint(input(change)).errors.join(' ');

  it('passes when questions, marks and domains add up', () => {
    expect(errors({})).toBe('');
    expect(errors({ allocations: [input().allocations[0]!], pools: [pool(['B'])] })).toBe('');
  });
  it('counts the marks of the questions, not only of the sections', () => {
    const [a, b] = input().allocations;
    expect(errors({ allocations: [a!, { ...b!, marks: 4 }] })).toMatch(/add up to 9/);
    expect(errors({ allocations: [a!, { ...b!, marks: 4.9999999 }] })).toBe('');
  });
  it('every question needs a weighted domain, and every weighted domain a question', () => {
    const [a, b] = input().allocations;
    expect(errors({ allocations: [a!, { ...b!, domainTag: null }] })).toMatch(/no domain/);
    expect(errors({ allocations: [a!, { ...b!, domainTag: 'A' }] })).toMatch(
      /"B" has a weight but no questions/,
    );
  });
  it('a pool must be known to stay in one weighted domain', () => {
    for (const domains of [[], ['A', 'B'], ['C']]) {
      expect(errors({ allocations: [input().allocations[0]!], pools: [pool(domains)] })).toMatch(
        /exactly one domain/,
      );
    }
  });
  it('refuses dates that have passed', () => {
    expect(errors({ now: at(3), config: { ...weighted, availabilityEnd: at(2) } })).toMatch(
      /in the past/,
    );
  });
});

describe('drawing questions', () => {
  it('keeps every item and makes every order about equally likely', () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 6000; i += 1) {
      const order = shuffled(['a', 'b', 'c']).join('');
      counts.set(order, (counts.get(order) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual(['abc', 'acb', 'bac', 'bca', 'cab', 'cba']);
    // Expected 1000 each; more than 7 standard deviations away would mean a biased draw.
    for (const count of counts.values()) expect(Math.abs(count - 1000)).toBeLessThan(210);
  });
});

describe('the state an Academy sees', () => {
  it.each([
    ['draft', undefined, 'draft'],
    ['draft', 'draft', 'draft'],
    ['draft', 'in_review', 'under_review'],
    ['draft', 'changes_requested', 'changes_requested'],
    ['draft', 'rejected', 'rejected'],
    ['draft', 'approved', 'approved'],
    ['active', 'published', 'published'],
    ['active', 'draft', 'published'],
    ['inactive', 'published', 'suspended'],
    ['archived', 'archived', 'archived'],
  ] as const)('%s with version %s is %s', (status, version, stage) => {
    expect(stageOf(status, version)).toBe(stage);
  });
});
