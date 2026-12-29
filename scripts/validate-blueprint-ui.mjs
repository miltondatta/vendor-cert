/* Checks the administration screen's blueprint result view and its workflow rules in Node, with the real components.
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
export const m = { createElement, renderToStaticMarkup, BlueprintResultView, workflow, ApiError, accessFor };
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

console.log(`\n${failed} failed`);
process.exit(failed ? 1 : 0);
