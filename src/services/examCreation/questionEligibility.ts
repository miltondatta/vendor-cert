/* Question eligibility for examinations (Examination Management, Milestone 9 rules), moved here unchanged from
   src/features/vendor/examinations/kit.tsx so the blueprint attachment service can use the same rules.
   kit.tsx re-exports every name, so existing imports keep working. Nothing here changes Question Management. */
import { liveVersion, type Difficulty, type Question } from '@/data/domain/vendorQuestions';
import type { Config } from '@/types/vendorExaminations';

export const verOf = (q: Question | undefined, v: number) => q?.versions.find((x) => x.v === v);
/** A pinned question version is usable in an exam only if it was approved (Approved, Published, or a Superseded version that had been approved). */
export const versionOk = (q: Question | undefined, v: number) => { const x = verOf(q, v); return !!x && (x.status === 'Approved' || x.status === 'Published' || (x.status === 'Superseded' && !!x.approved)); };
export const vtext = (q: Question | undefined, v: number, n = 110) => { const x = verOf(q, v); if (!q || !x) return '—'; const c = x.content; const t = (q.type === 'scenario' ? `${c.scenario?.title}: ${c.scenario?.body}` : c.text).replace(/\*\*|__|`/g, ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
export const eligible = (q: Question) => q.status !== 'Archived' && !!liveVersion(q);
/** A pool subject is either a question subject (free text) or a taxonomy item stored as `tax:<id>` (industry, category, subcategory or certification domain). */
export const TAX_SUBJ = 'tax:';
export const subjectHit = (q: Question, s: string) => s.startsWith(TAX_SUBJ) ? [q.industry, q.category, q.subcategory, q.domain].includes(s.slice(TAX_SUBJ.length)) : (liveVersion(q) ?? q.versions[q.versions.length - 1]).meta.subject === s;
export const poolCandidates = (c: Config, qs: Question[]) => qs.filter((q) => c.pool.banks.includes(q.bankId) && eligible(q) && (!c.pool.types.length || c.pool.types.includes(q.type)) && (!c.pool.subjects.length || c.pool.subjects.some((s) => subjectHit(q, s))) && (!c.pool.tags.length || liveVersion(q)!.meta.tags.some((t) => c.pool.tags.includes(t))));
export const poolByDiff = (c: Config, qs: Question[]) => { const p = poolCandidates(c, qs); return (['Easy', 'Medium', 'Hard'] as Difficulty[]).reduce((a, d) => ({ ...a, [d]: p.filter((q) => liveVersion(q)!.meta.difficulty === d).length }), {} as Record<Difficulty, number>); };
