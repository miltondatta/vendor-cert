/* Template version immutability (Academy initiative · Milestone 3). Pure functions.
   A Published or Superseded version never changes: not its structure, rules, domains, weights or source evidence.
   Only its status may move from Published to Superseded, and its change history may grow. Any other change needs a new
   draft version (createVersion). */
import type { BlueprintVersion, CertificationBlueprint } from '@/types/certifications';

export const isLocked = (v: Pick<BlueprintVersion, 'status'>) => v.status === 'Published' || v.status === 'Superseded';

/** Stable text of a value: key order and undefined fields don't matter. */
const canon = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)) ?? '';
const locked = (v: BlueprintVersion) => {
  const { status: _s, updatedAt: _u, history: _h, verification: { decisions: _d, ...verification }, ...content } = v;
  return canon({ ...content, verification });
};

/** What would break immutability if `prev` were replaced by `next`. Empty when the change is allowed. */
export function immutabilityViolations(prev: CertificationBlueprint, next: CertificationBlueprint | undefined): string[] {
  return prev.versions.filter(isLocked).flatMap((v) => {
    const n = next?.versions.find((x) => x.id === v.id);
    if (!n) return [`${v.label} is ${v.status.toLowerCase()} and cannot be removed.`];
    if (n.status !== v.status && !(v.status === 'Published' && n.status === 'Superseded')) return [`${v.label} cannot move from ${v.status} to ${n.status}.`];
    return locked(v) === locked(n) ? [] : [`${v.label} is ${v.status.toLowerCase()} and cannot be changed. Create a new version instead.`];
  });
}
