import type { QuestionOption } from '@prisma/client';

/**
 * Milestone 10 §4.2/§4.4 — pure, DB-free scoring for the six objective
 * question types. No response shape for these existed before this
 * milestone (M09 left `CandidateResponse.response` fully opaque — see
 * `candidate-answers.service.ts`); the shapes below are this milestone's
 * own contract, documented here and nowhere else:
 *
 *   single_choice:   { selected: string }              (an option id)
 *   multiple_select: { selected: string[] }             (option ids)
 *   true_false:      { value: boolean }
 *   fill_blank:      { text: string }
 *   matching:        { pairs: Array<{ left: string; right: string }> } (option id pairs the candidate believes match)
 *   ordering:        { order: string[] }                 (option ids in the candidate's chosen sequence)
 *
 * `scenario`/`short_answer`/`case_study` are deliberately absent — brief
 * §4.3 classifies all three as subjective/manual, never auto-scored here,
 * even when a `scenario` happens to carry options (brief §4.2's six-item
 * list never names scenario; see MILESTONE_10_REPORT.md §1).
 */

export interface ScoringPolicy {
  allowPartialCredit: boolean;
  negativeMarkingEnabled: boolean;
  /** Fraction of a question's own marks deducted per wrong unit. Ignored when negativeMarkingEnabled is false. */
  negativeMarkingFraction: number;
}

export interface ObjectiveScoreResult {
  /** May be negative under negative marking — the exam-level aggregator clamps the *total*, never a single question (brief §4.4's own rounding/precision rules apply at that level, not here). */
  marksAwarded: number;
  isCorrect: boolean;
  /** False when the candidate left this question unanswered — brief §4.4 "handle unanswered questions according to the configured policy": here, always scored as wrong/zero, which is itself the policy (no separate "ungraded" state for an objective question). */
  answered: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * The one scoring rule every objective type reduces to: a count of
 * "correct units" and "incorrect units" out of a total. For single_choice/
 * true_false/fill_blank, totalUnits is always 1 (brief §4.2 never offers
 * them a partial-credit policy, unlike multiple_select/matching/ordering —
 * MILESTONE_10_REPORT.md §1) — callers for those three always pass
 * `allowPartialCredit: false` regardless of the version's own flag.
 */
function combineScore(
  exactMatch: boolean,
  correctUnits: number,
  incorrectUnits: number,
  totalUnits: number,
  maxMarks: number,
  policy: ScoringPolicy,
): { marksAwarded: number; isCorrect: boolean } {
  if (!policy.allowPartialCredit) {
    if (exactMatch) return { marksAwarded: maxMarks, isCorrect: true };
    const penalty = policy.negativeMarkingEnabled ? maxMarks * policy.negativeMarkingFraction : 0;
    return { marksAwarded: incorrectUnits > 0 ? -penalty || 0 : 0, isCorrect: false };
  }
  const perUnit = totalUnits > 0 ? maxMarks / totalUnits : 0;
  const penaltyPerUnit = policy.negativeMarkingEnabled
    ? perUnit * policy.negativeMarkingFraction
    : 0;
  const raw = correctUnits * perUnit - incorrectUnits * penaltyPerUnit;
  return { marksAwarded: clamp(raw, 0, maxMarks), isCorrect: exactMatch };
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function scoreSingleChoice(
  response: unknown,
  options: QuestionOption[],
  maxMarks: number,
  policy: ScoringPolicy,
): ObjectiveScoreResult {
  const selected = (response as { selected?: string } | undefined)?.selected;
  if (!selected) return { marksAwarded: 0, isCorrect: false, answered: false };
  const correct = options.find((o) => o.isCorrect);
  const isCorrect = !!correct && selected === correct.id;
  const { marksAwarded } = combineScore(
    isCorrect,
    isCorrect ? 1 : 0,
    isCorrect ? 0 : 1,
    1,
    maxMarks,
    { ...policy, allowPartialCredit: false },
  );
  return { marksAwarded, isCorrect, answered: true };
}

export function scoreTrueFalse(
  response: unknown,
  content: { correctAnswer?: boolean },
  maxMarks: number,
  policy: ScoringPolicy,
): ObjectiveScoreResult {
  const value = (response as { value?: boolean } | undefined)?.value;
  if (typeof value !== 'boolean') return { marksAwarded: 0, isCorrect: false, answered: false };
  const isCorrect = value === content.correctAnswer;
  const { marksAwarded } = combineScore(
    isCorrect,
    isCorrect ? 1 : 0,
    isCorrect ? 0 : 1,
    1,
    maxMarks,
    { ...policy, allowPartialCredit: false },
  );
  return { marksAwarded, isCorrect, answered: true };
}

export function scoreFillBlank(
  response: unknown,
  content: { acceptedAnswers?: string[] },
  maxMarks: number,
  policy: ScoringPolicy,
): ObjectiveScoreResult {
  const text = (response as { text?: string } | undefined)?.text;
  if (!text || !text.trim()) return { marksAwarded: 0, isCorrect: false, answered: false };
  const normalized = normalizeText(text);
  const isCorrect = (content.acceptedAnswers ?? []).some((a) => normalizeText(a) === normalized);
  const { marksAwarded } = combineScore(
    isCorrect,
    isCorrect ? 1 : 0,
    isCorrect ? 0 : 1,
    1,
    maxMarks,
    { ...policy, allowPartialCredit: false },
  );
  return { marksAwarded, isCorrect, answered: true };
}

export function scoreMultipleSelect(
  response: unknown,
  options: QuestionOption[],
  maxMarks: number,
  policy: ScoringPolicy,
): ObjectiveScoreResult {
  const selected = (response as { selected?: string[] } | undefined)?.selected;
  if (!selected || selected.length === 0)
    return { marksAwarded: 0, isCorrect: false, answered: false };
  const correctIds = new Set(options.filter((o) => o.isCorrect).map((o) => o.id));
  const correctSelected = selected.filter((id) => correctIds.has(id)).length;
  const incorrectSelected = selected.filter((id) => !correctIds.has(id)).length;
  const exactMatch = correctSelected === correctIds.size && incorrectSelected === 0;
  const { marksAwarded, isCorrect } = combineScore(
    exactMatch,
    correctSelected,
    incorrectSelected,
    correctIds.size,
    maxMarks,
    policy,
  );
  return { marksAwarded, isCorrect, answered: true };
}

export function scoreMatching(
  response: unknown,
  options: QuestionOption[],
  maxMarks: number,
  policy: ScoringPolicy,
): ObjectiveScoreResult {
  const pairs = (response as { pairs?: Array<{ left: string; right: string }> } | undefined)?.pairs;
  if (!pairs || pairs.length === 0) return { marksAwarded: 0, isCorrect: false, answered: false };
  const matchKeyById = new Map(options.map((o) => [o.id, o.matchKey]));
  const totalPairs = new Set(options.map((o) => o.matchKey).filter(Boolean)).size;

  const matchedKeys = new Set<string>();
  let correctPairs = 0;
  let incorrectPairs = 0;
  for (const pair of pairs) {
    const leftKey = matchKeyById.get(pair.left);
    const rightKey = matchKeyById.get(pair.right);
    const isCorrectPair = !!leftKey && leftKey === rightKey && !matchedKeys.has(leftKey);
    if (isCorrectPair && leftKey) {
      matchedKeys.add(leftKey);
      correctPairs += 1;
    } else {
      incorrectPairs += 1;
    }
  }
  const exactMatch = correctPairs === totalPairs && incorrectPairs === 0;
  const { marksAwarded, isCorrect } = combineScore(
    exactMatch,
    correctPairs,
    incorrectPairs,
    totalPairs,
    maxMarks,
    policy,
  );
  return { marksAwarded, isCorrect, answered: true };
}

export function scoreOrdering(
  response: unknown,
  options: QuestionOption[],
  maxMarks: number,
  policy: ScoringPolicy,
): ObjectiveScoreResult {
  const order = (response as { order?: string[] } | undefined)?.order;
  if (!order || order.length === 0) return { marksAwarded: 0, isCorrect: false, answered: false };
  const expected = [...options].sort((a, b) => a.order - b.order).map((o) => o.id);

  let correctPositions = 0;
  let incorrectPositions = 0;
  for (let i = 0; i < expected.length; i += 1) {
    if (order[i] === expected[i]) correctPositions += 1;
    else incorrectPositions += 1;
  }
  const exactMatch = order.length === expected.length && incorrectPositions === 0;
  const { marksAwarded, isCorrect } = combineScore(
    exactMatch,
    correctPositions,
    incorrectPositions,
    expected.length,
    maxMarks,
    policy,
  );
  return { marksAwarded, isCorrect, answered: true };
}
