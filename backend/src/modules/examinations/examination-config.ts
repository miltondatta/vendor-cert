import type { EvaluationMethod, PassingThresholdType } from '@prisma/client';

/**
 * The ways of marking an examination that the scoring engine really applies
 * (`evaluation/scoring/scoring-engine.ts`). Offer and accept these only.
 */
export const EVALUATION_METHODS = [
  {
    value: 'simple_pass_fail',
    label: 'Pass or fail on the total score',
    description: 'All marks are added up and compared with the pass mark.',
  },
  {
    value: 'weighted_domain',
    label: 'Weighted by domain',
    description:
      'Each domain gives a percentage. The final percentage combines them by the weight of each domain.',
  },
] as const satisfies readonly { value: EvaluationMethod; label: string; description: string }[];
export const EVALUATION_METHOD_VALUES = EVALUATION_METHODS.map((method) => method.value);

/** The settings of one examination version that have to agree with each other. */
export interface ExaminationConfig {
  totalMarks: number;
  passingThreshold: number;
  passingThresholdType: PassingThresholdType;
  negativeMarkingEnabled: boolean;
  negativeMarkingFraction: number | null;
  availabilityStart: Date | null;
  availabilityEnd: Date | null;
  enrollmentDeadline: Date | null;
  evaluationMethod: EvaluationMethod;
  domainWeights: Record<string, number> | null;
}

/** What is wrong with these settings, in words for the person who enters them. */
export function configErrors(config: ExaminationConfig): string[] {
  const errors: string[] = [];
  const percentage = config.passingThresholdType === 'percentage';
  if (config.totalMarks <= 0) errors.push('Total marks must be more than 0.');
  if (config.passingThreshold <= 0) errors.push('The pass mark must be more than 0.');
  if (percentage && config.passingThreshold > 100) {
    errors.push('The pass mark cannot be more than 100 percent.');
  }
  if (!percentage && config.passingThreshold > config.totalMarks) {
    errors.push('The pass mark cannot be more than the total marks.');
  }
  if (
    config.negativeMarkingEnabled &&
    !(config.negativeMarkingFraction && config.negativeMarkingFraction <= 1)
  ) {
    errors.push(
      'Negative marking needs the part of a question’s marks to take away: more than 0 and at most 1.',
    );
  }
  errors.push(...scheduleErrors(config));

  if (config.evaluationMethod === 'weighted_domain') {
    // The engine works out a percentage per domain, so a pass mark in marks would ignore the weights.
    if (!percentage) errors.push('Weighted scoring needs a pass mark in percent.');
    const weights = Object.entries(config.domainWeights ?? {});
    if (weights.length === 0) {
      errors.push('Weighted scoring needs a weight for each domain.');
    } else if (
      weights.some(
        ([domain, weight]) =>
          !domain.trim() || typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0,
      )
    ) {
      errors.push('Every domain weight needs a domain name and a number above 0.');
    } else if (Math.abs(weights.reduce((sum, [, weight]) => sum + weight, 0) - 100) > 0.005) {
      errors.push('The domain weights must add up to 100.');
    }
  }
  return errors;
}

export function scheduleErrors(
  dates: Pick<ExaminationConfig, 'availabilityStart' | 'availabilityEnd' | 'enrollmentDeadline'>,
): string[] {
  const { availabilityStart, availabilityEnd, enrollmentDeadline } = dates;
  const errors: string[] = [];
  if (availabilityStart && availabilityEnd && availabilityEnd <= availabilityStart) {
    errors.push('The end date must be after the start date.');
  }
  if (enrollmentDeadline && availabilityEnd && enrollmentDeadline > availabilityEnd) {
    errors.push('The enrolment deadline cannot be after the end date.');
  }
  return errors;
}
