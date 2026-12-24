/* Blueprint initiative · Milestone 3 · Academy-owned question attachment per blueprint domain.
   The blueprint supplies domains and weights only. Every question comes from the Academy's own Question
   Management records and must pass the existing examination eligibility rules (approved version, not archived or
   rejected, same organization). Nothing here creates, edits or approves questions.
   All functions are pure: they read a Config and the Academy's questions and return a new Config or a report. */
import { liveVersion, type Difficulty, type Question, type QType } from '@/data/domain/vendorQuestions';
import { TAX } from '@/data/domain/vendorIdentity';
import type { Config, DomainMethod, DomainPlan, Item, Pool, PoolPin, SnapshotDomain } from '@/types/vendorExaminations';
import { TAX_SUBJ, poolCandidates, subjectHit, verOf, versionOk } from './questionEligibility';
import { formatAllowed, templateFormats } from './templateFormats';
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

/** A question as it was at one pinned version, for reading only: the existing eligibility and mapping rules then judge that
    version instead of the latest one. The question record itself is never changed. */
export const asPinned = (q: Question, v: number): Question => { const x = verOf(q, v); return x ? { ...q, versions: [{ ...x, status: x.status === 'Superseded' && x.approved ? 'Approved' : x.status }] } : q; };

/* ---------------- eligibility with reasons (Academy initiative · Milestone 6) ---------------- */
export type ProblemCode = 'missing' | 'owner' | 'archived' | 'rejected' | 'version' | 'format' | 'duplicate' | 'domain' | 'mapping' | 'pool';
export type QuestionProblem = { code: ProblemCode; text: string };
/** Why a question can't be used in this examination at all: ownership, approval, version and template formats.
    Without `v` the latest approved version is judged; with `v`, that pinned version. */
export function questionProblems(c: Config, q: Question | undefined, orgId: string, v?: number): QuestionProblem[] {
  if (!q) return [{ code: 'missing', text: 'This question no longer exists in Question Management.' }];
  // Nothing about another Academy's question is described.
  if (q.orgId !== orgId) return [{ code: 'owner', text: 'This isn’t a question of your organization.' }];
  const out: QuestionProblem[] = [];
  if (q.status === 'Archived') out.push({ code: 'archived', text: 'Archived questions can’t be used.' });
  else if (q.status === 'Rejected') out.push({ code: 'rejected', text: 'Rejected questions can’t be used.' });
  else if (v === undefined ? !liveVersion(q) : !versionOk(q, v)) out.push({ code: 'version', text: v === undefined ? `No approved version yet (${q.status.toLowerCase()}). It needs approval in Question Management.` : `Version ${v} is not an approved version.` });
  if (!formatAllowed(c, q.type)) out.push({ code: 'format', text: `The template doesn’t use this question format. Official formats: ${templateFormats(c).official.map((f) => f.name).join(', ')}.` });
  return out;
}
export const isEligibleFor = (c: Config, q: Question | undefined, orgId: string) => !questionProblems(c, q, orgId).length;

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
  const qd = questionDomain(c, asPinned(q, i.v));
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
    The Academy accepts or ignores each one; nothing is mapped automatically. */
export function suggestMappings(c: Config, qs: Question[], orgId: string): MappingSuggestion[] {
  const mine = qs.filter((q) => isEligibleFor(c, q, orgId));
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
  /** Official question count of the domain, only where the authority defines one. */
  officialCount: number | null;
  /** Share of the mock total from the official weights (deterministic largest-remainder rounding). A recommendation, unless
      the authority defines the allocation. */
  planned: number; required: number; overridden: boolean; method: DomainMethod;
  /** Approved questions in the Academy's banks mapped to this domain. */
  available: number; attached: number; remaining: number; shortage: number;
  pool: Pool | null; poolCandidates: number; sectionId: string | null;
};

/** Official questions per domain. Only for a full-length mock, and only when the authority defines every domain's count and
    they add up to the examination total. A weight alone is never turned into an official count. */
export function officialAllocation(c: Config): Record<string, number> | null {
  const ov = c.certification?.mockConfigurationOverrides; const ds = includedDomains(c);
  if (ov?.format !== 'full' || !ds.length) return null;
  const n = ds.map((d) => officialNumber(d.questionAllocation));
  if (n.some((x) => x === null) || n.reduce<number>((a, b) => a + (b ?? 0), 0) !== ov.questionCount.value) return null;
  return Object.fromEntries(ds.map((d, i) => [d.id, n[i]!]));
}
export function plannedCounts(c: Config): Record<string, number> {
  const ov = c.certification?.mockConfigurationOverrides; if (!ov) return {};
  const official = officialAllocation(c); if (official) return official;
  return allocate(includedDomains(c).map((d) => ({ id: d.id, w: officialNumber(d.weight) ?? 0 })), ov.questionCount.value);
}
export const mockTotal = (c: Config) => c.certification?.mockConfigurationOverrides?.questionCount.value ?? 0;

/* ---------------- randomized pools ---------------- */
/** Questions a domain's pool settings select, judged at their pinned version when `pinned` has one, otherwise at the latest
    approved version. Uses the existing pool rules (banks, subjects, tags, types), ownership, mapping and template formats. */
function resolvePool(c: Config, qs: Question[], orgId: string, domainId: string, pinned: PoolPin['members'] = []): Question[] {
  const pool = planOf(c).pools[domainId]; if (!pool) return [];
  const at = new Map(pinned.map((m) => [m.qid, m.v]));
  const views = qs.filter((q) => q.orgId === orgId).map((q) => { const v = at.get(q.id); return v !== undefined && versionOk(q, v) ? asPinned(q, v) : q; });
  return poolCandidates({ ...c, pool }, views).filter((q) => isEligibleFor(c, q, orgId) && questionDomain(c, q).domainId === domainId);
}
/** Eligible questions of a domain's pool. When the pool's versions are recorded, exactly those versions are returned.
    `delivery` also keeps recorded versions whose question was archived later, so a published examination doesn't change. */
export function domainPoolCandidates(c: Config, qs: Question[], orgId: string, domainId: string, delivery = false): Question[] {
  const pin = planOf(c).poolPins?.[domainId];
  if (!pin) return resolvePool(c, qs, orgId, domainId);
  const byId = new Map(qs.map((q) => [q.id, q]));
  return pin.members.flatMap((m) => { const q = byId.get(m.qid); if (!q || q.orgId !== orgId || !verOf(q, m.v)) return []; return delivery || !questionProblems(c, q, orgId, m.v).length ? [asPinned(q, m.v)] : []; });
}
const poolKey = (c: Config, domainId: string) => { const p = planOf(c); const { banks, subjects, tags, types } = p.pools[domainId]; return JSON.stringify([banks, subjects, tags, types, includedDomains(c).map((d) => [d.id, p.mapping[d.id] ?? []]), Object.entries(p.questionDomains).sort()]); };
const randomDomains = (c: Config) => includedDomains(c).filter((d) => methodOf(c, d.id) === 'random' && planOf(c).pools[d.id]).map((d) => d.id);
const toMembers = (xs: Question[]) => xs.map((q) => ({ qid: q.id, v: liveVersion(q)!.v }));
/** Records the question versions of every randomized pool. A pool is resolved again only when its own settings or the
    mapping changed, and then the versions already recorded are kept. Later edits in Question Management change nothing. */
export function pinPools(c: Config, qs: Question[], orgId: string): Config {
  if (!isBlueprintExam(c)) return c;
  const old = planOf(c).poolPins ?? {}; const ids = randomDomains(c);
  const same = ids.length === Object.keys(old).length && ids.every((d) => old[d]?.key === poolKey(c, d));
  if (same) return c;
  return withPlan(c, (p) => ({ ...p, poolPins: Object.fromEntries(ids.map((d) => { const key = poolKey(c, d); return [d, old[d]?.key === key ? old[d] : { key, members: toMembers(resolvePool(c, qs, orgId, d, old[d]?.members)) }]; })) }));
}
export type PoolChanges = { added: string[]; newer: { qid: string; from: number; to: number }[]; unavailable: { qid: string; v: number; reason: string }[] };
/** What changed in Question Management since a pool's versions were recorded. Reported only; nothing is applied. */
export function poolChanges(c: Config, qs: Question[], orgId: string, domainId: string): PoolChanges {
  const pin = planOf(c).poolPins?.[domainId]; const out: PoolChanges = { added: [], newer: [], unavailable: [] };
  if (!pin) return out;
  const has = new Set(pin.members.map((m) => m.qid));
  out.added = resolvePool(c, qs, orgId, domainId, pin.members).filter((q) => !has.has(q.id)).map((q) => q.id);
  pin.members.forEach((m) => {
    const q = qs.find((x) => x.id === m.qid); const bad = questionProblems(c, q, orgId, m.v)[0];
    if (bad) out.unavailable.push({ ...m, reason: bad.text });
    else { const lv = liveVersion(q!); if (lv && lv.v > m.v) out.newer.push({ qid: m.qid, from: m.v, to: lv.v }); }
  });
  return out;
}
/** The Academy's explicit choice to take the current eligible questions and their latest approved versions. */
export const refreshPool = (c: Config, qs: Question[], orgId: string, domainId: string): Config =>
  withPlan(c, (p) => ({ ...p, poolPins: { ...p.poolPins, [domainId]: { key: poolKey(c, domainId), members: toMembers(resolvePool(c, qs, orgId, domainId)) } } }));

export function domainRows(c: Config, qs: Question[], orgId: string): DomainRow[] {
  const plan = planOf(c); const planned = plannedCounts(c);
  const byId = new Map(qs.map((q) => [q.id, q]));
  return includedDomains(c).map((d) => {
    const method = plan.methods[d.id] ?? 'manual';
    const required = plan.overrides[d.id] ?? planned[d.id] ?? 0;
    const available = qs.filter((q) => isEligibleFor(c, q, orgId) && questionDomain(c, q).domainId === d.id).length;
    const pool = method === 'random' ? plan.pools[d.id] ?? emptyPool(required) : null;
    const cand = method === 'random' ? domainPoolCandidates(c, qs, orgId, d.id).length : 0;
    const attached = method === 'random' ? Math.min(pool!.draw, cand) : c.items.filter((i) => itemDomain(c, i, byId.get(i.qid)).domainId === d.id).length;
    return {
      domain: d, officialWeight: officialNumber(d.weight), officialCount: officialAllocation(c)?.[d.id] ?? null, planned: planned[d.id] ?? 0, required, overridden: plan.overrides[d.id] !== undefined, method,
      available, attached, remaining: Math.max(0, required - attached), shortage: Math.max(0, required - (method === 'random' ? cand : Math.max(available, attached))),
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
/** Everything that stops a question from being attached to a domain, in the order the Academy should fix it. */
export function attachProblems(c: Config, q: Question | undefined, domainId: string, orgId: string): QuestionProblem[] {
  const out = questionProblems(c, q, orgId);
  if (!q || out.some((p) => p.code === 'owner')) return out;
  if (c.items.some((i) => i.qid === q.id)) out.push({ code: 'duplicate', text: 'Already in this examination.' });
  if (!includedDomains(c).some((d) => d.id === domainId)) return [...out, { code: 'domain', text: 'Choose a template domain first.' }];
  if (methodOf(c, domainId) === 'random') out.push({ code: 'pool', text: 'This domain uses a randomized pool. Switch it to manual selection to attach questions.' });
  const qd = questionDomain(c, q); const other = qd.domainId && qd.domainId !== domainId ? includedDomains(c).find((d) => d.id === qd.domainId) : null;
  if (other) out.push({ code: 'mapping', text: `Mapped to ${domainLabel(other)}. Attach it there, or change its mapping first.` });
  if (!sectionForDomain(c, domainId)) out.push({ code: 'domain', text: 'No section holds this domain. Apply the mock settings again.' });
  return out;
}
/** Attaches an approved question of the Academy's own organization to a template domain, pinned to its approved version. */
export function attachQuestion(c: Config, q: Question, domainId: string, orgId: string): Config {
  const p = attachProblems(c, q, domainId, orgId);
  if (p.length) throw new AttachmentError(`${(q as Question | undefined)?.id ?? 'This question'} can’t be attached. ${p[0].text}`);
  const v = liveVersion(q)!;
  return { ...c, items: [...c.items, { qid: q.id, v: v.v, sectionId: sectionForDomain(c, domainId)!, marks: v.meta.marks, domainId }] };
}
/** Where a question goes when it is attached: the domain it is mapped to, else the domain chosen on the page. */
export const attachTarget = (c: Config, q: Question, chosen: string) => questionDomain(c, q).domainId ?? chosen;
/** Attaches every given question that can be attached to the domain it is mapped to, up to each domain's remaining target.
    Questions without exactly one domain are left for the Academy to place. */
export function attachMapped(c: Config, qs: Question[], orgId: string): Config {
  const room = new Map(domainRows(c, qs, orgId).map((r) => [r.domain.id, r.remaining]));
  return qs.reduce((x, q) => {
    const d = questionDomain(x, q).domainId; const left = d ? room.get(d) ?? 0 : 0;
    if (!d || left <= 0 || attachProblems(x, q, d, orgId).length) return x;
    room.set(d, left - 1); return attachQuestion(x, q, d, orgId);
  }, c);
}
/** Moves a selected question to another template domain of this examination. When its metadata points elsewhere, the choice is
    recorded as this examination's own mapping; the question record keeps its taxonomy. */
export function reassignItem(c: Config, q: Question, domainId: string): Config {
  const sid = sectionForDomain(c, domainId);
  if (!sid || !includedDomains(c).some((d) => d.id === domainId)) throw new AttachmentError('That domain is not part of this examination.');
  if (methodOf(c, domainId) === 'random') throw new AttachmentError('That domain uses a randomized pool. Switch it to manual selection first.');
  const item = c.items.find((i) => i.qid === q.id); if (!item) return c;
  const mapped = questionDomain(c, asPinned(q, item.v)).domainId;
  const next = mapped && mapped !== domainId ? setQuestionDomain(c, q.id, domainId) : c;
  return { ...next, items: next.items.map((i) => (i.qid === q.id ? { ...i, domainId, sectionId: sid } : i)) };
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
    questionProblems(c, q, orgId, i.v).forEach((p) => errors.push(`${i.qid} v${i.v}: ${p.text}`));
    const it = itemDomain(c, i, q);
    if (!it.domainId) errors.push(`${i.qid} is not mapped to a template domain${it.via === 'ambiguous' ? ' (its metadata matches more than one domain)' : ''}. Map it in Template domains.`);
    else if (!inc.has(it.domainId)) errors.push(`${i.qid} is attached to a domain that is not part of this examination.`);
    else {
      const qd = q ? questionDomain(c, asPinned(q, i.v)) : null;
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
      if (p.banks.some((b) => qs.some((q) => q.bankId === b && q.orgId !== orgId))) errors.push(`${n}: a source question bank doesn’t belong to your organization.`);
      cand.filter((q) => c.items.some((i) => i.qid === q.id)).forEach((q) => errors.push(`${q.id} is selected manually and is also in the randomized pool of ${n}.`));
      poolChanges(c, qs, orgId, r.domain.id).unavailable.forEach((u) => warnings.push(`${n}: ${u.qid} v${u.v} in the randomized pool can no longer be used. ${u.reason}`));
      if (p.draw <= 0) count.push(`${n}: set how many questions to draw.`);
      if (cand.length < p.draw) count.push(`${n}: ${cand.length} eligible questions for a draw of ${p.draw}.`);
      const diffSum = DIFFS.reduce((a, d) => a + p.diff[d], 0);
      if (diffSum !== p.draw) count.push(`${n}: difficulty distribution (${diffSum}) doesn’t match the draw (${p.draw}).`);
      DIFFS.forEach((d) => { const have = cand.filter((q) => liveVersion(q)!.meta.difficulty === d).length; if (have < p.diff[d]) count.push(`${n}: ${d} ${p.diff[d]} required, ${have} eligible.`); });
      if (p.draw !== r.required) warnings.push(`${n}: the pool draws ${p.draw} but the domain requires ${r.required}.`);
    }
    if (r.officialCount !== null && r.required !== r.officialCount) errors.push(`${n}: the official examination has ${r.officialCount} questions in this domain; this full-length mock plans ${r.required}.`);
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

/* ---------------- Custom Certification: one randomized pool for the whole examination ---------------- */
/** Questions a Custom randomized examination draws from: the versions recorded at publishing, otherwise (an examination
    published before they were recorded) the Academy's current eligible questions. */
export function customPoolForDelivery(c: Config, qs: Question[], orgId: string): Question[] {
  const own = qs.filter((q) => q.orgId === orgId);
  if (!c.publishedPool) return poolCandidates(c, own);
  const byId = new Map(own.map((q) => [q.id, q]));
  return c.publishedPool.flatMap((m) => { const q = byId.get(m.qid); return q && verOf(q, m.v) ? [asPinned(q, m.v)] : []; });
}
/** Records the pool of a Custom randomized examination when it is published. Other examinations keep no recorded pool. */
export function recordPublishedPool(c: Config, qs: Question[], orgId: string): Config {
  if (!isBlueprintExam(c) && c.basic.type === 'random') return { ...c, publishedPool: toMembers(poolCandidates(c, qs.filter((q) => q.orgId === orgId))) };
  if (!c.publishedPool) return c;
  const { publishedPool: _old, ...rest } = c; return rest;
}
