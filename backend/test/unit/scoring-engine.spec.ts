import { describe, expect, it } from 'vitest';
import {
  scoreDomains,
  scoreExamination,
  scoreSections,
  type ScoredQuestionInput,
  type SectionInput,
} from '../../src/modules/evaluation/scoring/scoring-engine';

const sections: SectionInput[] = [
  { id: 's1', passingThreshold: null },
  { id: 's2', passingThreshold: 5 },
];

function q(partial: Partial<ScoredQuestionInput>): ScoredQuestionInput {
  return {
    questionVersionId: partial.questionVersionId ?? 'qv',
    sectionId: partial.sectionId ?? 's1',
    domainTag: partial.domainTag ?? null,
    maxMarks: partial.maxMarks ?? 10,
    marksAwarded: 'marksAwarded' in partial ? partial.marksAwarded! : 0,
    requiresManualReview: partial.requiresManualReview ?? false,
  };
}

describe('scoreSections', () => {
  it('sums marks per section and classifies only sections with a configured threshold', () => {
    const questions = [
      q({ sectionId: 's1', maxMarks: 10, marksAwarded: 10 }),
      q({ sectionId: 's2', maxMarks: 10, marksAwarded: 3 }),
    ];
    const result = scoreSections(questions, sections);
    expect(result).toEqual([
      { sectionId: 's1', marksAwarded: 10, maxMarks: 10, percentage: 100, classification: null },
      { sectionId: 's2', marksAwarded: 3, maxMarks: 10, percentage: 30, classification: 'fail' },
    ]);
  });

  it('treats a null marksAwarded (pending manual review) as zero for section totals', () => {
    const questions = [q({ sectionId: 's2', maxMarks: 10, marksAwarded: null })];
    const result = scoreSections(questions, [sections[1]!]);
    expect(result[0]!.marksAwarded).toBe(0);
    expect(result[0]!.classification).toBe('fail');
  });
});

describe('scoreDomains', () => {
  it('aggregates marks by domainTag, skipping untagged questions', () => {
    const questions = [
      q({ domainTag: 'networking', maxMarks: 10, marksAwarded: 8 }),
      q({ domainTag: 'networking', maxMarks: 10, marksAwarded: 4 }),
      q({ domainTag: null, maxMarks: 10, marksAwarded: 10 }),
    ];
    expect(scoreDomains(questions)).toEqual([
      { domainTag: 'networking', marksAwarded: 12, maxMarks: 20, percentage: 60 },
    ]);
  });
});

describe('scoreExamination', () => {
  const simpleRule = { method: 'simple_pass_fail' as const };

  it('classifies pass/fail by marks when passingThresholdType is marks', () => {
    const questions = [q({ maxMarks: 10, marksAwarded: 7 }), q({ maxMarks: 10, marksAwarded: 7 })];
    const result = scoreExamination(
      questions,
      sections,
      { passingThreshold: 12, passingThresholdType: 'marks' },
      simpleRule,
    );
    expect(result.totalMarksAwarded).toBe(14);
    expect(result.totalMaxMarks).toBe(20);
    expect(result.classification).toBe('pass');
  });

  it('classifies pass/fail by percentage when passingThresholdType is percentage', () => {
    const questions = [q({ maxMarks: 10, marksAwarded: 4 }), q({ maxMarks: 10, marksAwarded: 4 })];
    const result = scoreExamination(
      questions,
      sections,
      { passingThreshold: 50, passingThresholdType: 'percentage' },
      simpleRule,
    );
    expect(result.percentage).toBe(40);
    expect(result.classification).toBe('fail');
  });

  it('forces pending_manual_evaluation when any question still awaits a manual mark', () => {
    const questions = [
      q({ maxMarks: 10, marksAwarded: 10 }),
      q({ maxMarks: 10, marksAwarded: null, requiresManualReview: true }),
    ];
    const result = scoreExamination(
      questions,
      sections,
      { passingThreshold: 1, passingThresholdType: 'marks' },
      simpleRule,
    );
    expect(result.classification).toBe('pending_manual_evaluation');
    expect(result.grade).toBeNull();
  });

  it('floors a heavily negative-marked total at zero without going negative', () => {
    const questions = [
      q({ maxMarks: 10, marksAwarded: -5 }),
      q({ maxMarks: 10, marksAwarded: -3 }),
    ];
    const result = scoreExamination(
      questions,
      sections,
      { passingThreshold: 1, passingThresholdType: 'marks' },
      simpleRule,
    );
    expect(result.totalMarksAwarded).toBe(0);
    expect(result.classification).toBe('fail');
  });

  it('reports incomplete when there are no scoreable questions at all', () => {
    const result = scoreExamination(
      [],
      sections,
      { passingThreshold: 1, passingThresholdType: 'marks' },
      simpleRule,
    );
    expect(result.classification).toBe('incomplete');
  });

  it('resolves a letter grade from descending grade boundaries', () => {
    const questions = [q({ maxMarks: 10, marksAwarded: 9 })];
    const result = scoreExamination(
      questions,
      sections,
      { passingThreshold: 1, passingThresholdType: 'marks' },
      { method: 'simple_pass_fail', grades: { A: 90, B: 80, F: 0 } },
    );
    expect(result.percentage).toBe(90);
    expect(result.grade).toBe('A');
  });

  it('weighted_domain: combines domain percentages via domainWeights instead of a flat sum', () => {
    const questions = [
      q({ domainTag: 'a', maxMarks: 10, marksAwarded: 10 }), // 100%
      q({ domainTag: 'b', maxMarks: 10, marksAwarded: 0 }), // 0%
    ];
    const result = scoreExamination(
      questions,
      sections,
      { passingThreshold: 50, passingThresholdType: 'percentage' },
      { method: 'weighted_domain', domainWeights: { a: 3, b: 1 } },
    );
    // (100*3 + 0*1) / 4 = 75
    expect(result.percentage).toBe(75);
    expect(result.classification).toBe('pass');
  });
});
