/* Blueprint initiative · Milestone 4 · acceptance tests: Standard and Custom examinations in the existing Candidate
   Examination Engine. Runs inside `npm run validate:workflows` against the in-memory demo store. Every test uses the
   real services and engine functions (createExamFromBlueprint, domain attachment, the runtime adapter, ensureProfile,
   newSession, toAttempt, scoreOf). No question is created: only the Academy's existing approved questions are used. */
import { CERTIFICATIONS0, BLUEPRINTS0 } from '@/data/domain/certifications';
import { PRODUCTS } from '@/data/domain/marketplace';
import { PROFILES, profileByEnt, type Profile } from '@/data/domain/examProfiles';
import { productOf, scoreOf, type Attempt, type Entitlement } from '@/data/domain/candidate';
import { EXAMS0, newConfig } from '@/data/domain/vendorExaminations';
import { QUESTIONS0, liveVersion } from '@/data/domain/vendorQuestions';
import type { Config, Exam } from '@/types/vendorExaminations';
import type { Question } from '@/types/vendorQuestions';
import type { CertificationBlueprint } from '@/types/certifications';
import { syncPublishedExams } from '@/services/bridge';
import { ensureProfile } from '@/services/workflows/examProfiles';
import { readKeep, writeKeep } from '@/services/workflows/keepRepository';
import { createVersion, resolveConflict } from '@/services/blueprints';
import { BP_STORE, applyMockSettings, attachQuestion, createExamFromBlueprint, domainIssues, findSelectableVersion, includedDomains, isEligibleFor, questionDomain, readBlueprintCatalogue, setMapping, setMethod, setPool, emptyPool, simulatePlatformPublication } from '@/services/examCreation';
import { buildRuntimeExam, mockIdentity, runtimeIssues } from '@/services/examRuntime';
import { newAttemptId, newSession, qsOf, toAttempt } from '@/features/examination/engine';
import { reviewItems } from '@/features/examination/answerReview';

type Attempter = (area: string, name: string, fn: () => Promise<string | void> | string | void) => Promise<void>;
const AT = '2026-12-23T12:00';
const ORG = 'ORG-2001';
const WHO = { actor: 'QA reviewer (validation script)', at: AT };

export async function runRuntimeAcceptance(attempt: Attempter, fail: (m: string) => never) {
  const qs = QUESTIONS0;
  const sel = (versionId: string) => {
    const found = findSelectableVersion(versionId) ?? fail(`${versionId} is not published`);
    return { certification: CERTIFICATIONS0.find((c) => c.id === found.blueprint.certificationId)!, blueprint: found.blueprint, version: found.version, evidence: found.evidence };
  };
  /** Maps subjects to domains and attaches every approved question of the Academy that is mapped there, up to the requirement. */
  const fill = (c0: Config, mapping: Record<string, string[]>, random: Record<string, { banks: string[]; diff: [number, number, number] }> = {}) => {
    let c = c0;
    const doms = includedDomains(c);
    for (const d of doms) c = setMapping(c, d.id, mapping[d.code] ?? []);
    for (const d of doms) {
      const req = (c.certification!.mockConfigurationOverrides!.domainAllocation[d.id] ?? 0);
      const rnd = random[d.code];
      if (rnd) { c = setMethod(c, d.id, 'random'); c = setPool(c, d.id, { ...emptyPool(req), banks: rnd.banks, diff: { Easy: rnd.diff[0], Medium: rnd.diff[1], Hard: rnd.diff[2] }, method: 'per-candidate' }); continue; }
      const mine = qs.filter((q) => isEligibleFor(c, q, ORG) && questionDomain(c, q).domainId === d.id).sort((a, b) => a.id.localeCompare(b.id)).slice(0, req);
      for (const q of mine) c = attachQuestion(c, q, d.id, ORG);
    }
    return c;
  };
  let seq = 0;
  /** Publishes a configuration as an Academy mock examination with direct candidate access (demo store only). */
  const publishExam = (cfg: Config, id = `EX-QA-${++seq}`): string => {
    const exams = readKeep<Exam[]>('ven:exams', () => EXAMS0);
    const ex: Exam = { id, orgId: ORG, status: 'Published', authorId: 'QA', created: AT, updated: AT, review: [], products: [], versions: [{ v: 1, status: 'Published', authorId: 'QA', created: AT, approved: AT, published: AT, summary: 'QA', cfg: { ...cfg, eligibility: { mode: 'all', note: '' }, previewed: true } }] };
    writeKeep('ven:exams', [...exams.filter((x) => x.id !== id), ex]);
    syncPublishedExams();
    return id;
  };
  /** Takes one attempt in the engine: answers with `answer(q)` (null leaves it blank), submits and scores it. */
  const sit = (examId: string, entId: string, answer: (q: ReturnType<typeof qsOf>[number]) => unknown = (q) => (q.manual ? 'Written answer' : q.key)) => {
    const pid = `p-exam-${examId.toLowerCase()}`; const p = productOf(pid); if (!p || p.id !== pid) fail(`product ${pid} missing`);
    const ent: Entitlement = { id: entId, productId: pid, source: 'Purchase', purchased: AT.slice(0, 10), expires: '2027-12-31', version: { id: examId, v: 1 }, attempts: 3, history: [], lastAccess: AT };
    ensureProfile(ent);
    const pr = profileByEnt(entId) ?? fail(`no exam profile for ${entId}`);
    const att: Attempt = { id: `ATT-${entId}`, n: 1, started: AT, minutes: 0, answered: 0, correct: [], status: 'In progress' };
    const s0 = newSession(pr, ent, att);
    const items = qsOf(s0);
    const answers: Record<number, never> = {}; const manualScores: Record<number, number> = {};
    for (const q of items) { const a = answer(q); if (a === null || a === undefined) continue; answers[q.n] = (q.manual ? 'Academy-reviewed answer' : a) as never; if (q.manual) manualScores[q.n] = 1; }
    const done = toAttempt({ ...s0, answers, manualScores, status: 'submitted', submittedAt: `${AT}:30`, stage: 'completed', elapsed: 600, remaining: s0.total - 600 }, att);
    return { pr, p, items, done, score: scoreOf(p, done), ent };
  };

  /* ---------- setup: PMP 2026 published through the real Milestone 1 workflow ---------- */
  await attempt('M4 Runtime', 'setup · PMP 2026 blueprint published after a person resolves its break-policy conflict', () => {
    const bps = readKeep<CertificationBlueprint[]>(BP_STORE.blueprints, () => BLUEPRINTS0);
    const bp = bps.find((b) => b.id === 'BP-PMP')!; let v = bp.versions.find((x) => x.id === 'BPV-PMP-2026')!;
    v = resolveConflict(v, 'parameters.breakPolicy', 0, WHO, 'Resolved for the Milestone 4 runtime tests.');
    writeKeep(BP_STORE.blueprints, bps.map((b) => (b.id === bp.id ? { ...b, versions: b.versions.map((x) => (x.id === v.id ? v : x)) } : b)));
    simulatePlatformPublication('BPV-PMP-2026', AT);
    sel('BPV-PMP-2026');
  });
  // Only formats the PMP template accepts count (Academy initiative M6), so Business Environment also takes Zero Trust questions.
  const PMP_MAP = { I: ['Identity & access'], II: ['Network security', 'Data protection'], III: ['Compliance', 'Governance', 'Zero Trust'] };

  /* 1 · PMP full-length mock */
  await attempt('M4 Runtime', '1 · PMP full-length mock: official 180 q / 240 min, unsupported rules reported, not publishable short of questions', () => {
    const c = fill(createExamFromBlueprint(sel('BPV-PMP-2026'), { format: 'full', questionCount: 180, durationMinutes: 240, domainIds: [] }, newConfig('timed'), { at: AT, takenCodes: [] }), PMP_MAP);
    const di = domainIssues(c, qs, ORG);
    if (!di.count.length) fail('a full-length mock with too few questions passed validation');
    const rt = buildRuntimeExam(c, qs, ORG, 'qa-full');
    if (rt.duration !== 240) fail(`duration ${rt.duration}`);
    if (rt.sections.map((s) => s.name).join('|') !== 'I People|II Process|III Business Environment') fail(`sections ${rt.sections.map((s) => s.name).join('|')}`);
    if (rt.sections.map((s) => s.weight).join() !== '33,41,26') fail(`weights ${rt.sections.map((s) => s.weight).join()}`);
    const ids = runtimeIssues(c).map((x) => `${x.id}:${x.level}`);
    for (const need of ['breaks:unsupported', 'unscored:adapted', 'pass:adapted', 'formats:unsupported']) if (!ids.includes(need)) fail(`missing runtime issue ${need} (${ids.join(', ')})`);
    return `required 180, attached ${c.items.length}; ${di.count.length} blocking count errors; issues: ${ids.join(', ')}`;
  });

  /* 2 · PMP short practice (manual + randomized), sat end to end */
  let shortId = ''; let shortCfg: Config | null = null;
  await attempt('M4 Runtime', '2 · PMP short practice: 15 q / 30 min, manual and randomized domains, sat and scored in the engine', () => {
    const c = fill(createExamFromBlueprint(sel('BPV-PMP-2026'), { format: 'short', questionCount: 15, durationMinutes: 30, domainIds: [] }, newConfig('timed'), { at: AT, takenCodes: [] }), PMP_MAP, { II: { banks: ['QB-101', 'QB-104'], diff: [2, 2, 2] } });
    const di = domainIssues(c, qs, ORG);
    if (di.count.length || di.errors.length) fail(`not publishable: ${[...di.count, ...di.errors].join(' | ')}`);
    shortCfg = c; shortId = publishExam(c);
    const p = productOf(`p-exam-${shortId.toLowerCase()}`);
    if (p.questions !== 15 || p.duration !== 30 || p.sections.map((s) => s.count).join() !== '5,6,4') fail(`product ${p.questions} q / ${p.duration} min / ${p.sections.map((s) => s.count).join()}`);
    const { score, done } = sit(shortId, 'ENT-QA-SHORT');
    if (!score || score.pct !== 100 || score.pass !== true || done.answered !== 15) fail(`score ${JSON.stringify(score)}`);
    return `15 questions in 3 domains (5/6/4); all correct → ${score.pct}%, Academy pass mark ${p.passMark}%`;
  });

  /* 3 · PMP domain practice */
  await attempt('M4 Runtime', '3 · PMP domain practice: selected domains run as sections with their own navigation', () => {
    const base = createExamFromBlueprint(sel('BPV-PMP-2026'), { format: 'full', questionCount: 180, durationMinutes: 240, domainIds: [] }, newConfig('timed'), { at: AT, takenCodes: [] });
    const doms = includedDomains(base);
    let c = applyMockSettings({ ...base, rules: { ...base.rules, navigation: 'section' } }, { format: 'domain', questionCount: 8, durationMinutes: 20, domainIds: [doms[0].id, doms[2].id] }, AT);
    c = fill(c, PMP_MAP);
    const di = domainIssues(c, qs, ORG);
    if (di.count.length || di.errors.length) fail(`not publishable: ${[...di.count, ...di.errors].join(' | ')}`);
    const id = publishExam(c);
    const { pr, score, p } = sit(id, 'ENT-QA-DOMAIN');
    if (p.sections.length !== 2 || !p.sections[0].name.startsWith('I ') || !p.sections[1].name.startsWith('III ')) fail(`sections ${p.sections.map((s) => s.name).join('|')}`);
    if (pr.policy.navigation !== c.rules.navigation) fail(`navigation ${pr.policy.navigation} ≠ ${c.rules.navigation}`);
    if (p.sections.reduce((a, s) => a + s.weight, 0) !== 100) fail('domain weights don’t add up');
    if (!score || score.domains.length !== 2) fail('no domain results');
    return `${p.questions} q, ${p.duration} min, ${c.rules.navigation} navigation; weights ${p.sections.map((s) => `${s.name.split(' ')[0]} ${s.weight}%`).join(', ')}`;
  });

  /* 4 · CCNA mock */
  let ccnaId = '';
  await attempt('M4 Runtime', '4 · CCNA domain practice mock: domains 2.0 (randomized) and 4.0 (manual) run and score', () => {
    const base = createExamFromBlueprint(sel('BPV-CCNA-20'), { format: 'full', questionCount: 20, durationMinutes: 120, domainIds: [] }, newConfig('timed'), { at: AT, takenCodes: [] });
    const d = includedDomains(base); const d2 = d.find((x) => x.code === '2.0')!; const d4 = d.find((x) => x.code === '4.0')!;
    let c = applyMockSettings(base, { format: 'domain', questionCount: 9, durationMinutes: 30, domainIds: [d2.id, d4.id] }, AT);
    c = fill(c, { '2.0': ['Identity & access'], '4.0': ['Network security'] }, { '2.0': { banks: ['QB-101'], diff: [2, 2, 1] } });
    const di = domainIssues(c, qs, ORG);
    if (di.count.length || di.errors.length) fail(`not publishable: ${[...di.count, ...di.errors].join(' | ')}`);
    ccnaId = publishExam(c);
    const { score, p } = sit(ccnaId, 'ENT-QA-CCNA');
    if (!score || score.pct !== 100) fail(`score ${score?.pct}`);
    if (!runtimeIssues(c).some((x) => x.id === 'formats')) fail('CCNA performance-based formats not reported');
    return `${p.questions} q (${p.sections.map((s) => `${s.name.split(' ')[0]}: ${s.count}`).join(', ')}), ${p.duration} min`;
  });

  /* 5 · Custom certification exam */
  await attempt('M4 Runtime', '5 · Custom examination (EX-NW-01 configuration) runs with its own sections, versions and navigation', () => {
    const ex = EXAMS0.find((x) => x.id === 'EX-NW-01')!; const cfg = ex.versions[ex.versions.length - 1].cfg;
    const rt = buildRuntimeExam(cfg, qs, ORG, 'qa');
    if (rt.sections.some((s) => s.domainId)) fail('custom exam treated as blueprint');
    const pinned = rt.sources.every((s) => cfg.items.some((i) => i.qid === s.qid && i.v === s.v));
    if (!pinned) fail('a question version other than the pinned one was used');
    const id = publishExam(cfg);
    const { score, pr, p } = sit(id, 'ENT-QA-CUSTOM');
    if (!score) fail('no result (manual review pending?)');
    if (pr.policy.navigation !== cfg.rules.navigation) fail('navigation not taken from the exam');
    if (mockIdentity(readKeep<Exam[]>('ven:exams', () => EXAMS0).find((x) => x.id === id)!)?.certification) fail('custom exam labelled as a certification mock');
    return `${p.questions} q in ${p.sections.length} sections (${p.sections.map((s) => s.count).join('/')}), ${cfg.rules.navigation} navigation, ${score!.pct}%`;
  });

  /* 6 · Manual question selection */
  await attempt('M4 Runtime', '6 · Manual selection: exactly the attached questions, at their pinned versions, in their domains', () => {
    const c = shortCfg ?? fail('needs test 2');
    const rt = buildRuntimeExam(c, qs, ORG, 'any-seed');
    const man = rt.sources.filter((s) => rt.sections[s.section].domainId !== includedDomains(c)[1].id);
    const ok = man.every((s) => c.items.some((i) => i.qid === s.qid && i.v === s.v && i.domainId === rt.sections[s.section].domainId));
    if (!ok || man.length !== c.items.length) fail('manual items moved, changed version or domain');
  });

  /* 7 · Randomized question selection */
  await attempt('M4 Runtime', '7 · Randomized selection: per-domain pool keeps the difficulty split; custom random pool draws its count', () => {
    const c = shortCfg ?? fail('needs test 2');
    const proc = includedDomains(c)[1].id;
    const drawn = (seed: string) => { const rt = buildRuntimeExam(c, qs, ORG, seed); const i = rt.sections.findIndex((s) => s.domainId === proc); return rt.sources.filter((s) => s.section === i).map((s) => s.qid); };
    const a = drawn('ENT-A');
    const split = ['Easy', 'Medium', 'Hard'].map((d) => a.filter((id) => liveVersion(qs.find((q) => q.id === id)!)!.meta.difficulty === d).length).join('/');
    if (a.length !== 6 || split !== '2/2/2') fail(`draw ${a.length}, split ${split}`);
    const differs = ['ENT-B', 'ENT-C', 'ENT-D', 'ENT-E'].some((s) => drawn(s).sort().join() !== [...a].sort().join());
    const ex3 = EXAMS0.find((x) => x.id === 'EX-NW-03')!; const c3 = ex3.versions[ex3.versions.length - 1].cfg;
    const r3 = buildRuntimeExam(c3, qs, ORG, 'ENT-A');
    if (!r3.items.length) fail('custom randomized exam drew nothing');
    return `PMP Process pool: ${a.length} drawn (${split}); other candidates get a different draw: ${differs}; custom EX-NW-03: ${r3.items.length} of ${c3.pool.draw} drawn`;
  });

  /* 8 · Domain-specific scoring */
  await attempt('M4 Runtime', '8 · Domain-specific scoring: each domain scored separately and weighted by its blueprint weight', () => {
    const pid = `p-exam-${shortId.toLowerCase()}`;
    const { score } = sit(shortId, 'ENT-QA-SCORING', (q) => (q.section === 0 ? (q.manual ? 'Written answer' : q.key) : null));
    if (!score) fail('no result');
    const w = productOf(pid).sections[0].weight;
    if (score.domains.map((d) => d.pct).join() !== '100,0,0' || score.pct !== w) fail(`domains ${score.domains.map((d) => d.pct).join()}, total ${score.pct} (expected ${w})`);
    if (score.pass !== false) fail('a 33% mock passed');
    return `People only → ${score.pct}% overall (People weight ${w}%), result below the Academy pass mark`;
  });

  /* 9 · Examination submission, 10 · result generation */
  await attempt('M4 Runtime', '9 · Submission: the engine records a submitted attempt with credit per domain', () => {
    const { done, items } = sit(ccnaId, 'ENT-QA-SUBMIT', (q) => (q.n % 2 ? (q.manual ? 'Written answer' : q.key) : null));
    if (done.status !== 'Submitted' || done.answered !== Math.ceil(items.length / 2) || done.correct.length !== 2) fail(JSON.stringify(done));
    return `${done.answered} of ${items.length} answered; credit ${done.correct.join(' / ')}`;
  });
  await attempt('M4 Runtime', '9b · Answer review: every question comes back with the answer given, its outcome and the Academy’s justification', () => {
    const { done, items, ent, score } = sit(ccnaId, 'ENT-QA-REVIEW', (q) => (q.n % 2 ? (q.manual ? 'Written answer' : q.key) : null));
    const rows = reviewItems(ent, done.responses, done.marked) ?? fail('no answers were kept with the attempt');
    if (rows.length !== items.length) fail(`${rows.length} of ${items.length} questions`);
    if (rows.some((r) => (r.q.n % 2 ? r.state !== 'correct' || r.resp == null : r.state !== 'unanswered'))) fail('an outcome doesn’t match the answer given');
    if (score && rows.filter((r) => r.state === 'correct').length !== score.correct) fail('the review and the score disagree');
    const qs = readKeep<Question[]>('ven:questions', () => QUESTIONS0); const written = new Set(qs.flatMap((q) => q.versions.map((v) => v.content.explanation)).filter(Boolean));
    const why = rows.filter((r) => r.q.explanation && written.has(r.q.explanation)).length; if (!why) fail('justifications from the question bank are missing');
    if (newAttemptId([{ ...ent, history: [{ ...done, id: 'ATT-73101' }] }], 1) === 'ATT-73101') fail('two attempts share a reference');
    return `${rows.length} questions, ${why} with a justification`;
  });
  await attempt('M4 Runtime', '10 · Result generation: mock result names blueprint, Academy exam and Academy pass mark, never official', () => {
    const ex = readKeep<Exam[]>('ven:exams', () => EXAMS0).find((x) => x.id === shortId)!;
    const m = mockIdentity(ex, 1) ?? fail('no identity');
    if (!m.certification || m.certification.code !== 'PMP' || !m.certification.versionId.startsWith('BPV-PMP-2026')) fail(JSON.stringify(m));
    if (m.academyPass !== productOf(`p-exam-${shortId.toLowerCase()}`).passMark) fail('Academy pass mark differs from the product');
    if (!/not published/i.test(m.certification.officialPass)) fail(`official pass "${m.certification.officialPass}" — an unverified value was shown`);
    const p = productOf(`p-exam-${shortId.toLowerCase()}`);
    if (!p.includes.some((x) => /not an official exam/.test(x))) fail('catalogue entry doesn’t say it is not official');
    return `${m.certification.provider} ${m.certification.code} · ${m.certification.versionLabel} · Academy pass ${m.academyPass}% · official: ${m.certification.officialPass}`;
  });

  /* 11 · Browser refresh and persistence */
  await attempt('M4 Runtime', '11 · Refresh: the exam profile rebuilds identically (same questions, order, options and keys)', () => {
    const ent = 'ENT-QA-SHORT';
    const before = JSON.stringify((profileByEnt(ent) as Profile).authored);
    PROFILES.splice(PROFILES.findIndex((p) => p.entId === ent), 1); // what a page reload does: profiles are rebuilt from the store
    sit(shortId, ent);
    if (JSON.stringify(profileByEnt(ent)!.authored) !== before) fail('questions changed after a reload');
  });

  /* 12 · Blueprint version immutability */
  await attempt('M4 Runtime', '12 · A new blueprint version doesn’t change published examinations or their runtime', () => {
    const exams0 = JSON.stringify(readKeep<Exam[]>('ven:exams', () => EXAMS0).filter((x) => x.id.startsWith('EX-QA')));
    const prod0 = JSON.stringify(PRODUCTS.find((p) => p.id === `p-exam-${ccnaId.toLowerCase()}`));
    const bps = readKeep<CertificationBlueprint[]>(BP_STORE.blueprints, () => BLUEPRINTS0);
    const bp = bps.find((b) => b.id === 'BP-CCNA')!;
    const { bp: next, version } = createVersion(bp, 'BPV-CCNA-20', 'v2.1 · QA revision', '2.1', WHO);
    writeKeep(BP_STORE.blueprints, bps.map((b) => (b.id === bp.id ? next : b)));
    simulatePlatformPublication(version.id, AT);
    syncPublishedExams();
    if (findSelectableVersion('BPV-CCNA-20')) fail('the superseded version is still selectable');
    if (!readBlueprintCatalogue().entries.some((e) => e.blueprint?.id === 'BP-CCNA')) fail('catalogue lost CCNA');
    if (JSON.stringify(readKeep<Exam[]>('ven:exams', () => EXAMS0).filter((x) => x.id.startsWith('EX-QA'))) !== exams0) fail('a published examination changed');
    if (JSON.stringify(PRODUCTS.find((p) => p.id === `p-exam-${ccnaId.toLowerCase()}`)) !== prod0) fail('the candidate product changed');
    const m = mockIdentity(readKeep<Exam[]>('ven:exams', () => EXAMS0).find((x) => x.id === ccnaId)!)!;
    if (m.certification!.versionId !== 'BPV-CCNA-20') fail('the exam now reports the new blueprint version');
    return `${version.id} published; ${ccnaId} still delivers blueprint ${m.certification!.versionId}`;
  });
}
