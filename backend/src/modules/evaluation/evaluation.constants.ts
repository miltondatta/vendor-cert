export const EVALUATION_QUEUE = 'examination-evaluation';

export interface EvaluationJobData {
  evaluationId: string;
  /** Set only when this run was enqueued by an approved re-evaluation request — the engine updates that request's status/newResultId on completion. */
  reEvaluationRequestId?: string;
}

/** Objective, auto-scorable types — brief §4.2's exact six-item list. Scenario is deliberately absent (brief §4.3). */
export const OBJECTIVE_QUESTION_TYPES = [
  'single_choice',
  'multiple_select',
  'true_false',
  'fill_blank',
  'matching',
  'ordering',
] as const;

export type ObjectiveQuestionType = (typeof OBJECTIVE_QUESTION_TYPES)[number];

export function isObjectiveQuestionType(type: string): type is ObjectiveQuestionType {
  return (OBJECTIVE_QUESTION_TYPES as readonly string[]).includes(type);
}
