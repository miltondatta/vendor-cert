/* Blueprint initiative · Milestone 3 · Vendor-owned question attachment per blueprint domain.
   The blueprint supplies domains and weights only. Every question comes from the vendor organization's own Question
   Management records and must pass the existing examination eligibility rules (approved version, not archived or
   rejected, same organization). Nothing here creates, edits or approves questions.
   All functions are pure: they read a Config and the vendor's questions and return a new Config or a report. */
import { liveVersion, type Difficulty, type Question, type QType } from '@/data/domain/vendorQuestions';
import { TAX } from '@/data/domain/vendorIdentity';
import type { Config, DomainMethod, DomainPlan, Item, Pool, SnapshotDomain } from '@/types/vendorExaminations';
import { TAX_SUBJ, poolCandidates, subjectHit, versionOk } from './questionEligibility';
import { allocate, officialNumber } from './createExamFromBlueprint';

const DIFFS: Difficulty[] = ['Easy', 'Medium', 'Hard'];
export const EMPTY_PLAN: DomainPlan = { overrides: {}, methods: {}, pools: {}, mapping: {}, questionDomains: {} };
export const emptyPool = (draw = 0): Pool => ({ banks: [], subjects: [], tags: [], types: [], draw, diff: { Easy: 0, Medium: 0, Hard: 0 }, method: 'per-attempt', subjectDist: {} });

/* ---------------- basics ---------------- */
export const isBlueprintExam = (c: Config) => c.certification?.creationMode === 'standard' && !!c.certification.officialBlueprintSnapshot && !!c.certification.mockConfigurationOverrides;
export const planOf = (c: Config): DomainPlan => ({ ...EMPTY_PLAN, ...(c.certification?.domainPlan ?? {}) });
/** Blueprint domains included in this examination (all for full-length and short practice; the selected ones for domain practice). */
export function includedDomains(c: Config): SnapshotDomain[] {
  const s = c.certification?.officialBlueprintSnapshot; const ov = c.certification?.mockConfigurationOverrides;
  return s && ov ? s.domains.filter((d) => ov.domainIds.includes(d.id)) : [];
}
export const domainLabel = (d: SnapshotDomain) => `${d.code} ${d.name}`.trim();
export const methodOf = (c: Config, domainId: string): DomainMethod => planOf(c).methods[domainId] ?? 'manual';

/** Section that holds a domain's questions: its own section in domain-based practice, otherwise the single section. */
export function sectionForDomain(c: Config, domainId: string): string | null {
  const sd = c.certification?.mockConfigurationOverrides?.sectionDomains ?? {};
  if (Object.keys(sd).length) return Object.keys(sd).find((k) => sd[k] === domainId && c.sections.some((s) => s.id === k)) ?? null;
  return c.sections[0]?.id ?? null;
}
export const domainOfSection = (c: Config, sectionId: string) => c.certification?.mockConfigurationOverrides?.sectionDomains?.[sectionId] ?? null;

/** Same eligibility rules as Examination Management, plus organization ownership: approved version, not archived or rejected. */
export const isAttachable = (q: Question | undefined, orgId: string): boolean => !!q && q.orgId === orgId && q.status !== 'Archived' && q.status !== 'Rejected' && !!liveVersion(q);

/* ---------------- mapping ---------------- */
export type QuestionDomain = { domainId: string | null; via: 'explicit' | 'rule' | 'none' | 'ambiguous'; candidates: string[] };
/** Domains whose mapping rules match a question's metadata (subject, or industry/category/subcategory/certification domain). */
export function ruleDomains(c: Config, q: Question): string[] {
  const m = planOf(c).mapping;
  return includedDomains(c).filter((d) => (m[d.id] ?? []).some((s) => subjectHit(q, s))).map((d) => d.id);
}
/** The blueprint domain of a question from its metadata: an explicit mapping first, then exactly one matching rule. Never guessed. */
export function questionDomain(c: Config, q: Question): QuestionDomain {
  const explicit = planOf(c).questionDomains[q.id];
  if (explicit && includedDomains(c).some((d) => d.id === explicit)) return { domainId: explicit, via: 'explicit', candidates: [explicit] };
  const r = ruleDomains(c, q);
  if (r.length === 1) return { domainId: r[0], via: 'rule', candidates: r };
  return { domainId: null, via: r.length ? 'ambiguous' : 'none', candidates: r };
}
export type ItemDomain = { domainId: string | null; via: 'attached' | 'section' | QuestionDomain['via'] };
/** Domain an attached question counts toward: where it was attached, else its section's domain, else its question mapping. */
export function itemDomain(c: Config, i: Item, q: Question | undefined): ItemDomain {
  if (i.domainId) return { domainId: i.domainId, via: 'attached' };
  const sd = domainOfSection(c, i.sectionId);
  if (sd) return { domainId: sd, via: 'section' };
  if (!q) return { domainId: null, via: 'none' };
  const qd = questionDomain(c, q);
  return { domainId: qd.domainId, via: qd.via };
}

/** Name of a mapping rule for display. */
export const ruleLabel = (s: string) => {
  if (!s.startsWith(TAX_SUBJ)) return s;
  const id = s.slice(TAX_SUBJ.length); const out: string[] = []; let n = TAX.find((t) => t.id === id);
  while (n) { out.unshift(n.name); n = n.parentId ? TAX.find((t) => t.id === n!.parentId) : undefined; }
  return out.join(' › ') || id;
};

const STOP = new Set(['and', 'the', 'for', 'with', 'network', 'management', 'services', 'service', 'access', 'operations', 'fundamentals', 'environment']);
const words = (t: string) => t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));
export type MappingSuggestion = { domainId: string; rule: string; label: string; questions: number };
/** Suggestions only: question subjects or taxonomy domains whose names share a distinctive word with a blueprint domain.
    The vendor accepts or ignores each one; nothing is mapped automatically. */
export function suggestMappings(c: Config, qs: Question[], orgId: string): MappingSuggestion[] {
  const mine = qs.filter((q) => isAttachable(q, orgId));
  const plan = planOf(c);
  const rules = new Map<string, string>();
  mine.forEach((q) => { const lv = liveVersion(q)!; rules.set(lv.meta.subject, lv.meta.subject); if (q.domain) rules.set(`${TAX_SUBJ}${q.domain}`, ruleLabel(`${TAX_SUBJ}${q.domain}`)); });
  const out: MappingSuggestion[] = [];
  includedDomains(c).forEach((d) => {
    const dw = new Set(words(d.name));
    rules.forEach((label, rule) => {
      if ((plan.mapping[d.id] ?? []).includes(rule)) return;
      const lw = words(label.split(' › ').pop() ?? label);
      if (!lw.some((w) => dw.has(w) || [...dw].some((x) => x.startsWith(w) || w.startsWith(x)))) return;
      out.push({ domainId: d.id, rule, label, questions: mine.filter((q) => subjectHit(q, rule)).length });
    });
  });
  return out;
}

/* ---------------- distribution ---------------- */
export type DomainRow = {
  domain: SnapshotDomain; officialWeight: number | null;
  /** Share of the mock total from the official weights (deterministic largest-remainder rounding). */
  planned: number; required: number; overridden: boolean; method: DomainMethod;
  /** Approved questions in the vendor's banks mapped to this domain. */
  available: number; attached: number; remaining: number; shortage: number;
  pool: Pool | null; poolCandidates: number; sectionId: string | null;
};

export function plannedCounts(c: Config): Record<string, number> {
  const ov = c.certification?.mockConfigurationOverrides; if (!ov) return {};
  return allocate(includedDomains(c).map((d) => ({ id: d.id, w: officialNumber(d.weight) ?? 0 })), ov.questionCount.value);
}
export const mockTotal = (c: Config) => c.certification?.mockConfigurationOverrides?.questionCount.value ?? 0;

export function domainPoolCandidates(c: Config, qs: Question[], orgId: string, domainId: string): Question[] {
  const pool = planOf(c).pools[domainId]; if (!pool) return [];
  return poolCandidates({ ...c, pool }, qs).filter((q) => isAttachable(q, orgId) && questionDomain(c, q).domainId === domainId);
}

export function domainRows(c: Config, qs: Question[], orgId: string): DomainRow[] {
  const plan = planOf(c); const planned = plannedCounts(c);
  const byId = new Map(qs.map((q) => [q.id, q]));
  return includedDomains(c).map((d) => {
    const method = plan.methods[d.id] ?? 'manual';
    const required = plan.overrides[d.id] ?? planned[d.id] ?? 0;
    const available = qs.filter((q) => isAttachable(q, orgId) && questionDomain(c, q).domainId === d.id).length;
    const pool = method === 'random' ? plan.pools[d.id] ?? emptyPool(required) : null;
    const cand = method === 'random' ? domainPoolCandidates(c, qs, orgId, d.id).length : 0;
    const attached = method === 'random' ? Math.min(pool!.draw, cand) : c.items.filter((i) => itemDomain(c, i, byId.get(i.qid)).domainId === d.id).length;
    return {
      domain: d, officialWeight: officialNumber(d.weight), planned: planned[d.id] ?? 0, required, overridden: plan.overrides[d.id] !== undefined, method,
      available, attached, remaining: Math.max(0, required - attached), shortage: Math.max(0, required - (method === 'random' ? cand : available)),
      pool, poolCandidates: cand, sectionId: sectionForDomain(c, d.id),
    };
  });
}

/** Question and mark totals of a Standard Certification examination: attached questions plus randomized domain draws. */
export function blueprintTotals(c: Config) {
  const plan = planOf(c);
  const draws = includedDomains(c).filter((d) => (plan.methods[d.id] ?? 'manual') === 'random').reduce((a, d) => a + (plan.pools[d.id]?.draw ?? 0), 0);
  return { questions: c.items.length + draws, marks: c.items.reduce((a, b) => a + b.marks, 0) + draws, draws };
}

/** Questions and marks a section delivers: its attached questions, plus the pool draw when the section is a randomized
    blueprint domain (domain-based practice). Each drawn question counts one mark, as in blueprintTotals. */
export function sectionTotals(c: Config, sectionId: string) {
  const its = c.items.filter((i) => i.sectionId === sectionId);
  const d = isBlueprintExam(c) ? domainOfSection(c, sectionId) : null;
  const draw = d && methodOf(c, d) === 'random' ? planOf(c).pools[d]?.draw ?? 0 : 0;
  return { questions: its.length + draw, marks: its.reduce((a, b) => a + b.marks, 0) + draw, draw };
}

/* ---------------- edits (pure) ---------------- */
const withPlan = (c: Config, f: (p: DomainPlan) => DomainPlan): Config => (c.certification ? { ...c, certification: { ...c.certification, domainPlan: f(planOf(c)) } } : c);
export const setOverride = (c: Config, d: string, n: number | null) => withPlan(c, (p) => { const o = { ...p.overrides }; if (n === null) delete o[d]; else o[d] = Math.max(0, Math.floor(n)); return { ...p, overrides: o }; });
export const resetOverrides = (c: Config) => withPlan(c, (p) => ({ ...p, overrides: {} }));
export function setMethod(c: Config, d: string, m: DomainMethod): Config {
  const required = domainRows(c, [], '').find((r) => r.domain.id === d)?.required ?? 0;
  return withPlan(c, (p) => ({ ...p, methods: { ...p.methods, [d]: m }, pools: m === 'random' && !p.pools[d] ? { ...p.pools, [d]: emptyPool(required) } : p.pools }));
}
export const setPool = (c: Config, d: string, pool: Pool) => withPlan(c, (p) => ({ ...p, pools: { ...p.pools, [d]: pool } }));
/** Sets mapping rules and mirrors them into the matching domain-based scoring domains (same ids), so scoring uses the same map. */
export function setMapping(c: Config, d: string, rules: string[]): Config {
  const x = withPlan(c, (p) => ({ ...p, mapping: { ...p.mapping, [d]: [...new Set(rules)] } }));
  return { ...x, evaluation: { ...x.evaluation, domains: x.evaluation.domains.map((e) => (e.id === d ? { ...e, subjects: [...new Set(rules)] } : e)) } };
}
export const setQuestionDomain = (c: Config, qid: string, d: string | null) => withPlan(c, (p) => { const q = { ...p.questionDomains }; if (d) q[qid] = d; else delete q[qid]; return { ...p, questionDomains: q }; });

export class AttachmentError extends Error {}
/** Attaches an approved question of the vendor's own organization to a blueprint domain, pinned to its approved version. */
export function attachQuestion(c: Config, q: Question, domainId: string, orgId: string): Config {
  if (!isAttachable(q, orgId)) throw new AttachmentError(`${(q as Question).id} can’t be attached: only approved questions of your organization that are not archived or rejected can be used.`);
  if (c.items.some((i) => i.qid === q.id)) throw new AttachmentError(`${q.id} is already in this examination.`);
  if (!includedDomains(c).some((d) => d.id === domainId)) throw new AttachmentError('That domain is not part of this examination.');
  if (methodOf(c, domainId) === 'random') throw new AttachmentError('This domain uses a randomized pool. Switch it to manual selection to attach questions.');
  const qd = questionDomain(c, q);
  if (qd.domainId && qd.domainId !== domainId) throw new AttachmentError(`${q.id} is mapped to another domain. Change its mapping first.`);
  const sid = sectionForDomain(c, domainId); if (!sid) throw new AttachmentError('No section holds this domain. Re-apply the mock settings.');
  const v = liveVersion(q)!;
  return { ...c, items: [...c.items, { qid: q.id, v: v.v, sectionId: sid, marks: v.meta.marks, domainId }] };
}
export const detachQuestion = (c: Config, qid: string): Config => ({ ...c, items: c.items.filter((i) => i.qid !== qid) });

/* ---------------- validation ---------------- */
/** `count`: unmet requirements per domain and invalid randomized pools. `errors`: eligibility, duplicates and mapping. */
export type DomainIssues = { count: string[]; errors: string[]; warnings: string[] };
export function domainIssues(c: Config, qs: Question[], orgId: string): DomainIssues {
  const errors: string[] = []; const warnings: string[] = []; const count: string[] = [];
  if (!isBlueprintExam(c)) return { count, errors, warnings };
  const byId = new Map(qs.map((q) => [q.id, q]));
  const inc = new Set(includedDomains(c).map((d) => d.id));
  const name = (d: string) => { const x = includedDomains(c).find((y) => y.id === d); return x ? domainLabel(x) : d; };
  // Duplicates.
  const seen = new Map<string, number>(); c.items.forEach((i) => seen.set(i.qid, (seen.get(i.qid) ?? 0) + 1));
  const dup = [...seen].filter(([, n]) => n > 1).map(([id]) => id);
  if (dup.length) errors.push(`Duplicate questions: ${dup.join(', ')}.`);
  // Eligibility and mapping of attached questions.
  c.items.forEach((i) => {
    const q = byId.get(i.qid);
    if (!q || q.orgId !== orgId) errors.push(`${i.qid} is not a question of your organization.`);
    else if (!versionOk(q, i.v) || q.status === 'Archived' || q.status === 'Rejected') errors.push(`${i.qid} v${i.v} is not an approved, active question version.`);
    const it = itemDomain(c, i, q);
    if (!it.domainId) errors.push(`${i.qid} is not mapped to a blueprint domain${it.via === 'ambiguous' ? ' (its metadata matches more than one domain)' : ''}. Map it in Blueprint domains.`);
    else if (!inc.has(it.domainId)) errors.push(`${i.qid} is attached to a domain that is not part of this examination.`);
    else {
      const qd = q ? questionDomain(c, q) : null;
      if (qd?.domainId && qd.domainId !== it.domainId) errors.push(`${i.qid} is attached to ${name(it.domainId)} but its mapping says ${name(qd.domainId)}.`);
      const sd = domainOfSection(c, i.sectionId);
      if (sd && sd !== it.domainId) errors.push(`${i.qid} is attached to ${name(it.domainId)} but sits in the section for ${name(sd)}.`);
      if (methodOf(c, it.domainId) === 'random') errors.push(`${i.qid} is attached manually to ${name(it.domainId)}, which uses a randomized pool. Remove it or switch the domain to manual selection.`);
    }
  });
  // Per-domain requirements.
  const rows = domainRows(c, qs, orgId);
  rows.forEach((r) => {
    const n = domainLabel(r.domain);
    if (r.method === 'random' && r.pool) {
      const p = r.pool; const cand = domainPoolCandidates(c, qs, orgId, r.domain.id);
      if (!p.banks.length) count.push(`${n}: choose at least one source question bank for the randomized pool.`);
      if (p.draw <= 0) count.push(`${n}: set how many questions to draw.`);
      if (cand.length < p.draw) count.push(`${n}: ${cand.length} eligible questions for a draw of ${p.draw}.`);
      const diffSum = DIFFS.reduce((a, d) => a + p.diff[d], 0);
      if (diffSum !== p.draw) count.push(`${n}: difficulty distribution (${diffSum}) doesn’t match the draw (${p.draw}).`);
      DIFFS.forEach((d) => { const have = cand.filter((q) => liveVersion(q)!.meta.difficulty === d).length; if (have < p.diff[d]) count.push(`${n}: ${d} ${p.diff[d]} required, ${have} eligible.`); });
      if (p.draw !== r.required) warnings.push(`${n}: the pool draws ${p.draw} but the domain requires ${r.required}.`);
    }
    if (r.attached < r.required) count.push(`${n}: ${r.attached} of ${r.required} required questions ${r.method === 'random' ? 'available in the pool' : 'attached'}.`);
    if (r.method === 'manual' && r.attached > r.required) warnings.push(`${n}: ${r.attached} attached, ${r.required} required.`);
    if (r.shortage > 0) warnings.push(`${n}: only ${r.method === 'random' ? r.poolCandidates : r.available} approved questions are mapped to this domain; ${r.required} are required.`);
  });
  const sumReq = rows.reduce((a, r) => a + r.required, 0);
  if (sumReq !== mockTotal(c)) warnings.push(`Domain requirements add up to ${sumReq}; the mock settings say ${mockTotal(c)} questions.`);
  // Planned question types per section (existing section plan).
  c.sections.forEach((s) => {
    Object.entries(s.types).forEach(([t, n]) => {
      if (!n) return;
      const have = c.items.filter((i) => i.sectionId === s.id && byId.get(i.qid)?.type === (t as QType)).length;
      if (have < n) warnings.push(`${s.name}: ${n} ${t} questions planned, ${have} attached.`);
    });
  });
  return { count: [...new Set(count)], errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

/* ---------------- preview helpers ---------------- */
/** Attached questions plus a deterministic sample of each randomized domain's draw (first eligible questions by id). */
export function previewItems(c: Config, qs: Question[], orgId: string): Item[] {
  const plan = planOf(c);
  const drawn = includedDomains(c).filter((d) => (plan.methods[d.id] ?? 'manual') === 'random').flatMap((d) => {
    const sid = sectionForDomain(c, d.id) ?? c.sections[0]?.id ?? 's1';
    return domainPoolCandidates(c, qs, orgId, d.id).sort((a, b) => a.id.localeCompare(b.id)).slice(0, plan.pools[d.id]?.draw ?? 0)
      .map((q) => { const v = liveVersion(q)!; return { qid: q.id, v: v.v, sectionId: sid, marks: v.meta.marks, domainId: d.id }; });
  });
  const order = new Map(c.sections.map((s, i) => [s.id, i]));
  return [...c.items, ...drawn].sort((a, b) => (order.get(a.sectionId) ?? 0) - (order.get(b.sectionId) ?? 0));
}
/** Question banks that supply this examination: banks of attached questions and of randomized pools. */
export function bankSources(c: Config, qs: Question[]): string[] {
  const plan = planOf(c);
  const fromItems = c.items.map((i) => qs.find((q) => q.id === i.qid)?.bankId).filter(Boolean) as string[];
  const fromPools = includedDomains(c).filter((d) => plan.methods[d.id] === 'random').flatMap((d) => plan.pools[d.id]?.banks ?? []);
  return [...new Set([...fromItems, ...fromPools])];
}
