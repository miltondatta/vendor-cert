/* Standard Certification examples (Academy initiative · Milestone 8). Runs once, on data saved before collections schema 6:
   adds the two illustrative Standard examinations of the sample data, and gives the two original templates their current
   titles if the Platform Admin never changed them. Every other saved record is left exactly as it was. */

/** Sample-data version before this upgrade. */
export const PRE_EXAMPLES_SEED_VERSION = '4fed90d0633bda0a';
/** Examinations the sample data has in addition to the original ones. */
export const STANDARD_EXAMPLE_IDS: readonly string[] = ['EX-NW-21', 'EX-NW-22'];

const OLD_TITLES: Record<string, string> = { 'BP-PMP': 'PMP examination blueprint', 'BP-CCNA': 'CCNA 200-301 examination blueprint' };
type Row = { id: string; title?: string };

/** Saved examinations plus the examples they don't have. */
export function addStandardExamples<T>(saved: T, seed: unknown): T {
  const rows = saved as Row[];
  const missing = (seed as Row[]).filter((s) => STANDARD_EXAMPLE_IDS.includes(s.id) && !rows.some((r) => r.id === s.id));
  return missing.length ? [...rows, ...structuredClone(missing)] as T : saved;
}
export function updateTemplateTitles<T>(saved: T, seed: unknown): T {
  const rows = saved as Row[]; const old = (r: Row) => !!r.title && OLD_TITLES[r.id] === r.title;
  return rows.some(old) ? rows.map((r) => (old(r) ? { ...r, title: (seed as Row[]).find((s) => s.id === r.id)?.title ?? r.title } : r)) as T : saved;
}
