/* Academy initiative · Milestone 3 · Certification Authority and Standard Examination Template data model.
   Runs inside `npm run validate:workflows` on the in-memory demo store, starting from the catalogue seed. Uses the real
   workflow, repositories and examination creation. The "official" values changed below exist only in these tests. */
import { STANDARD_EXAMPLE_IDS } from '@/data/migrations/standardExamples';
import { EXAMS0, newConfig } from '@/data/domain/vendorExaminations';
import { QUESTIONS0 } from '@/data/domain/vendorQuestions';
import { PRE_TEMPLATES_SEED_VERSION, upgradeCatalogue } from '@/data/migrations/examTemplates';
import { SEED_VERSION } from '@/data/seed';
import { archiveTemplate, compareVersions, correctField, createVersion, findQuestionContent, formatValue, immutabilityViolations, publish, restoreTemplate, structureIssues, transition, verifyField } from '@/services/blueprints';
import { demo } from '@/services/demoStore';
import { applyMockSettings, attachQuestion, createExamFromBlueprint, findSelectableVersion, isAttachable, readBlueprintCatalogue, readBlueprintStore, simulatePlatformPublication } from '@/services/examCreation';
import {
  authorityRepository, catalogueIssues, certificationRepository, disclosureOf, examinationReferenceOf, fieldVerificationOf, isOfficialSource, isSelectable, sourceRepository,
  templateRepository, templateStatusOf, templateVersionIssues, validateTemplateSelection, type SelectionIssueCode, type TemplateSelection,
} from '@/services/examTemplates';
import type { BlueprintField, BlueprintVersion, CertificationBlueprint, NumberRange } from '@/types/certifications';
import type { Config, Exam } from '@/types/vendorExaminations';

type Attempter = (area: string, name: string, fn: () => Promise<string | void> | string | void) => Promise<void>;
const AT = '2026-12-23T18:00', AREA = 'M3 Templates';
const WHO = { actor: 'QA reviewer (validation script)', at: AT };
const CCNA: TemplateSelection = { authorityId: 'PRV-CISCO', certificationId: 'CERT-CCNA', templateId: 'BP-CCNA', templateVersionId: 'BPV-CCNA-20' };
const text = (x: unknown) => JSON.stringify(x);
const known = <T,>(value: T): BlueprintField<T> => ({ state: 'known', value, evidenceIds: ['EV-X'], origin: 'admin-entry', verification: 'human-verified' });

export async function runTemplateAcceptance(attempt: Attempter, fail: (m: string) => never) {
  demo.deleteMany(demo.keys('adm:bp:'));
  const store = readBlueprintStore;
  const tpl = (id: string) => store().blueprints.find((b) => b.id === id) ?? fail(`${id} missing`);
  const ver = (t: string, v: string) => tpl(t).versions.find((x) => x.id === v) ?? fail(`${v} missing`);
  const codes = (s: TemplateSelection) => validateTemplateSelection(s, store()).filter((i) => i.severity === 'error').map((i) => i.code);
  const refused = async (what: string, f: () => unknown) => { try { await f(); } catch (e) { return e instanceof Error ? e.message : String(e); } return fail(`${what} was accepted`); };

  await attempt(AREA, '1–4 · authorities, certifications, templates and versions are linked; ids and codes unique', () => {
    const c = store(); const bad = catalogueIssues(c); if (bad.length) fail(bad.join(' | '));
    const need: Record<string, string[]> = { PMI: ['CERT-PMP', 'CERT-CAPM', 'CERT-PMI-ACP'], CISCO: ['CERT-CCNA', 'CERT-CCNP-ENT', 'CERT-CCNP-SEC'], AWS: ['CERT-AWS-CP', 'CERT-AWS-SAA', 'CERT-AWS-SAP'], MICROSOFT: ['CERT-AZ-900', 'CERT-AZ-104', 'CERT-AZ-305', 'CERT-AZ-500'], ISACA: ['CERT-CISA', 'CERT-CISM', 'CERT-CRISC'], COMPTIA: ['CERT-APLUS', 'CERT-NETPLUS', 'CERT-SECPLUS'], ISC2: ['CERT-CISSP', 'CERT-CCSP'], PEOPLECERT: ['CERT-ITIL4F', 'CERT-PRINCE2F', 'CERT-PRINCE2P'], 'EC-COUNCIL': ['CERT-CEH'] };
    for (const [code, ids] of Object.entries(need)) for (const id of ids) if (c.certifications.find((x) => x.id === id)?.providerId !== c.providers.find((a) => a.code === code)?.id) fail(`${id} is not linked to ${code}`);
    if (!catalogueIssues({ ...c, certifications: c.certifications.map((x) => (x.id === 'CERT-CEH' ? { ...x, providerId: 'PRV-NONE' } : x)) }).length) fail('a broken link was not found');
    return `${c.providers.length} authorities, ${c.certifications.length} certifications, ${c.blueprints.length} templates, ${c.blueprints.flatMap((b) => b.versions).length} versions`;
  });

  await attempt(AREA, 'the initial catalogue claims nothing: no template approved or published, empty drafts hold no value', () => {
    // The fictional sample authority (Milestone 4) is excluded: it demonstrates a published template with made-up values.
    const all = store(); const samples = new Set(all.providers.filter((p) => p.illustrative).map((p) => p.id)); const real = all.certifications.filter((x) => !samples.has(x.providerId)).map((x) => x.id);
    const c = { ...all, blueprints: all.blueprints.filter((b) => real.includes(b.certificationId)) };
    for (const b of c.blueprints) if (!['draft', 'under_review'].includes(templateStatusOf(b)) || b.publishedVersionId) fail(`${b.id} is ${templateStatusOf(b)}`);
    if (c.blueprints.some((b) => b.versions.some((v) => /human-verified/.test(text([v.identity, v.parameters, v.domains, v.rules]))))) fail('a seed value claims human verification');
    for (const id of ['BP-AWS-SAA', 'BP-AZ-104', 'BP-SECPLUS', 'BP-ITIL4F']) {
      const v = tpl(id).versions[0];
      for (const f of [v.identity, v.parameters, v.rules].flatMap((g) => Object.values(g) as BlueprintField<unknown>[])) if (f.value !== null || disclosureOf(f) !== 'requires_verification') fail(`${id} holds a value`);
      if (v.domains.length) fail(`${id} holds domains`);
    }
    if (readBlueprintCatalogue().entries.some((e) => e.published)) fail('something is selectable');
  });

  await attempt(AREA, '8 · missing and undisclosed values keep their own state and never become zero, false or unrestricted', () => {
    if (disclosureOf(undefined) !== 'requires_verification' || fieldVerificationOf(undefined) !== 'requires_review') fail('an absent field was read as known');
    const v = ver('BP-CCNA', 'BPV-CCNA-20');
    if (disclosureOf(v.parameters.totalQuestions) === 'officially_disclosed' || v.parameters.totalQuestions.value !== null) fail('CCNA question count was filled in');
    if (disclosureOf(v.rules.negativeMarking) !== 'requires_verification') fail('negative marking was assumed');
    if (disclosureOf(v.rules.approachMix) !== 'not_applicable' || disclosureOf({ ...known(1), state: 'not-disclosed', value: null }) !== 'not_disclosed' || disclosureOf(known(5)) !== 'officially_disclosed') fail('disclosure mapping');
    if (fieldVerificationOf(ver('BP-PMP', 'BPV-PMP-2026').parameters.breakPolicy) !== 'conflicting_sources') fail('source conflict hidden');
    if (structureIssues(v).length) fail('undisclosed numbers were checked');
    const t = (min: number | null, max: number | null) => formatValue({ min, max });
    if (t(20, 25) !== '20–25' || t(null, 90) !== 'up to 90' || t(100, null) !== 'at least 100') fail('ranges');
  });

  await attempt(AREA, '9 · invalid weights, counts, allocations and sections are found; other examination structures are accepted', () => {
    const v = ver('BP-PMP', 'BPV-PMP-2026'); const errs = (x: BlueprintVersion) => structureIssues(x).length;
    if (errs(v)) fail(`PMP: ${structureIssues(v)[0].message}`);
    const dom = (f: (d: BlueprintVersion['domains'][number], i: number) => object): BlueprintVersion => ({ ...v, domains: v.domains.map((d, i) => ({ ...d, ...f(d, i) })) });
    const par = (p: object): BlueprintVersion => ({ ...v, parameters: { ...v.parameters, ...p } });
    const sec = (list: [string, number, string[]][], count: number) => ({ ...par({ sectionCount: known(count) }), sections: list.map(([id, m, domainIds], i) => ({ id, name: id, order: i + 1, durationMinutes: known(m), domainIds, evidenceIds: [] })) });
    const d0 = v.domains[0].id;
    const wrong: [string, BlueprintVersion][] = [
      ['weight above 100', dom((_, i) => (i ? {} : { weight: known(140) }))], ['negative weight', dom((_, i) => (i ? {} : { weight: known(-5) }))],
      ['partly stated weights above 100', dom((d, i) => (i === 2 ? { weight: { ...d.weight, state: 'not-disclosed', value: null } } : { weight: known(60) }))],
      ['scored + unscored ≠ total', par({ unscoredQuestions: known(25) })], ['zero duration', par({ durationMinutes: known(0) })],
      ['allocations ≠ total', dom(() => ({ questionAllocation: known(50) }))], ['ranges that cannot reach 100', dom(() => ({ weightRange: known<NumberRange>({ min: 5, max: 10 }) }))],
      ['reversed range', dom((_, i) => (i ? {} : { weightRange: known<NumberRange>({ min: 30, max: 20 }) }))],
      ['section with an unknown domain', sec([['A', 60, ['DOM-NONE']]], 1)], ['sections longer than the exam', sec([['A', 200, []], ['B', 200, []]], 2)], ['wrong number of sections', sec([['A', 60, []]], 4)],
    ];
    for (const [n, x] of wrong) if (!errs(x)) fail(`${n} was accepted`);
    if (!codes({ ...CCNA }).includes('version-not-published')) fail('an unpublished version was accepted');
    const right: [string, BlueprintVersion][] = [
      ['weights as ranges', dom((d) => ({ weight: { ...d.weight, state: 'not-disclosed', value: null }, weightRange: known<NumberRange>({ min: 30, max: 35 }) }))],
      ['question count as a maximum', par({ totalQuestions: { ...v.parameters.totalQuestions, state: 'not-disclosed', value: null }, totalQuestionsRange: known<NumberRange>({ min: null, max: 90 }), scoredQuestions: { ...v.parameters.scoredQuestions, state: 'not-disclosed', value: null } })],
      ['timed sections', sec([['A', 60, [d0]], ['B', 90, []]], 2)], ['no weights stated', dom((d) => ({ weight: { ...d.weight, state: 'not-disclosed', value: null } }))],
    ];
    for (const [n, x] of right) if (errs(x)) fail(`${n}: ${structureIssues(x)[0].message}`);
    return `${wrong.length} faults found, ${right.length} structures accepted`;
  });

  await attempt(AREA, '11 selection checks · each broken link is reported; a published, verified version passes', () => {
    simulatePlatformPublication('BPV-CCNA-20', AT);
    const ok = validateTemplateSelection(CCNA, store()); if (!isSelectable(ok)) fail(ok.map((i) => i.message).slice(0, 3).join(' | '));
    const expect = (s: Partial<TemplateSelection>, code: SelectionIssueCode) => { if (!codes({ ...CCNA, ...s }).includes(code)) fail(`${code} not reported`); };
    expect({ authorityId: 'PRV-NONE' }, 'authority-missing'); expect({ authorityId: 'PRV-PMI' }, 'certification-authority-mismatch'); expect({ certificationId: 'CERT-NONE' }, 'certification-missing');
    expect({ templateId: 'BP-NONE' }, 'template-missing'); expect({ templateId: 'BP-PMP', templateVersionId: 'BPV-PMP-2026' }, 'template-certification-mismatch'); expect({ templateVersionId: 'BPV-NONE' }, 'version-missing'); expect({ templateVersionId: 'BPV-CCNA-11' }, 'version-not-published');
    const s = store(); const v = ver('BP-CCNA', 'BPV-CCNA-20'); const cisco = s.providers.find((a) => a.id === 'PRV-CISCO')!;
    const has = (x: BlueprintVersion, code: SelectionIssueCode) => { if (!templateVersionIssues(x, cisco, s.evidence).some((i) => i.code === code)) fail(`${code} not reported`); };
    has({ ...v, rules: { ...v.rules, navigationRules: { ...v.rules.navigationRules, state: undefined as never } } }, 'disclosure-missing');
    has({ ...v, rules: { ...v.rules, scoringMethod: { ...v.rules.scoringMethod, verification: 'unverified' } } }, 'not-verified');
    has({ ...v, sourceReferences: v.sourceReferences!.map((e) => ({ ...e, url: 'https://cisco.com.exam-dumps.example/200-301' })) }, 'source-not-official');
    has({ ...v, domains: [] }, 'structure');
    if (isOfficialSource('http://www.cisco.com/x', cisco) || isOfficialSource('https://notcisco.com/x', cisco) || !isOfficialSource('https://learningcontent.cisco.com/x', cisco)) fail('official source test');
    const ended = { ...s, blueprints: s.blueprints.map((b) => (b.id !== 'BP-CCNA' ? b : { ...b, versions: b.versions.map((x) => ({ ...x, identity: { ...x.identity, effectiveTo: known('2026-01-31') } })) })) };
    if (!validateTemplateSelection(CCNA, ended, '2026-12-23').some((i) => i.code === 'version-expired')) fail('an expired version was accepted');
  });

  let exam: Exam | null = null; let frozen = '';
  await attempt(AREA, '7 · a Standard exam refers to Academy, authority, certification, template and version, with a full snapshot', () => {
    const f = findSelectableVersion('BPV-CCNA-20')!;
    const cfg = createExamFromBlueprint({ certification: f.entry.certification, provider: f.entry.provider, blueprint: f.blueprint, version: f.version, evidence: f.evidence }, { format: 'full', questionCount: 100, durationMinutes: 120, domainIds: [] }, newConfig('timed'), { at: AT, takenCodes: [] });
    exam = { id: 'EX-QA-M3', orgId: 'ORG-2001', status: 'Draft', authorId: 'QA', created: AT, updated: AT, review: [], products: [], versions: [{ v: 1, status: 'Draft', authorId: 'QA', created: AT, summary: '', cfg }] };
    const r = examinationReferenceOf(exam); if (r.examinationType !== 'standard') return fail('not standard');
    if (r.academyId !== 'ORG-2001' || r.authorityId !== 'PRV-CISCO' || r.certificationId !== 'CERT-CCNA' || r.templateId !== 'BP-CCNA' || r.templateVersionId !== 'BPV-CCNA-20') fail(text({ ...r, templateSnapshot: 0 }));
    const snap = r.templateSnapshot; frozen = text(snap);
    for (const g of ['identity', 'parameters', 'rules'] as const) for (const [k, x] of Object.entries(f.version[g]) as [string, BlueprintField<unknown>][]) if (snap[g][k]?.state !== x.state || text(snap[g][k].value) !== text(x.state === 'known' ? x.value : null)) fail(`${g}.${k} differs`);
    if (snap.domains.length !== f.version.domains.length || !snap.sources.length || snap.authorityId !== 'PRV-CISCO') fail('domains, sources or authority missing');
    if (findQuestionContent(snap).length || cfg.items.length) fail('questions in the snapshot');
    // A draft made before this milestone has no authorityId: it is found through its certification.
    const old: Config = { ...cfg, certification: { ...cfg.certification!, authorityId: undefined } }; const o = examinationReferenceOf(exam, old);
    if (o.examinationType !== 'standard' || o.authorityId !== 'PRV-CISCO') fail('older draft lost its authority');
    if (!/another certification/.test((() => { try { createExamFromBlueprint({ certification: readBlueprintStore().certifications.find((c) => c.id === 'CERT-PMP')!, blueprint: f.blueprint, version: f.version, evidence: f.evidence }, { format: 'full', questionCount: 100, durationMinutes: 120, domainIds: [] }, newConfig('timed'), { at: AT, takenCodes: [] }); return ''; } catch (e) { return String(e); } })())) fail('a template of another certification was accepted');
  });

  await attempt(AREA, '5 · a published version cannot be changed by the workflow, the repository or its evidence records', async () => {
    const v = ver('BP-CCNA', 'BPV-CCNA-20'); const before = text(v);
    if (!v.sourceReferences?.length || !v.verification.publishedBy) fail('sources or publisher not kept at publication');
    for (const f of [() => correctField(v, 'parameters.durationMinutes', { state: 'known', value: 90, evidenceIds: v.parameters.durationMinutes.evidenceIds }, WHO), () => verifyField(v, 'parameters.durationMinutes', WHO)]) { const m = await refused('an edit', f); if (!/cannot be changed/.test(m)) fail(m); }
    const t = tpl('BP-CCNA'); const put = (x: Partial<BlueprintVersion>) => ({ versions: t.versions.map((y) => (y.id === v.id ? { ...y, ...x } : y)) });
    await refused('a changed duration', () => templateRepository.update(t.id, put({ parameters: { ...v.parameters, durationMinutes: known(90) } })));
    await refused('a changed weight', () => templateRepository.update(t.id, put({ domains: v.domains.map((d) => ({ ...d, weight: known(20) })) })));
    await refused('changed sources', () => templateRepository.update(t.id, put({ sourceReferences: [] })));
    await refused('a return to draft', () => templateRepository.update(t.id, put({ status: 'Draft' })));
    await refused('removal of a version', () => templateRepository.update(t.id, { versions: t.versions.filter((x) => x.id !== v.id) }));
    await refused('deletion of a template', () => templateRepository.delete(t.id));
    const id = v.sourceReferences![0].id; await sourceRepository.update(id, { statement: 'Changed later', verification: 'rejected' });
    if (text(ver('BP-CCNA', 'BPV-CCNA-20')) !== before) fail('the version changed');
    if (!isSelectable(validateTemplateSelection(CCNA, store()))) fail('a later evidence edit affected the published version');
  });

  await attempt(AREA, '6 · a newer version supersedes the old one; the old version and existing exams keep their content', async () => {
    const t = tpl('BP-CCNA'); const old = text({ ...ver('BP-CCNA', 'BPV-CCNA-20'), status: 0, updatedAt: 0, history: 0, verification: 0 });
    const made = createVersion(t, 'BPV-CCNA-20', 'Test version', '2.1-test', WHO, 'Duration changed (test)');
    let n = made.version;
    if (n.status !== 'Draft' || n.sourceReferences || n.changeSummary !== 'Duration changed (test)' || n.supersedesVersionId !== 'BPV-CCNA-20') fail('new draft is not clean');
    // The evidence rejected in the previous test must not support the new version.
    await sourceRepository.update(ver('BP-CCNA', 'BPV-CCNA-20').sourceReferences![0].id, { verification: 'human-verified' });
    n = correctField(n, 'parameters.durationMinutes', { state: 'known', value: 110, evidenceIds: n.parameters.durationMinutes.evidenceIds }, WHO);
    await templateRepository.update(t.id, { ...made.bp, versions: made.bp.versions.map((x) => (x.id === n.id ? n : x)) });
    if (findSelectableVersion('BPV-CCNA-20') === null || templateStatusOf(tpl('BP-CCNA')) !== 'published') fail('a draft affected the published version');
    simulatePlatformPublication(n.id, AT);
    const o = ver('BP-CCNA', 'BPV-CCNA-20');
    if (o.status !== 'Superseded' || text({ ...o, status: 0, updatedAt: 0, history: 0, verification: 0 }) !== old) fail('the earlier version was altered');
    if (immutabilityViolations(t, tpl('BP-CCNA')).length) fail('immutability broken by publishing');
    if (!codes(CCNA).includes('version-not-published') || !isSelectable(validateTemplateSelection({ ...CCNA, templateVersionId: n.id }, store()))) fail('selection did not move to the new version');
    if (!compareVersions(o, n).some((r) => r.changed && r.label === 'Duration (minutes)')) fail('the change is not visible in the comparison');
    const cfg = applyMockSettings(exam!.versions[0].cfg, { format: 'full', questionCount: 90, durationMinutes: 120, domainIds: [] }, AT);
    const r = examinationReferenceOf(exam!, cfg);
    if (r.examinationType !== 'standard' || r.templateVersionId !== 'BPV-CCNA-20' || text(r.templateSnapshot) !== frozen || text((examinationReferenceOf(exam!) as typeof r).templateSnapshot) !== frozen) fail('the existing exam changed');
  });

  await attempt(AREA, 'archiving stops new use only; an unfinished review cannot be published', async () => {
    const t = tpl('BP-CCNA'); const id = t.publishedVersionId!;
    await templateRepository.update(t.id, archiveTemplate(t, WHO));
    if (templateStatusOf(tpl('BP-CCNA')) !== 'archived' || findSelectableVersion(id) || !codes({ ...CCNA, templateVersionId: id }).includes('template-archived')) fail('an archived template is still selectable');
    await templateRepository.update(t.id, restoreTemplate(tpl('BP-CCNA'), WHO)); if (!findSelectableVersion(id)) fail('restore failed');
    const aws = tpl('BP-AWS-SAA'); const m = await refused('an empty draft', () => { const v = transition(aws.versions[0], 'Needs Review', WHO, []); return publish({ ...aws, versions: [transition(v, 'Verified', WHO, [])] }, v.id, WHO, []); });
    if (!/not human-verified/.test(m)) fail(m);
  });

  await attempt(AREA, '12 · repositories save to the browser store, protect links and refuse questions in templates', async () => {
    const a = { ...store().providers[0], id: 'PRV-QA', code: 'QA', name: 'QA Authority' };
    await authorityRepository.create(a); if (!store().providers.some((x) => x.id === 'PRV-QA') || !demo.has('adm:bp:providers')) fail('authority not saved');
    await refused('a duplicate code', () => authorityRepository.create({ ...a, id: 'PRV-QA2', code: 'qa' }));
    await certificationRepository.create({ ...store().certifications[0], id: 'CERT-QA', providerId: 'PRV-QA', name: 'QA', blueprintId: null });
    await refused('an authority with certifications', () => authorityRepository.delete('PRV-QA')); await refused('a certification with a template', () => certificationRepository.delete('CERT-PMP'));
    await refused('an unknown authority', () => certificationRepository.update('CERT-QA', { providerId: 'PRV-NONE' }));
    await refused('a second template', () => templateRepository.create({ ...tpl('BP-ITIL4F'), id: 'BP-QA', templateCode: 'TPL-QA', versions: [] }));
    await refused('a template with questions', () => templateRepository.update('BP-ITIL4F', { questions: [{ stem: 'x' }] } as Partial<CertificationBlueprint>));
    await certificationRepository.delete('CERT-QA'); await authorityRepository.delete('PRV-QA');
    if (catalogueIssues(store()).length) fail(catalogueIssues(store()).join(' | '));
  });

  await attempt(AREA, '12 · older saved catalogues gain the new records and fields; saved changes and locked versions stay', () => {
    const seed = store().blueprints; const strip = (b: CertificationBlueprint) => ({ id: b.id, certificationId: b.certificationId, title: b.title, publishedVersionId: b.publishedVersionId, versions: b.versions.map((v) => { const { reviewRules: _a, sectionProgression: _b, negativeMarking: _c, randomizationRestrictions: _d, formatRestrictions: _e, otherConditions: _f, ...rules } = v.rules; const { publicationDate: _g, ...identity } = v.identity; return { ...v, rules, identity }; }) });
    const saved = seed.filter((b) => b.id === 'BP-CCNA').map(strip).map((b) => ({ ...b, title: 'Renamed by admin' })); const lockedBefore = text(saved[0].versions.filter((v) => v.status === 'Published' || v.status === 'Superseded'));
    const up = upgradeCatalogue('certifications/blueprints', saved as unknown as CertificationBlueprint[], seed); const c = up.find((b) => b.id === 'BP-CCNA')!;
    if (up.length !== seed.length || c.title !== 'Renamed by admin' || !c.templateCode) fail('records or saved change lost');
    if (text(c.versions.filter((v) => v.status === 'Published' || v.status === 'Superseded')) !== lockedBefore) fail('a locked version was changed');
    if (c.versions.some((v) => v.status === 'Needs Review' && !v.rules.negativeMarking)) fail('a draft was not completed');
    const again = upgradeCatalogue('certifications/blueprints', up, seed);
    const sorted = (x: unknown): string => JSON.stringify(x, (_k, y: unknown) => (y && typeof y === 'object' && !Array.isArray(y) ? Object.fromEntries(Object.entries(y).sort(([m], [n]) => (m < n ? -1 : 1))) : y));
    if (sorted(again) !== sorted(up)) fail('not stable when run again');
    const certs = upgradeCatalogue('certifications/certifications', [{ ...store().certifications.find((x) => x.id === 'CERT-AWS-SAA')!, name: 'My name', blueprintId: null }], store().certifications);
    if (certs[0].name !== 'My name' || certs[0].blueprintId !== 'BP-AWS-SAA' || certs.length !== store().certifications.length) fail('certification upgrade');
    if (PRE_TEMPLATES_SEED_VERSION === (SEED_VERSION as string)) fail('seed version was not updated');
  });

  await attempt(AREA, '10–11 · custom exams keep their configuration; questions stay with their Academy', () => {
    const custom = EXAMS0.filter((e) => !STANDARD_EXAMPLE_IDS.includes(e.id));
    for (const e of custom) { const r = examinationReferenceOf(e); if (r.examinationType !== 'custom' || r.academyId !== e.orgId) fail(`${e.id} is not custom`); }
    const c = newConfig('section'); if (examinationReferenceOf({ orgId: 'ORG-2001', versions: [{ v: 1, status: 'Draft', authorId: 'QA', created: AT, summary: '', cfg: c }] }).examinationType !== 'custom' || c.certification?.officialBlueprintSnapshot) fail('new custom exam');
    const cfg = exam!.versions[0].cfg; const d = cfg.certification!.officialBlueprintSnapshot!.domains[0].id; const mine = QUESTIONS0.find((q) => isAttachable(q, 'ORG-2001'))!; const other = QUESTIONS0.find((q) => q.orgId !== 'ORG-2001');
    if (isAttachable(mine, 'ORG-OTHER') || (other && isAttachable(other, 'ORG-2001'))) fail('a question crossed Academies');
    const mapped = { ...cfg, certification: { ...cfg.certification!, domainPlan: { overrides: {}, methods: {}, pools: {}, mapping: {}, questionDomains: { [mine.id]: d } } } };
    const next = attachQuestion(mapped, mine, d, 'ORG-2001'); if (next.items.length !== 1 || next.items[0].qid !== mine.id) fail('attachment changed');
    if (findQuestionContent(store().blueprints).length || text(store().blueprints).includes(mine.id)) fail('a question reached a template');
    return `${custom.length} custom exams, ${QUESTIONS0.length} questions`;
  });
}
