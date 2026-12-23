/* Blueprint field model: enumerates every reviewable field of a blueprint version, classifies its provenance and
   formats values for display. Pure functions, no state. */
import type {
  BlueprintField, BlueprintRules, BlueprintVersion, FieldOrigin, FieldState, NumberRange, SourceEvidence, VerificationStatus,
} from '@/types/certifications';

export type FieldGroup = 'identity' | 'parameters' | 'rules' | 'domains' | 'sections';

export type FieldRef = {
  /** Dotted path, e.g. "parameters.durationMinutes" or "domains.DOM-PMP26-1.weight". */
  path: string;
  group: FieldGroup;
  label: string;
  field: BlueprintField<unknown>;
  /** Domain id for domain fields. */
  domainId?: string;
};

export const IDENTITY_LABELS: Record<keyof Required<BlueprintVersion['identity']>, string> = {
  examCode: 'Examination code', examName: 'Examination name', issuingOrganization: 'Issuing organization',
  effectiveFrom: 'Effective from', effectiveTo: 'Effective to', documentRevision: 'Source document revision',
  publicationDate: 'Standard published on',
};
export const PARAMETER_LABELS: Record<keyof Required<BlueprintVersion['parameters']>, string> = {
  durationMinutes: 'Duration (minutes)', totalQuestions: 'Total questions', totalQuestionsRange: 'Total questions (range)', scoredQuestions: 'Scored questions',
  unscoredQuestions: 'Unscored questions', deliveryModes: 'Delivery modes', breakPolicy: 'Break policy',
  languages: 'Languages', sectionCount: 'Number of sections',
};
export const RULE_LABELS: Record<keyof Required<BlueprintVersion['rules']>, string> = {
  questionFormats: 'Question formats', approachMix: 'Approach mix', navigationRules: 'Navigation rules',
  scoringMethod: 'Scoring method', passingScore: 'Passing score', sectionRestrictions: 'Section restrictions',
  breakRestrictions: 'Break restrictions', reviewRules: 'Review and marking rules', sectionProgression: 'Section progression',
  negativeMarking: 'Negative marking', randomizationRestrictions: 'Randomization restrictions',
  formatRestrictions: 'Question format restrictions', otherConditions: 'Other official conditions', formatRules: 'Format-specific rules',
};
/** Rules added in Academy initiative M3. A draft always lists them, so nobody can overlook them in review. */
export const ADDED_RULES = ['reviewRules', 'sectionProgression', 'negativeMarking', 'randomizationRestrictions', 'formatRestrictions', 'otherConditions'] as const satisfies readonly (keyof BlueprintRules)[];

const toVerify = <T,>(origin: FieldOrigin, note: string): BlueprintField<T> => ({ state: 'needs-verification', value: null, evidenceIds: [], origin, verification: 'unverified', note });
/** Adds the fields a draft does not record yet, each as "Needs verification". Existing values are never changed. */
export function completeDraft(v: BlueprintVersion): BlueprintVersion {
  const note = 'Not recorded yet. Check the authority’s official documentation.';
  const missing = ADDED_RULES.filter((k) => !v.rules[k]);
  if (!missing.length && v.identity.publicationDate) return v;
  return {
    ...v, identity: { ...v.identity, publicationDate: v.identity.publicationDate ?? toVerify('admin-entry', note) },
    rules: { ...v.rules, ...Object.fromEntries(missing.map((k) => [k, toVerify('admin-entry', note)])) },
  };
}

/** Numeric fields: their value must be a number or null. */
export const NUMERIC_PATHS = new Set(['parameters.durationMinutes', 'parameters.totalQuestions', 'parameters.scoredQuestions', 'parameters.unscoredQuestions', 'parameters.sectionCount']);
export const isNumericPath = (path: string) => NUMERIC_PATHS.has(path) || /^(domains\..+\.(weight|questionAllocation)|sections\..+\.durationMinutes)$/.test(path);
export const isRangePath = (path: string) => /(totalQuestionsRange|weightRange)$/.test(path);
export const LIST_PATHS = new Set(['parameters.deliveryModes', 'parameters.languages', 'rules.questionFormats']);

export function fieldRefs(v: BlueprintVersion): FieldRef[] {
  const out: FieldRef[] = [];
  const add = <K extends string>(group: FieldGroup, obj: Record<K, BlueprintField<unknown>>, labels: Record<K, string>) => {
    // An absent field is not listed: it was not part of the model when the version was made (see fieldDisclosure).
    for (const k of Object.keys(labels) as K[]) if (obj[k]) out.push({ path: `${group}.${k}`, group, label: labels[k], field: obj[k] });
  };
  add('identity', v.identity as unknown as Record<keyof typeof IDENTITY_LABELS, BlueprintField<unknown>>, IDENTITY_LABELS);
  add('parameters', v.parameters as unknown as Record<keyof typeof PARAMETER_LABELS, BlueprintField<unknown>>, PARAMETER_LABELS);
  add('rules', v.rules as unknown as Record<keyof typeof RULE_LABELS, BlueprintField<unknown>>, RULE_LABELS);
  for (const d of v.domains) {
    out.push({ path: `domains.${d.id}.weight`, group: 'domains', label: `${d.code} ${d.name} · Official weight`, field: d.weight as BlueprintField<unknown>, domainId: d.id });
    out.push({ path: `domains.${d.id}.description`, group: 'domains', label: `${d.code} ${d.name} · Description`, field: d.description as BlueprintField<unknown>, domainId: d.id });
    out.push({ path: `domains.${d.id}.recommendedMockQuestionCount`, group: 'domains', label: `${d.code} ${d.name} · Recommended mock questions`, field: d.recommendedMockQuestionCount as BlueprintField<unknown>, domainId: d.id });
    if (d.weightRange) out.push({ path: `domains.${d.id}.weightRange`, group: 'domains', label: `${d.code} ${d.name} · Official weight range`, field: d.weightRange as BlueprintField<unknown>, domainId: d.id });
    if (d.questionAllocation) out.push({ path: `domains.${d.id}.questionAllocation`, group: 'domains', label: `${d.code} ${d.name} · Official question allocation`, field: d.questionAllocation as BlueprintField<unknown>, domainId: d.id });
  }
  for (const s of v.sections ?? []) out.push({ path: `sections.${s.id}.durationMinutes`, group: 'sections', label: `${s.name} · Section duration`, field: s.durationMinutes as BlueprintField<unknown> });
  return out;
}

/** Fields that need a human decision. Platform-derived values are recalculated, not verified. */
export const reviewable = (r: FieldRef) => r.field.origin !== 'derived';

export function getField(v: BlueprintVersion, path: string): BlueprintField<unknown> | undefined {
  return fieldRefs(v).find((r) => r.path === path)?.field;
}

/** Returns a copy of the version with the field at `path` replaced. */
export function setField(v: BlueprintVersion, path: string, f: (old: BlueprintField<unknown>) => BlueprintField<unknown>): BlueprintVersion {
  const [group, a, b] = path.split('.');
  if (group === 'domains') {
    return { ...v, domains: v.domains.map((d) => (d.id === a ? { ...d, [b]: f(d[b as 'weight'] as BlueprintField<unknown>) } : d)) };
  }
  if (group === 'sections') return { ...v, sections: (v.sections ?? []).map((s) => (s.id === a ? { ...s, [b]: f(s.durationMinutes as BlueprintField<unknown>) } : s)) };
  const g = group as 'identity' | 'parameters' | 'rules';
  const obj = v[g] as unknown as Record<string, BlueprintField<unknown>>;
  return { ...v, [g]: { ...obj, [a]: f(obj[a]) } };
}

/* ---------------- provenance ---------------- */
/** The four indicators the UI shows: AI-generated, Official source evidence, Human-verified, Unverified. */
export type Provenance = { ai: boolean; official: boolean; human: boolean; unverified: boolean; derived: boolean; conflict: boolean };

export function provenanceOf(f: BlueprintField<unknown>, evidence: SourceEvidence[]): Provenance {
  const ev = evidence.filter((e) => f.evidenceIds.includes(e.id) && e.verification !== 'rejected');
  return {
    ai: f.origin === 'ai-extraction',
    official: ev.length > 0,
    human: f.verification === 'human-verified',
    unverified: f.origin !== 'derived' && f.verification !== 'human-verified',
    derived: f.origin === 'derived',
    conflict: f.verification === 'conflict' || (!!f.conflict && !f.conflict.resolvedAt),
  };
}

export const STATE_LABEL: Record<FieldState, string> = {
  known: 'Known', unknown: 'Unknown', 'not-disclosed': 'Not disclosed', 'not-applicable': 'Not applicable', 'needs-verification': 'Needs verification',
};
export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  unverified: 'Unverified', 'source-matched': 'Source matched', 'human-verified': 'Human-verified', rejected: 'Rejected', conflict: 'Conflict',
};

const isRange = (v: object): v is NumberRange => 'min' in v && 'max' in v;
export function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(formatValue).join(', ');
  if (typeof value === 'object') {
    if (isRange(value)) return value.min === null ? `up to ${value.max}` : value.max === null ? `at least ${value.min}` : `${value.min}–${value.max}`;
    return Object.values(value).map(formatValue).join(': ');
  }
  return String(value);
}

/** Display text: the value for known fields; the state label (plus any proposed value) otherwise. */
export function displayField(f: BlueprintField<unknown>): { text: string; muted: boolean; proposed?: string } {
  if (f.state === 'known') return { text: formatValue(f.value), muted: false };
  return { text: STATE_LABEL[f.state], muted: true, proposed: f.value != null ? formatValue(f.value) : undefined };
}

/* ---------------- progress ---------------- */
export function reviewProgress(v: BlueprintVersion) {
  const refs = fieldRefs(v).filter(reviewable);
  const n = (p: (r: FieldRef) => boolean) => refs.filter(p).length;
  return {
    total: refs.length,
    humanVerified: n((r) => r.field.verification === 'human-verified'),
    conflicts: n((r) => r.field.verification === 'conflict'),
    rejected: n((r) => r.field.verification === 'rejected'),
    needsVerification: n((r) => r.field.state === 'needs-verification'),
    unverified: n((r) => r.field.verification !== 'human-verified'),
  };
}
