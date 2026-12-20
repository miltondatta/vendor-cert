/* VCS · M13 · Examination environment — demonstration exam configurations and attempt content.
   Question types are the Milestone 8 types; policy fields mirror the Milestone 9 exam configuration (Rules / Scoring / Evaluation).
   Answer keys live here only to simulate evaluation after submission. They are never rendered during an active attempt.
   All content is original sample material. Nothing here is a real exam, timer, autosave or result. */
/* Milestone 3: sample records are loaded from src/data/seed/examination/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */
import { dataset } from '@/services/dataInitialization';
import type { Item, Policy, Profile, Q, Resp } from '@/types/examProfiles';
export type * from '@/types/examProfiles';
import type { QType } from '@/data/domain/vendorQuestions';
import type { Rules, Scoring } from '@/data/domain/vendorExaminations';
import { productOf, sectionCounts, sectionsOf, type Product } from '@/data/domain/candidate';

export const PROFILES: Profile[] = dataset('examination/profiles');
export const profileByEnt = (entId?: string) => PROFILES.find((p) => p.entId === entId);/** Full question list for an attempt: authored items at their numbers, generated sample items elsewhere (content not authored in the prototype). */
export function questionsOf(pr: Profile): Q[] {
  const p = productOf(pr.productId); const counts = sectionCounts(p); const names = sectionsOf(p).map((s) => s.name);
  const secOf = (n: number) => { let acc = 0; for (let i = 0; i < counts.length; i++) { acc += counts[i]; if (n <= acc) return i; } return counts.length - 1; };
  return Array.from({ length: p.questions }, (_, i) => {
    const n = i + 1; const a = pr.authored.find((x) => x.n === n);
    if (a) return { ...a, section: secOf(n) };
    return { n, type: 'mcq', placeholder: true, text: `Sample item ${n} · ${names[secOf(n)]}`, instructions: 'Question content for this number isn’t authored in the prototype. Choose any option to see how answering works.', options: ['Option A', 'Option B', 'Option C', 'Option D'], key: (n * 7) % 4, marks: 1, section: secOf(n) } as Q;
  });
}
export const sectionRanges = (p: Product) => { const c = sectionCounts(p); let s = 0; return c.map((k) => { const r = { from: s + 1, to: s + k }; s += k; return r; }); };export function isAnswered(q: Q, r: Resp | undefined): boolean {
  if (r == null) return false;
  switch (q.type) {
    case 'mcq': case 'scenario': return typeof r === 'number';
    case 'msq': return Array.isArray(r) && r.length > 0;
    case 'tf': return typeof r === 'boolean';
    case 'fib': return Array.isArray(r) && (r as string[]).every((x) => String(x).trim());
    case 'short': case 'essay': return typeof r === 'string' && r.trim().length > 0;
    case 'match': return typeof r === 'object' && !Array.isArray(r) && (q.pairs ?? []).every((p) => (r as Record<string, string>)[p.id]);
    case 'order': return Array.isArray(r) && r.length === (q.order ?? []).length;
  }
}
/** Credit 0..1 for one objective response, following the configured scoring. Manual items return null until reviewed. */
export function creditOf(q: Q, r: Resp | undefined, sc: Profile['scoring']): number | null {
  if (q.manual) return null;
  if (!isAnswered(q, r)) return 0;
  switch (q.type) {
    case 'mcq': case 'scenario': return r === q.key ? 1 : 0;
    case 'tf': return r === q.key ? 1 : 0;
    case 'msq': { const k = q.key as number[]; const s = r as number[]; if (sc.msq === 'all-or-nothing' || !sc.partial) return s.length === k.length && k.every((x) => s.includes(x)) ? 1 : 0; const good = s.filter((x) => k.includes(x)).length, bad = s.length - good; return Math.max(0, (good - bad) / k.length); }
    case 'fib': return (q.key as string[]).every((k, i) => (r as string[])[i].trim().toLowerCase() === k) ? 1 : 0;
    case 'match': { const k = q.key as Record<string, string>; return Object.keys(k).every((x) => (r as Record<string, string>)[x] === k[x]) ? 1 : 0; }
    case 'order': return (q.key as string[]).every((x, i) => (r as string[])[i] === x) ? 1 : 0;
    default: return 0;
  }
}
export const fmtClock = (s: number) => { const t = Math.max(0, Math.floor(s)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };
export const timeWords = (s: number) => { const t = Math.max(0, Math.round(s)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60; return [h && `${h} h`, m && `${m} min`, !h && x && `${x} s`].filter(Boolean).join(' ') || '0 s'; };
/** Low-time thresholds: warning at 10% of the duration (max 10 min), critical at the last 2 minutes. */
export const timeState = (remaining: number, total: number) => remaining <= 0 ? 'expired' : remaining <= 120 ? 'critical' : remaining <= Math.min(600, total * 0.1) ? 'warning' : 'normal';
export const NAV_TEXT: Record<Policy['navigation'], string> = dataset('examination/nav-text');
export const PROD_NOTE = 'In the live service, the server’s clock is authoritative for exam time and every answer is saved on the server. This prototype simulates both in your browser.';
