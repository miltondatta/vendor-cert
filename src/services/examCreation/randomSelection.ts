/* VCS · Random question selection. Picks approved questions from the Academy's banks until the required number is reached,
   spread over the template domains (Standard) or sections (Custom) and mixed evenly over Easy, Medium and Hard. The picks
   become ordinary selected questions, so they can be reviewed, moved and removed like any other. Pure: returns a new Config. */
import { liveVersion, type Difficulty, type Question } from '@/data/domain/vendorQuestions';
import type { Config } from '@/types/vendorExaminations';
import { attachQuestion, domainRows, isBlueprintExam, isEligibleFor, questionDomain, sectionForDomain } from './domainAttachment';
import { poolCandidates } from './questionEligibility';

const LEVELS: Difficulty[] = ['Easy', 'Medium', 'Hard'];
/** One place to fill: a template domain or a section. `need` 0 means that no number is planned. */
type Slot = { id: string; need: number; have: number };

function slotsOf(c: Config, qs: Question[], orgId: string): Slot[] {
  if (isBlueprintExam(c)) return domainRows(c, qs, orgId).filter((r) => r.method === 'manual' && r.required > 0 && sectionForDomain(c, r.domain.id)).map((r) => ({ id: r.domain.id, need: r.required, have: r.attached }));
  const all = c.sections.map((s) => ({ id: s.id, need: s.count, have: c.items.filter((i) => i.sectionId === s.id).length }));
  const planned = all.filter((s) => s.need > 0);
  return planned.length ? planned : all;
}
/** Questions still needed to reach the plan; null when the examination plans no number. */
export function questionsNeeded(c: Config, qs: Question[], orgId: string): number | null {
  const slots = slotsOf(c, qs, orgId);
  if (!isBlueprintExam(c) && !slots.some((s) => s.need > 0)) return null;
  return slots.reduce((a, s) => a + Math.max(0, s.need - s.have), 0);
}
export type RandomOptions = { count: number; bank?: string; unmapped?: boolean; random?: () => number };
/** Approved questions that random selection may use: chosen banks (every bank when none is chosen) and not yet selected. */
export function randomCandidates(c: Config, qs: Question[], orgId: string, o: Pick<RandomOptions, 'bank' | 'unmapped'> = {}): Question[] {
  const mine = qs.filter((q) => q.orgId === orgId); const used = new Set(c.items.map((i) => i.qid));
  const banks = o.bank ? [o.bank] : c.pool.banks.length ? c.pool.banks : [...new Set(mine.map((q) => q.bankId))];
  const slots = isBlueprintExam(c) ? new Set(slotsOf(c, qs, orgId).map((s) => s.id)) : null;
  return poolCandidates({ ...c, pool: { ...c.pool, banks } }, mine).filter((q) => {
    if (used.has(q.id) || !isEligibleFor(c, q, orgId)) return false;
    if (!slots) return true;
    const d = questionDomain(c, q); return d.domainId ? slots.has(d.domainId) : !!o.unmapped;
  });
}
export function pickRandom(c: Config, qs: Question[], orgId: string, o: RandomOptions): Config {
  const random = o.random ?? Math.random; const std = isBlueprintExam(c);
  const left = randomCandidates(c, qs, orgId, o);
  for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
  const level = (q: Question) => liveVersion(q)!.meta.difficulty;
  const byId = new Map(qs.map((q) => [q.id, q]));
  const slots = slotsOf(c, qs, orgId).map((s) => ({ ...s, levels: { Easy: 0, Medium: 0, Hard: 0 } as Record<Difficulty, number> }));
  for (const i of c.items) { const s = slots.find((x) => x.id === (std ? i.domainId : i.sectionId)); const q = byId.get(i.qid); if (s && q && liveVersion(q)) s.levels[level(q)]++; }
  /** Questions a slot can take: those mapped to it first, then questions without one domain (only among its candidates). */
  const fits = (s: Slot) => {
    if (!std) return left;
    const mapped = left.filter((q) => questionDomain(c, q).domainId === s.id); if (mapped.length) return mapped;
    return left.filter((q) => { const d = questionDomain(c, q); return !d.domainId && (!d.candidates.length || d.candidates.includes(s.id)); });
  };
  let out = c;
  for (let n = 0; n < o.count && left.length; n++) {
    // The slot that is furthest behind its plan gets the next question. Template targets are a limit; a Custom section's planned
    // number only guides the spread, so the Academy can ask for more.
    const open = slots.filter((s) => !std || s.have < s.need).sort((a, b) => a.have / (a.need || 1) - b.have / (b.need || 1));
    const slot = open.find((s) => fits(s).length); if (!slot) break;
    const from = fits(slot); const has = LEVELS.filter((l) => from.some((q) => level(q) === l)).sort((a, b) => slot.levels[a] - slot.levels[b]);
    const q = from.find((x) => level(x) === has[0])!;
    if (std) out = attachQuestion(out, q, slot.id, orgId);
    else { const v = liveVersion(q)!; out = { ...out, items: [...out.items, { qid: q.id, v: v.v, sectionId: slot.id, marks: v.meta.marks }] }; }
    slot.have++; slot.levels[level(q)]++; left.splice(left.indexOf(q), 1);
  }
  return out;
}
