/* Checks the administration screen's blueprint result view, the official template views, the Academy's examination and question screens and their rules in Node, with the real components.
   No browser, backend or saved data is involved. Usage (repository root):  npm run validate:blueprints */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
const BACKUP = path.join(ROOT, 'demo-seed-backup-2026-12-27/certifications/blueprints.json');

const SEED = path.join(SRC, 'data/seed').replace(/\\/g, '/');

// Sign-in needs a browser and settings, and is never started here.
const noSignIn = {
  name: 'no-sign-in',
  setup(build) {
    build.onLoad({ filter: /services[\\/]auth[\\/]oidc\.ts$/ }, ({ path: file }) => {
      const names = [...fs.readFileSync(file, 'utf8').matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map((x) => x[1]);
      return { contents: names.map((n) => `export const ${n} = undefined;`).join('\n'), loader: 'ts' };
    });
  },
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vcs-blueprints-'));
const entry = path.join(dir, 'entry.ts');
// The admin screens share a kit that reads the demo store on import, so that is initialised first, in memory.
fs.writeFileSync(entry, `
import fs from 'node:fs';
import { MemoryPersistenceAdapter } from '@/data/repositories';
import { initializeDemoData } from '@/services/dataInitialization';
await initializeDemoData({ adapter: new MemoryPersistenceAdapter(), seed: { load: async (key: string) => JSON.parse(fs.readFileSync(${JSON.stringify(SEED)} + '/' + key + '.json', 'utf8')) } as never });
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { BlueprintResultView } = await import('@/features/admin/blueprints/result');
const workflow = await import('@/features/admin/blueprints/workflow');
const { ApiError } = await import('@/services/auth/apiClient');
const { accessFor } = await import('@/services/auth/access');
const structure = await import('@/features/admin/certification-templates/structure');
const rules = await import('@/features/admin/certification-templates/rules');
const kit = await import('@/features/admin/certification-templates/kit');
const { PublishedTemplateView } = await import('@/features/vendor/examinations/officialTemplates');
const { TABLES } = await import('@/app/router');
const { EXAM_API_STATUS } = await import('@/features/vendor/examinations/apiStatus');
const { CERT_LABEL } = await import('@/features/admin/blueprints/kit');
const ax = { ...(await import('@/features/academy-exams/api')), ...(await import('@/features/academy-exams/common')), ...(await import('@/features/academy-exams/settings')), ...(await import('@/features/academy-exams/questions')), ...(await import('@/features/academy-exams/exams')), ...(await import('@/features/academy-exams/templates')), ...(await import('@/features/academy-exams/allocation')), ...(await import('@/features/academy-exams/changes')), ...(await import('@/features/academy-exams/mine')), ...(await import('@/features/examination/independence')) };
const { Disclaimer } = await import('@/features/candidate/portal/kit');
const { OfficialNote } = await import('@/features/examination/start');
export const m = { createElement, renderToStaticMarkup, BlueprintResultView, workflow, ApiError, accessFor, structure, rules, kit, PublishedTemplateView, TABLES, EXAM_API_STATUS, CERT_LABEL, ax, Disclaimer, OfficialNote };
`);
const out = path.join(dir, 'out.mjs');
await esbuild.build({
  entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', alias: { '@': SRC }, jsx: 'automatic',
  nodePaths: [path.join(ROOT, 'node_modules')], plugins: [noSignIn], loader: { '.png': 'empty', '.svg': 'empty', '.css': 'empty' },
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
const { m } = await import(pathToFileURL(out).href);
fs.rmSync(dir, { recursive: true, force: true });

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  — ${detail}`}`); };
const render = (version) => { try { return m.renderToStaticMarkup(m.createElement(m.BlueprintResultView, { version })); } catch (e) { return `CRASH ${e.message}`; } };
const escaped = (t) => m.renderToStaticMarkup(m.createElement('i', null, t)).slice(3, -4);
const MALFORMED = 'incomplete or malformed';

/* ---- result view ---- */
const historical = JSON.parse(fs.readFileSync(BACKUP, 'utf8')).flatMap((b) => b.versions).filter((v) => v.domains?.length);
check('there are historical results to render', historical.length > 0);
for (const v of historical) {
  const html = render(v);
  const missing = v.domains.flatMap((d) => [d.name, ...(d.topics ?? []).map((t) => t.title)]).filter((t) => !html.includes(escaped(t)));
  check(`historical ${v.id}: every domain and topic is shown`, !html.startsWith('CRASH') && !html.includes(MALFORMED) && missing.length === 0, html.startsWith('CRASH') ? html : missing[0]);
}
const fresh = render({ domains: [{ code: '1', name: 'Networks', weightPct: 40, inferred: true, objectives: [{ code: '1.1', text: 'Firewalls', inferred: true, subObjectives: [{ code: '1.1.1', text: 'Rules', inferred: true }] }] }], flags: [{ type: 'gap', message: 'Weights do not add up' }] });
check('new result: domain, weight, topic, sub-topic, flag and inferred mark are shown', ['Networks', '40%', 'Firewalls', 'Rules', 'Weights do not add up', 'Inferred'].every((t) => fresh.includes(t)), fresh.slice(0, 80));
check('empty draft: a plain empty state', render({ domains: [], flags: [] }).includes('No domains recorded'));
for (const [name, v] of Object.entries({ 'nothing stored': {}, 'text instead of domains': { domains: 'x' }, 'null domain': { domains: [null] }, 'number as flag': { domains: [], flags: [7] }, 'weight as text': { domains: [{ name: 'A', weight: 'x' }] } })) {
  check(`malformed (${name}): an error state, not a crash`, render(v).includes(MALFORMED));
}

/* ---- what the screen offers ---- */
const { researchAction, versionActions, canUpload, errorText, SOURCE_TYPE_LABEL } = m.workflow;
const author = { userId: 'author', permissions: ['certification.template.view', 'certification.template.create'] };
const reviewer = { userId: 'reviewer', permissions: ['certification.template.view', 'certification.template.verify'] };
const superAdmin = { userId: 'author', permissions: [...author.permissions, ...reviewer.permissions] };
const auto = { processing: 'automated', reason: '' };
const req = (status, sourcePolicy = auto) => ({ status, sources: [{}], sourcePolicy });
for (const s of ['generated', 'failed', 'rejected']) check(`${s}: retry/regenerate is offered`, researchAction(req(s), author)?.path === 'regenerate' && !researchAction(req(s), author).blocked);
for (const s of ['processing', 'under_review', 'approved', 'archived']) check(`${s}: no research and no upload`, researchAction(req(s), author) === null && !canUpload(req(s), author));
check('manual-only source: the button is blocked with the reason', researchAction(req('failed', { processing: 'manual', reason: 'why' }), author)?.blocked === 'why');
check('a reviewer is offered no research and no upload', researchAction(req('draft'), reviewer) === null && !canUpload(req('draft'), reviewer));
const pending = { status: 'under_review', preparedByUserIds: ['author'] };
check('an independent reviewer may decide', versionActions(req('under_review'), pending, reviewer).review);
check('the author may not, whatever their role', !versionActions(req('under_review'), pending, superAdmin).review && !versionActions(req('under_review'), pending, author).review);
check('all four source types are offered', Object.keys(SOURCE_TYPE_LABEL).sort().join() === 'customer_provided,official,platform_reference,unverified');
check('a missing permission is explained', !errorText(new m.ApiError('Missing permission: x', 403)).includes('Missing permission'));
check('a state refusal keeps the backend’s explanation', errorText(new m.ApiError('Discovery is already running.', 409)) === 'Discovery is already running.');
const access = m.accessFor({ platformRoles: ['Template Reviewer'], academies: [], corporates: [], isCandidate: false });
check('a Template Reviewer opens templates only', access.canSeeAdminSection('bp-templates') && !access.canSeeAdminSection('bp-catalog') && access.home === '/admin/examination-templates');

/* ---- official templates ---- */
const T = (x) => `certification.template.${x}`;
const PEOPLE = { author: ['view', 'create'], reviewer: ['view', 'verify'], publisher: ['view', 'publish'], superAdmin: ['view', 'create', 'verify', 'publish'] };
const ready = (over = {}) => ({ blockers: [], governance: { eligibleReviewers: 1, eligiblePublishers: 1, messages: [], youMayReview: true, youMayPublish: true, ...over } });
const offered = (who, status, readiness = ready(), template = { status: 'active', versions: [{ status }] }) => m.rules.actionsFor(template, status, readiness, { userId: who, permissions: PEOPLE[who].map(T) });
const names = (list, usable = false) => list.filter((a) => !usable || !a.blocked).map((a) => a.action).sort().join();
const expected = {
  author: { draft: 'submit', in_review: '', changes_requested: '', verified: 'new-version', published: 'new-version' },
  reviewer: { draft: '', in_review: 'reject,request-changes,verify', verified: '', published: '', suspended: '' },
  publisher: { in_review: '', verified: 'publish,return', published: 'retire,suspend', suspended: 'reinstate,retire', superseded: 'archive,retire', retired: 'archive' },
};
for (const [who, byStatus] of Object.entries(expected)) for (const [status, actions] of Object.entries(byStatus)) check(`template ${status}, ${who}: ${actions || 'nothing'} offered`, names(offered(who, status)) === actions, names(offered(who, status)));
const involved = ready({ youMayReview: false, youMayPublish: false });
check('an author with every permission can decide nothing on their own version', names(offered('superAdmin', 'in_review', involved), true) === '');
check('nor publish or return it, and the reason is given', offered('superAdmin', 'verified', involved).filter((a) => ['publish', 'return'].includes(a.action)).every((a) => a.blocked));
check('blockers and an unfinished check keep the button off', offered('author', 'draft', { ...ready(), blockers: ['x'] })[0].blocked && offered('author', 'draft', null)[0].blocked);
check('an archived template can only be restored', names(offered('superAdmin', 'draft', ready(), { status: 'archived', versions: [] })) === 'restore');
check('a returned version can be edited by an author, not by a reviewer', m.rules.isEditable('active', 'changes_requested', { permissions: PEOPLE.author.map(T) }) && !m.rules.isEditable('active', 'changes_requested', { permissions: PEOPLE.reviewer.map(T) }));

const { StructureView, StructureEditor, structureBody, editDomain, editConfiguration, nextKey } = m.structure;
const content = { totalQuestions: 60, totalMarks: null, minQuestions: null, maxQuestions: null, scoredQuestions: null, unscoredQuestions: null, durationMinutes: 90, sectionCount: null, questionTypes: ['single_choice'], deliveryMode: null, languages: ['English'], navigationMode: null, allowBreaks: null, scoringMethod: null, passingScore: null, passingScoreUnit: null, negativeMarkingEnabled: false, negativeMarkingFraction: null, partialCreditAllowed: null };
const domain = { id: 'd', domainKey: 'k1', code: '1', name: 'Sample domain', description: 'About it', order: 0, weightPct: null, weightMinPct: '10', weightMaxPct: '20', officialQuestionCount: 6, suggestedMockCount: 3, topics: [{ id: 't', code: '1.1', title: 'Sample objective', description: 'Kept', order: 0, children: [{ id: 'c', code: null, title: 'Sample sub-objective', description: null, order: 0 }] }] };
const section = { id: 's', name: 'Part one', order: 0, durationMinutes: 45, questionCount: 30 };
const fields = { totalQuestions: { state: 'known', origin: 'official_source', verification: 'verified' }, durationMinutes: { state: 'known', origin: 'platform_recommendation', verification: 'verified' }, passingScore: { state: 'not_disclosed', origin: 'official_source', verification: 'verified' }, domains: { state: 'known', origin: 'official_source', verification: 'unverified' } };
const html = (type, props) => { try { return m.renderToStaticMarkup(m.createElement(type, props)); } catch (e) { return `CRASH ${e.message}`; } };
const has = (h, ...parts) => parts.every((p) => h.includes(escaped(p)));
const view = html(StructureView, { version: content, domains: [domain], sections: [section], fields });
check('structure: domain, weight range, objective, sub-objective and section are shown', has(view, 'Sample domain', '10–20%', 'Sample objective', 'Sample sub-objective', 'Part one', '30 questions'), view.slice(0, 120));
const recovered = html(StructureView, { version: { ...content, sectionCount: 3, examDetails: { breakPolicy: 'Two breaks' } }, domains: [], sections: [], fields: { totalQuestions: { state: 'known', origin: 'ai_extracted', verification: 'unverified' }, sections: { state: 'needs_verification', origin: 'ai_extracted', verification: 'unverified' }, breakPolicy: { state: 'known', origin: 'ai_extracted', verification: 'conflict' }, attemptLimits: { state: 'unknown', origin: 'ai_extracted', verification: 'unverified' } } });
check('recovered values are shown as unverified or in conflict, never as official', has(recovered, 'Unverified, recorded by AI research', 'Number of sections', 'Two breaks', 'Sources conflict', 'Attempt limits') && !recovered.includes('Verified against'), recovered.slice(0, 200));
const badges = html(m.kit.InformationBadges, { i: { verifiedOfficial: 0, unverified: 4, platformRecommended: 1, notDisclosed: 2, unknown: 0 } });
check('a blueprint in the list says how far it can be trusted', has(badges, '4 unverified', '1 platform-recommended', '2 not disclosed') && !badges.includes('verified official') && has(html(m.kit.InformationBadges, { i: { verifiedOfficial: 0, unverified: 0, platformRecommended: 0, notDisclosed: 0, unknown: 0 } }), 'Nothing recorded yet'));
check('verified, recommended, undisclosed, unverified and undeclared values are told apart', has(view, 'Verified against an official source', 'Platform recommendation, not official', m.kit.FIELD_STATE_LABEL.not_disclosed, 'Official source, not verified yet', 'Origin not declared'));
const version = { ...content, id: 'v', status: 'changes_requested', revisionCounter: 0, changeSummary: null, domains: [domain], sections: [section] };
const body = structureBody(editConfiguration(version), version.questionTypes, version.domains.map(editDomain), [{ name: 'Part one', durationMinutes: '45', questionCount: '30' }]);
const [sent] = body.domains;
check('saving an unchanged form loses nothing', sent.domainKey === 'k1' && sent.description === 'About it' && sent.weightMinPct === 10 && sent.suggestedMockCount === 3 && sent.topics[0].description === 'Kept' && sent.topics[0].children[0].title === 'Sample sub-objective' && body.totalQuestions === 60 && body.negativeMarkingEnabled === false && body.sections[0].questionCount === 30, JSON.stringify(body));
check('an empty value is sent as “no value”, not as zero or no', body.passingScore === null && body.allowBreaks === null && body.totalMarks === null);
check('a new domain never takes a used key', nextKey(['domain-2']) === 'domain-3' && nextKey(['domain-1', 'domain-3']) === 'domain-4');
const editor = html(StructureEditor, { version, base: '', token: '', onSaved() {} });
check('the editor opens with everything in it', has(editor, 'Sample domain', 'Sample objective', 'Sample sub-objective', 'Saving reopens this version as a draft'), editor.slice(0, 120));
const published = { id: 't', code: 'S-1', title: 'Sample template', authorityName: 'Sample Authority', certificationName: null, examName: null, examCode: null, independenceNotice: 'Not endorsed.', domains: [domain], sections: [], version: { ...content, versionNumber: 2, changeSummary: null, effectiveFrom: null, lastVerifiedOn: '2026-01-02', fields, sources: [{ title: 'Outline', publisher: 'P', webAddress: 'javascript:alert(1)', revisionLabel: null, publishedOn: null, retrievedOn: '2026-01-01', sourceType: 'official' }, { title: 'Page', publisher: null, webAddress: 'https://example.test/x', revisionLabel: null, publishedOn: null, retrievedOn: null, sourceType: 'official' }] } };
const academy = html(m.PublishedTemplateView, { template: published, back: { label: 'Back', onClick() {} } });
check('Academy view: structure, notice and sources, only web links, nothing to edit', has(academy, 'Sample template', 'Not endorsed.', 'Sample objective', 'Outline', 'https://example.test/x') && !academy.includes('javascript:') && !/<input|<textarea/.test(academy), academy.slice(0, 120));
const paths = m.TABLES.admin.map(([path, r]) => `${path} ${r.section}`);
check('both administration pages have an address', paths.includes('/admin/official-templates tpl-library') && paths.includes('/admin/template-verification tpl-verify'));
const publisherAccess = m.accessFor({ platformRoles: ['Template Publisher'], academies: [], corporates: [], isCandidate: false });
check('a Template Publisher lands on a page they can open', publisherAccess.home === '/admin/official-templates' && publisherAccess.canSeeAdminSection('tpl-library') && !publisherAccess.canSeeAdminSection('bp-templates'));
check('an inactive examination is shown as Suspended; other inactive records are not', m.EXAM_API_STATUS.inactive.label === 'Suspended' && Object.keys(m.EXAM_API_STATUS).join() === 'draft,active,inactive,archived' && m.CERT_LABEL.inactive === 'Inactive');

/* ---- Academy examinations and questions ---- */
const { ax } = m;
const can = (...permissions) => (p) => permissions.includes(p);
const MANAGER = can('examination.view', 'examination.create', 'exam.manage', 'examination.publish');
const REVIEWER = can('examination.view', 'exam.grade', 'question.view', 'question.review');
const OWNER = (p) => MANAGER(p) || REVIEWER(p);
const VIEWER = can('examination.view');
const exam = (status, version, live = version === 'published') => ({ status, currentVersion: version && { status: version }, publishedVersion: live ? { status: 'published' } : null });
const offers = (e, who) => ax.examActions(e, who).sort().join();
for (const [name, e, manager, reviewer] of [
  ['draft', exam('draft', 'draft'), 'archive,submit-review', ''],
  ['returned', exam('draft', 'changes_requested'), 'archive,submit-review', ''],
  ['under review', exam('draft', 'in_review'), 'archive,withdraw-review', 'approve,reject,request-revision'],
  ['approved', exam('draft', 'approved'), 'archive,publish', ''],
  ['rejected', exam('draft', 'rejected'), 'archive,new-version', ''],
  ['published', exam('active', 'published'), 'archive,dates,deactivate,new-version,unpublish', ''],
  ['published, with a new draft', exam('active', 'draft', true), 'archive,dates,deactivate,submit-review,unpublish', ''],
  ['suspended', exam('inactive', 'published'), 'activate,archive,dates,new-version,unpublish', ''],
  ['withdrawn', exam('inactive', 'superseded'), 'archive,new-version', ''],
  ['archived', exam('archived', 'archived'), '', ''],
]) {
  check(`examination ${name}: a manager is offered ${manager || 'nothing'}`, offers(e, MANAGER) === manager, offers(e, MANAGER));
  check(`examination ${name}: a reviewer is offered ${reviewer || 'nothing'}`, offers(e, REVIEWER) === reviewer, offers(e, REVIEWER));
  check(`examination ${name}: someone who may only look is offered nothing`, offers(e, VIEWER) === '');
}
check('only a draft or returned version can be edited, and never an archived examination', ['draft', 'in_review', 'changes_requested', 'approved', 'published', 'rejected', 'superseded'].filter((v) => ax.isEditable(exam('draft', v), OWNER)).join() === 'draft,changes_requested' && !ax.isEditable(exam('archived', 'draft'), OWNER) && !ax.isEditable(exam('draft', 'draft'), REVIEWER));
check('a suspended examination is called Suspended; an inactive question bank is not', ax.STAGE.suspended.label === 'Suspended' && ax.BANK_STATUS.inactive.label === 'Inactive');
const alone = html(ax.ReviewNotice, { r: { independentReviewers: 0, publishers: 1, actorPreparedThis: true, actorMayReview: false, blockedReason: 'Nobody else can review it.' }, deciding: true });
check('an Academy with one member is told why nothing can be approved', has(alone, 'This examination can’t be approved yet', 'Nobody else can review it.'), alone.slice(0, 120));

const settings = { ...ax.emptySettings(), totalQuestions: '2', totalMarks: '10', totalDurationMinutes: '30', passingThreshold: '60' };
const wrong = (change) => Object.keys(ax.settingsErrors({ ...settings, ...change })).join();
check('complete settings are accepted', wrong({}) === '');
for (const [name, change, field] of [
  ['no duration', { totalDurationMinutes: '' }, 'totalDurationMinutes'], ['half a question', { totalQuestions: '1.5' }, 'totalQuestions'], ['more than 100 percent', { passingThreshold: '101' }, 'passingThreshold'],
  ['more than all marks', { passingThresholdType: 'marks', passingThreshold: '11' }, 'passingThreshold'], ['weights that are not 100', { evaluationMethod: 'weighted_domain', weights: [{ domain: 'A', weight: '90' }] }, 'weights'],
  ['the same domain twice', { evaluationMethod: 'weighted_domain', weights: [{ domain: 'A', weight: '50' }, { domain: 'A ', weight: '50' }] }, 'weights'], ['negative marking without its size', { negativeMarkingEnabled: true }, 'negativeMarkingFraction'],
  ['an end before the start', { availabilityStart: '2031-01-02T00:00', availabilityEnd: '2031-01-01T00:00' }, 'availabilityEnd'], ['a deadline after the end', { availabilityEnd: '2031-01-01T00:00', enrollmentDeadline: '2031-01-02T00:00' }, 'enrollmentDeadline'],
]) check(`settings: ${name} is refused next to the field`, wrong(change) === field, wrong(change));
const stored = { totalQuestions: 2, totalMarks: '10.00', totalDurationMinutes: 30, passingThreshold: '60.00', passingThresholdType: 'percentage', negativeMarkingEnabled: true, negativeMarkingFraction: '0.250', allowPartialCredit: true, maxAttempts: 3, randomizeQuestionOrder: true, randomizeOptionOrder: false, availabilityStart: null, availabilityEnd: '2031-05-06T07:08:00.000Z', enrollmentDeadline: null, instructions: 'Read' };
const resent = ax.settingsBody(ax.settingsOf(stored, { method: 'weighted_domain', domainWeights: { A: 40, B: 60 } }));
check('saving unchanged settings loses nothing', JSON.stringify(resent) === JSON.stringify({ totalQuestions: 2, totalMarks: 10, totalDurationMinutes: 30, passingThreshold: 60, passingThresholdType: 'percentage', evaluationMethod: 'weighted_domain', domainWeights: { A: 40, B: 60 }, negativeMarkingEnabled: true, negativeMarkingFraction: 0.25, allowPartialCredit: true, maxAttempts: 3, randomizeQuestionOrder: true, randomizeOptionOrder: false, availabilityStart: null, availabilityEnd: '2031-05-06T07:08:00.000Z', enrollmentDeadline: null, instructions: 'Read' }), JSON.stringify(resent));
const form = html(ax.SettingsFields, { f: settings, set() {}, errors: {} });
check('exactly the two scoring methods that exist are offered', (form.match(/name="s-method"/g) ?? []).length === 2 && has(form, 'Pass or fail on the total score', 'Weighted by domain'), form.slice(0, 120));

const QUESTIONS = {
  single_choice: { options: [{ label: 'a', correct: true }, { label: 'b', correct: false }] }, multiple_select: { options: [{ label: 'a', correct: true }, { label: 'b', correct: true }] }, true_false: { correctAnswer: false },
  fill_blank: { answers: 'x\ny' }, short_answer: { rubric: 'guide' }, scenario: { scenario: 'story', options: [] }, matching: { pairs: [{ left: 'a', right: 'b' }, { left: 'c', right: 'd' }] },
  ordering: { options: [{ label: 'first' }, { label: 'second' }] }, case_study: { scenario: 'story', parts: ['one', 'two'], text: '' },
};
check('every question type can be written', Object.keys(ax.QUESTION_TYPE).sort().join() === Object.keys(QUESTIONS).sort().join());
for (const [type, values] of Object.entries(QUESTIONS)) {
  const f = { ...ax.emptyQuestion(), text: 'Ask', type, ...values };
  const body = ax.questionBody(f);
  const { text, options, correctAnswer, acceptedAnswers, rubric, subQuestions, scenarioContent } = body;
  const again = ax.questionBody(ax.questionFormOf({ type, domainTag: '', currentVersion: { content: { text, options, correctAnswer, acceptedAnswers, rubric, subQuestions }, scenarioContent, marks: '1.00', difficulty: 'medium', tags: [] } }));
  check(`${type}: a complete question passes and survives editing`, Object.keys(ax.questionErrors(f)).length === 0 && JSON.stringify(again) === JSON.stringify(body), JSON.stringify([ax.questionErrors(f), again]));
  check(`${type}: an empty one is refused, the form and the answer open`, Object.keys(ax.questionErrors({ ...ax.emptyQuestion(), type })).length > 0 && ![html(ax.QuestionFields, { f, set() {}, errors: {} }), html(ax.Answer, { q: { type }, v: { content: body, scenarioContent: scenarioContent ?? null } })].some((h) => h.startsWith('CRASH')));
}
const asked = (status, who) => ax.questionActions(status, who).sort().join();
check('a question reviewer decides, an author does not', asked('in_review', REVIEWER) === 'approve,reject,request-revision' && asked('in_review', can('question.update')) === 'archive' && asked('draft', can('question.create')) === '');
const log = html(ax.Entries, { items: [{ id: '1', kind: 'dates_changed', createdAt: '2030-01-01T00:00:00Z', actor: { id: 'p', name: 'Sample Person' }, note: 'More time', versionNumberAtAction: null, changes: { availabilityEnd: { from: null, to: '2031-01-01T00:00:00.000Z' } } }] });
check('history shows who changed which date, from and to, and why', has(log, 'Dates changed', 'Sample Person', 'More time', 'End', 'Not set', '2031'), log.slice(0, 120));

/* ---- official templates in examinations ---- */
const usable = { id: 'v2', versionNumber: 2, label: null, effectiveFrom: null, effectiveTo: null, selectable: true, notSelectableReason: null };
const pick = html(ax.ChooseVersion, { versions: [usable], onUse() {} });
check('no version is chosen beforehand, and nothing can be used until one is', has(pick, 'Version 2', 'Use this version') && !/checked/.test(pick) && /<button[^>]*disabled/.test(pick), pick.slice(0, 200));
const unusable = html(ax.ChooseVersion, { versions: [{ ...usable, selectable: false, notSelectableReason: 'The certification exam has been retired.' }], onUse() {} });
check('a version that cannot be used says why and offers no button', has(unusable, 'The certification exam has been retired.') && !unusable.includes('Use this version'));
check('without any blueprint the reason and another way are given', has(html(ax.NoTemplates, { onOwn() {} }), 'No exam blueprint is available yet', 'Use own settings'));
const start = html(ax.StartFrom, { value: 'own', onTemplate() {}, onOwn() {} });
check('creation offers an official template or own settings', has(start, 'An exam blueprint', 'Our own settings'));
const plan = {
  template: { ...published, certificationId: 'c' }, origins: { totalQuestions: 'official', totalMarks: 'platform', totalDurationMinutes: 'official', domainWeights: 'official', evaluationMethod: 'platform' },
  settings: { totalQuestions: 60, totalMarks: 100, totalDurationMinutes: 90, evaluationMethod: 'weighted_domain', domainWeights: { B: 60, A: 40 }, negativeMarkingEnabled: true, negativeMarkingFraction: 0.25 },
  notTransferred: [{ label: 'Pass mark', value: '700 scaled', reason: 'Decide on your own.' }], missing: [{ key: 'passingThreshold', label: 'Pass mark' }],
};
const filled = ax.settingsFromPlan(plan);
check('the form takes the template’s values and leaves the rest empty', filled.totalQuestions === '60' && filled.weights.length === 2 && filled.negativeMarkingFraction === '0.25' && filled.passingThreshold === '' && 'passingThreshold' in ax.settingsErrors(filled), JSON.stringify(filled));
const originOf = (form) => Object.fromEntries(ax.planRows(plan, form).map((r) => [r.key, r.origin]));
check('unchanged values keep their origin; a missing one is the Academy’s', JSON.stringify([originOf(filled).totalQuestions, originOf(filled).totalMarks, originOf(filled).domainWeights, originOf(filled).passingThreshold]) === '["official","platform","official","academy"]', JSON.stringify(originOf(filled)));
check('a changed value is no longer official', originOf({ ...filled, totalDurationMinutes: '45' }).totalDurationMinutes === 'academy' && originOf({ ...filled, weights: [{ domain: 'A', weight: '50' }, { domain: 'B', weight: '50' }] }).domainWeights === 'academy');
const planned = html(ax.PlanPanel, { plan, f: { ...filled, totalDurationMinutes: '45' } });
check('the creation screen names template, version, authority, origins and what is missing', has(planned, 'Sample template', 'Sample Authority', 'Official', 'From the template, not official', 'Changed by your Academy', '45 minutes', '90 minutes', 'Enter these yourself: pass mark', '700 scaled'), planned.slice(0, 200));
const row = { key: 'totalDurationMinutes', label: 'Duration', value: '45 minutes', templateValue: '90 minutes', origin: 'academy' };
const kept = html(ax.LinkedView, { s: { linked: true, templateId: 't', templateVersionId: 'v2', takenAt: '2030-01-01T00:00:00Z', currentStatus: 'superseded', template: published, settings: [row], notTransferred: [] } });
check('an examination shows its template version, and that a newer one exists', has(kept, 'Sample template', 'Changed by your Academy', 'This examination keeps the version it was based on.') && !/<input/.test(kept), kept.slice(0, 200));
check('an examination without a template says so', has(html(ax.LinkedView, { s: { linked: false } }), 'Not based on a template.'));
check('the template page offers an examination only to those who may create one', html(m.PublishedTemplateView, { template: published, back: { label: 'Back', onClick() {} }, onUse() {} }).includes('Create mock exam from blueprint') && !academy.includes('Create mock exam from blueprint'));

/* ---- templates of the Academy ---- */
const nothing = ax.emptyAllocation();
const short = ax.formFor(plan, { ...nothing, format: 'short' }, { ...filled, instructions: 'Kept' });
check('a short examination starts without the totals of the full one, and keeps what was written', short.totalQuestions === '' && short.totalMarks === '' && short.totalDurationMinutes === '' && short.instructions === 'Kept' && short.evaluationMethod === 'weighted_domain', JSON.stringify(short));
check('back to full: the template’s values are there again', ax.formFor(plan, nothing, short).totalQuestions === '60');
check('empty fields are not sent as zero', !['totalQuestions', 'totalMarks', 'totalDurationMinutes', 'passingThreshold'].some((k) => k in ax.choicesBody({ ...nothing, format: 'short' }, short).settings));
const byDomain = { ...nothing, format: 'domain', rows: { A: '2', B: '' }, each: '5' };
const chosenBody = ax.choicesBody(byDomain, { ...short, totalMarks: '99' });
check('by domain: only the chosen domains are sent, and totals that follow are not', JSON.stringify(chosenBody.allocation) === '[{"domain":"A","questions":2}]' && chosenBody.marksPerQuestion === 5 && !('totalMarks' in chosenBody.settings) && !('totalQuestions' in chosenBody.settings) && !('drawFromBankIds' in chosenBody), JSON.stringify(chosenBody));
const checked = { valid: false, errors: ['“A” needs 2 questions, but only 1 can be used. 1 are missing.'], missing: [{ key: 'totalDurationMinutes', label: 'Duration' }], settings: { totalQuestions: 2, totalMarks: 10 }, domains: [{ domain: 'A', questions: 2, marks: 10, eligible: 1, missing: 1 }, { domain: 'B', questions: null, marks: null, eligible: 4, missing: 0 }], banks: [{ id: 'b', name: 'Sample bank', shared: true }], suggestion: { basis: 'ranges', rows: [{ domain: 'A', questions: 1 }, { domain: 'B', questions: 1 }] } };
const table = html(ax.AllocationPanel, { x: byDomain, set() {}, domains: ['A', 'B'], check: checked, busy: false, error: '' });
check('the table shows needed, usable and missing questions, and the totals', has(table, 'Can be used', '1 missing', 'Total') && has(table, 'It is a suggestion, not an official requirement.', 'That is an estimate.'), table.slice(0, 200));
const verdict = html(ax.CheckPanel, { check: checked, busy: false });
check('what is in the way is said before anything is saved', has(verdict, '1 question missing', 'Still to enter: duration', '1 are missing'), verdict);
check('a complete plan shows questions, marks and time', has(html(ax.CheckPanel, { check: { ...checked, valid: true, errors: [], missing: [], domains: [], settings: { totalQuestions: 2, totalMarks: 10, totalDurationMinutes: 5 } }, busy: false }), '2 questions, 10 marks, 5 minutes'));
check('without domains, an examination by domain cannot be chosen', /disabled/.test(html(ax.FormatPanel, { x: nothing, set() {}, domains: [], own: false })) && !/disabled/.test(html(ax.FormatPanel, { x: nothing, set() {}, domains: ['A'], own: false })));
const source = { templateId: 't', title: 'Sample official', versionId: 'v1', versionNumber: 1, status: 'superseded', notSelectableReason: null, newerVersion: { id: 'v2', versionNumber: 2 }, dismissed: false };
const mine = { id: 'm', title: 'Sample own', kind: 'academy_adapted', status: 'active', certificationName: 'C', authorityName: null, updatedAt: '2030-01-01T00:00:00Z', official: source, publishedVersion: { id: 'x', versionNumber: 3 }, draftVersion: null, totalQuestions: 5, durationMinutes: null };
const owned = html(ax.OwnTable, { rows: [mine, { ...mine, id: 'n', title: 'Sample custom', kind: 'academy_custom', official: null, publishedVersion: null }], open() {} });
check('own templates show their owner, kind, official source and version', has(owned, 'Owned by your Academy', 'Adapted from official', 'Sample official', 'Version 1', 'Official version 2 available', 'Custom', 'Not published'), owned.slice(0, 200));
check('a custom template is never called official', !/official/i.test(html(ax.Labels, { t: { kind: 'academy_custom', status: 'active' } })));
check('a dismissed reminder is gone, a suspension is not', ax.sourceNote({ ...source, dismissed: true }) === null && ax.sourceNote({ ...source, dismissed: true, status: 'suspended' }).label.includes('suspended'));
const acts = (t, who) => ax.ownActions(t, who).join();
const has1 = (...statuses) => ({ status: 'active', versions: statuses.map((status) => ({ status })) });
check('own template actions follow the version and the role', acts(has1('draft'), MANAGER) === 'publish,rename,archive' && acts(has1('published'), MANAGER) === 'create,version,rename,archive' && acts(has1('draft', 'published'), MANAGER) === 'create,publish,rename,archive' && acts({ status: 'archived', versions: [] }, MANAGER) === 'restore' && acts(has1('published'), VIEWER) === '', acts(has1('published'), MANAGER));
const side = (name, over = {}) => ({ name, weightPct: '40', weightMinPct: null, weightMaxPct: null, officialQuestionCount: null, suggestedMockCount: null, topics: 1, ...over });
const official = { state: 'known', origin: 'official_source', verification: 'verified' };
const diff = { fields: [{ field: 'durationMinutes', label: 'Exam duration', from: 60, to: 75, fromOrigin: { state: 'known', origin: 'academy_setting' }, toOrigin: official }, { field: 'totalMarks', label: 'Total marks', from: null, to: 10, fromOrigin: { state: 'not_disclosed', origin: 'official_source' }, toOrigin: official }], domains: { added: [side('New')], removed: [side('Old')], changed: [{ from: side('Same'), to: side('Same', { weightPct: '50' }) }], fromOrigin: official, toOrigin: official }, sections: null };
const compared = html(ax.ChangesView, { c: diff, from: 'Version 1', to: 'Version 2' });
check('a comparison names added, removed and changed, with the origin of each value', has(compared, 'Added', 'Removed', 'Changed', '60', '75', 'Not stated', 'Domain: New', 'Domain: Old', '40%', '50%', m.kit.ORIGIN_LABEL.academy_setting, 'Verified against an official source', m.kit.FIELD_STATE_LABEL.not_disclosed), compared.slice(0, 200));
const nobody = { go() {}, can: () => false };
const impact = (status, who = nobody) => html(ax.ImpactView, { a: who, i: { templateId: 't', title: 'T', authorityName: null, certificationName: null, newest: { id: 'v2', versionNumber: 2, status: 'published', changeSummary: 'Longer', effectiveFrom: null, selectable: true, notSelectableReason: null }, used: [{ id: 'v1', versionNumber: 1, status, notSelectableReason: null, usedBy: [{ kind: 'examination', id: 'e', name: 'Sample exam', status: 'active' }], changes: diff }] } });
for (const status of ['superseded', 'suspended', 'retired']) check(`${status}: says what it means for existing and for new examinations`, has(impact(status), 'What you have:', 'New examinations:', ax.IMPACT[status].existing, ax.IMPACT[status].fresh, 'Sample exam', 'Nothing of yours changes on its own.'));
check('only those who may are offered a template or examination from the newer version', !impact('superseded').includes('Adapt version 2') && has(impact('superseded', { go() {}, can: () => true }), 'Adapt version 2', 'Create examination from version 2'));
const note = (over = {}) => ({ id: 'n', eventType: 'certification_template.retired', createdAt: '', academyId: 'mine', channel: 'in_app', payload: { templateId: 't' }, ...over });
check('notices: only of this Academy and about templates, each once', ax.templateNotices([note(), note({ channel: 'email' }), note({ academyId: 'other' }), note({ eventType: 'member.invited' })], 'mine').length === 1);
const ownEditor = html(StructureEditor, { own: true, version: { ...version, status: 'draft' }, base: '', token: '', onSaved() {} });
check('the Academy’s editor suggests numbers and does not state official ones', ownEditor.includes('Suggested number of questions') && !ownEditor.includes('aria-label="Number of questions"') && !ownEditor.includes('Evidence tab'), ownEditor.slice(0, 200));
check('the same independence notice for Academies and candidates', [ax.IndependenceNotice, m.Disclaimer, m.OfficialNote].every((n) => has(html(n, {}), ax.INDEPENDENCE)) && ['practice and simulation', 'training and preparation', 'not the certification authority', 'doesn’t award an official certification', 'only from the authority'].every((x) => ax.INDEPENDENCE.includes(x)));
check('own templates and updates have an address', m.TABLES.academy.some(([path]) => path.startsWith('/academy/examinations')));

console.log(`\n${failed} failed`);
process.exit(failed ? 1 : 0);
