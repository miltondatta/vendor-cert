/* Academy initiative · Milestone 6 · Academy questions in Standard Certification examinations: eligibility and reasons, domain
   mapping, randomized pools with recorded versions, distribution, isolation, and what the candidate engine receives.
   Publishes CCNA 2.0 and PMP 2026 in the demo store for its own use and clears them afterwards. */
import type { Config } from '@/types/vendorExaminations';
import type { Question } from '@/types/vendorQuestions';
import { CERTIFICATIONS0 } from '@/data/domain/certifications';
import { BANKS0, QUESTIONS0, liveVersion } from '@/data/domain/vendorQuestions';
import { EXAMS0, newConfig } from '@/data/domain/vendorExaminations';
import { snapshotBlueprint } from '@/services/examCreation/createExamFromBlueprint';
import {
  AttachmentError, attachMapped, attachProblems, attachQuestion, attachTarget, setQuestionDomain, bankOverview, createExamFromBlueprint, domainIssues, domainPoolCandidates, domainRows, emptyPool, filterQuestions, findSelectableVersion, includedDomains,
  keepTemplateSnapshot, pickRandom, questionsNeeded, pinPools, planOf, poolChanges, poolCandidates, questionDomain, reassignItem, refreshPool, selectionSummary, setMapping, setMethod, setOverride, setPool, simulatePlatformPublication, templateFormats, typesOfFormat,
} from '@/services/examCreation';
import { buildRuntimeExam, rng } from '@/services/examRuntime';
import { readBlueprintStore } from '@/services/examCreation/catalogue';
import { demo } from '@/services/demoStore';

type Attempter = (area: string, name: string, fn: () => Promise<string | void> | string | void) => Promise<void>;
const AREA = 'M6 Questions'; const ORG = 'ORG-2001'; const AT = '2026-12-23T12:00';
const text = (x: unknown) => JSON.stringify(x);

export async function runQuestionIntegrationAcceptance(attempt: Attempter, fail: (m: string) => never) {
  const qs = QUESTIONS0; const Q = (id: string, xs: Question[] = qs) => xs.find((q) => q.id === id) ?? fail(`${id} missing`);
  const before = text(qs); const clear = () => demo.deleteMany(demo.keys('adm:bp:')); clear();
  ['BPV-PMP-2026', 'BPV-CCNA-20'].forEach((v) => simulatePlatformPublication(v, AT));
  /** The published version of a template with its certification and evidence. */
  const selection = (blueprintId: string) => {
    const bp = readBlueprintStore().blueprints.find((b) => b.id === blueprintId)!; const f = findSelectableVersion(bp.publishedVersionId!) ?? fail(`${blueprintId} is not published`);
    return { certification: CERTIFICATIONS0.find((x) => x.id === bp.certificationId)!, blueprint: f.blueprint, version: f.version, evidence: f.evidence };
  };
  const short = (blueprintId: string, n = 12) => createExamFromBlueprint(selection(blueprintId), { format: 'short', questionCount: n, durationMinutes: 30, domainIds: [] }, newConfig('timed'), { at: AT, takenCodes: [] });
  const refused = (f: () => unknown, re: RegExp, what: string) => { try { f(); } catch (e) { if (e instanceof AttachmentError && re.test(e.message)) return; throw e; } fail(`${what} was accepted`); };
  /** The question after an edit whose new version was approved. */
  const approvedEdit = (q: Question, meta: Partial<Question['versions'][number]['meta']> = {}): Question => { const v = liveVersion(q)!; return { ...q, status: 'Approved', versions: [...q.versions, { ...v, v: Math.max(...q.versions.map((x) => x.v)) + 1, status: 'Approved', approved: AT, content: { ...v.content, text: 'Edited later' }, meta: { ...v.meta, ...meta } }] }; };
  const swap = (id: string, f: (q: Question) => Question) => qs.map((q) => (q.id === id ? f(q) : q));

  await attempt(AREA, 'template formats decide which question types are eligible; undisclosed formats restrict nothing', () => {
    const pmp = short('BP-PMP'), ccna = short('BP-CCNA');
    if (text(templateFormats(pmp).types?.slice().sort()) !== text(['match', 'mcq', 'msq', 'scenario'])) fail(`PMP types ${templateFormats(pmp).types}`);
    if (text(templateFormats(ccna).types?.slice().sort()) !== text(['match', 'mcq', 'msq', 'order'])) fail(`CCNA types ${templateFormats(ccna).types}`);
    if (typesOfFormat('Performance-based').length || typesOfFormat('Pull-down List (CBT only)').length) fail('a format with no equivalent was mapped');
    if (text([typesOfFormat('Single answer'), typesOfFormat('Multiple answer'), typesOfFormat('Multiple-Choice Single Response')]) !== text([['mcq'], ['msq'], ['mcq']])) fail('single and multiple answer confused');
    const s = ccna.certification!.officialBlueprintSnapshot!;
    const hidden: Config = { ...ccna, certification: { ...ccna.certification!, officialBlueprintSnapshot: { ...s, rules: { ...s.rules, questionFormats: { state: 'needs-verification', value: null, evidenceIds: [] } } } } };
    if (templateFormats(hidden).disclosed || templateFormats(hidden).types) fail('undisclosed formats restrict questions');
    if (attachProblems(hidden, Q('Q-NW-1003'), includedDomains(hidden)[0].id, ORG).length) fail('a true/false question is refused without a known rule');
  });

  await attempt(AREA, 'C · every refusal has its own reason and nothing is attached', () => {
    const c = short('BP-PMP'); const d = includedDomains(c)[0].id;
    refused(() => attachQuestion(c, Q('Q-NW-1104'), d, ORG), /No approved version/, 'an unapproved question');
    refused(() => attachQuestion(c, Q('Q-NW-1010'), d, ORG), /Rejected/, 'a rejected question');
    refused(() => attachQuestion(c, Q('Q-NW-1011'), d, ORG), /Archived/, 'an archived question');
    refused(() => attachQuestion(c, Q('Q-NW-1003'), d, ORG), /doesn’t use this question format/, 'an unsupported format');
    const one = attachQuestion(c, Q('Q-NW-1100'), d, ORG);
    refused(() => attachQuestion(one, Q('Q-NW-1100'), d, ORG), /Already in this examination/, 'a duplicate');
    refused(() => attachQuestion(setMethod(c, d, 'random'), Q('Q-NW-1100'), d, ORG), /randomized pool/, 'a manual question in a randomized domain');
  });

  await attempt(AREA, 'a mapped question is attached to its own domain whichever domain is open; bulk adding respects targets', () => {
    const c0 = short('BP-PMP'); const [d1, d2] = includedDomains(c0).map((d) => d.id);
    const c = setQuestionDomain(c0, 'Q-NW-1100', d2);
    if (attachTarget(c, Q('Q-NW-1100'), d1) !== d2 || attachTarget(c, Q('Q-NW-1107'), d1) !== d1) fail('wrong target domain');
    const mine = qs.filter((q) => q.orgId === ORG); const one = attachMapped(c, mine, ORG);
    if (one.items.length !== 1 || one.items[0].qid !== 'Q-NW-1100' || one.items[0].domainId !== d2) fail('only the mapped question should be added, to its domain');
    if (attachMapped(one, mine, ORG).items.length !== 1) fail('a question was added twice');
    const all = mine.reduce((x, q) => setQuestionDomain(x, q.id, d2), c0); const target = domainRows(all, mine, ORG).find((r) => r.domain.id === d2)!.required;
    const n = attachMapped(all, mine, ORG).items.length; if (n !== target) fail(`${n} added for a target of ${target}`);
    if (attachMapped(setMethod(c, d2, 'random'), mine, ORG).items.length) fail('a randomized domain received manual questions');
  });

  await attempt(AREA, 'random selection reaches the required number, mixes levels and keeps every eligibility rule', () => {
    const diff = (x: Config) => { const n = { Easy: 0, Medium: 0, Hard: 0 }; x.items.forEach((i) => { n[liveVersion(Q(i.qid))!.meta.difficulty]++; }); return n; };
    const c = short('BP-PMP', 6); const need = questionsNeeded(c, qs, ORG); if (need !== 6) fail(`${need} needed, not 6`);
    const full = pickRandom(c, qs, ORG, { count: need, unmapped: true, random: rng('a') });
    if (full.items.length !== 6 || new Set(full.items.map((i) => i.qid)).size !== 6) fail(`${full.items.length} selected`);
    if (domainRows(full, qs, ORG).some((r) => r.attached !== r.required)) fail('domain targets are not met');
    if (full.items.some((i) => Q(i.qid).orgId !== ORG || attachProblems(c, Q(i.qid), i.domainId!, ORG).length)) fail('an ineligible question was picked');
    if (pickRandom(full, qs, ORG, { count: 5, unmapped: true }).items.length !== 6) fail('more than the target was picked');
    if (pickRandom(c, qs, ORG, { count: 6 }).items.length) fail('unmapped questions were used without consent');
    const seeds = ['a', 'b', 'c', 'd'].map((s) => text(pickRandom(c, qs, ORG, { count: 6, unmapped: true, random: rng(s) }).items.map((i) => i.qid).sort())); if (new Set(seeds).size < 2) fail('the selection is not random');
    const custom = pickRandom(newConfig('timed'), qs, ORG, { count: 9, random: rng('x') }); const n = diff(custom);
    if (custom.items.length !== 9 || Math.max(n.Easy, n.Medium, n.Hard) - Math.min(n.Easy, n.Medium, n.Hard) > 1) fail(`levels are not mixed: ${text(n)}`);
    const planned = { ...custom, sections: custom.sections.map((s) => ({ ...s, count: 9 })) }; if (pickRandom(planned, qs, ORG, { count: 3 }).items.length !== 12) fail('a planned section number limits a Custom examination');
    const one = pickRandom(newConfig('timed'), qs, ORG, { count: 500, bank: 'QB-102' }); if (!one.items.length || one.items.some((i) => Q(i.qid).bankId !== 'QB-102')) fail('another bank was used');
    return `custom mix ${text(n)}`;
  });

  await attempt(AREA, 'D · another Academy’s questions and banks are never shown, selectable or drawn', () => {
    const c = short('BP-CCNA'); const d = includedDomains(c)[0].id; const other = qs.find((q) => q.orgId !== ORG && liveVersion(q))!;
    const p = attachProblems(c, other, d, ORG); if (p.length !== 1 || p[0].code !== 'owner') fail('the refusal describes another Academy’s question');
    refused(() => attachQuestion(c, other, d, ORG), /organization/, 'another Academy’s question');
    if (filterQuestions(c, qs, ORG, { status: 'not-eligible' }).some((q) => q.orgId !== ORG) || bankOverview(c, BANKS0, qs, ORG).some((r) => r.bank.orgId !== ORG)) fail('another Academy’s records are listed');
    let r = setMapping(c, d, [liveVersion(other)!.meta.subject]); r = setPool(setMethod(r, d, 'random'), d, { ...emptyPool(1), banks: [other.bankId], diff: { Easy: 1, Medium: 0, Hard: 0 } });
    if (domainPoolCandidates(r, qs, ORG, d).length || pinPools(r, qs, ORG).certification!.domainPlan!.poolPins![d].members.length) fail('another Academy’s question entered the pool');
    if (!domainIssues(r, qs, ORG).errors.some((m) => m.includes('doesn’t belong to your organization'))) fail('a foreign bank is not reported');
  });

  await attempt(AREA, 'bank overview and filters agree with the question records', () => {
    const c = short('BP-CCNA'); const row = bankOverview(c, BANKS0, qs, ORG).find((r) => r.bank.id === 'QB-104')!;
    const inBank = qs.filter((q) => q.bankId === 'QB-104');
    if (row.total !== inBank.length || row.types.reduce((a, t) => a + t.n, 0) !== inBank.length) fail(`total ${row.total}`);
    if (row.approved !== 5 || row.eligible !== 3) fail(`approved ${row.approved}, eligible ${row.eligible} (expected 5 and 3: one true/false and one fill-in are not CCNA formats)`);
    const f = (x: Parameters<typeof filterQuestions>[3]) => filterQuestions(c, qs, ORG, x).map((q) => q.id);
    if (f({ banks: ['QB-104'], status: 'eligible' }).length !== 3) fail('eligible filter');
    if (f({ type: 'tf' }).some((id) => Q(id).type !== 'tf') || !f({ type: 'tf' }).length) fail('format filter');
    if (f({ taxDomain: 'd-dp' }).some((id) => Q(id).domain !== 'd-dp') || !f({ category: 'it-cloud' }).length || f({ category: 'e-struct' }).length) fail('taxonomy filters');
    if (f({}).includes('Q-NW-1011') || !f({ status: 'not-eligible' }).includes('Q-NW-1011')) fail('archived questions');
    if (text(f({ text: 'q-nw-1107' })) !== text(['Q-NW-1107'])) fail('search');
  });

  await attempt(AREA, 'A · a question can be moved to another domain without touching its record', () => {
    let c = short('BP-CCNA'); const [d1, , , d4] = includedDomains(c).map((d) => d.id);
    c = setMapping(c, d4, ['Network security']); c = attachQuestion(c, Q('Q-NW-1109'), d4, ORG);
    c = reassignItem(c, Q('Q-NW-1109'), d1);
    if (c.items[0].domainId !== d1 || questionDomain(c, Q('Q-NW-1109')).domainId !== d1) fail('not moved');
    if (domainIssues(c, qs, ORG).errors.length) fail(domainIssues(c, qs, ORG).errors.join(' '));
    refused(() => reassignItem(setMethod(c, d4, 'random'), Q('Q-NW-1109'), d4), /randomized pool/, 'a move into a randomized domain');
  });

  const pooled = (() => { let c = short('BP-CCNA', 10); const d2 = includedDomains(c)[1].id; c = setMapping(c, d2, ['Identity & access']); c = setPool(setMethod(c, d2, 'random'), d2, { ...emptyPool(3), banks: ['QB-101'], diff: { Easy: 1, Medium: 1, Hard: 1 }, method: 'per-candidate' }); return { c: pinPools(c, qs, ORG), d2 }; });

  await attempt(AREA, 'B · a randomized pool records its question versions and draws only from them', () => {
    const { c, d2 } = pooled(); const pin = planOf(c).poolPins![d2];
    if (pin.members.length !== 7 || pin.members.some((m) => m.v !== liveVersion(Q(m.qid))!.v)) fail(`recorded ${pin.members.length}`);
    if (pinPools(c, qs, ORG) !== c) fail('an unchanged pool was recorded again');
    const rt = buildRuntimeExam(c, qs, ORG, 'ENT-1'); if (rt.items.length !== 3 || rt.sources.some((s) => !pin.members.some((m) => m.qid === s.qid && m.v === s.v))) fail(`drew ${text(rt.sources)}`);
    const big = setPool(c, d2, { ...planOf(c).pools[d2], draw: 20 }); if (!domainIssues(big, qs, ORG).count.some((m) => m.includes('7 eligible questions for a draw of 20'))) fail('a draw larger than the pool passed');
    if (planOf(pinPools(setMethod(c, d2, 'manual'), qs, ORG)).poolPins![d2]) fail('a manual domain kept a recorded pool');
  });

  await attempt(AREA, 'E · later edits, new questions and archiving never change selected or pooled versions', () => {
    const { c: c0, d2 } = pooled(); const [d1] = includedDomains(c0).map((d) => d.id);
    const c = attachQuestion(c0, Q('Q-NW-1107'), d1, ORG);
    const run = (xs: Question[]) => { const r = buildRuntimeExam(c, xs, ORG, 'ENT-1'); return text([r.items, r.sources]); }; const base = run(qs);
    const ids = planOf(c).poolPins![d2].members.map((m) => m.qid);
    let later = qs.map((q) => (ids.includes(q.id) || q.id === 'Q-NW-1107' ? approvedEdit(q, { difficulty: 'Easy', subject: 'Something else' }) : q));
    later = [...later, { ...Q('Q-NW-1100'), id: 'Q-NW-QA1' }];
    if (run(later) !== base) fail('an edit or a new question changed what candidates get');
    if (pinPools(c, later, ORG) !== c) fail('the pool was recorded again without a change');
    if (domainIssues(c, later, ORG).errors.length) fail(`a pinned version was judged by the newer one: ${domainIssues(c, later, ORG).errors.join(' ')}`);
    const ch = poolChanges(c, later, ORG, d2); if (ch.newer.length !== 7 || text(ch.added) !== text(['Q-NW-QA1'])) fail(`changes ${text(ch)}`);
    // An unrelated pool edit resolves the pool again but keeps the versions already recorded.
    const edited = pinPools(setPool(c, d2, { ...planOf(c).pools[d2], tags: [], types: ['mcq', 'msq'] }), later, ORG); if (ids.some((id) => !planOf(edited).poolPins![d2].members.some((m) => m.qid === id && m.v === liveVersion(Q(id))!.v))) fail('editing the pool moved a recorded version');
    // Taking the new versions is an explicit choice. Q-NW-1107 now has the same subject, so it joins the pool and the overlap is reported.
    const up = refreshPool(setMapping(c, d2, ['Something else']), later, ORG, d2); const fresh = planOf(up).poolPins![d2].members;
    if (fresh.length !== 8 || fresh.some((m) => m.v === liveVersion(Q(m.qid))!.v)) fail('an explicit update did not take the new versions');
    if (!domainIssues(up, later, ORG).errors.some((m) => m.includes('Q-NW-1107 is selected manually and is also in the randomized pool'))) fail('a question both selected and pooled is not reported');
    const drawn = buildRuntimeExam(c, qs, ORG, 'ENT-1').sources.find((s) => ids.includes(s.qid))!.qid; const gone = swap(drawn, (q) => ({ ...q, status: 'Archived' }));
    if (run(gone) !== base) fail('archiving a question changed a delivered examination');
    if (domainPoolCandidates(c, gone, ORG, d2).length !== 6 || !domainIssues(c, gone, ORG).warnings.some((m) => m.includes(`${drawn} v`) && m.includes('can no longer be used'))) fail('no warning for an unavailable version');
    const bad = swap('Q-NW-1107', (q) => ({ ...q, status: 'Archived' })); if (!domainIssues(c, bad, ORG).errors.some((m) => m.startsWith('Q-NW-1107 v1: Archived'))) fail('an unavailable selected version is not reported');
  });

  await attempt(AREA, 'distribution: weights give a recommendation; only a defined allocation is an official requirement', () => {
    const c = createExamFromBlueprint(selection('BP-CCNA'), { format: 'full', questionCount: 20, durationMinutes: 120, domainIds: [] }, newConfig('timed'), { at: AT, takenCodes: [] });
    if (domainRows(c, qs, ORG).some((r) => r.officialCount !== null) || selectionSummary(c, qs, ORG).official.allocation) fail('an official allocation was invented from weights');
    if (selectionSummary(c, qs, ORG).official.total?.state === 'known') fail('CCNA has an invented official total');
    const d = includedDomains(c)[0].id; if (domainIssues(setOverride(c, d, 1), qs, ORG).errors.length) fail('changing a recommendation is an error');
    const snap = c.certification!.officialBlueprintSnapshot!; const n = [8, 5, 4, 2, 1];
    const def: Config = { ...c, certification: { ...c.certification!, officialBlueprintSnapshot: { ...snap, domains: snap.domains.map((x, i) => ({ ...x, questionAllocation: { state: 'known', value: n[i], evidenceIds: [] } })) } } };
    if (text(domainRows(def, qs, ORG).map((r) => r.required)) !== text(n)) fail('a defined allocation is not used');
    if (!domainIssues(setOverride(def, d, 1), qs, ORG).errors.some((m) => m.includes('official examination has 8'))) fail('leaving the official allocation is not reported');
  });

  await attempt(AREA, 'the summary adds up and lists what needs attention', () => {
    const { c: c0 } = pooled(); const [d1] = includedDomains(c0).map((d) => d.id);
    const c = attachQuestion(c0, Q('Q-NW-1107'), d1, ORG); const s = selectionSummary(c, qs, ORG);
    if (s.manual !== 1 || s.drawn !== 3 || s.total !== 4 || s.target !== 10) fail(text([s.manual, s.drawn, s.total, s.target]));
    if (s.difficulty.reduce((a, x) => a + x.selected + x.drawn, 0) !== 4 || s.formats.reduce((a, x) => a + x.selected, 0) !== 1 || s.pools[0].size !== 7) fail('breakdown');
    if (!s.issues.count.length || s.attention.length || s.unassigned.length) fail('issues');
    if (selectionSummary({ ...c, items: [...c.items, { qid: 'Q-GONE', v: 1, sectionId: 's1', marks: 1 }] }, qs, ORG).attention[0]?.qid !== 'Q-GONE') fail('a missing question is not listed');
  });

  await attempt(AREA, 'F · template snapshot and mappings stay as created; G · Custom Certification rules are unchanged', () => {
    const { c } = pooled(); const s = selection('BP-CCNA');
    const newer = snapshotBlueprint({ ...s, version: { ...s.version, id: 'BPV-CCNA-NEXT', label: 'Next' } }, AT);
    const kept = keepTemplateSnapshot(c, { ...c, certification: { ...c.certification!, blueprintVersion: 'BPV-CCNA-NEXT', officialBlueprintSnapshot: newer } });
    if (kept.certification!.blueprintVersion !== s.version.id || text(kept.certification!.domainPlan) !== text(c.certification!.domainPlan) || text(kept.certification!.officialBlueprintSnapshot) !== text(c.certification!.officialBlueprintSnapshot)) fail('the template version or mappings moved');
    for (const x of EXAMS0) { const cfg = x.versions[x.versions.length - 1].cfg; if (pinPools(cfg, qs, x.orgId) !== cfg) fail(`${x.id} was changed`); if (domainIssues(cfg, qs, x.orgId).errors.length) fail('template rules ran on a Custom examination'); }
    const rnd = EXAMS0.find((x) => x.id === 'EX-NW-03')!; const cfg = rnd.versions[rnd.versions.length - 1].cfg; if (!poolCandidates(cfg, qs).length) fail('the Custom pool is empty');
    if (text(qs) !== before) fail('a question record was changed');
  });
  clear();
}
