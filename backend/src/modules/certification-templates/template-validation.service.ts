import { Injectable } from '@nestjs/common';

/**
 * Security doc §3 "What blocks publication" — pure functions, no database
 * access, so they are trivially unit-testable. `textLooksLikeExamContent`
 * / "sources that contradict each other" are deliberately not automated
 * here: they are judgment calls a reviewer makes with reject/request-changes,
 * not something a deterministic check should decide (Task 2.13's test list
 * does not ask for them either).
 */
@Injectable()
export class TemplateValidationService {
  structuralBlockers(
    version: {
      durationMinutes: number | null;
      totalQuestions: number | null;
      scoredQuestions: number | null;
      unscoredQuestions: number | null;
    },
    domains: { weightPct: unknown; weightMinPct: unknown; weightMaxPct: unknown }[],
    sections: { durationMinutes: unknown }[],
  ): string[] {
    const blockers: string[] = [];
    if (domains.length === 0) {
      blockers.push('No domains are defined.');
    } else {
      const num = (v: unknown): number | null => (v == null ? null : Number(v));
      const exactWeights = domains.map((d) => num(d.weightPct));
      if (exactWeights.every((w) => w !== null)) {
        const total = exactWeights.reduce((sum, w) => sum + (w ?? 0), 0);
        if (Math.abs(total - 100) > 0.01) {
          blockers.push(`Domain weights total ${total.toFixed(2)}%, not 100%.`);
        }
      } else if (domains.some((d) => d.weightMinPct != null || d.weightMaxPct != null)) {
        const minTotal = domains.reduce(
          (sum, d) => sum + (num(d.weightMinPct) ?? num(d.weightPct) ?? 0),
          0,
        );
        const maxTotal = domains.reduce(
          (sum, d) => sum + (num(d.weightMaxPct) ?? num(d.weightPct) ?? 100),
          0,
        );
        if (minTotal > 100 || maxTotal < 100) {
          blockers.push('Domain weight ranges cannot reach 100% between them.');
        }
      }
    }

    if (
      version.scoredQuestions != null &&
      version.unscoredQuestions != null &&
      version.totalQuestions != null &&
      version.scoredQuestions + version.unscoredQuestions !== version.totalQuestions
    ) {
      blockers.push('Scored and unscored questions do not add up to the total.');
    }

    if (version.durationMinutes != null && sections.length > 0) {
      const sectionTotal = sections.reduce((sum, s) => sum + (Number(s.durationMinutes) || 0), 0);
      if (sectionTotal > version.durationMinutes) {
        blockers.push('Section times add up to more than the exam duration.');
      }
    }

    return blockers;
  }

  reviewBlockers(
    fieldRecords: {
      fieldPath: string;
      state: string;
      verification: string;
      hasAcceptedEvidence: boolean;
    }[],
  ): string[] {
    const blockers: string[] = [];
    for (const field of fieldRecords) {
      if (field.verification === 'unverified' || field.verification === 'conflict') {
        blockers.push(`"${field.fieldPath}" has not been decided by the reviewer.`);
      }
      if (field.state === 'known' && !field.hasAcceptedEvidence) {
        blockers.push(`"${field.fieldPath}" is marked known but has no accepted evidence.`);
      }
    }
    return blockers;
  }
}
