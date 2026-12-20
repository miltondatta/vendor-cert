/* Runs the demo-data validation suite (src/data/validation/validateDemoData.ts) in Node.
   Uses an in-memory persistence adapter and reads the seed JSON from disk; the browser's saved data is not touched.
   Usage (repository root):  npm run validate:data */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
const SEED = path.join(SRC, 'data/seed');
const fwd = (p) => p.replace(/\\/g, '/');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(path.join(d, x.name)) : [path.join(d, x.name)]));

const seedFiles = walk(SEED).filter((f) => f.endsWith('.json')).map((f) => fwd(path.relative(SEED, f)).replace(/\.json$/, ''));
const mods = fs.readdirSync(path.join(SRC, 'data/legacy')).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vcs-validate-'));
const entry = path.join(dir, 'entry.ts');
fs.writeFileSync(entry, `
import fs from 'node:fs';
import { runDemoDataValidation } from '@/data/validation/validateDemoData';
${mods.map((m) => `import * as legacy_${m} from '@/data/legacy/${m}';`).join('\n')}
const SEED = ${JSON.stringify(fwd(SEED))};
export const results = await runDemoDataValidation({
  seed: { load: async (key: string) => JSON.parse(fs.readFileSync(SEED + '/' + key + '.json', 'utf8')) } as never,
  seedFiles: ${JSON.stringify(seedFiles)},
  legacy: { ${mods.map((m) => `${m}: legacy_${m}`).join(', ')} },
  loadDomain: async () => ({ ${mods.map((m) => `${m}: await import('@/data/domain/${m}')`).join(', ')} }),
});
`);
const out = path.join(dir, 'out.mjs');
await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', alias: { '@': SRC } });
const { results } = await import(pathToFileURL(out).href);
fs.rmSync(dir, { recursive: true, force: true });

let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.area.padEnd(15)} ${r.name}${r.detail ? `  — ${r.detail}` : ''}`);
}
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
