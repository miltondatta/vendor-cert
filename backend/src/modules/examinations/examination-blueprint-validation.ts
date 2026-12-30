import type { QuestionDifficulty, QuestionType } from '@prisma/client';
import { configErrors, type ExaminationConfig } from './examination-config';

/**
 * Milestone 08 §12 — pure, DB-free structural validation of a blueprint.
 * The service assembles this bundle from real rows (and one eligible-count
 * query per pool); this function only does arithmetic/comparison, so it is
 * directly unit-testable without a database. Duplicate question selection
 * is not re-detected here — the `examination_questions_examination_version_
 * id_question_id_key` unique constraint makes it structurally impossible,
 * so `duplicateQuestionIds` is always empty; it is still reported for
 * completeness (brief §12's explicit output field).
 */

export interface BlueprintValidationSection {
  id: string;
  name: string;
  questionCount: number;
  marks: number;
  durationMinutes: number | null;
  difficultyDistribution: Partial<Record<QuestionDifficulty, number>> | null;
  questionTypeRestrictions: QuestionType[];
  passingThreshold?: number | null;
}

export interface BlueprintValidationAllocation {
  sectionId: string;
  marks: number;
  difficulty: QuestionDifficulty | null;
  type: QuestionType;
  domainTag?: string | null;
}

export interface BlueprintValidationPool {
  id: string;
  sectionId: string | null;
  drawCount: number;
  marksPerQuestion: number;
  eligibleCount: number;
  label?: string | null;
  domainTags?: string[];
}

export interface BlueprintValidationInput {
  version: {
    totalQuestions: number;
    totalMarks: number;
    totalDurationMinutes: number;
  };
  sections: BlueprintValidationSection[];
  allocations: BlueprintValidationAllocation[];
  pools: BlueprintValidationPool[];
  config?: ExaminationConfig;
  now?: Date;
}

export interface BlueprintValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  summary: {
    targetTotalQuestions: number;
    actualTotalQuestions: number;
    targetTotalMarks: number;
    actualTotalMarks: number;
    targetTotalDurationMinutes: number;
    sectionsDurationSum: number;
    missingQuestionCounts: Record<string, number>;
    unavailablePools: Array<{ poolId: string; eligibleCount: number; drawCount: number }>;
    duplicateQuestionIds: string[];
  };
}

const cents = (marks: number): number => Math.round(marks * 100);

export function validateBlueprint(input: BlueprintValidationInput): BlueprintValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const missingQuestionCounts: Record<string, number> = {};
  const unavailablePools: Array<{ poolId: string; eligibleCount: number; drawCount: number }> = [];

  const targetSectionQuestionSum = input.sections.reduce((s, sec) => s + sec.questionCount, 0);
  const targetSectionMarksSum = input.sections.reduce((s, sec) => s + sec.marks, 0);
  const sectionsDurationSum = input.sections.reduce((s, sec) => s + (sec.durationMinutes ?? 0), 0);

  if (targetSectionQuestionSum !== input.version.totalQuestions) {
    errors.push(
      `Section question counts sum to ${targetSectionQuestionSum}, but the blueprint targets ${input.version.totalQuestions}.`,
    );
  }
  if (cents(targetSectionMarksSum) !== cents(input.version.totalMarks)) {
    errors.push(
      `Section marks sum to ${targetSectionMarksSum}, but the blueprint targets ${input.version.totalMarks}.`,
    );
  }
  if (sectionsDurationSum > input.version.totalDurationMinutes) {
    errors.push(
      `Section durations sum to ${sectionsDurationSum} minutes, which exceeds the blueprint's total duration of ${input.version.totalDurationMinutes} minutes.`,
    );
  }

  for (const pool of input.pools) {
    if (pool.eligibleCount < pool.drawCount) {
      unavailablePools.push({
        poolId: pool.id,
        eligibleCount: pool.eligibleCount,
        drawCount: pool.drawCount,
      });
      errors.push(
        `Pool ${pool.label ? `"${pool.label}"` : pool.id} requires ${pool.drawCount} eligible questions but only ${pool.eligibleCount} are available.`,
      );
    }
  }

  let actualTotalQuestions = input.allocations.length;
  let actualTotalMarks = input.allocations.reduce((s, a) => s + a.marks, 0);
  for (const pool of input.pools) {
    actualTotalQuestions += pool.drawCount;
    actualTotalMarks += pool.drawCount * pool.marksPerQuestion;
  }

  for (const section of input.sections) {
    const manualCount = input.allocations.filter((a) => a.sectionId === section.id).length;
    const poolCount = input.pools
      .filter((p) => p.sectionId === section.id)
      .reduce((s, p) => s + p.drawCount, 0);
    const allocated = manualCount + poolCount;
    if (allocated !== section.questionCount) {
      missingQuestionCounts[section.id] = section.questionCount - allocated;
      errors.push(
        `Section "${section.name}" targets ${section.questionCount} questions but has ${allocated} allocated.`,
      );
    }

    const allocatedMarks =
      input.allocations.filter((a) => a.sectionId === section.id).reduce((s, a) => s + a.marks, 0) +
      input.pools
        .filter((p) => p.sectionId === section.id)
        .reduce((s, p) => s + p.drawCount * p.marksPerQuestion, 0);
    if (allocated === section.questionCount && cents(allocatedMarks) !== cents(section.marks)) {
      errors.push(
        `Section "${section.name}" is worth ${section.marks} marks, but its questions add up to ${cents(allocatedMarks) / 100}.`,
      );
    }
    if (section.passingThreshold && section.passingThreshold > section.marks) {
      errors.push(`The pass mark of section "${section.name}" is higher than its marks.`);
    }

    if (section.questionTypeRestrictions.length > 0) {
      const violating = input.allocations.filter(
        (a) => a.sectionId === section.id && !section.questionTypeRestrictions.includes(a.type),
      );
      if (violating.length > 0) {
        errors.push(
          `Section "${section.name}" has ${violating.length} allocated question(s) outside its allowed types.`,
        );
      }
    }

    if (section.difficultyDistribution) {
      for (const [difficulty, target] of Object.entries(section.difficultyDistribution) as Array<
        [QuestionDifficulty, number]
      >) {
        const actual = input.allocations.filter(
          (a) => a.sectionId === section.id && a.difficulty === difficulty,
        ).length;
        if (actual < target) {
          warnings.push(
            `Section "${section.name}" targets ${target} "${difficulty}" question(s) but only has ${actual} allocated (pool-resolved questions are not yet counted here).`,
          );
        }
      }
    }
  }

  if (input.config) {
    errors.push(...configErrors(input.config));
    const { availabilityEnd, enrollmentDeadline, evaluationMethod, domainWeights } = input.config;
    const now = input.now ?? new Date();
    if (availabilityEnd && availabilityEnd <= now) errors.push('The end date is in the past.');
    if (enrollmentDeadline && enrollmentDeadline <= now) {
      errors.push('The enrolment deadline is in the past.');
    }
    if (evaluationMethod === 'weighted_domain') {
      errors.push(...domainErrors(input, Object.keys(domainWeights ?? {})));
    }
  }

  if (!input.sections.length) {
    errors.push('The blueprint has no sections.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    summary: {
      targetTotalQuestions: input.version.totalQuestions,
      actualTotalQuestions,
      targetTotalMarks: input.version.totalMarks,
      actualTotalMarks,
      targetTotalDurationMinutes: input.version.totalDurationMinutes,
      sectionsDurationSum,
      missingQuestionCounts,
      unavailablePools,
      duplicateQuestionIds: [],
    },
  };
}

/**
 * With weighted scoring a question outside every weighted domain would not
 * count, and a weighted domain without questions would count as zero. A pool
 * therefore draws from one domain, so that it is known in advance.
 */
function domainErrors(input: BlueprintValidationInput, weighted: string[]): string[] {
  const errors: string[] = [];
  const covered = new Set<string>();
  const outside = input.allocations.filter(
    ({ domainTag }) => !domainTag || !weighted.includes(domainTag),
  ).length;
  if (outside > 0) {
    errors.push(`${outside} selected question(s) belong to no domain that has a weight.`);
  }
  for (const { domainTag } of input.allocations) if (domainTag) covered.add(domainTag);
  for (const pool of input.pools) {
    const [domain, ...others] = pool.domainTags ?? [];
    if (domain && !others.length && weighted.includes(domain)) covered.add(domain);
    else {
      errors.push(
        `Pool ${pool.label ? `"${pool.label}"` : pool.id} must draw from exactly one domain that has a weight.`,
      );
    }
  }
  for (const domain of weighted) {
    if (!covered.has(domain)) errors.push(`Domain "${domain}" has a weight but no questions.`);
  }
  return errors;
}
