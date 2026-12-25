import { describe, expect, it } from 'vitest';
import type { QuestionType } from '@prisma/client';
import { validateQuestionContent } from '../../src/modules/questions/question-content.validator';
import { SimulatedAiProvider } from '../../src/modules/ai/provider/simulated-ai-provider.service';
import { AiProviderError } from '../../src/modules/ai/provider/ai-provider.interface';
import type { GeneratedQuestionOption } from '../../src/modules/ai/provider/ai-provider.interface';

/**
 * Milestone 14 §16 — provider-independent unit tests: pure-function
 * behavior of the one registered `AiProvider`, `SimulatedAiProvider`, with
 * no database or queue involved. Determinism (brief §4.1 "the simulated
 * provider must be deterministic"), structured-output validity for every
 * `QuestionType` against the real, unmodified `validateQuestionContent`
 * (a regression test locking in the scenario/case_study fix made earlier
 * this milestone — `case_study` must use `subQuestions`, never top-level
 * `options`), and provider-error classification on invalid input.
 */
describe('SimulatedAiProvider (unit — provider-independent, no database)', () => {
  const provider = new SimulatedAiProvider();

  function stripRationale(options?: GeneratedQuestionOption[]) {
    return options?.map((o) => ({
      label: o.label,
      isCorrect: o.isCorrect,
      order: o.order,
      matchKey: o.matchKey,
    }));
  }

  it('reports itself as "simulated" and supports every Milestone 14 task type', () => {
    expect(provider.name).toBe('simulated');
    expect(provider.capabilities.map((c) => c.taskType).sort()).toEqual(
      [
        'blueprint_analysis',
        'blueprint_discovery',
        'evaluation_assist',
        'question_generation',
        'quality_review',
      ].sort(),
    );
  });

  it('discoverBlueprint rejects source text with no extractable content as invalid_output', async () => {
    await expect(
      provider.discoverBlueprint(
        { certificationName: 'X', sourceTexts: [{ fileName: 'a.txt', text: '   ' }] },
        'simulated-v1',
        'corr-1',
      ),
    ).rejects.toMatchObject({ kind: 'invalid_output' } satisfies Partial<AiProviderError>);
  });

  it('discoverBlueprint is deterministic for identical input', async () => {
    const input = {
      certificationName: 'Cert X',
      sourceTexts: [{ fileName: 'a.txt', text: '1. Domain One (60%)\n2. Domain Two (40%)' }],
    };
    const first = await provider.discoverBlueprint(input, 'simulated-v1', 'corr-a');
    const second = await provider.discoverBlueprint(input, 'simulated-v1', 'corr-b');
    expect(second.output).toEqual(first.output);
  });

  it('every discovered domain/objective is marked inferred — never presented as verified fact', async () => {
    const result = await provider.discoverBlueprint(
      {
        certificationName: 'Cert X',
        sourceTexts: [{ fileName: 'a.txt', text: '1. Domain One (100%)\n   Understand X.' }],
      },
      'simulated-v1',
      'corr-1',
    );
    expect(result.output.domains.length).toBeGreaterThan(0);
    for (const domain of result.output.domains) {
      expect(domain.inferred).toBe(true);
    }
  });

  const questionTypes: QuestionType[] = [
    'single_choice',
    'multiple_select',
    'true_false',
    'fill_blank',
    'short_answer',
    'scenario',
    'matching',
    'ordering',
    'case_study',
  ];

  it.each(questionTypes)(
    'generateQuestions produces a structurally valid %s question (rationale stripped, as the real processor does)',
    async (questionType) => {
      const result = await provider.generateQuestions(
        { questionType, language: 'en', count: 1, topic: 'Networking' },
        'simulated-v1',
        'corr-1',
      );
      expect(result.output.questions.length).toBe(1);
      const generated = result.output.questions[0]!;

      // Every option carries a rationale from the provider (preserved only in AiGeneratedContent.rawOutput).
      if (generated.options) {
        expect(
          generated.options.every((o) => typeof o.rationale === 'string' && o.rationale.length > 0),
        ).toBe(true);
      }
      if (generated.subQuestions) {
        for (const sub of generated.subQuestions) {
          if (sub.options) {
            expect(
              sub.options.every((o) => typeof o.rationale === 'string' && o.rationale.length > 0),
            ).toBe(true);
          }
        }
      }

      // The exact stripping the processor performs before calling QuestionsService.create — must pass real validation.
      const stripped = {
        text: generated.text,
        scenarioContent: generated.scenarioContent,
        options: stripRationale(generated.options),
        correctAnswer: generated.correctAnswer,
        acceptedAnswers: generated.acceptedAnswers,
        rubric: generated.rubric,
        subQuestions: generated.subQuestions?.map((s) => ({
          text: s.text,
          options: stripRationale(s.options),
        })),
      };
      expect(() => validateQuestionContent(questionType, stripped)).not.toThrow();
    },
  );

  it('reviewQuality is deterministic and flags a duplicate option label', async () => {
    const input = {
      questionText: 'What is the capital of France?',
      options: [
        { label: 'Paris', isCorrect: true },
        { label: 'Paris', isCorrect: false },
      ],
    };
    const first = await provider.reviewQuality(input, 'simulated-v1', 'corr-1');
    const second = await provider.reviewQuality(input, 'simulated-v1', 'corr-2');
    expect(second.output).toEqual(first.output);
    expect(first.output.findings.some((f) => f.dimension === 'duplicate_content')).toBe(true);
  });

  it('assistEvaluation never claims a non-simulated judgment — confidence note always says so', async () => {
    const result = await provider.assistEvaluation(
      {
        questionText: 'Explain TCP vs UDP.',
        candidateResponseText: 'TCP is reliable, UDP is fast.',
        criteria: [{ id: 'c1', label: 'Accuracy', maxMarks: 10 }],
      },
      'simulated-v1',
      'corr-1',
    );
    expect(result.output.confidenceNote.toLowerCase()).toContain('simulat');
    expect(result.output.criterionSuggestions.length).toBe(1);
    expect(result.output.criterionSuggestions[0]!.suggestedMarks).toBeLessThanOrEqual(10);
  });
});
