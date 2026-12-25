import { describe, expect, it } from 'vitest';
import {
  validateBlueprint,
  type BlueprintValidationInput,
  type BlueprintValidationSection,
} from '../../src/modules/examinations/examination-blueprint-validation';

function firstSection(input: BlueprintValidationInput): BlueprintValidationSection {
  const section = input.sections[0];
  if (!section) throw new Error('fixture has no sections');
  return section;
}

function baseInput(): BlueprintValidationInput {
  return {
    version: { totalQuestions: 2, totalMarks: 10, totalDurationMinutes: 30 },
    sections: [
      {
        id: 'sec-1',
        name: 'Section A',
        questionCount: 2,
        marks: 10,
        durationMinutes: 30,
        difficultyDistribution: null,
        questionTypeRestrictions: [],
      },
    ],
    allocations: [
      { sectionId: 'sec-1', marks: 5, difficulty: 'easy', type: 'single_choice' },
      { sectionId: 'sec-1', marks: 5, difficulty: 'hard', type: 'single_choice' },
    ],
    pools: [],
  };
}

describe('validateBlueprint', () => {
  it('is valid when section/allocation sums match the version targets', () => {
    const result = validateBlueprint(baseInput());
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.summary.actualTotalQuestions).toBe(2);
    expect(result.summary.actualTotalMarks).toBe(10);
    expect(result.summary.duplicateQuestionIds).toEqual([]);
  });

  it('errors when section question-count sum does not match the version target', () => {
    const input = baseInput();
    input.version.totalQuestions = 5;
    const result = validateBlueprint(input);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('Section question counts sum'))).toBe(true);
  });

  it('errors when section marks sum does not match the version target', () => {
    const input = baseInput();
    input.version.totalMarks = 999;
    const result = validateBlueprint(input);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('Section marks sum'))).toBe(true);
  });

  it('errors when section durations exceed the version total duration', () => {
    const input = baseInput();
    input.version.totalDurationMinutes = 10;
    const result = validateBlueprint(input);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('exceeds the blueprint'))).toBe(true);
  });

  it('errors when a section has fewer allocations than its own questionCount target', () => {
    const input = baseInput();
    firstSection(input).questionCount = 3;
    input.version.totalQuestions = 3;
    const result = validateBlueprint(input);
    expect(result.valid).toBe(false);
    expect(result.summary.missingQuestionCounts['sec-1']).toBe(1);
  });

  it('errors on a question-type restriction violation', () => {
    const input = baseInput();
    firstSection(input).questionTypeRestrictions = ['multiple_select'];
    const result = validateBlueprint(input);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('outside its allowed types'))).toBe(true);
  });

  it('warns (not errors) on a difficulty-distribution shortfall', () => {
    const input = baseInput();
    firstSection(input).difficultyDistribution = { easy: 2 };
    const result = validateBlueprint(input);
    expect(result.valid).toBe(true);
    expect(result.warnings.some((w) => w.includes('"easy"'))).toBe(true);
  });

  it('errors when a pool cannot satisfy its own drawCount from eligible candidates', () => {
    const input = baseInput();
    firstSection(input).questionCount = 3;
    input.version.totalQuestions = 3;
    input.pools.push({
      id: 'pool-1',
      sectionId: 'sec-1',
      drawCount: 1,
      marksPerQuestion: 2,
      eligibleCount: 0,
    });
    const result = validateBlueprint(input);
    expect(result.valid).toBe(false);
    expect(result.summary.unavailablePools).toEqual([
      { poolId: 'pool-1', eligibleCount: 0, drawCount: 1 },
    ]);
  });

  it('counts a satisfiable pool toward the section allocation total and overall actuals', () => {
    const input = baseInput();
    firstSection(input).questionCount = 3;
    firstSection(input).marks = 12;
    input.version.totalQuestions = 3;
    input.version.totalMarks = 12;
    input.pools.push({
      id: 'pool-1',
      sectionId: 'sec-1',
      drawCount: 1,
      marksPerQuestion: 2,
      eligibleCount: 5,
    });
    const result = validateBlueprint(input);
    expect(result.valid).toBe(true);
    expect(result.summary.actualTotalQuestions).toBe(3);
    expect(result.summary.actualTotalMarks).toBe(12);
  });

  it('errors when the blueprint has no sections at all', () => {
    const input = baseInput();
    input.sections = [];
    input.allocations = [];
    const result = validateBlueprint(input);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('The blueprint has no sections.');
  });
});
