import type { QuestionType } from '@prisma/client';

/**
 * Pure, DB-free content transforms for the delivery engine (brief §12/§20)
 * — no Prisma/NestJS imports, so these are unit-tested directly, the same
 * "answer-free by design" discipline `ExaminationsService.preview()`
 * established in Milestone 08. Two independent jobs live here:
 *
 * 1. Randomization (`shuffle`, `buildOptionOrder`) — generates an order
 *    exactly once; the caller persists the result on the attempt and
 *    never calls this again for that attempt (brief §12: "Randomization
 *    must happen once per session").
 * 2. Redaction (`redactContent`, `toDeliverableOption`) — strips every
 *    answer-key field per question type before anything reaches an HTTP
 *    response. This is the one place that knowledge lives, so a missed
 *    field is a single-function fix, not an N-controller audit.
 */

export interface DeliverableOption {
  id: string;
  label: string;
}

/** Fisher–Yates — unbiased, and never mutates its input. */
export function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i] as T;
    result[i] = result[j] as T;
    result[j] = temp;
  }
  return result;
}

/** Strips `isCorrect`/`matchKey` — the only two `QuestionOption` columns that reveal an answer. `ordering`'s stored `order` is replaced by the shuffled presentation position by the caller, never passed through. */
export function toDeliverableOption(option: { id: string; label: string }): DeliverableOption {
  return { id: option.id, label: option.label };
}

const OPTION_BEARING_TYPES: readonly QuestionType[] = [
  'single_choice',
  'multiple_select',
  'scenario',
  'matching',
  'ordering',
];

export function isOptionBearingType(type: QuestionType): boolean {
  return OPTION_BEARING_TYPES.includes(type);
}

/**
 * The one function that must never leak an answer key. Per type, returns
 * only what a candidate needs to *answer* the question — never what is
 * needed to *grade* it. `options`, when supplied, must already be in this
 * attempt's persisted presentation order (the caller applies
 * `optionOrder` before calling this).
 */
export function redactContent(
  type: QuestionType,
  content: Record<string, unknown>,
  options: DeliverableOption[] | undefined,
): Record<string, unknown> {
  switch (type) {
    case 'single_choice':
    case 'multiple_select':
      return { text: content.text, options };
    case 'true_false':
      // content.correctAnswer deliberately omitted.
      return { text: content.text };
    case 'fill_blank':
      // content.acceptedAnswers deliberately omitted.
      return { text: content.text };
    case 'short_answer':
      // content.rubric deliberately omitted.
      return { text: content.text };
    case 'scenario':
      return { scenarioContent: content.scenarioContent, text: content.text, options };
    case 'matching':
    case 'ordering':
      return { text: content.text, options };
    case 'case_study': {
      const subQuestions = Array.isArray(content.subQuestions) ? content.subQuestions : [];
      return {
        scenarioContent: content.scenarioContent,
        subQuestions: subQuestions.map((sub) => redactCaseStudySubQuestion(sub)),
      };
    }
    default:
      return {};
  }
}

/**
 * `case_study` sub-question options live only inside `content.subQuestions`
 * — never denormalized into `QuestionOption` rows (`buildOptionRows`
 * excludes `case_study`), so there is no DB-assigned option id to carry
 * through here. Only `label` is answer-free; `isCorrect`/`matchKey`/
 * `order` are stripped exactly like every other type.
 */
function redactCaseStudySubQuestion(sub: unknown): Record<string, unknown> {
  const record = (sub ?? {}) as Record<string, unknown>;
  const rawOptions = Array.isArray(record.options) ? record.options : [];
  const options = rawOptions.length
    ? rawOptions.map((o) => ({ label: (o as { label: string }).label }))
    : undefined;
  return { text: record.text, options };
}
