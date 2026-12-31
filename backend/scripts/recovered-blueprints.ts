/**
 * Turns the blueprint records of `demo-seed-backup-2026-12-27/certifications/`
 * into the content of official templates. Pure: no database, nothing invented.
 *
 * The backup's values were recorded by a simulated AI research step that cites
 * official documents. Its label "source-matched" is that step's own claim, so
 * every value arrives as extracted by AI and unverified.
 */
import type {
  QuestionType,
  TemplateFieldOrigin,
  TemplateFieldState,
  TemplateFieldVerification,
} from '@prisma/client';
import {
  type ExamDetail,
  type TemplateFieldPath,
  isExamDetail,
} from '../src/modules/certification-templates/template-fields';

export interface BackupField {
  state: string;
  value: unknown;
  evidenceIds?: string[];
  origin?: string;
  verification?: string;
  note?: string;
}
export interface BackupVersion {
  id: string;
  label: string;
  versionNumber: string;
  supersedesVersionId: string | null;
  identity: Record<string, BackupField | undefined>;
  parameters: Record<string, BackupField | undefined>;
  rules: Record<string, BackupField | undefined>;
  domainsEvidenceIds?: string[];
  domains: {
    code: string;
    name: string;
    weight: BackupField;
    topics: { code: string; title: string }[];
    topicsEvidenceIds?: string[];
    recommendedMockQuestionCount?: BackupField;
  }[];
}
export interface BackupSource {
  id: string;
  title: string;
  url: string;
  organization: string;
  sourceType: string;
  reference: string;
  statement: string;
  extractedAt: string;
  documentRevision?: string;
}

export interface FieldInput {
  fieldPath: TemplateFieldPath;
  state: TemplateFieldState;
  origin: TemplateFieldOrigin;
  verification: TemplateFieldVerification;
  note: string | null;
  citations: Record<string, string | null>[];
}

const STATES: Record<string, TemplateFieldState> = {
  known: 'known',
  unknown: 'unknown',
  'not-disclosed': 'not_disclosed',
  'not-applicable': 'not_applicable',
  'needs-verification': 'needs_verification',
};
const stateOf = (field: BackupField): TemplateFieldState => {
  const state = STATES[field.state];
  if (!state) throw new Error(`Unknown field state in the backup: ${field.state}`);
  return state;
};

/** The backup's name for a field, and where it goes. */
const FIELDS: [
  group: 'identity' | 'parameters' | 'rules',
  name: string,
  path: TemplateFieldPath,
][] = [
  ['parameters', 'totalQuestions', 'totalQuestions'],
  ['parameters', 'scoredQuestions', 'scoredQuestions'],
  ['parameters', 'unscoredQuestions', 'unscoredQuestions'],
  ['parameters', 'durationMinutes', 'durationMinutes'],
  ['parameters', 'deliveryModes', 'deliveryMode'],
  ['parameters', 'languages', 'languages'],
  ['parameters', 'sectionCount', 'sections'],
  ['parameters', 'breakPolicy', 'breakPolicy'],
  ['rules', 'navigationRules', 'navigationMode'],
  ['rules', 'scoringMethod', 'scoringMethod'],
  ['rules', 'passingScore', 'passingScore'],
  ['rules', 'negativeMarking', 'negativeMarkingEnabled'],
  ['rules', 'questionFormats', 'questionFormats'],
  ['rules', 'approachMix', 'approachMix'],
  ['rules', 'sectionRestrictions', 'sectionRules'],
  ['rules', 'sectionProgression', 'sectionProgression'],
  ['rules', 'breakRestrictions', 'breakRules'],
  ['rules', 'reviewRules', 'reviewRules'],
  ['rules', 'randomizationRestrictions', 'randomisation'],
  ['rules', 'formatRestrictions', 'formatRules'],
  ['rules', 'otherConditions', 'otherRules'],
  ['identity', 'examName', 'officialExamName'],
  ['identity', 'documentRevision', 'documentRevision'],
  ['identity', 'publicationDate', 'sourcePublishedOn'],
  ['identity', 'effectiveFrom', 'officialEffectiveFrom'],
  ['identity', 'effectiveTo', 'officialEffectiveTo'],
];

/** Not in the backup at all, but a blueprint should say so. */
const NEVER_RECORDED: TemplateFieldPath[] = [
  'totalMarks',
  'partialCreditAllowed',
  'attemptLimits',
  'candidateInstructions',
  'timeGuidance',
];

/** Only formats this platform has under another name. The others stay in `questionFormats`. */
const QUESTION_TYPES: Record<string, QuestionType> = {
  'Case or Scenario': 'scenario',
  'Enhanced Matching (CBT only)': 'matching',
  'Matching (CBT only)': 'matching',
  'Multiple-Choice Single Response': 'single_choice',
  'Multiple choice': 'single_choice',
  'Multiple-Response': 'multiple_select',
};

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const isEmpty = (value: unknown) =>
  value == null || value === '' || (Array.isArray(value) && value.length === 0);

/** A blueprint with nothing in it is not one. */
export const hasContent = (version: BackupVersion): boolean =>
  version.domains.length > 0 &&
  [version.identity, version.parameters, version.rules].some((group) =>
    Object.values(group).some((field) => field?.state === 'known' && !isEmpty(field.value)),
  );

/** Oldest first, following "supersedes". */
export function inOrder(versions: BackupVersion[]): BackupVersion[] {
  const ordered: BackupVersion[] = [];
  let previous: string | null = null;
  while (ordered.length < versions.length) {
    const next = versions.find((v) => (v.supersedesVersionId ?? null) === previous);
    if (!next || ordered.includes(next))
      throw new Error('The backup’s versions are not one chain.');
    ordered.push(next);
    previous = next.id;
  }
  return ordered;
}

export function convertVersion(backup: BackupVersion, sources: Map<string, BackupSource>) {
  const cite = (ids: string[] = []) =>
    [...new Set(ids)].map((id) => {
      const s = sources.get(id);
      if (!s) throw new Error(`${backup.id} cites ${id}, which the backup does not have.`);
      return {
        ref: s.id,
        title: s.title,
        publisher: s.organization,
        webAddress: s.url,
        revision: s.documentRevision ?? null,
        reference: s.reference,
        statement: s.statement,
        recordedOn: s.extractedAt,
      };
    });
  const record = (fieldPath: TemplateFieldPath, field: BackupField): FieldInput => ({
    fieldPath,
    state: stateOf(field),
    // "admin-entry" is only on placeholders without a value, where the origin says nothing.
    origin: 'ai_extracted',
    verification: field.verification === 'conflict' ? 'conflict' : 'unverified',
    note: field.note ?? null,
    citations: cite(field.evidenceIds),
  });

  const values: Record<string, unknown> = {};
  const examDetails: Partial<Record<ExamDetail, string>> = {};
  const fields: FieldInput[] = [];
  for (const [group, name, path] of FIELDS) {
    const field = backup[group][name];
    if (!field) {
      fields.push(notRecorded(path));
      continue;
    }
    fields.push(record(path, field));
    if (isEmpty(field.value)) continue;
    const text = Array.isArray(field.value) ? field.value.join('; ') : String(field.value);
    if (isExamDetail(path)) examDetails[path] = text;
    else if (path === 'sections') values.sectionCount = Number(field.value);
    else if (path === 'languages') values.languages = field.value;
    else if (path === 'deliveryMode' || path === 'navigationMode' || path === 'scoringMethod') {
      values[path] = text;
    } else if (typeof field.value === 'number') values[path] = field.value;
    else throw new Error(`${backup.id}: ${name} has a value this import does not understand.`);
  }
  fields.push(...NEVER_RECORDED.map(notRecorded));

  const formats = (backup.rules.questionFormats?.value ?? []) as string[];
  const questionTypes = [...new Set(formats.flatMap((f) => QUESTION_TYPES[f] ?? []))];
  const unmatched = formats.filter((f) => !QUESTION_TYPES[f]);
  values.questionTypes = questionTypes;
  fields.push({
    fieldPath: 'questionTypes',
    state: questionTypes.length ? 'known' : 'needs_verification',
    // Our own translation into the platform's types, not something the authority says.
    origin: 'platform_recommendation',
    verification: 'unverified',
    note: questionTypes.length
      ? `The closest question types on this platform to the official formats.${unmatched.length ? ` No equivalent: ${unmatched.join(', ')}.` : ''}`
      : (backup.rules.questionFormats?.note ?? 'Not in the recovered data.'),
    citations: [],
  });

  fields.push({
    fieldPath: 'domains',
    state: backup.domains.every((d) => stateOf(d.weight) === 'known')
      ? 'known'
      : 'needs_verification',
    origin: 'ai_extracted',
    verification: backup.domains.some((d) => d.weight.verification === 'conflict')
      ? 'conflict'
      : 'unverified',
    note: null,
    citations: cite([
      ...(backup.domainsEvidenceIds ?? []),
      ...backup.domains.flatMap((d) => [
        ...(d.weight.evidenceIds ?? []),
        ...(d.topicsEvidenceIds ?? []),
      ]),
    ]),
  });

  return {
    importRef: backup.id,
    label: backup.label.slice(0, 100),
    values,
    examDetails,
    domains: backup.domains.map((d, order) => ({
      domainKey: slug(d.name),
      code: d.code,
      name: d.name,
      order,
      weightPct: d.weight.value as number | null,
      suggestedMockCount: (d.recommendedMockQuestionCount?.value as number | null) ?? null,
      topics: d.topics.map((t, i) => ({ code: t.code, title: t.title, order: i })),
    })),
    fields,
  };
}

function notRecorded(fieldPath: TemplateFieldPath): FieldInput {
  return {
    fieldPath,
    state: 'unknown',
    origin: 'ai_extracted',
    verification: 'unverified',
    note: 'Not in the recovered data.',
    citations: [],
  };
}
