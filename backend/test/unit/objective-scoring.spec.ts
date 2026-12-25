import { describe, expect, it } from 'vitest';
import type { QuestionOption } from '@prisma/client';
import {
  scoreFillBlank,
  scoreMatching,
  scoreMultipleSelect,
  scoreOrdering,
  scoreSingleChoice,
  scoreTrueFalse,
  type ScoringPolicy,
} from '../../src/modules/evaluation/scoring/objective-scoring';

/**
 * Milestone 10 — pure, DB-free proof of the six objective-type scoring
 * rules: all-or-nothing vs partial-credit vs negative-marking, unanswered
 * handling, and fill_blank normalization.
 */
function opt(partial: Partial<QuestionOption> & { id: string }): QuestionOption {
  return {
    id: partial.id,
    questionVersionId: 'qv1',
    label: partial.label ?? partial.id,
    isCorrect: partial.isCorrect ?? false,
    order: partial.order ?? 0,
    matchKey: partial.matchKey ?? null,
    createdAt: new Date(),
  };
}

const noPolicy: ScoringPolicy = {
  allowPartialCredit: false,
  negativeMarkingEnabled: false,
  negativeMarkingFraction: 0,
};
const negativePolicy: ScoringPolicy = {
  allowPartialCredit: false,
  negativeMarkingEnabled: true,
  negativeMarkingFraction: 0.25,
};
const partialPolicy: ScoringPolicy = {
  allowPartialCredit: true,
  negativeMarkingEnabled: false,
  negativeMarkingFraction: 0,
};
const partialNegativePolicy: ScoringPolicy = {
  allowPartialCredit: true,
  negativeMarkingEnabled: true,
  negativeMarkingFraction: 0.5,
};

describe('scoreSingleChoice', () => {
  const options = [opt({ id: 'a', isCorrect: true }), opt({ id: 'b' }), opt({ id: 'c' })];

  it('awards full marks for the correct option', () => {
    expect(scoreSingleChoice({ selected: 'a' }, options, 10, noPolicy)).toEqual({
      marksAwarded: 10,
      isCorrect: true,
      answered: true,
    });
  });

  it('awards zero for a wrong option with no negative marking', () => {
    expect(scoreSingleChoice({ selected: 'b' }, options, 10, noPolicy)).toEqual({
      marksAwarded: 0,
      isCorrect: false,
      answered: true,
    });
  });

  it('deducts the configured fraction under negative marking', () => {
    expect(scoreSingleChoice({ selected: 'b' }, options, 10, negativePolicy)).toEqual({
      marksAwarded: -2.5,
      isCorrect: false,
      answered: true,
    });
  });

  it('ignores allowPartialCredit — single_choice is always all-or-nothing', () => {
    expect(scoreSingleChoice({ selected: 'b' }, options, 10, partialPolicy)).toEqual({
      marksAwarded: 0,
      isCorrect: false,
      answered: true,
    });
  });

  it('treats a missing response as unanswered, zero marks, not negative-marked', () => {
    expect(scoreSingleChoice(undefined, options, 10, negativePolicy)).toEqual({
      marksAwarded: 0,
      isCorrect: false,
      answered: false,
    });
  });
});

describe('scoreTrueFalse', () => {
  it('scores correct/incorrect against content.correctAnswer', () => {
    expect(scoreTrueFalse({ value: true }, { correctAnswer: true }, 5, noPolicy)).toEqual({
      marksAwarded: 5,
      isCorrect: true,
      answered: true,
    });
    expect(scoreTrueFalse({ value: false }, { correctAnswer: true }, 5, noPolicy)).toEqual({
      marksAwarded: 0,
      isCorrect: false,
      answered: true,
    });
  });

  it('treats a non-boolean response as unanswered', () => {
    expect(scoreTrueFalse({}, { correctAnswer: true }, 5, noPolicy).answered).toBe(false);
  });
});

describe('scoreFillBlank', () => {
  const content = { acceptedAnswers: ['Paris', ' paris  '] };

  it('matches case-insensitively and trims whitespace', () => {
    expect(scoreFillBlank({ text: '  PARIS  ' }, content, 8, noPolicy)).toEqual({
      marksAwarded: 8,
      isCorrect: true,
      answered: true,
    });
  });

  it('rejects a non-matching answer', () => {
    expect(scoreFillBlank({ text: 'London' }, content, 8, noPolicy).isCorrect).toBe(false);
  });

  it('treats empty/whitespace-only text as unanswered', () => {
    expect(scoreFillBlank({ text: '   ' }, content, 8, noPolicy).answered).toBe(false);
  });
});

describe('scoreMultipleSelect', () => {
  const options = [
    opt({ id: 'a', isCorrect: true }),
    opt({ id: 'b', isCorrect: true }),
    opt({ id: 'c' }),
    opt({ id: 'd' }),
  ];

  it('all-or-nothing: exact correct set earns full marks', () => {
    expect(scoreMultipleSelect({ selected: ['a', 'b'] }, options, 10, noPolicy)).toEqual({
      marksAwarded: 10,
      isCorrect: true,
      answered: true,
    });
  });

  it('all-or-nothing: a partially-correct set earns zero', () => {
    expect(scoreMultipleSelect({ selected: ['a'] }, options, 10, noPolicy).marksAwarded).toBe(0);
  });

  it('all-or-nothing with negative marking: any wrong selection costs the flat penalty', () => {
    expect(
      scoreMultipleSelect({ selected: ['a', 'c'] }, options, 10, negativePolicy).marksAwarded,
    ).toBe(-2.5);
  });

  it('partial credit: proportional credit for correct selections, no penalty without negative marking', () => {
    // 1 of 2 correct selected, 0 incorrect -> 0.5 * 10 = 5
    expect(scoreMultipleSelect({ selected: ['a'] }, options, 10, partialPolicy)).toEqual({
      marksAwarded: 5,
      isCorrect: false,
      answered: true,
    });
  });

  it('partial credit with negative marking: incorrect selections reduce the proportional credit', () => {
    // 1 correct (a) + 1 incorrect (c) selected, perUnit = 5, penaltyPerUnit = 2.5 -> 5 - 2.5 = 2.5
    expect(
      scoreMultipleSelect({ selected: ['a', 'c'] }, options, 10, partialNegativePolicy)
        .marksAwarded,
    ).toBe(2.5);
  });

  it('clamps partial credit to zero, never negative', () => {
    // 0 correct, 2 incorrect selected -> would be negative, clamped to 0
    expect(
      scoreMultipleSelect({ selected: ['c', 'd'] }, options, 10, partialNegativePolicy)
        .marksAwarded,
    ).toBe(0);
  });

  it('treats an empty selection as unanswered', () => {
    expect(scoreMultipleSelect({ selected: [] }, options, 10, noPolicy).answered).toBe(false);
  });
});

describe('scoreMatching', () => {
  const options = [
    opt({ id: 'l1', matchKey: 'k1' }),
    opt({ id: 'r1', matchKey: 'k1' }),
    opt({ id: 'l2', matchKey: 'k2' }),
    opt({ id: 'r2', matchKey: 'k2' }),
  ];

  it('awards full marks for all correct pairs', () => {
    const response = {
      pairs: [
        { left: 'l1', right: 'r1' },
        { left: 'l2', right: 'r2' },
      ],
    };
    expect(scoreMatching(response, options, 10, noPolicy)).toEqual({
      marksAwarded: 10,
      isCorrect: true,
      answered: true,
    });
  });

  it('all-or-nothing: one wrong pair earns zero', () => {
    const response = {
      pairs: [
        { left: 'l1', right: 'r2' },
        { left: 'l2', right: 'r1' },
      ],
    };
    expect(scoreMatching(response, options, 10, noPolicy).marksAwarded).toBe(0);
  });

  it('partial credit: proportional per correct pair', () => {
    const response = {
      pairs: [
        { left: 'l1', right: 'r1' },
        { left: 'l2', right: 'r1' },
      ],
    };
    // 1 correct pair, 1 incorrect, 2 total -> perUnit = 5, no penalty -> 5
    expect(scoreMatching(response, options, 10, partialPolicy).marksAwarded).toBe(5);
  });

  it('does not double-count the same correct key twice', () => {
    const response = {
      pairs: [
        { left: 'l1', right: 'r1' },
        { left: 'l1', right: 'r1' },
      ],
    };
    const result = scoreMatching(response, options, 10, partialPolicy);
    // second duplicate pair counts as incorrect (already matched), so 1 correct + 1 incorrect of 2
    expect(result.marksAwarded).toBe(5);
    expect(result.isCorrect).toBe(false);
  });

  it('treats no submitted pairs as unanswered', () => {
    expect(scoreMatching({ pairs: [] }, options, 10, noPolicy).answered).toBe(false);
  });
});

describe('scoreOrdering', () => {
  const options = [
    opt({ id: 'a', order: 0 }),
    opt({ id: 'b', order: 1 }),
    opt({ id: 'c', order: 2 }),
  ];

  it('awards full marks for the exact sequence', () => {
    expect(scoreOrdering({ order: ['a', 'b', 'c'] }, options, 9, noPolicy)).toEqual({
      marksAwarded: 9,
      isCorrect: true,
      answered: true,
    });
  });

  it('all-or-nothing: any misplaced item earns zero', () => {
    expect(scoreOrdering({ order: ['a', 'c', 'b'] }, options, 9, noPolicy).marksAwarded).toBe(0);
  });

  it('partial credit: proportional per correctly-placed position', () => {
    // position 0 correct (a), positions 1/2 swapped -> 1 of 3 correct -> 3
    expect(scoreOrdering({ order: ['a', 'c', 'b'] }, options, 9, partialPolicy).marksAwarded).toBe(
      3,
    );
  });

  it('treats an empty order as unanswered', () => {
    expect(scoreOrdering({ order: [] }, options, 9, noPolicy).answered).toBe(false);
  });
});
