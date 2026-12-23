/* Business-workflow validation suite (Milestone 5). Run with `npm run validate:workflows`
   (scripts/validate-workflows.mjs: Node, in-memory storage; the browser's saved data is not touched).
   Imported only after initializeDemoData() has run, because the data modules read their datasets at load time. */
import { runIntegrationAcceptance } from '@/data/validation/validateIntegration';
import { PRODUCTS } from '@/data/domain/marketplace';
import { PRODUCTS6, TXNS } from '@/data/domain/platformFinance';
import { PROFILES } from '@/data/domain/examProfiles';
import { ORG0, ORDERS0 as CORP_ORDERS0, type COrder } from '@/data/domain/corporate';
import { SAMPLE_DRAFT, type AcademyApp } from '@/data/domain/authentication';
import { APPS0, ORGS_M5, type Application, type ModCase } from '@/data/domain/adminOperations';
import { PRODUCTS0 as VPRODUCTS0, type Product as VProduct } from '@/data/domain/vendorCommerce';
import { repositories } from '@/services/dataInitialization';
import { demo } from '@/services/demoStore';
import { syncReviews, syncAcademyListings } from '@/services/bridge';
import {
  corporateSale, ownsActive, purchaseForCandidate, readEntitlements, readKeep, recordCorporatePurchase, workflowEvents, writeKeep,
} from '@/services/workflows';
import { JOURNEYS } from '@/app/journeys';
import { currentUrl, decode, encode } from '@/app/router';
import { normalizeAcademyData, normalizeAcademyState } from '@/data/migrations/academyTerminology';
import type { CheckResult } from './validateDemoData';
import { runTemplateAdminAcceptance } from './validateTemplateAdmin';
import { runStandardCreationAcceptance } from './validateStandardCreation';
import { runQuestionIntegrationAcceptance } from './validateQuestionIntegration';
import { runCustomCertificationAcceptance } from './validateCustomCertification';
import { runTemplateAcceptance } from './validateTemplates';
import { runRuntimeAcceptance } from './validateRuntime';
import { newConfig, certificationOf } from '@/data/domain/vendorExaminations';
import { CERTIFICATIONS0, PROVIDERS } from '@/data/domain/certifications';
import { ExamCreationError, applyMockSettings, createExamFromBlueprint, defaultMockSettings, findSelectableVersion, mockSettingIssues, readBlueprintCatalogue, simulatePlatformPublication, snapshotBlueprint } from '@/services/examCreation';
import { findQuestionContent } from '@/services/blueprints/validation';
import { AttachmentError, attachQuestion, blueprintTotals, domainIssues, domainLabel, domainRows, emptyPool, includedDomains, isBlueprintExam, questionDomain, setMapping, setMethod, setOverride, setPool, setQuestionDomain } from '@/services/examCreation';
import { QUESTIONS0, liveVersion } from '@/data/domain/vendorQuestions';
import { EXAMS0 } from '@/data/domain/vendorExaminations';

export async function runWorkflowValidation(): Promise<CheckResult[]> {
  const out: CheckResult[] = [];
  const attempt = async (area: string, name: string, fn: () => Promise<string | void> | string | void) => {
    try { const d = await fn(); out.push({ area, name, ok: true, detail: d || undefined }); } catch (e) { out.push({ area, name, ok: false, detail: e instanceof Error ? e.message : String(e) }); }
  };
  const fail = (m: string): never => { throw new Error(m); };
  const txnRepo = () => repositories().records('platform/finance/txns');

  /* Academy terminology · old links and saved screen state */
  await attempt('Academy names', 'old links open the same screens and are replaced by the current address', () => {
    const cases: [string, string, string][] = [
      ['/vendor/dashboard', '', '/academy/dashboard'], ['/vendor/questions/question/Q-NW-1001', '?tab=versions', '/academy/questions/question/Q-NW-1001?tab=versions'],
      ['/vendor/examinations/edit/EX-NW-02', '?filter=%7B%22step%22%3A%22select%22%7D', '/academy/examinations/edit/EX-NW-02?filter=%7B%22step%22%3A%22select%22%7D'],
      ['/admin/vendors/app/VAP-2026-0998', '', '/admin/academies/app/VAP-2026-0998'], ['/admin/finance/reports/vendors', '', '/admin/finance/reports/academies'],
      ['/marketplace/vendors', '', '/marketplace/academies'], ['/marketplace/vendors/v-northwind', '', '/marketplace/academies/v-northwind'],
      ['/marketplace/search', '?vendor=v-northwind', '/marketplace/search?academy=v-northwind'], ['/candidate/become-vendor', '', '/candidate/register-academy'],
      ['/auth/vendor-registration', '', '/auth/academy-registration'], ['/auth/vendor-application', '?step=2', '/auth/academy-application?step=2'],
      ['/auth/vendor-application/status', '', '/auth/academy-application/status'], ['/auth/sign-in', '?intent=vendor', '/auth/sign-in?intent=academy'],
    ];
    for (const [path, search, want] of cases) {
      const got = currentUrl(path, search); if (got !== want) fail(`${path}${search} → ${got}`);
      const [p2, q2 = ''] = want.split('?'); const a = decode(path, search), b = decode(p2, q2 && `?${q2}`);
      if (a.ws === 'notfound' || JSON.stringify(a) !== JSON.stringify(b)) fail(`${path} opens ${JSON.stringify(a)}`);
      if ('route' in b && encode(b.ws, b.route) !== want) fail(`${want} is written as ${encode(b.ws, b.route)}`);
      if (currentUrl(p2, q2 && `?${q2}`) !== null) fail(`${want} redirects again`);
    }
    for (const url of JOURNEYS.flatMap((j) => j.steps.map((s) => s.url)).filter((u): u is string => typeof u === 'string')) {
      const [p, q = ''] = url.split('?');
      if (decode(p, q && `?${q}`).ws === 'notfound' || currentUrl(p, q && `?${q}`)) fail(`guided journey link ${url}`);
    }
    if (decode('/vendors-x', '').ws !== 'notfound') fail('unrelated path accepted');
    return `${cases.length} links`;
  });
  await attempt('Academy names', 'saved screen state keeps its keys, ids and user text; one owner field remains', () => {
    const own = { id: 'Q-USER-1', orgId: 'ORG-2001', bankId: 'QB-1', title: 'Which vendor invoice is valid?', versions: [{ v: 1, content: { text: 'vendor', options: [{ text: 'Vendor' }] } }] };
    const old = {
      'pub:vendorApp': { status: 'pending', draft: { display: 'Vendor Skills Ltd' } }, 'pub:intent': 'vendor', 'pub:returnTo': { r: { name: 'vendor-apply' }, reason: 'vendor' },
      'pub:memberships': [{ id: 'm1', kind: 'vendor' }], 'adm:orgs': [{ id: 'ORG-9', type: 'Vendor', name: 'Vendor' }], 'adm:rules': [{ id: 'CR-9', scope: 'Vendor', vendorId: 'ORG-2001' }],
      'ven:questions': [own], 'ven:exams': [{ id: 'EX-1', cfg: { certification: { mockConfigurationOverrides: { questionCount: { value: 20, source: 'vendor' } } } } }],
      'cand:amara:certGoals': { vendors: ['v-lumen'] }, 'adm:both': { vendorId: 'ORG-OLD', academyId: 'ORG-2001' }, 'x:set': new Set(['v-lumen']),
    };
    const { data: d, changed } = normalizeAcademyState(old) as { data: Record<string, any>; changed: boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!changed || Object.keys(d).join() !== Object.keys(old).join()) fail('store keys changed');
    if (d['pub:intent'] !== 'academy' || d['pub:returnTo'].r.name !== 'academy-apply' || d['pub:returnTo'].reason !== 'academy' || d['pub:memberships'][0].kind !== 'academy') fail('sign-up state');
    if (d['pub:vendorApp'].draft.display !== 'Vendor Skills Ltd' || d['adm:orgs'][0].name !== 'Vendor' || d['ven:questions'] !== old['ven:questions']) fail('user text was edited');
    if (d['adm:orgs'][0].type !== 'Academy' || d['adm:rules'][0].scope !== 'Academy' || d['adm:rules'][0].academyId !== 'ORG-2001') fail('organization or rule');
    if (d['ven:exams'][0].cfg.certification.mockConfigurationOverrides.questionCount.source !== 'academy' || d['cand:amara:certGoals'].academies[0] !== 'v-lumen') fail('exam or goals');
    if (JSON.stringify(d['adm:both']) !== '{"academyId":"ORG-2001"}') fail('two owners kept');
    const typed = { 'ven:roles': [{ id: 'r1', name: 'Vendor Professional' }] };
    if (normalizeAcademyState(typed, false).changed || normalizeAcademyState({ 'ven:banks': [{ name: 'Vendor Admin' }] }).changed) fail('a name typed by a user was changed');
    if (normalizeAcademyState(d).changed || normalizeAcademyData(d) !== d) fail('not stable when run again');
  });

  /* Workflow 1 · marketplace purchase */
  let firstEnt = '';
  await attempt('W1 Purchase', 'checkout creates order, entitlement, transaction and exam profile', async () => {
    const before = TXNS.length;
    const res = await purchaseForCandidate('amara', [{ productId: 'p-csa-bundle', qty: 1 }], { origin: 'marketplace' });
    if (!res.order) fail(`no order (skipped: ${res.skipped.map((s) => s.productId).join(', ')})`);
    if (!/^ORD-C-7\d{5}$/.test(res.order!.id)) fail(`unexpected order id ${res.order!.id}`);
    if (res.ents.length !== 1 || !/^ENT-5\d{4}$/.test(res.ents[0].id)) fail('entitlement missing or unexpected id');
    firstEnt = res.ents[0].id;
    if (!readEntitlements('amara').some((e) => e.id === firstEnt)) fail('entitlement not in the candidate workspace store');
    if (!(readKeep<{ id: string }[]>('cand:amara:orders', () => [])).some((o) => o.id === res.order!.id)) fail('order not in the candidate workspace store');
    if (TXNS.length !== before + 1 || res.txns.length !== 1) fail('transaction not added to the shared ledger');
    if (!(await txnRepo().getById(res.txns[0].id))) fail('transaction not saved in the transactions collection');
    const t = res.txns[0];
    if (t.academyId !== 'ORG-2001' || t.customer.type !== 'Candidate' || t.status !== 'Successful') fail('transaction fields wrong');
    if (Math.abs(t.gross - t.discount - t.commission - t.academyEarn) > 0.011) fail('Academy earnings do not reconcile');
    if (!PROFILES.some((p) => p.entId === firstEnt)) fail('no exam profile: the exam could not be started');
    return `${res.order!.id} → ${firstEnt} → ${t.id}`;
  });
  await attempt('W1 Purchase', 'buying the same product again is refused (no duplicate entitlement or purchase)', async () => {
    const orders = readKeep<unknown[]>('cand:amara:orders', () => []).length; const txns = TXNS.length;
    const res = await purchaseForCandidate('amara', [{ productId: 'p-csa-bundle', qty: 1 }], { origin: 'candidate' });
    if (res.order || !res.skipped.length) fail('second purchase was accepted');
    if (readKeep<unknown[]>('cand:amara:orders', () => []).length !== orders || TXNS.length !== txns) fail('records were added');
    if (!ownsActive('amara', 'p-csa-bundle')) fail('ownsActive() does not report the entitlement');
  });
  await attempt('W1 Purchase', 'concurrent confirmations create one order', async () => {
    const [a, b] = await Promise.all([
      purchaseForCandidate('farah', [{ productId: 'p-csa-mock', qty: 1 }], { origin: 'marketplace' }),
      purchaseForCandidate('farah', [{ productId: 'p-csa-mock', qty: 1 }], { origin: 'marketplace' }),
    ]);
    if ([a, b].filter((r) => r.order).length !== 1) fail(`${[a, b].filter((r) => r.order).length} orders created`);
  });
  await attempt('W1 Purchase', 'ids keep increasing (counters are saved)', async () => {
    const seq = readKeep<Record<string, number>>('wf:seq', () => ({}));
    if (!(seq.entitlement >= 2 && seq['candidate-order'] >= 2)) fail(JSON.stringify(seq));
  });

  /* Workflow 2 · Academy product publishing */
  const vp = VPRODUCTS0.find((p) => p.orgId === 'ORG-2001' && p.pricing.currency === 'USD' && p.listing.status !== 'Published' && !p.archived);
  await attempt('W2 Publishing', 'a published Academy listing appears in the marketplace and finance catalogue and can be bought', async () => {
    if (!vp) fail('no unpublished USD Northwind product in the sample data');
    const list = readKeep<VProduct[]>('ven:products', () => VPRODUCTS0).map((p) => (p.id === vp!.id ? { ...p, listing: { ...p.listing, status: 'Published' as const } } : p));
    writeKeep('ven:products', list);
    syncAcademyListings();
    const id = `p-${vp!.id.toLowerCase()}`;
    if (!PRODUCTS.some((p) => p.id === id)) fail('not in the marketplace catalogue');
    if (!PRODUCTS6.some((p) => p.id === id)) fail('not in the finance catalogue');
    const res = await purchaseForCandidate('amara', [{ productId: id, qty: 1 }], { origin: 'marketplace' });
    const price = PRODUCTS.find((p) => p.id === id)!.price;
    if (!res.order) fail('purchase failed');
    if (price > 0 && res.txns[0]?.academyId !== 'ORG-2001') fail('sale not attributed to the Academy');
    return `${vp!.id} → ${id}`;
  });

  /* Workflow 4 · corporate purchase */
  await attempt('W4 Corporate', 'a corporate order becomes a Corporate platform transaction', async () => {
    const base = CORP_ORDERS0.find((x) => PRODUCTS6.some((p) => p.id === x.productId));
    if (!base) fail('no corporate sample order for a product in the finance catalogue');
    const o: COrder = { ...base!, id: 'CO-ORD-VALIDATE', at: '2026-12-18T11:00', status: 'Paid' };
    const t = corporateSale(o, ORG0);
    if (!t) fail('no transaction built');
    const saved = await recordCorporatePurchase([o], [t]);
    if (saved.length !== 1 || saved[0].customer.type !== 'Corporate' || saved[0].qty !== o.qty) fail('transaction fields wrong');
  });

  /* Workflow 6 · platform administration */
  await attempt('W6 Admin', 'Academy application: submitted → one admin application (linked by reference) → approved → applicant activated', async () => {
    const app: AcademyApp = { status: 'pending', draft: SAMPLE_DRAFT, ref: 'VAP-SAMPLE-1042', submitted: '18 Dec 2026' };
    writeKeep('pub:vendorApp', app);
    writeKeep('pub:memberships', [{ id: 'm-applicant', org: 'Brightpath Learning', initials: 'BL', kind: 'academy', orgType: 'Training company', role: 'Owner (applicant)', status: 'Pending approval', since: 'Dec 2026', tone: '' }]);
    syncReviews('admin'); syncReviews('admin');
    // The sample admin data already holds this application (same reference), so the sync links to it instead of adding a copy.
    const apps = readKeep<Application[]>('adm:apps', () => APPS0);
    const mine = apps.filter((x) => x.id === app.ref);
    if (mine.length !== 1) fail(`${mine.length} applications with ${app.ref}`);
    if (!readKeep<{ id: string }[]>('adm:orgs', () => ORGS_M5).some((o) => o.id === mine[0].orgId)) fail('applicant organization missing');
    writeKeep('adm:apps', apps.map((x) => (x.id === app.ref ? { ...x, status: 'Approved' as const } : x)));
    syncReviews('public');
    if (readKeep<AcademyApp>('pub:vendorApp', () => app).status !== 'approved') fail('applicant not approved');
    if (readKeep<{ id: string; status: string }[]>('pub:memberships', () => []).find((m) => m.id === 'm-applicant')?.status !== 'Active') fail('membership not activated');
  });
  await attempt('W6 Admin', 'a new Academy application (new reference) is added to the admin queue with its organization', async () => {
    writeKeep('pub:vendorApp', { status: 'pending', draft: { ...SAMPLE_DRAFT, legal: 'Validation Training Ltd', display: 'Validation Training' }, ref: 'VAP-TEST-0001', submitted: '18 Dec 2026' } satisfies AcademyApp);
    syncReviews('admin');
    const a = readKeep<Application[]>('adm:apps', () => APPS0).find((x) => x.id === 'VAP-TEST-0001');
    if (!a) fail('application not in the admin queue');
    if (!readKeep<{ id: string; name: string }[]>('adm:orgs', () => ORGS_M5).some((o) => o.id === a!.orgId && o.name === 'Validation Training')) fail('applicant organization missing');
  });
  await attempt('W6 Admin', 'product listing: submitted → moderation case → approved → Academy listing approved', async () => {
    const p = readKeep<VProduct[]>('ven:products', () => VPRODUCTS0).find((x) => x.orgId === 'ORG-2001' && !x.archived && x.listing.status !== 'Published' && x.id !== vp?.id);
    if (!p) fail('no other Northwind product to submit');
    writeKeep('ven:products', readKeep<VProduct[]>('ven:products', () => VPRODUCTS0).map((x) => (x.id === p!.id ? { ...x, listing: { ...x.listing, status: 'Submitted' as const } } : x)));
    syncReviews('admin');
    const id = `MOD-L-${p!.id}-v${p!.listing.version}`;
    const cases = readKeep<ModCase[]>('adm:cases', () => []);
    if (!cases.some((c) => c.id === id)) fail('no moderation case');
    writeKeep('adm:cases', cases.map((c) => (c.id === id ? { ...c, status: 'Resolved' as const, outcome: 'Approved' as const, moderator: 'Mina Park', decisions: [{ at: '2026-12-18T12:00', by: 'Mina Park', action: 'Approved', reason: 'Meets the listing guidelines.' }, ...c.decisions] } : c)));
    syncReviews('academy');
    const after = readKeep<VProduct[]>('ven:products', () => []).find((x) => x.id === p!.id);
    if (after?.listing.status !== 'Approved') fail(`listing is ${after?.listing.status}`);
    return `${p!.id} → ${id}`;
  });

  /* Blueprint initiative · M2 · Standard / Custom examination creation */
  await attempt('M2 Exam creation', 'nothing is selectable before Platform Admin publishes a blueprint', () => {
    const sel = readBlueprintCatalogue().entries.filter((e) => e.published);
    if (sel.length) fail(`selectable before publication: ${sel.map((e) => e.certification.id).join(', ')}`);
    if (findSelectableVersion('BPV-PMP-2026')) fail('a Needs Review version was offered');
  });
  await attempt('M2 Exam creation', 'custom drafts keep the manual wizard defaults and are marked Custom', () => {
    const c = newConfig('section');
    if (certificationOf(c).creationMode !== 'custom' || c.certification?.blueprintId !== null) fail('new config is not custom');
    if (certificationOf({ ...c, certification: undefined }).creationMode !== 'custom') fail('a config without metadata is not treated as custom');
    if (c.sections.length !== 2 || c.items.length) fail('manual defaults changed');
  });
  await attempt('M2 Exam creation', 'published blueprint creates a Config-compatible draft with no questions', () => {
    simulatePlatformPublication('BPV-CCNA-20', '2026-12-23T10:00');
    const found = findSelectableVersion('BPV-CCNA-20') ?? fail('published CCNA v2.0 is not selectable');
    const certification = CERTIFICATIONS0.find((x) => x.id === found.entry.certification.id)!;
    const sel = { certification, provider: PROVIDERS.find((p) => p.id === certification.providerId), blueprint: found.blueprint, version: found.version, evidence: found.evidence };
    // Full-length: CCNA does not disclose a question count, so the Academy must set it.
    const full0 = { ...defaultMockSettings(createExamFromBlueprint(sel, { format: 'domain', questionCount: 10, durationMinutes: 20, domainIds: [found.version.domains[0].id] }, newConfig('fixed'), { at: 'x', takenCodes: [] }).certification!.officialBlueprintSnapshot!, 'full') };
    if (full0.questionCount !== null) fail('a question count was invented for CCNA');
    if (full0.durationMinutes !== 120) fail(`official duration not used (${full0.durationMinutes})`);
    let refused = '';
    try { createExamFromBlueprint(sel, full0, newConfig('timed'), { at: 'x', takenCodes: [] }); } catch (e) { refused = e instanceof ExamCreationError ? e.message : String(e); }
    if (!refused) fail('full-length without a question count was accepted');
    const cfg = createExamFromBlueprint(sel, { ...full0, questionCount: 100 }, newConfig('timed'), { at: 'x', takenCodes: ['200-301-MOCK'] });
    const keys = ['basic', 'sections', 'rules', 'items', 'pool', 'evaluation', 'scoring', 'availability', 'attempts', 'access', 'eligibility'];
    const missing = keys.filter((k) => !(k in cfg));
    if (missing.length) fail(`missing Config fields: ${missing.join(', ')}`);
    if (cfg.items.length || cfg.pool.banks.length || cfg.pool.draw) fail('questions were inserted');
    if (findQuestionContent(cfg.certification).length) fail('snapshot holds question content');
    const m = cfg.certification!;
    if (m.creationMode !== 'standard' || m.blueprintVersion !== 'BPV-CCNA-20' || m.certificationId !== 'CERT-CCNA' || !m.officialBlueprintSnapshot || !m.mockConfigurationOverrides) fail('certification metadata incomplete');
    const ov = m.mockConfigurationOverrides!; const snap = m.officialBlueprintSnapshot!;
    if (cfg.rules.duration !== 120 || ov.durationMinutes.source !== 'official' || ov.questionCount.source !== 'academy') fail('official/Academy sources wrong');
    if (cfg.basic.code !== '200-301-MOCK-2') fail(`exam code not unique (${cfg.basic.code})`);
    const alloc = Object.values(ov.domainAllocation).reduce((a, b) => a + b, 0);
    if (alloc !== 100 || cfg.evaluation.domains.reduce((a, d) => a + d.weight, 0) !== 100) fail('domain plan does not add up');
    if (snap.parameters.totalQuestions.value !== null) fail('an undisclosed value was copied as known');
    // Short practice and domain practice.
    if (!mockSettingIssues(snap, { format: 'short', questionCount: 30, durationMinutes: 120, domainIds: [] }).length) fail('short practice at official duration accepted');
    const d2 = applyMockSettings(cfg, { format: 'domain', questionCount: 40, durationMinutes: 50, domainIds: snap.domains.slice(0, 2).map((d) => d.id) }, 'y');
    if (d2.sections.length !== 2 || d2.basic.type !== 'section' || d2.sections.reduce((a, x) => a + x.count, 0) !== 40 || d2.items.length) fail('domain practice structure wrong');
    if (d2.scoring !== cfg.scoring || d2.availability !== cfg.availability || d2.attempts !== cfg.attempts) fail('Academy policies were not kept');
    return `${cfg.basic.code}: ${cfg.sections[0].count} planned, ${cfg.rules.duration} min, 0 questions`;
  });

  await attempt('M2 Exam creation', 'official values are used where stated; unpublished versions are refused', () => {
    const { blueprints, evidence } = readBlueprintCatalogue();
    const bp = blueprints.find((b) => b.id === 'BP-PMP')!; const v = bp.versions.find((x) => x.id === 'BPV-PMP-2026')!;
    const certification = CERTIFICATIONS0.find((c) => c.id === 'CERT-PMP')!;
    const sel = { certification, blueprint: bp, version: v, evidence };
    const snap = snapshotBlueprint(sel, 'x');
    const full = defaultMockSettings(snap, 'full'); const short = defaultMockSettings(snap, 'short');
    if (full.questionCount !== 180 || full.durationMinutes !== 240) fail(`PMP full-length ${full.questionCount}/${full.durationMinutes}`);
    if (!(short.questionCount! < 180 && short.durationMinutes! < 240) || mockSettingIssues(snap, short).length) fail('short practice defaults invalid');
    if (!mockSettingIssues(snap, { ...full, questionCount: 150 }).length) fail('full-length accepted a non-official count');
    let refused = false; try { createExamFromBlueprint(sel, full, newConfig('timed'), { at: 'x', takenCodes: [] }); } catch { refused = true; }
    if (!refused) fail('a Needs Review blueprint created an examination');
    return `PMP full ${full.questionCount} q / ${full.durationMinutes} min; short ${short.questionCount} q / ${short.durationMinutes} min`;
  });

  /* Blueprint initiative · M3 · Academy-owned question attachment per blueprint domain */
  await attempt('M3 Attachment', 'Academy questions attach to blueprint domains under the existing eligibility rules', () => {
    const found = findSelectableVersion('BPV-CCNA-20') ?? fail('CCNA v2.0 not published (run after the M2 check)');
    const certification = CERTIFICATIONS0.find((x) => x.id === 'CERT-CCNA')!;
    const sel = { certification, blueprint: found.blueprint, version: found.version, evidence: found.evidence };
    const ORG = 'ORG-2001';
    const Q = (id: string) => QUESTIONS0.find((q) => q.id === id)!;
    let c = createExamFromBlueprint(sel, { format: 'full', questionCount: 20, durationMinutes: 120, domainIds: [] }, newConfig('timed'), { at: 'x', takenCodes: [] });
    if (c.items.length) fail('questions were inserted at creation');
    const [d1, d2, d3, d4] = includedDomains(c).map((d) => d.id);
    const rows0 = domainRows(c, QUESTIONS0, ORG);
    if (rows0.map((r) => r.required).join() !== '5,5,4,4,2') fail(`distribution ${rows0.map((r) => r.required).join()}`);
    if (rows0.some((r) => r.available)) fail('questions counted as available before any mapping');
    // Mapping uses existing question metadata (subject), never guessed.
    c = setMapping(c, d4, ['Network security']);
    if (questionDomain(c, Q('Q-NW-1109')).domainId !== d4) fail('rule mapping not applied');
    if (questionDomain(c, Q('Q-NW-1100')).domainId !== null) fail('an unrelated question was given a domain');
    if (domainRows(c, QUESTIONS0, ORG).find((r) => r.domain.id === d4)!.available !== 5) fail('available approved count wrong (expected 5 approved Network security questions)');
    // Manual attachment.
    c = attachQuestion(c, Q('Q-NW-1109'), d4, ORG);
    const it = c.items[0];
    if (it.domainId !== d4 || it.v !== liveVersion(Q('Q-NW-1109'))!.v) fail('item not pinned to the approved version and domain');
    const refuse = (f: () => unknown, what: string) => { try { f(); } catch (e) { if (e instanceof AttachmentError) return; throw e; } fail(`${what} was accepted`); };
    refuse(() => attachQuestion(c, Q('Q-NW-1107'), d1, ORG), 'a question mapped to another domain');
    refuse(() => attachQuestion(c, Q('Q-NW-1109'), d4, ORG), 'a duplicate');
    refuse(() => attachQuestion(c, Q('Q-NW-1104'), d4, ORG), 'a draft question');
    refuse(() => attachQuestion(c, Q('Q-NW-1010'), d4, ORG), 'a rejected question');
    refuse(() => attachQuestion(c, Q('Q-NW-1011'), d4, ORG), 'an archived question');
    refuse(() => attachQuestion(c, Q('Q-NW-1109'), d4, 'ORG-2003'), 'another organization’s question');
    // Validation: duplicates, incompatible mapping, unmet counts.
    const dupCfg = { ...c, items: [...c.items, c.items[0]] };
    if (!domainIssues(dupCfg, QUESTIONS0, ORG).errors.some((m) => m.startsWith('Duplicate'))) fail('duplicate not reported');
    const wrong = { ...c, items: [{ ...c.items[0], domainId: d1 }] };
    if (!domainIssues(wrong, QUESTIONS0, ORG).errors.some((m) => m.includes('but its mapping says'))) fail('incompatible domain not reported');
    const unmapped = { ...c, items: [...c.items, { qid: 'Q-NW-1100', v: liveVersion(Q('Q-NW-1100'))!.v, sectionId: 's1', marks: 1 }] };
    if (!domainIssues(unmapped, QUESTIONS0, ORG).errors.some((m) => m.includes('not mapped to a template domain'))) fail('unmapped attached question not reported');
    if (!domainIssues(c, QUESTIONS0, ORG).count.some((m) => m.includes('1 of 4 required'))) fail('unmet domain requirement not reported');
    // Individual mapping for a question no rule covers.
    c = setQuestionDomain(c, 'Q-NW-1100', d1);
    c = attachQuestion(c, Q('Q-NW-1100'), d1, ORG);
    // Randomized pool for a domain (existing pool settings and candidate rules).
    c = setMapping(c, d2, ['Identity & access']);
    c = setMethod(c, d2, 'random');
    c = setPool(c, d2, { ...emptyPool(5), banks: ['QB-101'], diff: { Easy: 2, Medium: 2, Hard: 1 } });
    const r2 = domainRows(c, QUESTIONS0, ORG).find((r) => r.domain.id === d2)!;
    if (r2.poolCandidates !== 6 || r2.attached !== 5) fail(`pool candidates ${r2.poolCandidates}, drawn ${r2.attached}`);
    if (domainIssues(c, QUESTIONS0, ORG).count.some((m) => m.startsWith(domainLabel(includedDomains(c)[1])))) fail(`valid pool reported: ${domainIssues(c, QUESTIONS0, ORG).count.join(' | ')}`);
    const t = blueprintTotals(c);
    if (t.questions !== 2 + 5) fail(`totals ${t.questions}`);
    // Overrides and shortages.
    c = setOverride(c, d3, 0);
    if (!domainIssues(c, QUESTIONS0, ORG).warnings.some((m) => m.includes('add up to'))) fail('override total mismatch not reported');
    // Switching to domain-based practice keeps attached questions with their domains.
    const dp = applyMockSettings(c, { format: 'domain', questionCount: 10, durationMinutes: 30, domainIds: [d1, d4] }, 'y');
    const secOf = (d: string) => Object.entries(dp.certification!.mockConfigurationOverrides!.sectionDomains!).find(([, v]) => v === d)![0];
    if (dp.items.length !== 2 || dp.items.find((i) => i.qid === 'Q-NW-1109')!.sectionId !== secOf(d4) || dp.items.find((i) => i.qid === 'Q-NW-1100')!.sectionId !== secOf(d1)) fail('attached questions did not follow their domains');
    // Ownership: questions are only referenced, never copied or modified.
    if (JSON.stringify(Q('Q-NW-1109')).includes(d4)) fail('the question record was modified');
    return `CCNA: ${t.questions} questions (2 attached, 5 drawn); ${domainRows(c, QUESTIONS0, ORG).map((r) => `${r.domain.code} ${r.attached}/${r.required}`).join(', ')}`;
  });
  await attempt('M3 Attachment', 'custom examinations keep the existing selection and count rules', () => {
    const ex = EXAMS0.find((x) => x.id === 'EX-NW-01') ?? EXAMS0[0];
    const cfg = ex.versions[ex.versions.length - 1].cfg;
    if (isBlueprintExam(cfg)) fail('a seed exam is treated as standard');
    if (blueprintTotals(cfg).draws !== 0) fail('custom totals changed');
    if (domainIssues(cfg, QUESTIONS0, ex.orgId).errors.length) fail('domain checks ran on a custom exam');
  });

  /* Blueprint initiative · M4 · runtime acceptance tests */
  await runRuntimeAcceptance(attempt, fail);

  /* Consistency */
  await attempt('Consistency', 'every transaction product is in the finance catalogue', () => {
    const bad = TXNS.filter((t) => !PRODUCTS6.some((p) => p.id === t.productId)).map((t) => t.id);
    if (bad.length) fail(bad.slice(0, 5).join(', '));
  });
  await attempt('Consistency', 'every candidate entitlement points to a marketplace product', () => {
    const bad = (['amara', 'farah'] as const).flatMap((c) => readEntitlements(c)).filter((e) => !PRODUCTS.some((p) => p.id === e.productId)).map((e) => e.id);
    if (bad.length) fail(bad.join(', '));
  });
  await attempt('Consistency', 'workflow history recorded', () => {
    const kinds = new Set(workflowEvents().map((e) => e.kind));
    const need = ['purchase', 'entitlement', 'transaction', 'duplicate-blocked', 'corporate-purchase', 'academy-application', 'application-decision', 'listing-review', 'listing-decision', 'listing-published'];
    const missing = need.filter((k) => !kinds.has(k as never));
    if (missing.length) fail(`missing: ${missing.join(', ')}`);
    return `${workflowEvents().length} events`;
  });

  await runTemplateAcceptance(attempt, fail);
  await runTemplateAdminAcceptance(attempt, fail);
  await runStandardCreationAcceptance(attempt, fail);
  await runQuestionIntegrationAcceptance(attempt, fail);
  await runCustomCertificationAcceptance(attempt, fail);
  await runIntegrationAcceptance(attempt, fail);

  demo.clear();
  return out;
}
