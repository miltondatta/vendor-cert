/* Academy initiative · Milestone 8 · Integration tests across the modules: references between templates, examinations,
   questions and candidates; version preservation for new, published and completed examinations; Academy isolation.
   Runs inside `npm run validate:workflows`. */
import type { Attempt, Entitlement } from '@/types/candidate';
import type { Config, Exam } from '@/types/vendorExaminations';
import type { Question } from '@/types/vendorQuestions';
import { SEED_VERSION } from '@/data/seed';
import { PRE_EXAMPLES_SEED_VERSION, STANDARD_EXAMPLE_IDS, addStandardExamples, updateTemplateTitles } from '@/data/migrations/standardExamples';
import { BLUEPRINTS0, CERTIFICATIONS0, EVIDENCE0, PROVIDERS } from '@/data/domain/certifications';
import { BANKS0, QUESTIONS0, liveVersion } from '@/data/domain/vendorQuestions';
import { EXAMS0, elive, isStandard } from '@/data/domain/vendorExaminations';
import { PRODUCTS } from '@/data/domain/marketplace';
import { productOf, productOfEnt, scoreOf, versionOf } from '@/data/domain/candidate';
import { contentKey, domainIssues, planOf } from '@/services/examCreation';
import { snapshotBlueprint } from '@/services/examCreation/createExamFromBlueprint';
import { buildRuntimeExam, mockIdentity } from '@/services/examRuntime';
import { syncPublishedExams } from '@/services/bridge';
import { examProductId } from '@/services/examAccess';
import { demo } from '@/services/demoStore';
import { questionUses } from '@/features/vendor/questions/usage';

type Attempter = (area: string, name: string, fn: () => Promise<string | void> | string | void) => Promise<void>;
const AREA = 'M8 Integration'; const text = (x: unknown) => JSON.stringify(x);

export async function runIntegrationAcceptance(attempt: Attempter, fail: (m: string) => never) {
  const qs = QUESTIONS0;
  const exam = (id: string) => EXAMS0.find((e) => e.id === id) ?? fail(`${id} missing`);
  const show = (exams: Exam[]) => { demo.set('ven:exams', exams); syncPublishedExams(); };
  const restore = () => { demo.delete('ven:exams'); demo.delete('ven:questions'); syncPublishedExams(); };
  const edited = (q: Question): Question => { const v = liveVersion(q); return v ? { ...q, status: 'Approved', versions: [...q.versions, { ...v, v: Math.max(...q.versions.map((x) => x.v)) + 1, status: 'Approved', content: { ...v.content, text: 'Edited later' } }] } : q; };

  await attempt(AREA, 'sample data has both examination types; every Standard one refers to a real authority, certification and template version', () => {
    const std = EXAMS0.flatMap((e) => e.versions.filter((v) => isStandard(v.cfg)).map((v) => ({ e, c: v.cfg })));
    if (!std.length || std.length === EXAMS0.length) fail('one examination type is missing');
    if (!std.some(({ e }) => e.status === 'Published') || !std.some(({ e }) => e.status === 'Draft')) fail('a published and a draft Standard example are needed');
    for (const { e, c } of std) {
      const m = c.certification!, s = m.officialBlueprintSnapshot!;
      const provider = PROVIDERS.find((p) => p.id === m.authorityId), cert = CERTIFICATIONS0.find((x) => x.id === m.certificationId && x.providerId === m.authorityId);
      const bp = BLUEPRINTS0.find((b) => b.id === m.blueprintId && b.certificationId === m.certificationId), ver = bp?.versions.find((v) => v.id === m.blueprintVersion);
      if (!provider || !cert || !bp || !ver) return fail(`${e.id}: broken reference`);
      if (contentKey(snapshotBlueprint({ certification: cert, provider, blueprint: bp, version: ver, evidence: EVIDENCE0 }, s.capturedAt)) !== contentKey(s)) fail(`${e.id}: the snapshot differs from ${ver.id}`);
      if (!provider.illustrative || !/illustrative/i.test(c.basic.name)) fail(`${e.id} is not marked as illustrative`);
      if (e.status === 'Published' && (domainIssues(c, qs, e.orgId).errors.length || domainIssues(c, qs, e.orgId).count.length)) fail(`${e.id}: ${text(domainIssues(c, qs, e.orgId))}`);
    }
    return `${std.length} Standard, ${EXAMS0.length - std.length} Custom`;
  });

  await attempt(AREA, 'every selected or pooled question exists in that version and belongs to the examination’s Academy', () => {
    let n = 0;
    for (const e of EXAMS0) for (const v of e.versions) {
      const pins = Object.values(planOf(v.cfg).poolPins ?? {}).flatMap((p) => p.members);
      for (const r of [...v.cfg.items, ...pins]) { n += 1; const q = qs.find((x) => x.id === r.qid); if (!q || q.orgId !== e.orgId || !q.versions.some((x) => x.v === r.v)) fail(`${e.id} v${v.v}: ${r.qid} v${r.v}`); if (!BANKS0.some((b) => b.id === q!.bankId && b.orgId === e.orgId)) fail(`${r.qid}: bank`); }
    }
    return `${n} references`;
  });

  await attempt(AREA, 'A · an examination on template version 1 is unchanged after version 2 is published', () => {
    const e = exam('EX-NW-21'), c = elive(e)!.cfg, m = c.certification!;
    const bp = BLUEPRINTS0.find((b) => b.id === m.blueprintId)!;
    if (bp.publishedVersionId === m.blueprintVersion) fail('the example no longer uses an earlier version');
    if (bp.versions.find((v) => v.id === m.blueprintVersion)?.status !== 'Superseded') fail('the earlier version is not kept');
    if (text(m.officialBlueprintSnapshot!.domains.map((d) => d.weight.value)) !== text([40, 35, 25])) fail('the examination took the new weights');
    if (mockIdentity(e, 1)?.certification?.versionId !== m.blueprintVersion) fail('candidates see another template version');
    if (exam('EX-NW-22').versions[0].cfg.certification!.blueprintVersion !== bp.publishedVersionId) fail('a newer examination can’t use the new version');
  });

  await attempt(AREA, 'B · a published Standard examination keeps its question versions after every question is edited', () => {
    const c = elive(exam('EX-NW-21'))!.cfg; const run = (xs: Question[]) => { const r = buildRuntimeExam(c, xs, 'ORG-2001', 'ENT-1'); return text([r.items, r.sources, r.sections]); };
    if (run(qs.map(edited)) !== run(qs)) fail('a later edit reached the examination');
    return `${buildRuntimeExam(c, qs, 'ORG-2001', 'ENT-1').items.length} questions`;
  });

  await attempt(AREA, 'C · a completed result stays the same after a new examination version, question edits and archiving', () => {
    const base = exam('EX-NW-21'), v1 = base.versions[0], id = examProductId(base.id);
    try {
      show([base]);
      const p = productOf(id) ?? fail('not available to candidates'); const held = versionOf(id);
      const counts = p.sections.map((s) => s.count!);
      const done: Attempt = { id: 'ATT-T1', n: 1, started: '2026-12-18T10:00', submitted: '2026-12-18T10:15', minutes: 15, answered: p.questions, correct: counts.map((n, i) => (i ? n - 1 : n)), status: 'Submitted' };
      const ent = { id: 'ENT-T1', productId: id, version: { id: held.id, v: held.v }, history: [done] } as unknown as Entitlement;
      const result = () => { const at = productOfEnt(ent); return text([at.title, at.passMark, at.questions, at.duration, scoreOf(at, done), mockIdentity(demo.get('ven:exams') ? (demo.get('ven:exams') as Exam[])[0] : base, ent.version.v)]); };
      const before = result();
      // version 2: two domains instead of three, another name and pass mark
      const cfg: Config = { ...v1.cfg, basic: { ...v1.cfg.basic, name: 'Another name' }, evaluation: { ...v1.cfg.evaluation, passPct: 95 }, items: v1.cfg.items.slice(0, 5), certification: { ...v1.cfg.certification!, domainPlan: { ...planOf(v1.cfg), methods: {}, poolPins: {} } } };
      const two: Exam = { ...base, versions: [{ ...v1, status: 'Superseded' }, { ...v1, v: 2, cfg, published: '2026-12-20' }] };
      demo.set('ven:questions', qs.map(edited)); show([two]);
      if (PRODUCTS.find((x) => x.id === id)?.title !== 'Another name' || versionOf(id).v !== 2) fail('new candidates don’t get version 2');
      if (result() !== before) fail(`the completed result changed: ${before} → ${result()}`);
      show([{ ...two, status: 'Archived', versions: two.versions.map((v) => (v.v === 2 ? { ...v, status: 'Archived' } : v)) }]);
      if (PRODUCTS.some((x) => x.id === id)) fail('an archived examination is still offered');
      if (result() !== before) fail('archiving changed the completed result');
    } finally { restore(); }
  });

  await attempt(AREA, 'one Academy’s changes and question usage never include another Academy', () => {
    const own = (org: string) => questionUses(EXAMS0.filter((e) => e.orgId === org));
    for (const org of ['ORG-2001', 'ORG-2003']) for (const qid of own(org).keys()) if (qs.find((q) => q.id === qid)?.orgId !== org) fail(`${org} uses ${qid}`);
    const uses = own('ORG-2001').get('Q-NW-1112') ?? []; if (!uses.some((u) => u.examId === 'EX-NW-21' && u.live && u.pool)) fail('a recorded pool is missing from question usage');
    if (EXAMS0.some((e) => /^EX-AT/.test(e.id) !== (e.orgId === 'ORG-2003'))) fail('an examination id belongs to another Academy');
  });

  await attempt(AREA, 'saved data of the previous version gets the examples once and keeps everything else', async () => {
    const examples = EXAMS0.filter((e) => STANDARD_EXAMPLE_IDS.includes(e.id));
    const mine = [{ ...exam('EX-NW-01'), updated: '2030-01-01' }, { ...exam('EX-NW-03'), id: 'EX-NW-12' }] as Exam[];
    const next = addStandardExamples(mine, EXAMS0);
    if (text(next.slice(0, 2)) !== text(mine) || text(next.slice(2)) !== text(examples)) fail('user examinations changed or examples missing');
    if (addStandardExamples(next, EXAMS0) !== next) fail('examples were added twice');
    const t = [{ id: 'BP-PMP', title: 'PMP examination blueprint' }, { id: 'BP-CCNA', title: 'My own title' }];
    if (text(updateTemplateTitles(t, BLUEPRINTS0).map((x) => x.title)) !== text(['PMP examination template', 'My own title'])) fail('titles');
    if ((SEED_VERSION as string) === PRE_EXAMPLES_SEED_VERSION) fail('the sample-data version was not changed');
  });
}
