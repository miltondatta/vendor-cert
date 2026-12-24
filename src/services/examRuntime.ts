/* Blueprint initiative · Milestone 4 · Standard and Custom examinations in the existing Candidate Examination Engine.
   The candidate engine (src/features/examination) is not replaced. This adapter turns one published examination version
   (an Academy Config) into what that engine already consumes: a marketplace Product (question count, duration, sections
   with weights and counts, pass mark) and an exam Profile (authored items, navigation policy, scoring).
   Only behaviour the engine really has is configured. Everything else is reported as a RuntimeIssue with a supported
   mock-exam alternative, so nothing official is claimed that the engine doesn't do. */
import type { Item as RItem, Policy, Profile } from '@/types/examProfiles';
import type { Config, Exam, EVersion, Item as CItem } from '@/types/vendorExaminations';
import type { Difficulty, Question, QType } from '@/types/vendorQuestions';
import { liveVersion } from '@/data/domain/vendorQuestions';
import { customPoolForDelivery, domainLabel, domainPoolCandidates, includedDomains, isBlueprintExam, itemDomain, planOf } from '@/services/examCreation/domainAttachment';
import { verOf } from '@/services/examCreation/questionEligibility';

/* ---------------- deterministic randomness ---------------- */
const hash = (s: string) => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export function rng(seed: string) { let a = hash(seed); return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function shuffle<T>(xs: T[], r: () => number): T[] { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ---------------- issues ---------------- */
export type RuntimeIssue = { id: string; rule: string; level: 'unsupported' | 'adapted'; detail: string; alternative: string };
const DIFFS: Difficulty[] = ['Easy', 'Medium', 'Hard'];
/** Question types the engine renders and scores. A scenario becomes one engine question per sub-question. */
export const RUNTIME_TYPES: QType[] = ['mcq', 'msq', 'tf', 'fib', 'match', 'order', 'short', 'essay', 'scenario'];
/** Official question formats the engine has an equivalent for (matched by name). */
const FORMAT_OK = /multiple|single|response|choice|matching|true|false|fill|order|case|scenario|short|essay/i;
const FORMAT_NO = /graphic|point and click|hot ?spot|pull-down|drag|performance|simulation|lab|testlet|audio|video/i;

const snapVal = (c: Config, area: 'parameters' | 'rules', key: string) => { const f = c.certification?.officialBlueprintSnapshot?.[area]?.[key]; return f && f.state === 'known' ? f.value : null; };

/** What the engine can't do for this configuration, and what the mock does instead. Configuration only (no questions). */
export function runtimeIssues(c: Config): RuntimeIssue[] {
  const out: RuntimeIssue[] = [];
  const add = (id: string, rule: string, level: RuntimeIssue['level'], detail: string, alternative: string) => out.push({ id, rule, level, detail, alternative });
  if (!c.rules.timer) add('untimed', 'Untimed examination', 'unsupported', 'The candidate engine always runs a countdown timer.', `The configured duration (${c.rules.duration} min) is enforced. Use a long duration for relaxed practice.`);
  if (c.scoring.negative) add('negative', 'Negative marking', 'unsupported', 'The candidate engine doesn’t deduct marks for wrong answers.', 'Wrong answers score zero. Turn off negative marking so candidates aren’t told otherwise.');
  if (!['percent', 'passfail', 'domain', 'weighted'].includes(c.evaluation.method)) add('method', 'Evaluation method', 'unsupported', `The engine reports a weighted percentage and a pass mark; “${c.evaluation.method}” evaluation isn’t computed for candidates.`, 'Use percentage, pass/fail, weighted or domain-based evaluation.');
  // every configuration carries default thresholds; only the chosen method's own thresholds matter
  const ev = c.evaluation;
  if ((ev.method === 'domain' && ev.domains.some((d) => d.threshold > 0)) || (ev.method === 'passfail' && Object.values(ev.sectionPass).some((x) => x > 0)) || (ev.method === 'readiness' && ev.domainReq > 0)) add('thresholds', 'Per-domain or per-section pass thresholds', 'unsupported', 'Only the overall pass mark decides the result; domain and section thresholds aren’t enforced.', 'Domain results are still shown with Strong / Moderate / Needs improvement bands.');
  if (!isBlueprintExam(c)) {
    if (c.evaluation.method === 'domain' || (c.evaluation.method === 'weighted' && c.evaluation.weightBasis === 'domain')) add('domain-weights', 'Knowledge-domain weights', 'unsupported', 'Candidates’ results are calculated per section; the weights of your evaluation domains aren’t used.', 'Use one section per knowledge domain and weight the sections.');
    if (c.basic.type !== 'random' && c.sections.length > 1 && c.sections.some((s) => s.duration)) add('section-time', 'Section time limits', 'unsupported', 'Only the total examination time is enforced; section durations aren’t.', `Candidates can divide the total time (${c.rules.duration} min) between sections themselves.`);
  }
  const marks = new Set(c.items.map((i) => i.marks));
  if (marks.size > 1) add('marks', 'Different marks per question', 'adapted', 'The engine gives every question the same weight inside its section or domain.', 'Use section or domain weights to weight content areas.');
  const pools = isBlueprintExam(c) ? Object.entries(planOf(c).pools).filter(([d]) => planOf(c).methods[d] === 'random').map(([, p]) => p) : c.basic.type === 'random' ? [c.pool] : [];
  if (pools.some((p) => p.method === 'per-attempt')) add('draw', 'New random draw on every attempt', 'adapted', 'Randomized questions are drawn once per candidate access, so a retake shows the same questions in the same order.', 'Choose “per candidate” or “fixed form” to match what candidates get.');
  if (c.rules.navigation === 'section' && isBlueprintExam(c) && c.sections.length === 1 && includedDomains(c).length > 1) add('section-nav', 'Section-locked navigation with several domains in one section', 'adapted', 'Each template domain runs as its own engine section, so section locking applies per domain.', 'Use free navigation for a single-section mock.');
  if (isBlueprintExam(c)) {
    const brk = snapVal(c, 'parameters', 'breakPolicy');
    if (brk) add('breaks', 'Official break policy', 'unsupported', `Official: ${String(brk).replace(/\.$/, '')}. The engine has no configurable breaks for Academy mock examinations, and the timer runs continuously.`, 'Use a short practice examination or domain-based practice to split the exam into shorter sittings.');
    const nav = snapVal(c, 'rules', 'navigationRules');
    if (nav) add('official-nav', 'Official navigation rules', 'adapted', `Official: ${String(nav).replace(/\.$/, '')}.`, `The mock uses your navigation setting (${c.rules.navigation}).`);
    if (snapVal(c, 'parameters', 'unscoredQuestions')) add('unscored', 'Unscored (pretest) questions', 'adapted', 'The official exam includes unscored questions; every mock question is scored.', 'None needed — the mock scores all questions.');
    add('pass', 'Passing score', 'adapted', snapVal(c, 'rules', 'passingScore') == null ? 'The provider doesn’t publish a passing score.' : `The official passing score isn’t reproduced by the mock.`, `Candidates see your pass mark (${c.evaluation.passPct}%) labelled as Academy-defined, never as an official result.`);
    const fmts = snapVal(c, 'rules', 'questionFormats');
    const missing = Array.isArray(fmts) ? (fmts as string[]).filter((f) => FORMAT_NO.test(f) || !FORMAT_OK.test(f)) : [];
    if (missing.length) add('formats', 'Official question formats', 'unsupported', `Not available in the engine: ${missing.join(', ')}.`, 'Use single choice, multiple select, matching, ordering, fill-in-the-blank or scenario questions.');
  }
  return out;
}

/* ---------------- question conversion (pinned versions only) ---------------- */
type Opt = { id?: string; text: string; correct: boolean };
type Content = Record<string, unknown> & { text?: string };
function convert(q: Question, v: number, r: () => number, randOpts: boolean): RItem[] {
  const ver = verOf(q, v); if (!ver) return [];
  const c = ver.content as Content; const marks = 1; const text = String(c.text ?? '');
  const choice = (stem: string, opts: Opt[], extra: Partial<RItem> = {}): RItem => {
    const order = randOpts ? shuffle(opts.map((_, i) => i), r) : opts.map((_, i) => i);
    const keys = order.map((k, i) => (opts[k].correct ? i : -1)).filter((i) => i >= 0);
    return { n: 0, type: 'mcq', text: stem, options: order.map((k) => opts[k].text), key: keys[0] ?? 0, marks, ...extra };
  };
  switch (q.type) {
    case 'mcq': return [choice(text, (c.options ?? []) as Opt[])];
    case 'msq': { const opts = (c.options ?? []) as Opt[]; const order = randOpts ? shuffle(opts.map((_, i) => i), r) : opts.map((_, i) => i); const key = order.map((k, i) => (opts[k].correct ? i : -1)).filter((i) => i >= 0); return [{ n: 0, type: 'msq', text, instructions: `Select ${key.length} answers.`, select: key.length, options: order.map((k) => opts[k].text), key, marks }]; }
    case 'tf': return [{ n: 0, type: 'tf', text, key: !!c.tf, marks }];
    case 'fib': {
      const blanks = (c.blanks ?? []) as { id: string; answers: string[] }[];
      const parts = text.split(/\[(blank\d+|[a-z0-9_-]+)\]/i);
      // parts: text, id, text, id, text … → one blank per id with the text before it; the tail goes after the last blank
      const out: { before: string; after?: string }[] = []; const key: string[] = [], keyText: string[] = [];
      for (let i = 1; i < parts.length; i += 2) { const b = blanks.find((x) => x.id === parts[i]); if (!b) continue; out.push({ before: parts[i - 1].trim() }); key.push(String(b.answers[0] ?? '').trim().toLowerCase()); keyText.push(String(b.answers[0] ?? '').trim()); }
      if (!out.length) return [];
      out[out.length - 1].after = parts[parts.length - 1].trim() || undefined;
      return [{ n: 0, type: 'fib', text: 'Complete the statement.', instructions: 'Type one answer in each blank.', blanks: out, key, keyText, marks }];
    }
    case 'match': { const pairs = (c.pairs ?? []) as { id: string; left: string; right: string }[]; return [{ n: 0, type: 'match', text, instructions: 'Choose one answer for every item. Each answer is used once.', pairs: pairs.map((p) => ({ id: p.id, left: p.left })), rights: shuffle(pairs.map((p) => ({ id: `r-${p.id}`, text: p.right })), r), key: Object.fromEntries(pairs.map((p) => [p.id, `r-${p.id}`])), marks }]; }
    case 'order': { const items = (c.order ?? []) as { id: string; text: string }[]; return [{ n: 0, type: 'order', text, instructions: 'Put the items in the correct order. The first item is the first step.', order: shuffle(items, r), key: items.map((x) => x.id), marks }]; }
    case 'short': return [{ n: 0, type: 'short', text, chars: 300, marks, manual: true, expected: String(c.expected ?? '') || undefined }];
    case 'essay': return [{ n: 0, type: 'essay', text, instructions: String(c.guidelines ?? '') || undefined, words: 400, marks, manual: true }];
    case 'scenario': {
      const sc = (c.scenario ?? {}) as { title?: string; body?: string; info?: string };
      const subs = (c.subs ?? []) as { id: string; prompt: string; options: Opt[] }[];
      return subs.map((s) => ({ ...choice(s.prompt, s.options), type: 'scenario' as const, scenario: { id: `${q.id}-sc`, title: sc.title ?? 'Scenario', body: sc.body ?? '', info: sc.info } }));
    }
    default: return [];
  }
}

/* ---------------- runtime examination ---------------- */
export type RuntimeSection = { name: string; weight: number; count: number; domainId?: string; note: string };
export type RuntimeExam = {
  items: RItem[]; sections: RuntimeSection[]; duration: number; passMark: number;
  policy: Partial<Policy>; scoring: Profile['scoring']; questionTypes: string[];
  sources: { qid: string; v: number; section: number }[]; issues: RuntimeIssue[];
};

/** Seeded draw that keeps the pool's difficulty split. Same seed → same questions (refresh-safe). */
function drawPool(cands: Question[], pool: Config['pool'], r: () => number): Question[] {
  const sorted = [...cands].sort((a, b) => a.id.localeCompare(b.id));
  const split = DIFFS.reduce((a, d) => a + (pool.diff[d] ?? 0), 0) === pool.draw;
  if (!split) return shuffle(sorted, r).slice(0, pool.draw);
  return DIFFS.flatMap((d) => shuffle(sorted.filter((q) => liveVersion(q)?.meta.difficulty === d), r).slice(0, pool.diff[d] ?? 0));
}

/** Builds what the engine runs for one examination version. `seed` fixes random draws and shuffles (entitlement id). */
export function buildRuntimeExam(c: Config, qs: Question[], orgId: string, seed: string): RuntimeExam {
  const r = rng(seed); const byId = new Map(qs.map((q) => [q.id, q]));
  type Group = { name: string; weight: number | null; domainId?: string; note: string; picks: { q: Question; v: number }[] };
  let groups: Group[];
  if (isBlueprintExam(c)) {
    const plan = planOf(c);
    groups = includedDomains(c).map((d) => {
      const ew = c.evaluation.domains.find((x) => x.id === d.id)?.weight; const ow = d.weight.state === 'known' ? Number(d.weight.value) : null;
      const manual = c.items.filter((i) => itemDomain(c, i, byId.get(i.qid)).domainId === d.id).map((i) => ({ q: byId.get(i.qid)!, v: i.v })).filter((x) => x.q);
      const pool = plan.methods[d.id] === 'random' ? plan.pools[d.id] : undefined;
      const drawn = pool ? drawPool(domainPoolCandidates(c, qs, orgId, d.id, true), pool, rng(pool.method === 'fixed-form' ? `form:${d.id}` : `${seed}:${d.id}`)).map((q) => ({ q, v: liveVersion(q)!.v })) : [];
      return { name: domainLabel(d), weight: ew ?? ow, domainId: d.id, note: `Certification domain ${d.code}${ow != null ? ` · official weight ${ow}%` : ''}.`, picks: [...manual, ...drawn] };
    });
  } else if (c.basic.type === 'random') {
    const drawn = drawPool(customPoolForDelivery(c, qs, orgId), c.pool, rng(c.pool.method === 'fixed-form' ? 'form' : seed));
    groups = [{ name: c.sections[0]?.name || 'Questions', weight: null, note: c.sections[0]?.instructions || 'Randomly drawn questions.', picks: drawn.map((q) => ({ q, v: liveVersion(q)!.v })) }];
  } else {
    const secs = c.sections.length ? c.sections : [{ id: 's1', name: 'Questions', instructions: '' } as Config['sections'][number]];
    const sw = c.evaluation.weightBasis === 'section' && ['weighted', 'domain'].includes(c.evaluation.method) ? c.evaluation.sectionWeights : {};
    groups = secs.map((s, i) => ({ name: s.name || `Section ${i + 1}`, weight: sw[s.id] ?? null, note: s.instructions || `${s.name} questions.`, picks: c.items.filter((it: CItem) => it.sectionId === s.id || (secs.length === 1 && !secs.some((x) => x.id === it.sectionId))).map((it) => ({ q: byId.get(it.qid)!, v: it.v })).filter((x) => x.q) }));
  }
  // question order inside each section
  if (c.rules.randQ) groups = groups.map((g) => ({ ...g, picks: shuffle(g.picks, r) }));
  const items: RItem[] = []; const sources: RuntimeExam['sources'] = []; const kept: (Group & { count: number })[] = [];
  for (const g of groups) {
    let count = 0;
    for (const p of g.picks) {
      if (!RUNTIME_TYPES.includes(p.q.type)) continue;
      const why = verOf(p.q, p.v)?.content;
      for (const it of convert(p.q, p.v, r, c.rules.randOpts)) { items.push({ ...it, n: items.length + 1, explanation: why?.explanation || undefined, references: why?.references?.length ? why.references : undefined }); sources.push({ qid: p.q.id, v: p.v, section: kept.length }); count++; }
    }
    if (count) kept.push({ ...g, count });
  }
  // weights: configured or official weights, rescaled over the sections that have questions; otherwise by question count
  const given = kept.every((g) => g.weight != null && g.weight > 0);
  const raw = kept.map((g) => (given ? (g.weight as number) : g.count));
  const sum = raw.reduce((a, b) => a + b, 0) || 1;
  const weights = raw.map((x) => Math.round((x / sum) * 1000) / 10);
  const drift = Math.round((100 - weights.reduce((a, b) => a + b, 0)) * 10) / 10; if (weights.length) weights[0] = Math.round((weights[0] + drift) * 10) / 10;
  const manual = items.some((i) => i.manual);
  const issues = runtimeIssues(c);
  const skipped = groups.flatMap((g) => g.picks).filter((p) => !RUNTIME_TYPES.includes(p.q.type));
  if (skipped.length) issues.push({ id: 'types', rule: 'Question types', level: 'unsupported', detail: `${skipped.length} question(s) of a type the engine can’t render were left out.`, alternative: 'Replace them with supported question types.' });
  return {
    items, duration: c.rules.duration, passMark: c.evaluation.passPct, sources, issues,
    sections: kept.map((g, i) => ({ name: g.name, weight: weights[i], count: g.count, domainId: g.domainId, note: g.note })),
    policy: {
      navigation: c.rules.navigation, prevNext: c.rules.navigation !== 'linear' && c.rules.prevNext, markReview: c.rules.navigation !== 'linear' && c.rules.markReview,
      changeAnswers: c.rules.changeAnswers, showMarks: c.rules.showMarks, timer: true, autoSubmit: c.rules.autoSubmit,
      pause: 'none', breakMin: 0, evaluation: manual ? 'hybrid' : 'auto',
      reviewAfter: 'Answers and explanations after submission, while access is valid.',
    },
    scoring: { negative: false, penalty: 0, partial: c.scoring.partial, msq: c.scoring.msq === 'per-option' ? 'proportional' : c.scoring.msq },
    questionTypes: [...new Set(items.map((i) => TYPE_NAME[i.type]))],
  };
}
const TYPE_NAME: Record<QType, string> = { mcq: 'Multiple choice', msq: 'Multiple select', tf: 'True / false', fib: 'Fill in the blank', match: 'Matching', order: 'Ordering', short: 'Short answer', essay: 'Essay', scenario: 'Scenario' };

/* ---------------- mock identity for candidate screens ---------------- */
export type MockIdentity = {
  examId: string; version: number; academyPass: number;
  certification: { name: string; code: string; provider: string; versionLabel: string; versionId: string; format: string; officialPass: string } | null;
};
/** The examination version an entitlement delivers: the version recorded at issue if it was published (also after a newer one
    replaced it, or the examination was archived), else the live one. */
export const wasPublished = (x: EVersion) => x.status === 'Published' || (!!x.published && (x.status === 'Superseded' || x.status === 'Archived'));
export function examVersionFor(ex: Exam, v?: number): EVersion | undefined {
  const live = [...ex.versions].reverse().find((x) => x.status === 'Published');
  return (v != null ? ex.versions.find((x) => x.v === v && wasPublished(x)) : undefined) ?? live;
}
export function mockIdentity(ex: Exam, v?: number): MockIdentity | null {
  const ver = examVersionFor(ex, v); if (!ver) return null;
  const c = ver.cfg; const s = c.certification?.officialBlueprintSnapshot;
  const pass = s?.rules?.passingScore;
  return {
    examId: ex.id, version: ver.v, academyPass: c.evaluation.passPct,
    certification: isBlueprintExam(c) && s ? {
      name: s.certificationName, code: s.certificationCode, provider: s.provider.replace(/\.$/, ''), versionLabel: s.versionLabel, versionId: s.versionId,
      format: c.certification!.mockConfigurationOverrides!.format,
      officialPass: pass && pass.state === 'known' ? String(pass.value) : 'Not published by the provider',
    } : null,
  };
}
