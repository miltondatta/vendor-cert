import type { ExaminationSection, ExaminationVersion, QuestionType } from '@prisma/client';
import type { UsableTemplate } from '../certification-templates/template-catalogue.service';
import {
  EXAM_DETAIL_PATHS,
  EXAM_DETAILS,
  examDetailsOf,
} from '../certification-templates/template-fields';
import type { CreateBlueprintDto } from './dto/create-blueprint.dto';
import { EVALUATION_METHODS, EVALUATION_METHOD_VALUES } from './examination-config';

/**
 * What an examination takes over from a template, official or the Academy's own. Pure functions, no
 * database. A value the template does not state is never filled in: it is
 * reported, and the Academy decides.
 */
export type TemplateSettings = Partial<
  Pick<
    CreateBlueprintDto,
    | 'totalQuestions'
    | 'totalMarks'
    | 'totalDurationMinutes'
    | 'passingThreshold'
    | 'passingThresholdType'
    | 'evaluationMethod'
    | 'domainWeights'
    | 'allowPartialCredit'
    | 'negativeMarkingEnabled'
    | 'negativeMarkingFraction'
  >
>;
export interface NotTransferred {
  label: string;
  /** What the template says, if anything. */
  value: string | null;
  reason: string;
}
export interface PlannedSection {
  name: string;
  sequence: number;
  questionCount: number;
  marks: number;
  durationMinutes: number | null;
  questionTypeRestrictions: QuestionType[];
  domainTag?: string;
}

const REQUIRED = {
  totalQuestions: 'Total questions',
  totalMarks: 'Total marks',
  totalDurationMinutes: 'Duration',
  passingThreshold: 'Pass mark',
  passingThresholdType: 'Unit of the pass mark',
} as const;

/** Settings an examination cannot do without and that nobody has given yet. */
export const missingSettings = (settings: TemplateSettings) =>
  (Object.keys(REQUIRED) as (keyof typeof REQUIRED)[])
    .filter((key) => settings[key] == null)
    .map((key) => ({ key, label: REQUIRED[key] }));

const STATED: Record<string, string> = {
  unknown: 'The template does not know it yet.',
  not_disclosed: 'The authority does not disclose it.',
  not_applicable: 'It does not apply to this exam.',
};
type FieldRecord = { state?: string; origin?: string; verification?: string } | undefined;
const fieldOf = (t: UsableTemplate, path: string): FieldRecord =>
  (t.version.fields as Record<string, FieldRecord>)[path];
const unstated = (t: UsableTemplate, path: string) =>
  STATED[fieldOf(t, path)?.state ?? ''] ?? 'The template does not state it.';
const yesNo = (value: boolean) => (value ? 'Yes' : 'No');
const PERCENT = /^(percent|percentage|per cent|%)$/i;
const MARKS = /^marks?$/i;

/** The weights by domain name, if they are exact and add up as the scoring engine needs them. */
export function exactWeights(t: UsableTemplate): Record<string, number> | null {
  const weights = t.domains.map((d) => [d.name.trim(), Number(d.weightPct ?? 0)] as const);
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  return weights.length > 0 &&
    weights.every(([name, weight]) => name && weight > 0) &&
    new Set(weights.map(([name]) => name)).size === weights.length &&
    Math.abs(total - 100) <= 0.005
    ? Object.fromEntries(weights)
    : null;
}

export function settingsFromTemplate(t: UsableTemplate): {
  settings: TemplateSettings;
  notTransferred: NotTransferred[];
} {
  const v = t.version;
  const settings: TemplateSettings = {};
  const notTransferred: NotTransferred[] = [];
  const skip = (label: string, value: unknown, reason: string) =>
    notTransferred.push({ label, value: value == null ? null : String(value), reason });

  const numbers = [
    ['totalQuestions', 'totalQuestions', 'Total questions', 1000],
    ['totalMarks', 'totalMarks', 'Total marks', 99999],
    ['totalDurationMinutes', 'durationMinutes', 'Duration', 10080],
  ] as const;
  for (const [setting, path, label, largest] of numbers) {
    const value = v[path];
    if (value == null) skip(label, null, unstated(t, path));
    else if (value < 1 || value > largest) {
      skip(label, value, `An examination here can have 1 to ${largest}.`);
    } else settings[setting] = value;
  }

  const unit = v.passingScoreUnit?.trim() ?? '';
  const score = v.passingScore == null ? null : Number(v.passingScore);
  if (score === null) skip('Pass mark', null, unstated(t, 'passingScore'));
  else if (score > 0 && PERCENT.test(unit)) {
    settings.passingThreshold = score;
    settings.passingThresholdType = 'percentage';
  } else if (score > 0 && MARKS.test(unit)) {
    settings.passingThreshold = score;
    settings.passingThresholdType = 'marks';
  } else {
    skip(
      'Pass mark',
      `${score} ${unit}`.trim(),
      'Examinations here have a pass mark in percent or in marks. Decide on your own.',
    );
  }

  if (v.negativeMarkingEnabled === false) {
    settings.negativeMarkingEnabled = false;
    settings.negativeMarkingFraction = null;
  } else if (v.negativeMarkingEnabled) {
    const fraction = Number(v.negativeMarkingFraction ?? 0);
    if (fraction > 0) {
      settings.negativeMarkingEnabled = true;
      settings.negativeMarkingFraction = fraction;
    } else skip('Negative marking', 'Yes', 'The template does not say how much is taken away.');
  } else skip('Negative marking', null, unstated(t, 'negativeMarkingEnabled'));

  if (v.partialCreditAllowed != null) settings.allowPartialCredit = v.partialCreditAllowed;
  else skip('Partial credit', null, unstated(t, 'partialCreditAllowed'));

  const weights = exactWeights(t);
  if (weights) settings.domainWeights = weights;
  else {
    skip('Domain weights', null, 'The template has no exact weights that add up to 100%.');
  }
  // Free text in the template: only a method the scoring engine has can be taken over.
  const method = EVALUATION_METHOD_VALUES.find(
    (value) =>
      value ===
      v.scoringMethod
        ?.trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_'),
  );
  if (!v.scoringMethod) skip('Scoring method', null, unstated(t, 'scoringMethod'));
  else if (!method) {
    skip('Scoring method', v.scoringMethod, 'It is described in words. Choose one of the methods.');
  } else if (method === 'weighted_domain' && !weights) {
    skip('Scoring method', v.scoringMethod, 'It needs exact domain weights, which are missing.');
  } else settings.evaluationMethod = method;

  // Kept in the snapshot and shown, but examinations have no such setting.
  const reference: [string, string | null][] = [
    ['Languages', v.languages.join(', ') || null],
    ['Delivery', v.deliveryMode],
    ['Navigation', v.navigationMode],
    ['Breaks', v.allowBreaks == null ? null : yesNo(v.allowBreaks)],
    ['Minimum questions', v.minQuestions == null ? null : String(v.minQuestions)],
    ['Maximum questions', v.maxQuestions == null ? null : String(v.maxQuestions)],
    ['Unscored questions', v.unscoredQuestions == null ? null : String(v.unscoredQuestions)],
  ];
  // An examination made before these existed has a snapshot without them.
  const details = examDetailsOf(v);
  for (const path of EXAM_DETAIL_PATHS) reference.push([EXAM_DETAILS[path], details[path] ?? null]);
  for (const [label, value] of reference) {
    if (value !== null) skip(label, value, 'Kept for reference; it is not applied automatically.');
  }
  if (!hasSizedSections(t)) {
    skip(
      'Sections',
      t.sections.map((s) => s.name).join(', ') || (v.sectionCount ? `${v.sectionCount}` : null),
      'The number of questions per section is not stated. The draft starts with one section.',
    );
  }
  return { settings, notTransferred };
}

export const hasSizedSections = (t: UsableTemplate) =>
  t.sections.length > 0 && t.sections.every((s) => (s.questionCount ?? 0) > 0);

/**
 * The sections of the draft. Templates state no marks per section, so the
 * total is divided by the number of questions; the Academy can change that.
 * Without stated sizes there is one section, so that the draft can take
 * questions of the stated types.
 */
export function sectionsFromTemplate(
  t: UsableTemplate,
  { totalQuestions, totalMarks }: { totalQuestions: number; totalMarks: number },
): PlannedSection[] {
  const questionTypeRestrictions = [...t.version.questionTypes];
  if (!hasSizedSections(t)) {
    return [
      {
        name: 'All questions',
        sequence: 0,
        questionCount: totalQuestions,
        marks: totalMarks,
        durationMinutes: null,
        questionTypeRestrictions,
      },
    ];
  }
  // An Academy's template saved from an examination by domain has one section for each.
  const domains = new Set(t.kind ? t.domains.map((d) => d.name.trim()) : []);
  const all = t.sections.reduce((sum, s) => sum + s.questionCount!, 0);
  let questions = 0;
  let given = 0;
  return t.sections.map((s, sequence) => {
    // Rounded on the running total, so that the parts always add up to the whole.
    questions += s.questionCount!;
    const upTo = Math.round((totalMarks * 100 * questions) / all);
    const marks = (upTo - given) / 100;
    given = upTo;
    return {
      name: s.name,
      sequence,
      questionCount: s.questionCount!,
      marks,
      durationMinutes: s.durationMinutes || null,
      questionTypeRestrictions,
      ...(domains.has(s.name.trim()) ? { domainTag: s.name.trim() } : {}),
    };
  });
}

/** `official`: from the authority's documents. `platform`: from the template, but not official.
 * `academy`: the Academy's own, in its template or in the examination. */
export type SettingOrigin = 'official' | 'platform' | 'academy';
export interface SettingRow {
  key: string;
  label: string;
  value: string;
  /** What the template gives for it, or null. */
  templateValue: string | null;
  origin: SettingOrigin;
  /** Why the template gives nothing for it: unknown, not disclosed, or simply not stated. */
  templateNote?: string;
}
const originIn = (t: UsableTemplate, path: string): SettingOrigin => {
  const field = fieldOf(t, path);
  if (field?.origin === 'academy_setting') return 'academy';
  return field?.state === 'known' &&
    field.origin === 'official_source' &&
    field.verification === 'verified'
    ? 'official'
    : 'platform';
};

/** Where the values in a template come from, by the name of the setting that takes them over. */
export const templateOrigins = (t: UsableTemplate) => ({
  totalQuestions: originIn(t, 'totalQuestions'),
  totalMarks: originIn(t, 'totalMarks'),
  totalDurationMinutes: originIn(t, 'durationMinutes'),
  passingThreshold: originIn(t, 'passingScore'),
  negativeMarking: originIn(t, 'negativeMarkingEnabled'),
  allowPartialCredit: originIn(t, 'partialCreditAllowed'),
  evaluationMethod: originIn(t, 'scoringMethod'),
  domainWeights: originIn(t, 'domains'),
  sections: originIn(t, 'sections'),
  questionTypes: originIn(t, 'questionTypes'),
});

/** The template field behind a setting. */
const PATHS: Record<string, string> = {
  totalQuestions: 'totalQuestions',
  totalMarks: 'totalMarks',
  totalDurationMinutes: 'durationMinutes',
  passingThreshold: 'passingScore',
  evaluationMethod: 'scoringMethod',
  domainWeights: 'domains',
  negativeMarking: 'negativeMarkingEnabled',
  allowPartialCredit: 'partialCreditAllowed',
  sections: 'sections',
  questionTypes: 'questionTypes',
};

const TEXT: Record<string, (s: TemplateSettings) => string | null> = {
  totalQuestions: (s) => (s.totalQuestions == null ? null : String(s.totalQuestions)),
  totalMarks: (s) => (s.totalMarks == null ? null : String(s.totalMarks)),
  totalDurationMinutes: (s) =>
    s.totalDurationMinutes == null ? null : `${s.totalDurationMinutes} minutes`,
  passingThreshold: (s) =>
    s.passingThreshold == null
      ? null
      : `${s.passingThreshold}${s.passingThresholdType === 'marks' ? ' marks' : '%'}`,
  evaluationMethod: (s) =>
    EVALUATION_METHODS.find((m) => m.value === s.evaluationMethod)?.label ?? null,
  domainWeights: (s) =>
    s.domainWeights
      ? Object.entries(s.domainWeights)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, weight]) => `${name} ${weight}%`)
          .join(', ')
      : null,
  negativeMarking: (s) =>
    s.negativeMarkingEnabled == null
      ? null
      : s.negativeMarkingEnabled
        ? `Yes, ${s.negativeMarkingFraction} of a question’s marks`
        : 'No',
  allowPartialCredit: (s) => (s.allowPartialCredit == null ? null : yesNo(s.allowPartialCredit)),
};
const LABELS: Record<string, string> = {
  totalQuestions: 'Questions',
  totalMarks: 'Total marks',
  totalDurationMinutes: 'Duration',
  passingThreshold: 'Pass mark',
  evaluationMethod: 'Evaluation',
  domainWeights: 'Domain weights',
  negativeMarking: 'Negative marking',
  allowPartialCredit: 'Partial credit',
};

type StoredVersion = Pick<
  ExaminationVersion,
  | 'totalQuestions'
  | 'totalMarks'
  | 'totalDurationMinutes'
  | 'passingThreshold'
  | 'passingThresholdType'
  | 'allowPartialCredit'
  | 'negativeMarkingEnabled'
  | 'negativeMarkingFraction'
>;
type StoredRule = { method: CreateBlueprintDto['evaluationMethod']; domainWeights: unknown } | null;

/**
 * Every setting of an examination next to the template's. The origin is worked
 * out from the stored values and the snapshot, so it cannot disagree with
 * them: whatever differs from the template is the Academy's own.
 */
export function settingRows(
  t: UsableTemplate,
  version: StoredVersion,
  rule: StoredRule,
  sections: Pick<
    ExaminationSection,
    'name' | 'sequence' | 'questionCount' | 'durationMinutes' | 'questionTypeRestrictions'
  >[],
): SettingRow[] {
  const from = settingsFromTemplate(t).settings;
  const origins = templateOrigins(t);
  const now: TemplateSettings = {
    totalQuestions: version.totalQuestions,
    totalMarks: Number(version.totalMarks),
    totalDurationMinutes: version.totalDurationMinutes,
    passingThreshold: Number(version.passingThreshold),
    passingThresholdType: version.passingThresholdType,
    allowPartialCredit: version.allowPartialCredit,
    negativeMarkingEnabled: version.negativeMarkingEnabled,
    negativeMarkingFraction:
      version.negativeMarkingFraction == null ? null : Number(version.negativeMarkingFraction),
    evaluationMethod: rule?.method ?? 'simple_pass_fail',
    domainWeights: (rule?.domainWeights as Record<string, number> | null) ?? undefined,
  };
  const row = (key: string, label: string, value: string, templateValue: string | null) => ({
    key,
    label,
    value,
    templateValue,
    ...(templateValue === null ? { templateNote: unstated(t, PATHS[key]!) } : {}),
    origin:
      templateValue !== null && value === templateValue
        ? origins[key as keyof typeof origins]
        : ('academy' as const),
  });
  const rows = Object.keys(TEXT).flatMap((key) => {
    const value = TEXT[key]!(now);
    return value === null ? [] : [row(key, LABELS[key]!, value, TEXT[key]!(from))];
  });

  const sized = (
    list: { name: string; questionCount: number | null; durationMinutes: number | null }[],
  ) =>
    list
      .map((s) =>
        [`${s.name}: ${s.questionCount} questions`, s.durationMinutes && `${s.durationMinutes} min`]
          .filter(Boolean)
          .join(', '),
      )
      .join('; ');
  const ordered = [...sections].sort((a, b) => a.sequence - b.sequence);
  const types = (list: string[]) => [...new Set(list)].sort().join(', ').replace(/_/g, ' ');
  if (ordered.length) {
    rows.push(
      row('sections', 'Sections', sized(ordered), hasSizedSections(t) ? sized(t.sections) : null),
    );
    // One section that allows every type makes the examination open to every type.
    const open = ordered.some((s) => s.questionTypeRestrictions.length === 0);
    rows.push(
      row(
        'questionTypes',
        'Question types',
        open ? 'Any' : types(ordered.flatMap((s) => s.questionTypeRestrictions)),
        types(t.version.questionTypes) || null,
      ),
    );
  }
  return rows;
}
