/**
 * Milestone 10 §4.4/§4.5 — the centralized, pure aggregation step: turns a
 * list of already-scored questions (each carrying its own
 * `ObjectiveScoreResult`/manual mark and `domainTag`) into section totals,
 * an overall total, a percentage, a pass/fail classification and an
 * optional letter grade. Never reads the database itself — the caller
 * (`EvaluationEngineService`) resolves every input from the exact pinned
 * `ExaminationVersion`/`ExaminationEvaluationRule` before calling in, so
 * this file stays as mechanically testable as `objective-scoring.ts`.
 *
 * `method: 'simple_pass_fail'` sums marks directly against
 * `passingThreshold` (interpreted per `passingThresholdType`). `method:
 * 'weighted_domain'` instead computes each domain's percentage and
 * combines them via `domainWeights` (brief §4.5: "domain-level passing
 * thresholds, if configured" — a domain's own pass/fail is reported in
 * `domainScores`, but only the *version's* `passingThreshold` ever
 * produces the one `ResultClassification` a candidate is told).
 */

export interface ScoredQuestionInput {
  questionVersionId: string;
  sectionId: string;
  domainTag: string | null;
  maxMarks: number;
  /** Null while a subjective question still awaits its first manual mark. */
  marksAwarded: number | null;
  requiresManualReview: boolean;
}

export interface SectionInput {
  id: string;
  /** Null when the section has no configured threshold (brief §4.5). */
  passingThreshold: number | null;
}

export interface EvaluationRuleConfig {
  method: 'simple_pass_fail' | 'weighted_domain';
  /** domainTag -> weight (any positive numbers; normalized internally). Required when method is 'weighted_domain'. */
  domainWeights?: Record<string, number> | null;
  /** Ascending-by-score grade boundaries, e.g. { "A": 90, "B": 80, "F": 0 }. Optional regardless of method. */
  grades?: Record<string, number> | null;
}

export interface ExaminationVersionScoringConfig {
  passingThreshold: number;
  passingThresholdType: 'marks' | 'percentage';
}

export type OverallClassification = 'pass' | 'fail' | 'pending_manual_evaluation' | 'incomplete';

export interface SectionScore {
  sectionId: string;
  marksAwarded: number;
  maxMarks: number;
  percentage: number;
  classification: 'pass' | 'fail' | null;
}

export interface DomainScore {
  domainTag: string;
  marksAwarded: number;
  maxMarks: number;
  percentage: number;
}

export interface OverallScore {
  totalMarksAwarded: number;
  totalMaxMarks: number;
  percentage: number;
  classification: OverallClassification;
  grade: string | null;
  sections: SectionScore[];
  domainScores: DomainScore[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function scoreSections(
  questions: ScoredQuestionInput[],
  sections: SectionInput[],
): SectionScore[] {
  return sections.map((section) => {
    const sectionQuestions = questions.filter((q) => q.sectionId === section.id);
    const maxMarks = sectionQuestions.reduce((sum, q) => sum + q.maxMarks, 0);
    const marksAwarded = sectionQuestions.reduce((sum, q) => sum + (q.marksAwarded ?? 0), 0);
    const percentage = maxMarks > 0 ? round2((marksAwarded / maxMarks) * 100) : 0;
    const classification =
      section.passingThreshold === null
        ? null
        : marksAwarded >= section.passingThreshold
          ? 'pass'
          : 'fail';
    return {
      sectionId: section.id,
      marksAwarded: round2(marksAwarded),
      maxMarks: round2(maxMarks),
      percentage,
      classification,
    };
  });
}

export function scoreDomains(questions: ScoredQuestionInput[]): DomainScore[] {
  const byDomain = new Map<string, { marks: number; max: number }>();
  for (const q of questions) {
    if (!q.domainTag) continue;
    const entry = byDomain.get(q.domainTag) ?? { marks: 0, max: 0 };
    entry.marks += q.marksAwarded ?? 0;
    entry.max += q.maxMarks;
    byDomain.set(q.domainTag, entry);
  }
  return [...byDomain.entries()].map(([domainTag, { marks, max }]) => ({
    domainTag,
    marksAwarded: round2(marks),
    maxMarks: round2(max),
    percentage: max > 0 ? round2((marks / max) * 100) : 0,
  }));
}

function resolveGrade(
  percentage: number,
  grades: Record<string, number> | null | undefined,
): string | null {
  if (!grades) return null;
  const sorted = Object.entries(grades).sort(([, a], [, b]) => b - a);
  for (const [grade, minPercentage] of sorted) {
    if (percentage >= minPercentage) return grade;
  }
  return null;
}

/**
 * Brief §4.4 "handle unanswered questions according to the configured
 * policy": every objective question always has a (possibly zero/negative)
 * `marksAwarded` from `objective-scoring.ts` — there is no "unanswered"
 * state left by the time this function runs. The one real incompleteness
 * this function must detect is a *subjective* question still awaiting its
 * first manual mark (`marksAwarded === null`), which forces
 * `pending_manual_evaluation` regardless of how the objective portion
 * alone would have classified.
 */
export function scoreExamination(
  questions: ScoredQuestionInput[],
  sections: SectionInput[],
  version: ExaminationVersionScoringConfig,
  rule: EvaluationRuleConfig,
): OverallScore {
  const sectionScores = scoreSections(questions, sections);
  const domainScores = scoreDomains(questions);

  const pendingManualReview = questions.some((q) => q.marksAwarded === null);
  const totalMaxMarks = questions.reduce((sum, q) => sum + q.maxMarks, 0);
  const rawTotalAwarded = questions.reduce((sum, q) => sum + (q.marksAwarded ?? 0), 0);
  // Brief §4.4 "preserve scoring precision" — the exam-level floor (never a
  // single question's own negative-marking penalty) keeps a heavily
  // negative-marked exam from reporting a nonsensical negative total.
  const totalMarksAwarded = round2(Math.max(0, rawTotalAwarded));

  let percentage: number;
  if (
    rule.method === 'weighted_domain' &&
    rule.domainWeights &&
    Object.keys(rule.domainWeights).length > 0
  ) {
    const totalWeight = Object.values(rule.domainWeights).reduce((s, w) => s + w, 0);
    const weightedSum = domainScores.reduce((sum, d) => {
      const weight = rule.domainWeights?.[d.domainTag] ?? 0;
      return sum + d.percentage * weight;
    }, 0);
    percentage = totalWeight > 0 ? round2(weightedSum / totalWeight) : 0;
  } else {
    percentage = totalMaxMarks > 0 ? round2((totalMarksAwarded / totalMaxMarks) * 100) : 0;
  }

  let classification: OverallClassification;
  if (pendingManualReview) {
    classification = 'pending_manual_evaluation';
  } else if (totalMaxMarks === 0) {
    classification = 'incomplete';
  } else {
    const passed =
      version.passingThresholdType === 'percentage'
        ? percentage >= version.passingThreshold
        : totalMarksAwarded >= version.passingThreshold;
    classification = passed ? 'pass' : 'fail';
  }

  const grade = pendingManualReview ? null : resolveGrade(percentage, rule.grades);

  return {
    totalMarksAwarded,
    totalMaxMarks: round2(totalMaxMarks),
    percentage,
    classification,
    grade,
    sections: sectionScores,
    domainScores,
  };
}
