import type { UsableTemplate } from '../certification-templates/template-catalogue.service';
import type { DomainAllocationDto } from './dto/create-from-template.dto';
import {
  exactWeights,
  hasSizedSections,
  type NotTransferred,
  type PlannedSection,
  type TemplateSettings,
} from './examination-template-mapping';

/**
 * How the questions of an examination are spread over the domains of its
 * template. Pure functions. The Academy decides the numbers; what the
 * template's weights suggest is only ever offered, and says what it rests on.
 */
export type ExaminationFormat = 'full' | 'short' | 'domain';
export interface DomainRow {
  domain: string;
  questions: number;
  marks: number;
}
/** `weights`: exact ones. `ranges`: the middle of official ranges, which is an estimate. `counts`: numbers per domain. */
export type SuggestionBasis = 'weights' | 'ranges' | 'counts';

const cents = (marks: number) => Math.round(marks * 100);
const nameOf = (d: { name: string }) => d.name.trim();

/** Splits a whole number by weight so that the parts always add up to it (largest remainder). */
export function apportion(total: number, weights: readonly number[]): number[] {
  const all = weights.reduce((sum, w) => sum + w, 0);
  if (!(all > 0)) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / all);
  const parts = exact.map((x) => Math.floor(x + 1e-9));
  const order = exact
    .map((x, i) => ({ i, rest: x - parts[i]! }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  const left = total - parts.reduce((sum, p) => sum + p, 0);
  for (let n = 0; n < left; n += 1) parts[order[n % order.length]!.i]! += 1;
  return parts;
}

/** What the template's own numbers would give, or null when it says too little to suggest anything. */
export function suggestAllocation(
  t: UsableTemplate,
  totalQuestions: number,
): { basis: SuggestionBasis; rows: { domain: string; questions: number }[] } | null {
  if (!t.domains.length) return null;
  const rowsFor = (basis: SuggestionBasis, weights: number[]) => ({
    basis,
    rows: apportion(totalQuestions, weights).map((questions, i) => ({
      domain: nameOf(t.domains[i]!),
      questions,
    })),
  });
  const every = (values: (number | null)[]): values is number[] =>
    values.every((v) => v !== null) && values.some((v) => v! > 0);
  const num = (v: unknown) => (v == null ? null : Number(v));

  const counts = t.domains.map((d) => d.suggestedMockCount ?? d.officialQuestionCount);
  // An Academy's own template says how many questions it wants.
  if (t.kind && every(counts)) return rowsFor('counts', counts);
  const weights = exactWeights(t);
  if (weights) return rowsFor('weights', Object.values(weights));
  const middles = t.domains.map((d) => {
    const [exact, min, max] = [num(d.weightPct), num(d.weightMinPct), num(d.weightMaxPct)];
    return exact ?? (min !== null && max !== null ? (min + max) / 2 : null);
  });
  if (every(middles)) return rowsFor('ranges', middles);
  return every(counts) ? rowsFor('counts', counts) : null;
}

/** The Academy's allocation, completed and checked. Nothing is corrected silently. */
export function resolveAllocation(
  t: UsableTemplate,
  requested: readonly DomainAllocationDto[],
  own: { totalQuestions?: number; totalMarks?: number; marksPerQuestion?: number },
): { rows: DomainRow[]; errors: string[] } {
  const errors: string[] = [];
  const known = new Set(t.domains.map(nameOf));
  const names = requested.map((r) => r.domain.trim());
  for (const name of new Set(names.filter((n) => !known.has(n)))) {
    errors.push(`The template has no domain “${name}”.`);
  }
  if (new Set(names).size !== names.length) errors.push('A domain is listed twice.');

  const each = own.marksPerQuestion;
  const rows = requested.map((row, i) => {
    const domain = names[i]!;
    let questions = row.questions ?? 0;
    if (row.questions === undefined) {
      const wanted = row.marks === undefined || !each ? NaN : cents(row.marks) / cents(each);
      if (Number.isInteger(wanted)) questions = wanted;
      else {
        errors.push(
          row.marks === undefined
            ? `“${domain}”: enter the number of questions or the marks.`
            : !each
              ? `“${domain}”: marks alone need the marks of each question.`
              : `“${domain}”: ${row.marks} marks cannot be made of questions worth ${each}.`,
        );
      }
    }
    if (row.questions !== undefined && row.marks !== undefined && each) {
      if (cents(row.marks) !== row.questions * cents(each)) {
        errors.push(
          `“${domain}”: ${row.questions} questions worth ${each} are not ${row.marks} marks.`,
        );
      }
    }
    return { domain, questions, marks: row.marks };
  });
  if (errors.length) return { rows: [], errors };

  let marks: number[];
  if (rows.every((r) => r.marks !== undefined)) marks = rows.map((r) => cents(r.marks!));
  else if (each) marks = rows.map((r) => cents(r.marks ?? r.questions * each));
  else if (rows.some((r) => r.marks !== undefined)) {
    return { rows: [], errors: ['Enter the marks for every domain, or for none.'] };
  } else {
    if (own.totalMarks == null) errors.push('Enter the total marks or the marks of each question.');
    marks = apportion(
      cents(own.totalMarks ?? 0),
      rows.map((r) => r.questions),
    );
  }
  const complete = rows.map((r, i) => ({ ...r, marks: marks[i]! / 100 }));
  if (complete.some((r) => r.marks <= 0) && !errors.length) {
    errors.push('Every domain needs marks above 0.');
  }
  const questions = complete.reduce((sum, r) => sum + r.questions, 0);
  const total = marks.reduce((sum, m) => sum + m, 0);
  if (own.totalQuestions != null && own.totalQuestions !== questions) {
    errors.push(
      `The domains have ${questions} questions together, but the examination has ${own.totalQuestions}.`,
    );
  }
  if (own.totalMarks != null && cents(own.totalMarks) !== total) {
    errors.push(
      `The domains have ${total / 100} marks together, but the examination has ${own.totalMarks}.`,
    );
  }
  return { rows: complete, errors };
}

/** One section for each domain, so that its questions, marks and results stay together. */
export const sectionsFromAllocation = (
  t: UsableTemplate,
  rows: readonly DomainRow[],
): PlannedSection[] =>
  rows.map((row, sequence) => ({
    name: row.domain,
    sequence,
    questionCount: row.questions,
    marks: row.marks,
    durationMinutes: null,
    questionTypeRestrictions: [...t.version.questionTypes],
    domainTag: row.domain,
  }));

/** The template's sections, made smaller in proportion. Those that would have no question are left out. */
export function shortened(t: UsableTemplate, totalQuestions: number): UsableTemplate {
  if (!hasSizedSections(t)) return t;
  const counts = apportion(
    totalQuestions,
    t.sections.map((s) => s.questionCount!),
  );
  return {
    ...t,
    sections: t.sections
      // Times were meant for the full length.
      .map((s, i) => ({ ...s, questionCount: counts[i]!, durationMinutes: null }))
      .filter((s) => s.questionCount > 0),
  };
}

/**
 * What a template gives to an examination of this format. Totals that hold
 * for the full length are not taken over by a shorter one, and neither are
 * weights that name a domain it leaves out.
 */
export function settingsForFormat(
  all: { settings: TemplateSettings; notTransferred: NotTransferred[] },
  format: ExaminationFormat,
  domains: readonly string[] | null,
): { settings: TemplateSettings; notTransferred: NotTransferred[] } {
  const settings = { ...all.settings };
  const notTransferred = [...all.notTransferred];
  if (format !== 'full') {
    const reason = 'It is the value for the full length. Decide on your own for this examination.';
    const drop = (label: string, value: string | null, ...keys: (keyof TemplateSettings)[]) => {
      if (value === null) return;
      notTransferred.push({ label, value, reason });
      for (const key of keys) delete settings[key];
    };
    const text = (v: unknown, unit = '') => (v == null ? null : `${String(v)}${unit}`);
    drop('Total questions', text(settings.totalQuestions), 'totalQuestions');
    drop('Total marks', text(settings.totalMarks), 'totalMarks');
    drop('Duration', text(settings.totalDurationMinutes, ' minutes'), 'totalDurationMinutes');
    if (settings.passingThresholdType === 'marks') {
      drop(
        'Pass mark',
        text(settings.passingThreshold, ' marks'),
        'passingThreshold',
        'passingThresholdType',
      );
    }
  }
  const weighted = Object.keys(settings.domainWeights ?? {});
  if (domains && weighted.some((name) => !domains.includes(name))) {
    delete settings.domainWeights;
    if (settings.evaluationMethod === 'weighted_domain') delete settings.evaluationMethod;
    notTransferred.push({
      label: 'Domain weights',
      value: null,
      reason: 'This examination leaves out some of the weighted domains.',
    });
  }
  return { settings, notTransferred };
}
