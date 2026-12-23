/* Academy initiative · Milestone 6 · Read-only views of an Academy's questions for one Standard Certification examination:
   question bank overview, filters, and the selection summary. Everything is computed from the existing examination Config,
   Question Management records and banks. Nothing is stored and nothing is copied. */
import { liveVersion, type Bank, type Difficulty, type QStatus, type QType, type Question } from '@/data/domain/vendorQuestions';
import type { Config, SnapshotField } from '@/types/vendorExaminations';
import {
  blueprintTotals, domainIssues, domainPoolCandidates, domainRows, isEligibleFor, itemDomain, mockTotal, officialAllocation, planOf, poolChanges,
  questionDomain, questionProblems, type DomainIssues, type DomainRow, type PoolChanges,
} from './domainAttachment';
import { templateFormats, type TemplateFormats } from './templateFormats';
import { verOf, vtext } from './questionEligibility';

const DIFFS: Difficulty[] = ['Easy', 'Medium', 'Hard'];
/** The version a list shows: the latest approved one, otherwise the latest. */
export const shownVersion = (q: Question) => liveVersion(q) ?? q.versions[q.versions.length - 1];

/* ---------------- filters ---------------- */
export type QuestionFilter = { banks?: string[]; bank?: string; status?: '' | 'eligible' | 'not-eligible' | QStatus; type?: '' | QType; diff?: '' | Difficulty; category?: string; taxDomain?: string; subject?: string; tag?: string; text?: string };
/** The Academy's questions that match the filters. Archived questions appear only when asked for. */
export function filterQuestions(c: Config, qs: Question[], orgId: string, f: QuestionFilter): Question[] {
  const t = f.text?.trim().toLowerCase();
  return qs.filter((q) => {
    if (q.orgId !== orgId) return false;
    if (q.status === 'Archived' && f.status !== 'Archived' && f.status !== 'not-eligible') return false;
    const v = shownVersion(q);
    if (f.bank ? q.bankId !== f.bank : f.banks?.length ? !f.banks.includes(q.bankId) : false) return false;
    if (f.status === 'eligible' ? !isEligibleFor(c, q, orgId) : f.status === 'not-eligible' ? isEligibleFor(c, q, orgId) : f.status ? q.status !== f.status : false) return false;
    return (!f.type || q.type === f.type) && (!f.diff || v.meta.difficulty === f.diff) && (!f.category || [q.industry, q.category, q.subcategory].includes(f.category))
      && (!f.taxDomain || q.domain === f.taxDomain) && (!f.subject || v.meta.subject === f.subject) && (!f.tag || v.meta.tags.includes(f.tag))
      && (!t || `${q.id} ${vtext(q, v.v, 400)} ${v.meta.subject} ${v.meta.topic} ${v.meta.tags.join(' ')}`.toLowerCase().includes(t));
  });
}

/* ---------------- question banks ---------------- */
export type BankRow = { bank: Bank; total: number; approved: number; eligible: number; mapped: number; types: { type: QType; n: number }[]; selected: number };
/** `approved` have an approved version; `eligible` also fit the template formats; `mapped` also belong to a template domain. */
export function bankOverview(c: Config, banks: Bank[], qs: Question[], orgId: string): BankRow[] {
  return banks.filter((b) => b.orgId === orgId).map((bank) => {
    const all = qs.filter((q) => q.bankId === bank.id && q.orgId === orgId);
    const ok = all.filter((q) => isEligibleFor(c, q, orgId));
    const types = new Map<QType, number>(); all.forEach((q) => types.set(q.type, (types.get(q.type) ?? 0) + 1));
    return {
      bank, total: all.length, approved: all.filter((q) => !questionProblems(c, q, orgId).some((p) => p.code !== 'format')).length, eligible: ok.length,
      mapped: ok.filter((q) => questionDomain(c, q).domainId).length, types: [...types].map(([type, n]) => ({ type, n })).sort((a, b) => b.n - a.n),
      selected: all.filter((q) => c.items.some((i) => i.qid === q.id)).length,
    };
  });
}

/* ---------------- selection summary ---------------- */
export type SelectionSummary = {
  /** The Academy's mock total. */
  target: number; manual: number; drawn: number; total: number;
  official: { total: SnapshotField | undefined; allocation: boolean; formats: TemplateFormats };
  domains: DomainRow[];
  formats: { type: QType; selected: number; inPools: number }[];
  difficulty: { level: Difficulty; selected: number; drawn: number }[];
  pools: { row: DomainRow; draw: number; size: number; changes: PoolChanges }[];
  attention: { qid: string; v: number; text: string }[];
  /** Selected questions with no identifiable template domain. */
  unassigned: string[];
  issues: DomainIssues;
};
export function selectionSummary(c: Config, qs: Question[], orgId: string): SelectionSummary {
  const byId = new Map(qs.map((q) => [q.id, q])); const plan = planOf(c);
  const domains = domainRows(c, qs, orgId); const random = domains.filter((r) => r.method === 'random');
  const inPools = random.flatMap((r) => domainPoolCandidates(c, qs, orgId, r.domain.id));
  const own = c.items.map((i) => ({ i, q: byId.get(i.qid) }));
  const types = [...new Set([...own.map((x) => x.q?.type), ...inPools.map((q) => q.type)].filter(Boolean) as QType[])];
  const t = blueprintTotals(c);
  return {
    target: mockTotal(c), manual: c.items.length, drawn: t.draws, total: t.questions,
    official: { total: c.certification?.officialBlueprintSnapshot?.parameters.totalQuestions, allocation: !!officialAllocation(c), formats: templateFormats(c) },
    domains,
    formats: types.map((type) => ({ type, selected: own.filter((x) => x.q?.type === type).length, inPools: inPools.filter((q) => q.type === type).length })).sort((a, b) => b.selected + b.inPools - a.selected - a.inPools),
    difficulty: DIFFS.map((level) => ({ level, selected: own.filter((x) => verOf(x.q, x.i.v)?.meta.difficulty === level).length, drawn: random.reduce((a, r) => a + (plan.pools[r.domain.id]?.diff[level] ?? 0), 0) })),
    pools: random.map((r) => ({ row: r, draw: r.pool!.draw, size: r.poolCandidates, changes: poolChanges(c, qs, orgId, r.domain.id) })),
    attention: own.flatMap(({ i, q }) => questionProblems(c, q, orgId, i.v).map((p) => ({ qid: i.qid, v: i.v, text: p.text }))),
    unassigned: own.filter(({ i, q }) => !itemDomain(c, i, q).domainId).map((x) => x.i.qid),
    issues: domainIssues(c, qs, orgId),
  };
}
