import type { QuestionDifficulty, QuestionType } from '@prisma/client';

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
}

export interface BlueprintValidationAllocation {
  sectionId: string;
  marks: number;
  difficulty: QuestionDifficulty | null;
  type: QuestionType;
}

export interface BlueprintValidationPool {
  id: string;
  sectionId: string | null;
  drawCount: number;
  marksPerQuestion: number;
  eligibleCount: number;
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
  if (targetSectionMarksSum !== input.version.totalMarks) {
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
        `Pool ${pool.id} requires ${pool.drawCount} eligible questions but only ${pool.eligibleCount} are available.`,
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
