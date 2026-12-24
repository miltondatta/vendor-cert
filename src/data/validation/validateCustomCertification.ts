/* Academy initiative · Milestone 7 · Custom Certification regression: independence from templates, legacy records, validation,
   pools, delivery, evaluation and Academy ownership. Runs inside `npm run validate:workflows`. */
import type { Config, Exam } from '@/types/vendorExaminations';
import type { Question } from '@/types/vendorQuestions';
import { QUESTIONS0, liveVersion } from '@/data/domain/vendorQuestions';
import { STANDARD_EXAMPLE_IDS } from '@/data/migrations/standardExamples';
import { EXAMS0, EXAM_TYPES, certificationOf, ecur, isStandard, newConfig } from '@/data/domain/vendorExaminations';
import { domainIssues, isBlueprintExam, keepTemplateSnapshot, pinPools, poolCandidates, recordPublishedPool, templateLocks } from '@/services/examCreation';
import { examinationReferenceOf } from '@/services/examTemplates';
import { buildRuntimeExam, mockIdentity, runtimeIssues } from '@/services/examRuntime';
import { PRODUCTS } from '@/data/domain/marketplace';
import { syncPublishedExams } from '@/services/bridge';
import { demo } from '@/services/demoStore';
import { examProductId } from '@/services/examAccess';
import { parseText } from '@/components/ui/formattedText';

type Attempter = (area: string, name: string, fn: () => Promise<string | void> | string | void) => Promise<void>;
const AREA = 'M7 Custom'; const ORG = 'ORG-2001';
const text = (x: unknown) => JSON.stringify(x);

export async function runCustomCertificationAcceptance(attempt: Attempter, fail: (m: string) => never) {
  const qs = QUESTIONS0; const Q = (id: string) => qs.find((q) => q.id === id) ?? fail(`${id} missing`);
  const edited = (q: Question): Question => { const v = liveVersion(q)!; return { ...q, status: 'Approved', versions: [...q.versions, { ...v, v: Math.max(...q.versions.map((x) => x.v)) + 1, status: 'Approved', content: { ...v.content, text: 'Edited later' } }] }; };
  const run = (c: Config, xs: Question[], seed = 'ENT-1') => { const r = buildRuntimeExam(c, xs, ORG, seed); return text([r.items, r.sources]); };
  const cfgOf = (id: string) => ecur(EXAMS0.find((x) => x.id === id) ?? fail(`${id} missing`)).cfg;

  await attempt(AREA, 'every Custom type is created without an authority, template, version or snapshot', () => {
    for (const t of EXAM_TYPES) {
      const c = newConfig(t.id); const m = certificationOf(c);
      if (m.creationMode !== 'custom' || m.certificationId || m.blueprintId || m.blueprintVersion || m.officialBlueprintSnapshot || m.mockConfigurationOverrides) fail(`${t.id} refers to a template`);
      if (isStandard(c) || isBlueprintExam(c) || templateLocks(c).structure || templateLocks(c).duration) fail(`${t.id} has template restrictions`);
      if (domainIssues(c, qs, ORG).count.length + domainIssues(c, qs, ORG).errors.length) fail(`${t.id} is checked against a template`);
    }
    return `${EXAM_TYPES.length} types`;
  });

  await attempt(AREA, 'examinations saved before Standard Certification count as Custom and are never rewritten', () => {
    let versions = 0; const custom = EXAMS0.filter((e) => !STANDARD_EXAMPLE_IDS.includes(e.id));
    for (const e of custom) for (const v of e.versions) {
      versions += 1; const { certification: _c, ...legacy } = v.cfg; const old = legacy as Config;
      if (isStandard(old) || examinationReferenceOf(e, old).examinationType !== 'custom') fail(`${e.id} v${v.v} is not Custom`);
      if (pinPools(old, qs, e.orgId) !== old || keepTemplateSnapshot(old, old) !== old) fail(`${e.id} v${v.v} was rewritten by a Standard rule`);
      for (const i of old.items) { const q = Q(i.qid); if (q.orgId !== e.orgId || !q.versions.some((x) => x.v === i.v)) fail(`${e.id}: ${i.qid} v${i.v} is not available to its Academy`); }
      const ids = new Set(buildRuntimeExam(old, qs, e.orgId, 'x').sources.map((s) => `${s.qid}@${s.v}`)); if (old.basic.type !== 'random' && old.items.some((i) => !ids.has(`${i.qid}@${i.v}`))) fail(`${e.id} v${v.v}: a selected question is not delivered`);
      if (mockIdentity(e, v.v)?.certification) fail(`${e.id} is presented as a certification mock`);
    }
    return `${custom.length} examinations, ${versions} versions`;
  });

  await attempt(AREA, 'selected questions keep their version after later edits', () => {
    const c = cfgOf('EX-NW-01'); if (run(c, qs.map((q) => (liveVersion(q) ? edited(q) : q))) !== run(c, qs)) fail('a later edit changed a Custom examination');
  });

  await attempt(AREA, 'a published randomized examination keeps the pool recorded at publishing', () => {
    const draft = cfgOf('EX-NW-03'); const c = recordPublishedPool(draft, qs, ORG); const base = run(c, qs);
    if (base !== run(draft, qs)) fail('recording the pool changed the draw');
    const later = [...qs.map((q) => (liveVersion(q) ? edited(q) : q)), { ...Q('Q-NW-1100'), id: 'Q-NW-0001' }];
    if (run(c, later) !== base) fail('an edit or a new question changed a published examination');
    const first = buildRuntimeExam(c, qs, ORG, 'ENT-1').sources[0].qid;
    if (run(c, qs.map((q) => (q.id === first ? { ...q, status: 'Archived' as const } : q))) !== base) fail('archiving a question changed a published examination');
    if (poolCandidates(c, later).length !== poolCandidates(draft, later).length) fail('the draft screens no longer use the current questions');
    if (text(recordPublishedPool(c, later, ORG).pool) !== text(c.pool)) fail('pool settings changed');
    if (recordPublishedPool(c, later, ORG).publishedPool!.every((m) => qs.some((q) => q.id === m.qid && liveVersion(q)?.v === m.v))) fail('publishing a new version keeps the old pool');
    const manual = cfgOf('EX-NW-01'); if (recordPublishedPool(manual, qs, ORG) !== manual) fail('a non-randomized examination was changed');
    return `${c.publishedPool!.length} question versions recorded`;
  });

  await attempt(AREA, 'a pool never contains another Academy’s questions', () => {
    const c = cfgOf('EX-NW-03'); const mixed: Config = { ...c, pool: { ...c.pool, banks: [...c.pool.banks, 'QB-201'], subjects: [], tags: [], types: [], draw: 40, diff: { Easy: 40, Medium: 0, Hard: 0 } } };
    for (const x of [mixed, recordPublishedPool(mixed, qs, ORG)]) if (buildRuntimeExam(x, qs, ORG, 'ENT-1').sources.some((s) => Q(s.qid).orgId !== ORG)) fail('another Academy’s question was delivered');
  });

  await attempt(AREA, 'settings the candidate engine does not apply are named', () => {
    const c = cfgOf('EX-NW-01'); const ids = (x: Config) => runtimeIssues(x).map((i) => i.id);
    if (!ids(c).includes('domain-weights')) fail('domain weights are silently ignored');
    if (!ids(c).includes('section-time')) fail('section time limits are silently ignored');
    const bySection: Config = { ...c, sections: c.sections.map((s) => ({ ...s, duration: null })), evaluation: { ...c.evaluation, method: 'weighted', weightBasis: 'section' } };
    if (ids(bySection).some((i) => i === 'domain-weights' || i === 'section-time')) fail('a supported setting is reported');
    if (text(buildRuntimeExam(bySection, qs, ORG, 'x').sections.map((s) => s.weight)) !== text([40, 35, 25])) fail('section weights are not used');
  });

  await attempt(AREA, 'pass-threshold warnings appear only when the evaluation method uses the threshold', () => {
    const has = (c: Config) => runtimeIssues(c).some((i) => i.id === 'thresholds');
    for (const t of EXAM_TYPES) { const c = newConfig(t.id); for (const method of ['percent', 'passfail', 'weighted'] as const) if (has({ ...c, evaluation: { ...c.evaluation, method } })) fail(`new ${t.id} examination, ${method}: warned about a threshold nobody set`); }
    const c = newConfig('fixed');
    if (!has({ ...c, evaluation: { ...c.evaluation, method: 'domain' } })) fail('domain thresholds are not reported');
    if (!has({ ...c, evaluation: { ...c.evaluation, method: 'passfail', sectionPass: { s1: 60 } } })) fail('section pass marks are not reported');
    if (!has({ ...c, evaluation: { ...c.evaluation, method: 'readiness', domainReq: 60 } })) fail('the domain requirement is not reported');
  });

  await attempt(AREA, 'a Free examination is listed for candidates at no cost; Purchase required is not', () => {
    const base = EXAMS0.find((x) => x.id === 'EX-NW-01')!; const live = base.versions.find((v) => v.status === 'Published')!;
    const listed = (mode: Config['eligibility']['mode']) => { demo.set('ven:exams', [{ ...base, status: 'Published', versions: [{ ...live, cfg: { ...live.cfg, eligibility: { ...live.cfg.eligibility, mode } } }] }]); syncPublishedExams(); return PRODUCTS.find((p) => p.id === examProductId(base.id)); };
    try {
      const free = listed('free'); if (!free || free.price !== 0 || free.availability !== 'Available') fail('a Free examination is not offered at no cost');
      if (listed('purchase')) fail('a Purchase required examination is offered for free');
    } finally { demo.delete('ven:exams'); syncPublishedExams(); }
  });

  await attempt(AREA, 'explanations keep their paragraphs, steps and answer options', () => {
    const kinds = (t: string) => parseText(t).map((b) => (b.kind === 'ol' || b.kind === 'ul' ? `${b.kind}${b.items.length}` : b.kind)).join();
    const tail = 'Why are the other options incorrect? A Executive authority does not bypass it. B A change should be evaluated. C Correct. Follows the process. D The manager cannot decide alone.';
    if (kinds(`Follow the process. The manager should: 1. Analyze: Evaluate it. 2. Document: Prepare it. 3. Communicate: Tell the team. ${tail}`) !== 'p,p,ol3,lead,ol4') fail('text pasted as one paragraph is not split');
    if (kinds('Steps:\n1. One\n2. Two\n\nAfter the list.\n- a\n- b') !== 'p,ol2,p,ul2') fail('line breaks are not kept');
    if (kinds('A change needs approval. A plan does too. Version 1.5 applies. Vitamin B is fine.') !== 'p') fail('ordinary text became a list');
    if (kinds('The team estimates it will require: - An additional 6 weeks. - A 15% increase. - Additional testing. The sponsor supports it.') !== 'p,ul3,p') fail('bullets pasted into one line are not split');
    if (kinds('The plan failed. - It was late, as expected - and costly.') !== 'p') fail('a single dash became a list');
  });

  await attempt(AREA, 'the published version stays available to candidates while a new version is prepared', () => {
    const base = EXAMS0.find((x) => x.id === 'EX-NW-01')!; const live = base.versions.find((v) => v.status === 'Published')!; const cfg: Config = { ...live.cfg, eligibility: { ...live.cfg.eligibility, mode: 'all' } };
    const next = { ...live, v: live.v + 1, cfg: { ...cfg, basic: { ...cfg.basic, name: 'Unpublished name' } } };
    const listed = (status: Exam['status'], versions: Exam['versions']) => { demo.set('ven:exams', [{ ...base, status, versions }]); syncPublishedExams(); return PRODUCTS.find((p) => p.id === examProductId(base.id)); };
    try {
      const v1 = { ...live, cfg };
      if (!listed('Published', [v1])) fail('a published examination is not listed');
      for (const s of ['Draft', 'In Review', 'Changes Requested', 'Approved', 'Rejected'] as const) { const p = listed(s, [v1, { ...next, status: s }]); if (!p) fail(`the live version disappeared while the new one is ${s}`); if (p.title !== cfg.basic.name) fail('unpublished content reached candidates'); }
      if (listed('Archived', [v1, { ...next, status: 'Archived' }])) fail('an archived examination is still listed');
      if (listed('Draft', [{ ...v1, status: 'Draft' }])) fail('a draft is listed');
    } finally { demo.delete('ven:exams'); syncPublishedExams(); }
  });

  await attempt(AREA, 'an Academy’s examinations refer only to its own records', () => {
    const orgs = [...new Set(EXAMS0.map((e: Exam) => e.orgId))]; if (orgs.length < 2) fail('needs two Academies');
    for (const e of EXAMS0) if (e.versions.some((v) => v.cfg.pool.banks.some((b) => qs.some((q) => q.bankId === b && q.orgId !== e.orgId)))) fail(`${e.id} uses another Academy’s bank`);
    return orgs.join(', ');
  });
}
