import { BadRequestException } from '@nestjs/common';
import type { QuestionType } from '@prisma/client';
import type {
  CaseStudySubQuestionDto,
  QuestionOptionInputDto,
} from './dto/question-option-input.dto';

/**
 * Milestone 07 §7 — per-type validation. Inputs are the raw fields a
 * `CreateQuestionDto`/`UpdateQuestionDto` may carry; this is deliberately
 * one plain function rather than nine DTO subclasses, because the actual
 * persisted shape (`QuestionVersion.content` jsonb) is a discriminated
 * union that class-validator cannot express cleanly — see
 * MILESTONE_07_REPORT.md §1. Throws `BadRequestException` with a specific
 * message on the first violation found; returns nothing on success.
 */
export interface QuestionContentInput {
  text?: string;
  scenarioContent?: string;
  options?: QuestionOptionInputDto[];
  correctAnswer?: boolean;
  acceptedAnswers?: string[];
  rubric?: string;
  subQuestions?: CaseStudySubQuestionDto[];
}

export function validateQuestionContent(type: QuestionType, input: QuestionContentInput): void {
  switch (type) {
    case 'single_choice':
      requireText(input);
      rejectUnrelatedFields(input, ['options']);
      requireOptions(input.options, 2);
      if (countCorrect(input.options!) !== 1) {
        throw new BadRequestException('single_choice must have exactly one correct option.');
      }
      break;

    case 'multiple_select':
      requireText(input);
      rejectUnrelatedFields(input, ['options']);
      requireOptions(input.options, 2);
      if (countCorrect(input.options!) < 1) {
        throw new BadRequestException('multiple_select must have at least one correct option.');
      }
      break;

    case 'true_false':
      requireText(input);
      rejectUnrelatedFields(input, ['correctAnswer']);
      if (typeof input.correctAnswer !== 'boolean') {
        throw new BadRequestException('true_false requires a boolean correctAnswer.');
      }
      break;

    case 'fill_blank':
      requireText(input);
      rejectUnrelatedFields(input, ['acceptedAnswers']);
      if (!input.acceptedAnswers?.length || input.acceptedAnswers.some((a) => !a.trim())) {
        throw new BadRequestException(
          'fill_blank requires at least one non-empty acceptedAnswers entry.',
        );
      }
      break;

    case 'short_answer':
      requireText(input);
      rejectUnrelatedFields(input, ['rubric']);
      break;

    case 'scenario':
      if (!input.scenarioContent?.trim()) {
        throw new BadRequestException('scenario requires scenarioContent.');
      }
      requireText(input);
      rejectUnrelatedFields(input, ['options']);
      if (input.options?.length) {
        requireOptions(input.options, 2);
        if (countCorrect(input.options) !== 1) {
          throw new BadRequestException(
            'scenario with options must have exactly one correct option.',
          );
        }
      }
      break;

    case 'matching': {
      requireText(input);
      rejectUnrelatedFields(input, ['options']);
      requireOptions(input.options, 4);
      const groups = new Map<string, number>();
      for (const opt of input.options!) {
        if (!opt.matchKey) {
          throw new BadRequestException('matching options each require a matchKey.');
        }
        groups.set(opt.matchKey, (groups.get(opt.matchKey) ?? 0) + 1);
      }
      for (const [key, count] of groups) {
        if (count !== 2) {
          throw new BadRequestException(
            `matching pair "${key}" must have exactly two options (left/right), found ${count}.`,
          );
        }
      }
      break;
    }

    case 'ordering': {
      requireText(input);
      rejectUnrelatedFields(input, ['options']);
      requireOptions(input.options, 2);
      const orders = input.options!.map((o) => o.order).filter((o): o is number => o !== undefined);
      if (orders.length !== input.options!.length) {
        throw new BadRequestException('ordering requires every option to have an order.');
      }
      const sorted = [...orders].sort((a, b) => a - b);
      const expected = sorted.map((_, i) => i);
      if (sorted.some((v, i) => v !== expected[i])) {
        throw new BadRequestException(
          'ordering option.order values must form a contiguous 0-based sequence.',
        );
      }
      break;
    }

    case 'case_study':
      if (!input.scenarioContent?.trim()) {
        throw new BadRequestException('case_study requires scenarioContent.');
      }
      rejectUnrelatedFields(input, ['subQuestions']);
      if (!input.subQuestions?.length) {
        throw new BadRequestException('case_study requires at least one subQuestion.');
      }
      for (const [i, sub] of input.subQuestions.entries()) {
        if (!sub.text?.trim()) {
          throw new BadRequestException(`case_study subQuestions[${i}] requires text.`);
        }
        if (sub.options?.length) {
          requireOptions(sub.options, 2);
          if (countCorrect(sub.options) !== 1) {
            throw new BadRequestException(
              `case_study subQuestions[${i}] with options must have exactly one correct option.`,
            );
          }
        }
      }
      break;

    default: {
      const exhaustive: never = type;
      throw new BadRequestException(`Unsupported question type: ${String(exhaustive)}`);
    }
  }
}

function requireText(input: QuestionContentInput): void {
  if (!input.text?.trim()) {
    throw new BadRequestException('This question type requires non-empty text.');
  }
}

function requireOptions(options: QuestionOptionInputDto[] | undefined, min: number): void {
  if (!options || options.length < min) {
    throw new BadRequestException(`This question type requires at least ${min} options.`);
  }
}

function countCorrect(options: QuestionOptionInputDto[]): number {
  return options.filter((o) => o.isCorrect).length;
}

const FIELD_NAMES = [
  'options',
  'correctAnswer',
  'acceptedAnswers',
  'rubric',
  'subQuestions',
] as const;

/** Rejects fields that belong to a *different* question type, so a client cannot silently send ignored data. */
function rejectUnrelatedFields(
  input: QuestionContentInput,
  allowed: (typeof FIELD_NAMES)[number][],
): void {
  for (const field of FIELD_NAMES) {
    if (allowed.includes(field)) continue;
    const value = input[field];
    if (value !== undefined && value !== null && !(Array.isArray(value) && value.length === 0)) {
      throw new BadRequestException(`Field "${field}" is not valid for this question type.`);
    }
  }
}

/**
 * Builds the one `content` jsonb source of truth plus the `QuestionOption`
 * rows to denormalize out of it (DATABASE_DESIGN.md §5). Call only after
 * `validateQuestionContent` has already passed for the same input.
 */
export function buildContent(
  type: QuestionType,
  input: QuestionContentInput,
): Record<string, unknown> {
  switch (type) {
    case 'single_choice':
    case 'multiple_select':
      return { text: input.text, options: input.options };
    case 'true_false':
      return { text: input.text, correctAnswer: input.correctAnswer };
    case 'fill_blank':
      return { text: input.text, acceptedAnswers: input.acceptedAnswers };
    case 'short_answer':
      return { text: input.text, rubric: input.rubric };
    case 'scenario':
      return { scenarioContent: input.scenarioContent, text: input.text, options: input.options };
    case 'matching':
    case 'ordering':
      return { text: input.text, options: input.options };
    case 'case_study':
      return { scenarioContent: input.scenarioContent, subQuestions: input.subQuestions };
    default:
      return {};
  }
}

/** Only single_choice/multiple_select/scenario(with options)/matching/ordering normalize into `QuestionOption` rows. */
export function buildOptionRows(
  type: QuestionType,
  input: QuestionContentInput,
): { label: string; isCorrect: boolean; order: number; matchKey: string | null }[] {
  if (!input.options?.length) return [];
  if (!['single_choice', 'multiple_select', 'scenario', 'matching', 'ordering'].includes(type)) {
    return [];
  }
  return input.options.map((o, i) => ({
    label: o.label,
    isCorrect: o.isCorrect ?? false,
    order: o.order ?? i,
    matchKey: o.matchKey ?? null,
  }));
}
