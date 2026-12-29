/**
 * The one contract for a blueprint result: what the worker stores, what the
 * API returns as `result`, and what the administration screen renders. The
 * frontend imports this same file (src/features/admin/blueprints), so it must
 * stay free of dependencies.
 *
 * Two stored shapes exist and both stay readable:
 *  - field objects, `weight: { state, value, evidenceIds, ... }` with `topics`
 *    (restored records, and every result written since Phase 0);
 *  - flat values, `weightPct: 40` with `objectives` (AI provider output).
 *
 * Reading never throws and never drops anything: a property the contract does
 * not know is kept in `extra`, and a property it cannot use is listed in
 * `issues`.
 */
export const BLUEPRINT_RESULT_CONTRACT_VERSION = 1;

export const FIELD_STATES = [
  'known',
  'unknown',
  'not-disclosed',
  'not-applicable',
  'needs-verification',
] as const;
export type FieldState = (typeof FIELD_STATES)[number];

export interface BlueprintField<T> {
  state: FieldState;
  value: T | null;
  evidenceIds: string[];
  origin?: string;
  verification?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  confidence?: number;
  note?: string;
  extra?: Record<string, unknown>;
}

export interface BlueprintTopic {
  id: string;
  code: string;
  title: string;
  /** null: the stored record does not say. */
  inferred: boolean | null;
  confidence?: number;
  evidenceIds: string[];
  subTopics: BlueprintTopic[];
  extra?: Record<string, unknown>;
}

export interface BlueprintDomain {
  id: string;
  code: string;
  name: string;
  inferred: boolean | null;
  confidence?: number;
  description: BlueprintField<string>;
  weight: BlueprintField<number>;
  recommendedMockQuestionCount: BlueprintField<number>;
  topics: BlueprintTopic[];
  topicsEvidenceIds: string[];
  extra?: Record<string, unknown>;
}

export interface BlueprintFlag {
  type: string;
  message: string;
  extra?: Record<string, unknown>;
}

export interface BlueprintResult {
  contractVersion: typeof BLUEPRINT_RESULT_CONTRACT_VERSION;
  /** `invalid`: `issues` says why; whatever could be read is still in `domains`. */
  state: 'valid' | 'empty' | 'invalid';
  domains: BlueprintDomain[];
  flags: BlueprintFlag[];
  weightingComplete: boolean;
  weightingTotal: number | null;
  issues: string[];
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const FIELD_KEYS = [
  'state',
  'value',
  'evidenceIds',
  'origin',
  'verification',
  'verifiedBy',
  'verifiedAt',
  'confidence',
  'note',
  'extra',
];
const TOPIC_KEYS = [
  'id',
  'code',
  'title',
  'text',
  'inferred',
  'confidence',
  'evidenceIds',
  'sourceEvidenceRefs',
  'subTopics',
  'subObjectives',
  'extra',
];
const DOMAIN_KEYS = [
  'id',
  'code',
  'name',
  'inferred',
  'confidence',
  'description',
  'weight',
  'weightPct',
  'recommendedMockQuestionCount',
  'topics',
  'objectives',
  'topicsEvidenceIds',
  'sourceEvidenceRefs',
  'extra',
];

/** Reads one stored version. `source` is the row (or its JSON form): only these four properties are used. */
export function readBlueprintResult(source: {
  domains?: unknown;
  flags?: unknown;
  weightingComplete?: unknown;
  weightingTotal?: unknown;
}): BlueprintResult {
  const issues: string[] = [];
  const domains = list(source.domains, 'domains', issues, true).flatMap((raw, i) =>
    readDomain(raw, i, issues),
  );
  const flags = list(source.flags, 'flags', issues).flatMap((raw, i) => readFlag(raw, i, issues));
  const weightingTotal = readTotal(source.weightingTotal, issues);
  const repeated = domains.map((d) => d.id).filter((id, i, all) => all.indexOf(id) !== i);
  if (repeated.length > 0) issues.push(`domains: "${repeated[0]}" is used more than once.`);

  return {
    contractVersion: BLUEPRINT_RESULT_CONTRACT_VERSION,
    state: issues.length > 0 ? 'invalid' : domains.length === 0 ? 'empty' : 'valid',
    domains,
    flags,
    weightingComplete: source.weightingComplete === true,
    weightingTotal,
    issues,
  };
}

/** Decimal columns arrive as a string (JSON) or a Decimal object. */
function readTotal(raw: unknown, issues: string[]): number | null {
  if (raw === null || raw === undefined) return null;
  const total = Number(raw);
  if (Number.isFinite(total)) return total;
  issues.push('weightingTotal: expected a number.');
  return null;
}

function list(raw: unknown, path: string, issues: string[], required = false): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw === undefined || raw === null) {
    if (required) issues.push(`${path}: missing.`);
    return [];
  }
  issues.push(`${path}: expected a list.`);
  return [];
}

function readDomain(raw: unknown, index: number, issues: string[]): BlueprintDomain[] {
  const path = `domains[${index}]`;
  if (!isObject(raw)) {
    issues.push(`${path}: expected an object.`);
    return [];
  }
  const code = isText(raw.code) ? raw.code : '';
  const name = isText(raw.name) ? raw.name : '';
  if (!name.trim()) issues.push(`${path}.name: missing.`);

  const inferred = readInferred(raw.inferred);
  const evidence = readStrings(raw.sourceEvidenceRefs, `${path}.sourceEvidenceRefs`, issues);
  const weight = raw.weight ?? raw.weightPct;
  const domain: BlueprintDomain = {
    id: isText(raw.id) && raw.id ? raw.id : `domain-${code || index + 1}`,
    code,
    name,
    inferred,
    ...(isNumber(raw.confidence) ? { confidence: raw.confidence } : {}),
    description: readField(raw.description, `${path}.description`, isText, evidence, issues),
    weight: readField(weight, `${path}.weight`, isNumber, evidence, issues),
    recommendedMockQuestionCount: readField(
      raw.recommendedMockQuestionCount,
      `${path}.recommendedMockQuestionCount`,
      isNumber,
      [],
      issues,
    ),
    topics: readTopics(raw.topics ?? raw.objectives, `${path}.topics`, issues),
    topicsEvidenceIds:
      raw.topicsEvidenceIds === undefined
        ? evidence
        : readStrings(raw.topicsEvidenceIds, `${path}.topicsEvidenceIds`, issues),
    ...extraOf(raw, DOMAIN_KEYS, {
      confidence: isNumber,
      weightPct: () => raw.weight === undefined,
      objectives: () => raw.topics === undefined,
    }),
  };
  const pct = domain.weight.value;
  if (pct !== null && (pct < 0 || pct > 100)) {
    issues.push(`${path}.weight: ${pct} is not between 0 and 100.`);
  }
  return [domain];
}

function readTopics(raw: unknown, path: string, issues: string[]): BlueprintTopic[] {
  return list(raw, path, issues).flatMap((item, i) => {
    const at = `${path}[${i}]`;
    if (!isObject(item)) {
      issues.push(`${at}: expected an object.`);
      return [];
    }
    const title = item.title ?? item.text;
    if (!isText(title)) issues.push(`${at}.title: missing.`);
    const code = isText(item.code) ? item.code : '';
    return [
      {
        id: isText(item.id) && item.id ? item.id : `topic-${code || i + 1}`,
        code,
        title: isText(title) ? title : '',
        inferred: readInferred(item.inferred),
        ...(isNumber(item.confidence) ? { confidence: item.confidence } : {}),
        evidenceIds: readStrings(
          item.evidenceIds ?? item.sourceEvidenceRefs,
          `${at}.evidenceIds`,
          issues,
        ),
        subTopics: readTopics(item.subTopics ?? item.subObjectives, `${at}.subTopics`, issues),
        ...extraOf(item, TOPIC_KEYS, { confidence: isNumber }),
      },
    ];
  });
}

function readFlag(raw: unknown, index: number, issues: string[]): BlueprintFlag[] {
  if (isText(raw)) return [{ type: 'note', message: raw }];
  if (isObject(raw) && isText(raw.message)) {
    return [
      {
        type: isText(raw.type) ? raw.type : 'note',
        message: raw.message,
        ...extraOf(raw, ['type', 'message', 'extra']),
      },
    ];
  }
  issues.push(`flags[${index}]: expected a message.`);
  return [];
}

/** A field object, a plain value, or nothing. A plain value came from an AI provider and nobody has checked it. */
function readField<T extends string | number>(
  raw: unknown,
  path: string,
  isValue: (v: unknown) => v is T,
  evidenceIds: string[],
  issues: string[],
): BlueprintField<T> {
  if (raw === undefined || raw === null) return { state: 'unknown', value: null, evidenceIds: [] };
  if (isValue(raw)) {
    return {
      state: 'known',
      value: raw,
      evidenceIds,
      origin: 'ai-extraction',
      verification: 'unverified',
    };
  }
  if (!isObject(raw)) {
    issues.push(`${path}: unexpected value.`);
    return { state: 'unknown', value: null, evidenceIds: [] };
  }
  const knownState = FIELD_STATES.find((s) => s === raw.state);
  if (!knownState) issues.push(`${path}.state: not a known state.`);
  const value = raw.value ?? null;
  const usable = value === null || isValue(value);
  if (!usable) issues.push(`${path}.value: unexpected value.`);
  if (knownState === 'known' && value === null) {
    issues.push(`${path}.value: missing for a known field.`);
  }
  const text = (key: string) => (isText(raw[key]) ? { [key]: raw[key] } : {});
  return {
    state: knownState ?? 'unknown',
    value: usable ? (value as T | null) : null,
    evidenceIds: readStrings(raw.evidenceIds, `${path}.evidenceIds`, issues),
    ...text('origin'),
    ...text('verification'),
    ...text('verifiedBy'),
    ...text('verifiedAt'),
    ...text('note'),
    ...(isNumber(raw.confidence) ? { confidence: raw.confidence } : {}),
    ...extraOf(raw, FIELD_KEYS, {
      state: () => knownState !== undefined,
      value: () => usable,
      origin: isText,
      verification: isText,
      verifiedBy: isText,
      verifiedAt: isText,
      note: isText,
      confidence: isNumber,
    }),
  };
}

function readStrings(raw: unknown, path: string, issues: string[]): string[] {
  return list(raw, path, issues).filter((item): item is string => {
    if (isText(item)) return true;
    issues.push(`${path}: expected text.`);
    return false;
  });
}

const readInferred = (raw: unknown): boolean | null => (typeof raw === 'boolean' ? raw : null);

/** Everything the contract does not carry elsewhere: unknown properties, and known ones that were not usable. */
function extraOf(
  raw: Json,
  known: string[],
  usable: Record<string, (v: unknown) => boolean> = {},
): { extra?: Json } {
  const kept: Json = isObject(raw.extra) ? { ...raw.extra } : {};
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined || value === null) continue;
    if (!known.includes(key) || (usable[key] && !usable[key](value))) kept[key] = value;
  }
  return Object.keys(kept).length > 0 ? { extra: kept } : {};
}
