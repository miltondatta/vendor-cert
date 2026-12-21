/* Runs the business-workflow validation suite (src/data/validation/validateWorkflows.ts) in Node.
   Demo data is initialised from the seed JSON into in-memory storage; the browser's saved data is not touched.
   Usage (repository root):  npm run validate:workflows */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
const SEED = path.join(SRC, 'data/seed').replace(/\\/g, '/');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vcs-workflows-'));
const entry = path.join(dir, 'entry.ts');
fs.writeFileSync(entry, `
import fs from 'node:fs';
import { MemoryPersistenceAdapter } from '@/data/repositories';
import { initializeDemoData } from '@/services/dataInitialization';
await initializeDemoData({ adapter: new MemoryPersistenceAdapter(), seed: { load: async (key: string) => JSON.parse(fs.readFileSync(${JSON.stringify(SEED)} + '/' + key + '.json', 'utf8')) } as never });
const { runWorkflowValidation } = await import('@/data/validation/validateWorkflows');
export const results = await runWorkflowValidation();
`);
const out = path.join(dir, 'out.mjs');
await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', alias: { '@': SRC }, jsx: 'automatic', loader: { '.png': 'empty', '.svg': 'empty', '.css': 'empty' } });
const { results } = await import(pathToFileURL(out).href);
fs.rmSync(dir, { recursive: true, force: true });

let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.area.padEnd(14)} ${r.name}${r.detail ? `  — ${r.detail}` : ''}`);
}
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
