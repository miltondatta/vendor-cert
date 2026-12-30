import { Injectable } from '@nestjs/common';
import {
  CORE_FIELDS,
  TEMPLATE_FIELDS,
  TEMPLATE_FIELD_PATHS,
  type VersionValues,
  hasValue,
} from './template-fields';

export interface FieldForValidation {
  fieldPath: string;
  state: string;
  origin: string;
  verification: string;
  evidence: { sourceType: string | undefined; decision: string | null }[];
}
interface DomainWeights {
  name?: string;
  weightPct: unknown;
  weightMinPct: unknown;
  weightMaxPct: unknown;
}
interface SectionSizes {
  durationMinutes: unknown;
  questionCount?: unknown;
}

const num = (v: unknown): number | null => (v == null ? null : Number(v));
const sum = (values: (number | null)[]): number => values.reduce<number>((t, v) => t + (v ?? 0), 0);
const labelOf = (path: string): string =>
  (TEMPLATE_FIELDS as Record<string, string | undefined>)[path] ?? path;
const NO_VALUE = ['unknown', 'not_disclosed', 'not_applicable'];

/**
 * Security doc §3 "What blocks publication" — pure rules, no database.
 * Whether text resembles exam content, and which of two contradicting
 * sources is right, stay the reviewer's judgement.
 */
@Injectable()
export class TemplateValidationService {
  /** Numbers that cannot all be true. */
  structuralBlockers(
    version: VersionValues,
    domains: DomainWeights[],
    sections: SectionSizes[],
  ): string[] {
    const blockers = domains.length === 0 ? ['No domains are defined.'] : this.weights(domains);

    const { totalQuestions, minQuestions, maxQuestions, durationMinutes } = version;
    const { scoredQuestions, unscoredQuestions } = version;
    if (
      scoredQuestions != null &&
      unscoredQuestions != null &&
      totalQuestions != null &&
      scoredQuestions + unscoredQuestions !== totalQuestions
    ) {
      blockers.push('Scored and unscored questions do not add up to the total.');
    }
    if (
      (minQuestions != null && maxQuestions != null && minQuestions > maxQuestions) ||
      (totalQuestions != null && minQuestions != null && totalQuestions < minQuestions) ||
      (totalQuestions != null && maxQuestions != null && totalQuestions > maxQuestions)
    ) {
      blockers.push('The total, minimum and maximum number of questions contradict each other.');
    }
    if (
      durationMinutes != null &&
      sum(sections.map((s) => num(s.durationMinutes))) > durationMinutes
    ) {
      blockers.push('Section times add up to more than the exam duration.');
    }
    const largest = maxQuestions ?? totalQuestions;
    if (largest != null && sum(sections.map((s) => num(s.questionCount))) > largest) {
      blockers.push('Section questions add up to more than the exam has.');
    }
    const passingScore = num(version.passingScore);
    if (passingScore != null) {
      if (!version.passingScoreUnit) blockers.push('The passing score has no unit.');
      else if (version.passingScoreUnit === 'percent' && passingScore > 100) {
        blockers.push('The passing score is above 100%.');
      }
    }
    return blockers;
  }

  private weights(domains: DomainWeights[]): string[] {
    const exact = domains.map((d) => num(d.weightPct));
    const min = domains.map((d, i) => exact[i] ?? num(d.weightMinPct));
    const max = domains.map((d, i) => exact[i] ?? num(d.weightMaxPct));
    // No domain has any weight: allowed, and declared as such by the author.
    if ([...min, ...max].every((w) => w === null)) return [];
    if (min.some((w, i) => w === null && max[i] === null)) {
      return ['Some domains have a weight and others do not.'];
    }
    if (domains.some((d) => (num(d.weightMinPct) ?? 0) > (num(d.weightMaxPct) ?? 100))) {
      return ['A domain’s minimum weight is above its maximum.'];
    }
    if (exact.every((w) => w !== null)) {
      const total = sum(exact);
      return Math.abs(total - 100) > 0.01
        ? [`Domain weights total ${total.toFixed(2)}%, not 100%.`]
        : [];
    }
    return sum(min) > 100 || sum(max.map((w) => w ?? 100)) < 100
      ? ['Domain weight ranges cannot reach 100% between them.']
      : [];
  }

  /**
   * Every value says where it comes from, and every missing one says why it
   * is missing. What is not backed by an official document cannot be
   * declared official.
   */
  declarationBlockers(
    version: VersionValues,
    domains: readonly unknown[],
    sections: readonly unknown[],
    fields: FieldForValidation[],
    aiExtractionAllowed: boolean,
  ): string[] {
    const blockers: string[] = [];
    const byPath = new Map(fields.map((f) => [f.fieldPath, f]));
    for (const path of TEMPLATE_FIELD_PATHS) {
      const label = TEMPLATE_FIELDS[path];
      const present = hasValue(path, version, domains, sections);
      const field = byPath.get(path);
      if (!field) {
        if (present) blockers.push(`${label}: say where this value comes from.`);
        else if (CORE_FIELDS.includes(path)) {
          blockers.push(`${label}: enter it, or declare it unknown or not disclosed.`);
        }
        continue;
      }
      if (field.state === 'needs_verification') {
        blockers.push(`${label}: still marked as needing verification.`);
      } else if (field.state === 'known' && !present) {
        blockers.push(`${label}: declared known, but no value is entered.`);
      } else if (NO_VALUE.includes(field.state) && present) {
        blockers.push(`${label}: declared as having no value, but one is entered.`);
      }
      if (field.state !== 'known') continue;
      if (
        field.origin === 'official_source' &&
        !field.evidence.some((e) => e.sourceType === 'official')
      ) {
        blockers.push(`${label}: no official source document supports it.`);
      }
      if (field.origin === 'ai_extracted' && !aiExtractionAllowed) {
        blockers.push(`${label}: the authority’s source policy does not permit AI extraction.`);
      }
    }
    return blockers;
  }

  /** What the reviewer still has to settle. A rejected field needs a change, so it blocks too. */
  reviewBlockers(fields: FieldForValidation[]): string[] {
    return fields.flatMap((field) => {
      const label = labelOf(field.fieldPath);
      if (field.verification === 'rejected') return [`${label}: rejected by the reviewer.`];
      if (field.verification !== 'verified') return [`${label}: not decided by the reviewer yet.`];
      const official = field.state === 'known' && field.origin === 'official_source';
      return official &&
        !field.evidence.some((e) => e.sourceType === 'official' && e.decision === 'accepted')
        ? [`${label}: its evidence has not been accepted.`]
        : [];
    });
  }
}
