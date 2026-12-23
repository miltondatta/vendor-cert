/* Academy initiative · Milestone 6 · Question formats of a Standard Examination Template.
   Reads the official format names in the examination's template snapshot and lists the Question Management types that
   are equivalent. Names come from the authority, so they are matched by wording. Nothing is assumed when the authority
   doesn't disclose the formats: every question type stays selectable and the screen says so. */
import type { QType } from '@/types/vendorQuestions';
import type { Config } from '@/types/vendorExaminations';

const NO_EQUIVALENT = /graphic|point and click|hot ?spot|pull-?down|performance|simulation|\blabs?\b|testlet|audio|video/i;
const RULES: [RegExp, QType[]][] = [
  [/case|scenario/i, ['scenario']],
  [/true|false/i, ['tf']],
  [/fill|blank/i, ['fib']],
  [/short/i, ['short']],
  [/essay|written/i, ['essay']],
  [/drag/i, ['match', 'order']],
  [/match/i, ['match']],
  [/order|sequenc/i, ['order']],
  [/multiple.?(response|answer|select)/i, ['msq']],
  [/single/i, ['mcq']],
  // “Multiple choice” alone doesn't say whether one or several answers are expected, so both are accepted.
  [/choice/i, ['mcq', 'msq']],
];
/** Question types equivalent to one official format name. Empty when Question Management has none. */
export const typesOfFormat = (name: string): QType[] => (NO_EQUIVALENT.test(name) ? [] : RULES.find(([r]) => r.test(name))?.[1] ?? []);

export type TemplateFormats = {
  /** False when the authority doesn't disclose the formats, or they still need verification. */
  disclosed: boolean;
  official: { name: string; types: QType[] }[];
  /** Types that can be selected. `null` means the template sets no usable restriction. */
  types: QType[] | null;
};
export function templateFormats(c: Config): TemplateFormats {
  const f = c.certification?.officialBlueprintSnapshot?.rules?.questionFormats;
  const names = f?.state === 'known' && Array.isArray(f.value) ? (f.value as unknown[]).map(String) : [];
  const official = names.map((name) => ({ name, types: typesOfFormat(name) }));
  const types = [...new Set(official.flatMap((x) => x.types))];
  return { disclosed: names.length > 0, official, types: types.length ? types : null };
}
export const formatAllowed = (c: Config, t: QType) => { const f = templateFormats(c).types; return !f || f.includes(t); };
