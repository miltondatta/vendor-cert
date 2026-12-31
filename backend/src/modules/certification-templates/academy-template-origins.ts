import { compareContent, sameDomains, sameSections, type VersionContent } from './template-content';
import {
  hasValue,
  isExamDetail,
  TEMPLATE_FIELD_PATHS,
  TEMPLATE_FIELDS,
  type TemplateFieldPath,
} from './template-fields';

/** What is kept in `frozen_fields`: the same shape for official and Academy versions. */
export interface FieldOrigin {
  state: string;
  origin: string;
  verification: string;
  verifiedOn?: string | null;
}
export type FieldOrigins = Partial<Record<TemplateFieldPath, FieldOrigin>>;
type Based = VersionContent & { version: { fields?: unknown } };

export const fieldsOf = (version: { fields?: unknown }) => (version.fields ?? {}) as FieldOrigins;

/**
 * Who set each value of an Academy's version. A value that still is the
 * official one keeps the official origin, "unknown" and "not disclosed"
 * included. Whatever differs is the Academy's own, so an Academy cannot
 * present its own value as official.
 */
export function academyOrigins(own: VersionContent, official: Based | null): FieldOrigins {
  const changed = new Set<string>(
    official ? compareContent(official, own).changedFields.map((c) => c.field) : [],
  );
  const differs = (path: TemplateFieldPath): boolean => {
    if (!official) return true;
    if (path === 'domains') return !sameDomains(own, official);
    if (path === 'sections') return !sameSections(own, official);
    if (path === 'passingScore') return changed.has(path) || changed.has('passingScoreUnit');
    if (path === 'negativeMarkingEnabled') {
      return changed.has(path) || changed.has('negativeMarkingFraction');
    }
    return changed.has(path);
  };
  return Object.fromEntries(
    TEMPLATE_FIELD_PATHS.flatMap((path) => {
      const theirs = official ? fieldsOf(official.version)[path] : undefined;
      if (!differs(path)) return theirs ? [[path, theirs]] : [];
      const present = hasValue(path, own.version, own.domains, own.sections);
      // Facts about the authority's exam: nothing for an Academy to declare where there is none.
      if (isExamDetail(path) && !present && !theirs) return [];
      return [
        [
          path,
          {
            state: present ? 'known' : 'unknown',
            origin: 'academy_setting',
            verification: 'unverified',
          },
        ],
      ];
    }),
  );
}

/** What differs between two versions, with the origin of each value on both sides. */
export function describeChanges(from: Based, to: Based) {
  const { changedFields, sectionsChanged } = compareContent(from, to);
  const [before, after] = [fieldsOf(from.version), fieldsOf(to.version)];
  /** The unit and the fraction belong to the field they qualify. */
  const owner: Record<string, TemplateFieldPath> = {
    passingScoreUnit: 'passingScore',
    negativeMarkingFraction: 'negativeMarkingEnabled',
    sectionCount: 'sections',
  };
  const originOf = (fields: FieldOrigins, field: string) =>
    fields[owner[field] ?? (field as TemplateFieldPath)] ?? null;
  const weight = (d: Based['domains'][number]) => ({
    name: d.name,
    weightPct: d.weightPct,
    weightMinPct: d.weightMinPct,
    weightMaxPct: d.weightMaxPct,
    officialQuestionCount: d.officialQuestionCount,
    suggestedMockCount: d.suggestedMockCount,
    topics: d.topics.length,
  });
  const old = new Map(from.domains.map((d) => [d.domainKey, d]));
  const kept = new Set(to.domains.map((d) => d.domainKey));
  const plain = (d: Based['domains'][number]) =>
    JSON.stringify(d, (key, v: unknown) => (key === 'id' ? undefined : v));
  return {
    fields: changedFields.map((change) => ({
      ...change,
      label:
        TEMPLATE_FIELDS[owner[change.field] ?? (change.field as TemplateFieldPath)] ?? change.field,
      fromOrigin: originOf(before, change.field),
      toOrigin: originOf(after, change.field),
    })),
    domains: {
      added: to.domains.filter((d) => !old.has(d.domainKey)).map(weight),
      removed: from.domains.filter((d) => !kept.has(d.domainKey)).map(weight),
      changed: to.domains.flatMap((d) => {
        const previous = old.get(d.domainKey);
        return previous && plain(previous) !== plain(d)
          ? [{ from: weight(previous), to: weight(d) }]
          : [];
      }),
      fromOrigin: before.domains ?? null,
      toOrigin: after.domains ?? null,
    },
    sections: sectionsChanged
      ? {
          from: from.sections,
          to: to.sections,
          fromOrigin: before.sections ?? null,
          toOrigin: after.sections ?? null,
        }
      : null,
  };
}
