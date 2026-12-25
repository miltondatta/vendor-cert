import { describe, expect, it } from 'vitest';
import {
  isOptionBearingType,
  redactContent,
  shuffle,
  toDeliverableOption,
} from '../../src/modules/candidates/examination-delivery';

/**
 * Milestone 09 — pure, DB-free proof that `redactContent` never leaks an
 * answer key, mirroring the "answer-free by design" discipline
 * `examination-blueprint-validation.spec.ts` set for M08's pure functions.
 */
describe('examination-delivery (pure)', () => {
  describe('shuffle', () => {
    it('never mutates its input and preserves every element', () => {
      const input = [1, 2, 3, 4, 5];
      const result = shuffle(input);
      expect(input).toEqual([1, 2, 3, 4, 5]);
      expect([...result].sort()).toEqual([1, 2, 3, 4, 5]);
    });

    it('handles a single-element and empty array', () => {
      expect(shuffle([1])).toEqual([1]);
      expect(shuffle([])).toEqual([]);
    });
  });

  describe('isOptionBearingType', () => {
    it('is true only for the five option-bearing types', () => {
      expect(isOptionBearingType('single_choice')).toBe(true);
      expect(isOptionBearingType('multiple_select')).toBe(true);
      expect(isOptionBearingType('scenario')).toBe(true);
      expect(isOptionBearingType('matching')).toBe(true);
      expect(isOptionBearingType('ordering')).toBe(true);
      expect(isOptionBearingType('true_false')).toBe(false);
      expect(isOptionBearingType('fill_blank')).toBe(false);
      expect(isOptionBearingType('short_answer')).toBe(false);
      expect(isOptionBearingType('case_study')).toBe(false);
    });
  });

  describe('toDeliverableOption', () => {
    it('strips every field except id/label', () => {
      const option = toDeliverableOption({
        id: 'opt1',
        label: 'Paris',
        isCorrect: true,
        matchKey: 'secret',
        order: 0,
      } as never);
      expect(option).toEqual({ id: 'opt1', label: 'Paris' });
      expect(Object.keys(option)).toEqual(['id', 'label']);
    });
  });

  describe('redactContent', () => {
    const options = [
      { id: 'o1', label: 'A' },
      { id: 'o2', label: 'B' },
    ];

    it('single_choice: keeps text/options, never isCorrect', () => {
      const result = redactContent('single_choice', { text: 'Pick one' }, options);
      expect(result).toEqual({ text: 'Pick one', options });
      expect(JSON.stringify(result)).not.toMatch(/isCorrect/);
    });

    it('multiple_select: same shape as single_choice', () => {
      const result = redactContent('multiple_select', { text: 'Pick some' }, options);
      expect(result).toEqual({ text: 'Pick some', options });
    });

    it('true_false: drops correctAnswer entirely', () => {
      const result = redactContent(
        'true_false',
        { text: 'Is this true?', correctAnswer: true },
        undefined,
      );
      expect(result).toEqual({ text: 'Is this true?' });
      expect(result).not.toHaveProperty('correctAnswer');
    });

    it('fill_blank: drops acceptedAnswers entirely', () => {
      const result = redactContent(
        'fill_blank',
        { text: 'The capital is ___', acceptedAnswers: ['Paris', 'paris'] },
        undefined,
      );
      expect(result).toEqual({ text: 'The capital is ___' });
      expect(result).not.toHaveProperty('acceptedAnswers');
    });

    it('short_answer: drops rubric entirely', () => {
      const result = redactContent(
        'short_answer',
        { text: 'Explain X.', rubric: 'Award 2 marks for mentioning Y.' },
        undefined,
      );
      expect(result).toEqual({ text: 'Explain X.' });
      expect(result).not.toHaveProperty('rubric');
    });

    it('scenario: keeps scenarioContent/text/options', () => {
      const result = redactContent(
        'scenario',
        { scenarioContent: 'A client calls...', text: 'What do you do?' },
        options,
      );
      expect(result).toEqual({
        scenarioContent: 'A client calls...',
        text: 'What do you do?',
        options,
      });
    });

    it('matching/ordering: options carry only id/label, never matchKey or the original order', () => {
      for (const type of ['matching', 'ordering'] as const) {
        const result = redactContent(type, { text: 'Match these' }, options);
        expect(result).toEqual({ text: 'Match these', options });
        expect(JSON.stringify(result)).not.toMatch(/matchKey/);
      }
    });

    it('case_study: redacts every nested sub-question, dropping isCorrect/matchKey/order and any id', () => {
      const result = redactContent(
        'case_study',
        {
          scenarioContent: 'A long case...',
          subQuestions: [
            {
              text: 'Sub-question 1',
              options: [
                { label: 'X', isCorrect: true, order: 0, matchKey: 'k' },
                { label: 'Y', isCorrect: false, order: 1 },
              ],
            },
            { text: 'Sub-question 2 (no options)' },
          ],
        },
        undefined,
      );
      expect(result).toEqual({
        scenarioContent: 'A long case...',
        subQuestions: [
          { text: 'Sub-question 1', options: [{ label: 'X' }, { label: 'Y' }] },
          { text: 'Sub-question 2 (no options)', options: undefined },
        ],
      });
      expect(JSON.stringify(result)).not.toMatch(/isCorrect|matchKey/);
    });

    it('never leaks isCorrect/matchKey/correctAnswer/acceptedAnswers/rubric for any type, exhaustively', () => {
      const cases: Array<[Parameters<typeof redactContent>[0], Record<string, unknown>]> = [
        ['single_choice', { text: 't' }],
        ['multiple_select', { text: 't' }],
        ['true_false', { text: 't', correctAnswer: false }],
        ['fill_blank', { text: 't', acceptedAnswers: ['a'] }],
        ['short_answer', { text: 't', rubric: 'r' }],
        ['scenario', { text: 't', scenarioContent: 's' }],
        ['matching', { text: 't' }],
        ['ordering', { text: 't' }],
      ];
      for (const [type, content] of cases) {
        const result = redactContent(type, content, options);
        const serialized = JSON.stringify(result);
        expect(serialized).not.toMatch(/isCorrect/);
        expect(serialized).not.toMatch(/matchKey/);
        expect(serialized).not.toMatch(/correctAnswer/);
        expect(serialized).not.toMatch(/acceptedAnswers/);
        expect(serialized).not.toMatch(/rubric/);
      }
    });
  });
});
