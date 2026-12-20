/* Milestone 3 · one-off conversion of the TypeScript demo datasets into JSON seed files.

   For every module in src/data/seed/*.ts (the Milestone 2 copies of the MagicPath data.ts files):
   1. The module is evaluated (esbuild bundle in Node) so every dataset is read with its final sample values,
      including records the module builds with helpers at load time (e.g. the question bank, review trails).
   2. Each exported dataset that is plain JSON and not a view of another dataset becomes
      src/data/seed/<domain>/<collection>.json. Its declaration in the module becomes `dataset('<key>')`.
      Ingredients used only to build migrated datasets, and module-load statements that only mutated
      migrated datasets, are removed: their effect is already in the JSON.
   3. Type aliases and interfaces move to src/types/<module>.ts (re-exported by the module).
   4. The module moves to src/data/domain/<module>.ts; imports across src/ are rewritten.
   5. The original modules are kept, unchanged, in src/data/legacy/ for validation.
   6. Check: the converted modules are evaluated against the JSON and every exported value is compared with
      the original module's export. Any difference aborts before files are written.

   Usage (repository root):  node scripts/migrate-demo-data.mjs [--dry]  */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import ts from 'typescript';
import * as esbuild from 'esbuild';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
const SEED_DIR = path.join(SRC, 'data/seed');
const DRY = process.argv.includes('--dry');
const SCRATCH = process.env.MIGRATE_SCRATCH || path.join(ROOT, '.migrate-tmp');
const fwd = (p) => p.replace(/\\/g, '/');

const MODULES = {
  personas: 'platform/personas',
  authentication: 'platform/identity',
  admin: 'platform/admin',
  adminOperations: 'platform/operations',
  platformFinance: 'platform/finance',
  marketplace: 'marketplace',
  vendorIdentity: 'vendor/organization',
  vendorQuestions: 'vendor/questions',
  vendorExaminations: 'vendor/examinations',
  vendorCommerce: 'vendor/commerce',
  vendorFinance: 'vendor/finance',
  candidate: 'candidate',
  examProfiles: 'examination',
  corporate: 'corporate',
};
const MODS = Object.keys(MODULES);
const fileOf = (m) => fwd(path.join(SEED_DIR, `${m}.ts`));

if (fs.existsSync(path.join(SRC, 'data/legacy'))) { console.error('src/data/legacy already exists: the conversion has run. Aborting.'); process.exit(1); }

/* ---------- value helpers ---------- */
const isData = (v) => v !== null && typeof v === 'object';
const stripUndef = (v) => {
  if (Array.isArray(v)) return v.map(stripUndef);
  if (isData(v) && Object.getPrototypeOf(v) === Object.prototype) {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = stripUndef(x);
    return o;
  }
  return v;
};
let undefProps = 0;
const countUndef = (v) => { if (Array.isArray(v)) v.forEach(countUndef); else if (isData(v)) for (const x of Object.values(v)) { if (x === undefined) undefProps++; else countUndef(x); } };
const jsonOk = (v) => {
  try {
    const walk = (x) => {
      if (x === undefined || typeof x === 'function' || typeof x === 'symbol' || typeof x === 'bigint') return false;
      if (typeof x === 'number') return Number.isFinite(x) && !Object.is(x, -0);
      if (!isData(x)) return true;
      if (Array.isArray(x)) return x.every((e, i) => i in x && e !== undefined && walk(e));
      if (Object.getPrototypeOf(x) !== Object.prototype) return false;
      return Object.values(x).every((e) => e === undefined || walk(e));
    };
    return walk(v) && isDeepStrictEqual(JSON.parse(JSON.stringify(v)), stripUndef(v));
  } catch { return false; }
};
const nonEmpty = (v) => (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0);
const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase();
const pascal = (k) => k.split(/[-/]/).filter(Boolean).map((s) => s[0].toUpperCase() + s.slice(1)).join('');

/* ---------- evaluate the original modules ---------- */
async function evaluate(dir, files, alias) {
  fs.mkdirSync(dir, { recursive: true });
  const entry = path.join(dir, '__entry.ts');
  fs.writeFileSync(entry, files.map((m, i) => `import * as M${i} from './${m}';`).join('\n') + `\nexport const ALL = { ${files.map((m, i) => `${JSON.stringify(m)}: M${i}`).join(', ')} };\n`);
  const out = path.join(dir, `__out-${Date.now()}.mjs`);
  await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', alias, tsconfigRaw: { compilerOptions: {} } });
  return (await import(pathToFileURL(out).href)).ALL;
}

/* ---------- TypeScript program ---------- */
const cfg = ts.getParsedCommandLineOfConfigFile(path.join(ROOT, 'tsconfig.json'), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(String(d.messageText)); } });
const program = ts.createProgram(cfg.fileNames, cfg.options);
const checker = program.getTypeChecker();

const A = {}; // module -> analysis
const symToDecl = new Map();
for (const m of MODS) {
  const sf = program.getSourceFile(fileOf(m));
  if (!sf) throw new Error(`not in program: ${m}`);
  const text = sf.getFullText();
  const headerEnd = text.startsWith('/*') ? text.indexOf('*/') + 2 : 0;
  const a = { m, sf, text, headerEnd, decls: new Map(), effects: [], types: [], imports: [], exportLists: [] };
  for (const st of sf.statements) {
    const exported = !!st.modifiers?.some((x) => x.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isVariableStatement(st)) {
      const kind = st.declarationList.flags & ts.NodeFlags.Const ? 'const' : 'let';
      for (const d of st.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) throw new Error(`${m}: destructuring at top level`);
        const e = { m, name: d.name.text, kind, exported, stmt: st, decl: d, multi: st.declarationList.declarations.length > 1 };
        a.decls.set(e.name, e); symToDecl.set(checker.getSymbolAtLocation(d.name), e);
      }
    } else if (ts.isFunctionDeclaration(st) && st.name) {
      const e = { m, name: st.name.text, kind: 'function', exported, stmt: st, decl: st };
      a.decls.set(e.name, e); symToDecl.set(checker.getSymbolAtLocation(st.name), e);
    } else if (ts.isTypeAliasDeclaration(st) || ts.isInterfaceDeclaration(st)) a.types.push({ name: st.name.text, exported, stmt: st });
    else if (ts.isImportDeclaration(st)) a.imports.push(st);
    else if (ts.isExportDeclaration(st) && !st.moduleSpecifier && st.exportClause && ts.isNamedExports(st.exportClause)) a.exportLists.push(st);
    else a.effects.push({ m, stmt: st, key: `${m}:effect@${st.getStart(sf)}` });
  }
  for (const st of a.exportLists) for (const el of st.exportClause.elements) {
    const local = (el.propertyName ?? el.name).text; // names not declared here are re-exported imports
    const d = a.decls.get(local); if (d) { if (el.propertyName) throw new Error(`${m}: renamed export of a local ${local}`); d.exported = true; }
    const t = a.types.find((x) => x.name === local); if (t) t.exported = true;
  }
  A[m] = a;
}
const declKey = (e) => `${e.m}:${e.name}`;

/* references: unit (decl key or effect key) -> set of referenced decl keys */
const refsFrom = new Map(); const refsTo = new Map();
const addRef = (from, to) => { if (from === to) return; (refsFrom.get(from) ?? refsFrom.set(from, new Set()).get(from)).add(to); (refsTo.get(to) ?? refsTo.set(to, new Set()).get(to)).add(from); };
const isNameOf = (n) => { const p = n.parent; return (p && 'name' in p && p.name === n && (ts.isPropertyAccessExpression(p) || ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isMethodDeclaration(p) || ts.isVariableDeclaration(p) || ts.isFunctionDeclaration(p) || ts.isParameter(p) || ts.isBindingElement(p) || ts.isImportSpecifier(p) || ts.isPropertyDeclaration(p))); };
for (const m of MODS) {
  const a = A[m];
  const unitOf = (st, n) => {
    if (ts.isVariableStatement(st)) { let x = n; while (x && !ts.isVariableDeclaration(x)) x = x.parent; return `${m}:${x.name.text}`; }
    if (ts.isFunctionDeclaration(st) && st.name) return `${m}:${st.name.text}`;
    return a.effects.find((e) => e.stmt === st)?.key;
  };
  for (const st of a.sf.statements) {
    if (ts.isImportDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isInterfaceDeclaration(st) || a.exportLists.includes(st)) continue;
    const visit = (n) => {
      if (ts.isTypeNode(n) && !ts.isExpressionWithTypeArguments(n)) return;
      if (ts.isIdentifier(n) && !isNameOf(n)) {
        let sym = ts.isShorthandPropertyAssignment(n.parent) && n.parent.name === n ? checker.getShorthandAssignmentValueSymbol(n.parent) : checker.getSymbolAtLocation(n);
        if (sym && sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym);
        const target = sym && symToDecl.get(sym);
        const unit = unitOf(st, n);
        if (target && unit) addRef(unit, declKey(target));
      }
      ts.forEachChild(n, visit);
    };
    ts.forEachChild(st, visit);
  }
}

/* ---------- evaluate originals (non-exported consts/lets exported for reading) ---------- */
const evalDir = path.join(SCRATCH, 'orig');
fs.rmSync(SCRATCH, { recursive: true, force: true });
fs.mkdirSync(evalDir, { recursive: true });
for (const m of MODS) {
  const extra = [...A[m].decls.values()].filter((e) => !e.exported && e.kind !== 'function').map((e) => e.name);
  fs.writeFileSync(path.join(evalDir, `${m}.ts`), A[m].text.replaceAll("'@/data/seed/", "'./") + (extra.length ? `\nexport { ${extra.join(', ')} };\n` : ''));
}
const ORIG = await evaluate(evalDir, MODS, { '@': SRC });
const valueOf = (key) => { const [m, n] = key.split(':'); return ORIG[m][n]; };

/* ---------- classify data consts: migrate | keep | drop ---------- */
const allDecls = MODS.flatMap((m) => [...A[m].decls.values()]);
const dataConsts = allDecls.filter((e) => e.kind === 'const' && isData(ORIG[e.m][e.name]));
const status = new Map(dataConsts.map((e) => [declKey(e), 'migrate']));
const eligible = (e) => { const v = ORIG[e.m][e.name]; return jsonOk(v) && nonEmpty(v); };
for (let pass = 0, changed = true; changed; pass++) {
  if (pass > 50) throw new Error('classification did not settle');
  changed = false;
  for (const e of dataConsts) {
    const k = declKey(e);
    const referrers = [...(refsTo.get(k) ?? [])];
    const persistent = e.exported || referrers.some((r) => !(status.get(r) === 'migrate' || status.get(r) === 'drop'));
    const dataRefs = [...(refsFrom.get(k) ?? [])].filter((r) => status.has(r));
    let next;
    if (!persistent) next = 'drop';
    else if (eligible(e) && dataRefs.every((r) => status.get(r) === 'drop')) next = 'migrate';
    else next = 'keep';
    if (next !== status.get(k)) { status.set(k, next); changed = true; }
  }
}
const migrated = dataConsts.filter((e) => status.get(declKey(e)) === 'migrate');
const migratedKeys = new Set(migrated.map(declKey));

/* shared object references between/within migrated datasets would be lost in JSON */
const owner = new Map(); const shared = [];
for (const e of migrated) {
  const walk = (x) => { if (!isData(x)) return; if (owner.has(x)) { shared.push(`${declKey(e)} shares an object with ${owner.get(x)}`); return; } owner.set(x, declKey(e)); (Array.isArray(x) ? x : Object.values(x)).forEach(walk); };
  walk(ORIG[e.m][e.name]);
}
// Shared objects become separate copies in JSON. Checked in Milestone 3: no code mutates these datasets' objects in place.
const sharedReport = [...new Set(shared)];

/* ---------- removals: dropped ingredients, effects on migrated data, then dead private code ---------- */
const removed = new Set(dataConsts.filter((e) => status.get(declKey(e)) === 'drop').map(declKey));
const effectReport = [];
for (const m of MODS) for (const ef of A[m].effects) {
  const r = [...(refsFrom.get(ef.key) ?? [])];
  const touches = r.filter((k) => migratedKeys.has(k));
  effectReport.push({ key: ef.key, text: ef.stmt.getText(A[m].sf).slice(0, 160), touches });
  if (touches.length) removed.add(ef.key);
}
const liveRefs = (k) => [...(refsTo.get(k) ?? [])].filter((r) => !removed.has(r) && !migratedKeys.has(r));
for (let changed = true; changed;) {
  changed = false;
  for (const e of allDecls) {
    const k = declKey(e);
    if (e.exported || removed.has(k) || migratedKeys.has(k)) continue;
    if (liveRefs(k).length === 0) { removed.add(k); changed = true; }
  }
}
// references from migrated initializers vanish; but a migrated const may itself reference live code - fine.
const letRewrites = [];
for (const e of allDecls) if (e.kind === 'let' && !removed.has(declKey(e))) {
  const init = e.decl.initializer; const fin = ORIG[e.m][e.name];
  if (init && ts.isNumericLiteral(init) && Number(init.text) !== fin) letRewrites.push({ e, value: fin });
}

/* ---------- collection names ---------- */
const collections = []; const usedKeys = new Set();
for (const e of migrated) {
  let c = kebab(e.name).replace(/0$/, '').replace(/-$/, '');
  const folder = MODULES[e.m];
  if (usedKeys.has(`${folder}/${c}`) || A[e.m].decls.has(e.name.replace(/0$/, '')) && e.name.endsWith('0') && migratedKeys.has(`${e.m}:${e.name.replace(/0$/, '')}`)) c = kebab(e.name);
  const key = `${folder}/${c}`;
  if (usedKeys.has(key)) throw new Error(`duplicate collection ${key}`);
  usedKeys.add(key);
  const v = ORIG[e.m][e.name];
  const records = Array.isArray(v) && v.length > 0 && v.every((r) => isData(r) && !Array.isArray(r) && typeof r.id === 'string') && new Set(v.map((r) => r.id)).size === v.length;
  countUndef(v);
  collections.push({ e, key, kind: records ? 'records' : 'document', value: stripUndef(v), count: Array.isArray(v) ? v.length : Object.keys(v).length });
}

/* ---------- types files ---------- */
const printer = ts.createPrinter({ removeComments: false });
const movedTypes = {}; // module -> Set(name)
for (const m of MODS) {
  movedTypes[m] = new Set();
  for (const t of A[m].types) {
    let hasQuery = false;
    const v = (n) => { if (ts.isTypeQueryNode(n)) hasQuery = true; ts.forEachChild(n, v); };
    v(t.stmt);
    if (!hasQuery) movedTypes[m].add(t.name);
  }
}
const GLOBAL_TYPES = new Set(['Record', 'Partial', 'Required', 'Readonly', 'Pick', 'Omit', 'Exclude', 'Extract', 'NonNullable', 'ReturnType', 'Parameters', 'Array', 'ReadonlyArray', 'Promise', 'Date', 'Map', 'Set', 'ReadonlyMap', 'ReadonlySet', 'Uppercase', 'Lowercase', 'Capitalize', 'Awaited']);
const typeFiles = {}; const seedAlias = new Map(); const typeIssues = [];
for (const m of MODS) {
  const a = A[m]; const parts = []; const local = new Set(movedTypes[m]);
  for (const t of a.types) if (movedTypes[m].has(t.name)) {
    const st = t.stmt; const start = st.getStart(a.sf); const fullStart = Math.max(st.getFullStart(), a.headerEnd);
    const trivia = a.text.slice(fullStart, start).replace(/^\s*\n/, '');
    parts.push(trivia + (t.exported ? '' : 'export ') + a.text.slice(start, st.getEnd()));
  }
  const aliases = [];
  for (const c of collections.filter((x) => x.e.m === m)) {
    let name = `${pascal(c.key.split('/').pop())}Seed`;
    while (local.has(name)) name = name.replace(/Seed$/, 'DataSeed');
    local.add(name); seedAlias.set(c.key, name);
    let txt;
    if (c.e.decl.type) txt = c.e.decl.type.getText(a.sf);
    else {
      const node = checker.typeToTypeNode(checker.getTypeAtLocation(c.e.decl.name), c.e.decl, ts.NodeBuilderFlags.NoTruncation | ts.NodeBuilderFlags.UseSingleQuotesForStringLiteralType);
      txt = printer.printNode(ts.EmitHint.Unspecified, node, a.sf);
      if (txt.includes('import(')) typeIssues.push(`${c.key}: ${txt.slice(0, 120)}`);
    }
    aliases.push(`/** \`${c.e.name}\` · ${c.key}.json */\nexport type ${name} = ${txt};`);
  }
  if (!parts.length && !aliases.length) continue;
  const body = parts.join('\n') + (aliases.length ? `\n\n/* ---------------- seed dataset shapes ---------------- */\n${aliases.join('\n')}\n` : '\n');
  // resolve referenced type names
  const bsf = ts.createSourceFile('x.ts', body, ts.ScriptTarget.Latest, true);
  const used = new Set(); const tparams = new Set();
  const v = (n) => {
    if (ts.isTypeParameterDeclaration(n)) tparams.add(n.name.text);
    if (ts.isTypeReferenceNode(n)) { let q = n.typeName; while (ts.isQualifiedName(q)) q = q.left; used.add(q.text); }
    if (ts.isExpressionWithTypeArguments(n) && ts.isIdentifier(n.expression)) used.add(n.expression.text);
    if (ts.isTypeQueryNode(n)) { let q = n.exprName; while (ts.isQualifiedName(q)) q = q.left; used.add(q.text); }
    ts.forEachChild(n, v);
  };
  v(bsf);
  const importsBy = new Map(); const add = (spec, n) => (importsBy.get(spec) ?? importsBy.set(spec, new Set()).get(spec)).add(n);
  const importedNames = new Map();
  for (const im of a.imports) {
    const spec = im.moduleSpecifier.text;
    for (const el of im.importClause?.namedBindings?.elements ?? []) importedNames.set(el.name.text, { spec, orig: (el.propertyName ?? el.name).text });
  }
  for (const n of used) {
    if (local.has(n) || tparams.has(n) || GLOBAL_TYPES.has(n)) continue;
    if (a.types.some((t) => t.name === n)) { add(`@/data/domain/${m}`, n); continue; }
    const imp = importedNames.get(n);
    if (imp) {
      const mm = imp.spec.startsWith('@/data/seed/') ? imp.spec.slice('@/data/seed/'.length) : null;
      if (mm) add(movedTypes[mm]?.has(imp.orig) ? `@/types/${mm}` : `@/data/domain/${mm}`, imp.orig === n ? n : `${imp.orig} as ${n}`);
      else add(imp.spec, imp.orig === n ? n : `${imp.orig} as ${n}`);
      continue;
    }
    typeIssues.push(`${m}: unresolved type name ${n}`);
  }
  const head = `/* Types for the ${m} demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */\n`;
  const imps = [...importsBy].map(([spec, ns]) => `import type { ${[...ns].sort().join(', ')} } from '${spec}';`).join('\n');
  typeFiles[m] = head + (imps ? imps + '\n' : '') + '\n' + body.replace(/^\n+/, '');
}

/* ---------- domain modules ---------- */
const domainFiles = {};
for (const m of MODS) {
  const a = A[m]; const edits = [];
  const removeStmt = (st) => { let end = st.getEnd(); if (a.text[end] === '\r') end++; if (a.text[end] === '\n') end++; edits.push({ s: st.getStart(a.sf), e: end, t: '' }); };
  for (const t of a.types) if (movedTypes[m].has(t.name)) { const st = t.stmt; let end = st.getEnd(); if (a.text[end] === '\n') end++; edits.push({ s: Math.max(st.getFullStart(), a.headerEnd), e: end, t: '' }); }
  const handledStmts = new Set();
  for (const e of a.decls.values()) {
    const k = declKey(e);
    if (removed.has(k)) {
      if (e.multi) {
        const all = e.stmt.declarationList.declarations;
        if (!all.every((d) => removed.has(`${m}:${d.name.text}`))) throw new Error(`${k}: partial removal of a multi-declaration statement`);
        if (!handledStmts.has(e.stmt)) { handledStmts.add(e.stmt); removeStmt(e.stmt); }
      } else removeStmt(e.stmt);
    } else if (migratedKeys.has(k)) {
      const c = collections.find((x) => x.e === e);
      edits.push({ s: e.decl.initializer.getStart(a.sf), e: e.decl.initializer.getEnd(), t: `dataset('${c.key}')` });
    }
  }
  for (const ef of a.effects) if (removed.has(ef.key)) removeStmt(ef.stmt);
  for (const r of letRewrites.filter((x) => x.e.m === m)) edits.push({ s: r.e.decl.initializer.getStart(a.sf), e: r.e.decl.initializer.getEnd(), t: `${r.value} /* continues after the records built into the JSON seed */` });
  const hasData = collections.some((c) => c.e.m === m);
  const inject = [
    hasData ? `import { dataset } from '@/services/dataInitialization';` : '',
    movedTypes[m].size ? `import type { ${[...movedTypes[m]].sort().join(', ')} } from '@/types/${m}';\nexport type * from '@/types/${m}';` : '',
  ].filter(Boolean).join('\n');
  if (inject) edits.push({ s: a.headerEnd, e: a.headerEnd, t: (a.headerEnd ? '\n' : '') + inject + (a.headerEnd ? '' : '\n') });
  edits.sort((x, y) => y.s - x.s || y.e - x.e);
  let out = a.text; let floor = Infinity;
  for (const ed of edits) { const e = Math.min(ed.e, floor); if (e < ed.s) throw new Error(`${m}: nested edits`); out = out.slice(0, ed.s) + ed.t + out.slice(e); floor = ed.s; }
  out = out.replaceAll("'@/data/seed/", "'@/data/domain/").replace(/\n{3,}/g, '\n\n');
  if (hasData) out = out.replace(/^(\/\*[\s\S]*?\*\/)/, (h) => `${h}\n/* Milestone 3: sample records are loaded from src/data/seed/${MODULES[m]}/*.json through the demo-data repositories (see docs/DATA_ARCHITECTURE.md). */`);
  domainFiles[m] = out;
}

/* ---------- verification: evaluate converted modules against the JSON ---------- */
const chkDir = path.join(SCRATCH, 'check');
fs.mkdirSync(path.join(chkDir, 'types'), { recursive: true });
for (const m of MODS) fs.writeFileSync(path.join(chkDir, `${m}.ts`), domainFiles[m].replaceAll("'@/data/domain/", "'./").replaceAll("'@/types/", "'./types/"));
for (const [m, t] of Object.entries(typeFiles)) fs.writeFileSync(path.join(chkDir, 'types', `${m}.ts`), t);
const jsonDir = path.join(SCRATCH, 'json');
for (const c of collections) { const f = path.join(jsonDir, `${c.key}.json`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(c.value, null, 2) + '\n'); }
fs.writeFileSync(path.join(chkDir, '__dataset.ts'), `import fs from 'node:fs';\nexport const dataset = (key: string) => JSON.parse(fs.readFileSync(${JSON.stringify(fwd(jsonDir))} + '/' + key + '.json', 'utf8'));\n`);
const NEW = await evaluate(chkDir, MODS, { '@/services/dataInitialization': path.join(chkDir, '__dataset.ts'), '@': SRC });
const diffs = [];
for (const m of MODS) for (const [n, v] of Object.entries(ORIG[m])) {
  const d = A[m].decls.get(n);
  if (d && !d.exported) continue; // private helper read only for the conversion
  if (typeof v === 'function') { if (typeof NEW[m][n] !== 'function') diffs.push(`${m}.${n}: function missing`); continue; }
  if (!(n in NEW[m])) { diffs.push(`${m}.${n}: export missing`); continue; }
  if (!isDeepStrictEqual(stripUndef(NEW[m][n]), stripUndef(v))) diffs.push(`${m}.${n}: value differs`);
}
for (const m of MODS) for (const n of Object.keys(NEW[m])) if (!(n in ORIG[m])) diffs.push(`${m}.${n}: unexpected new export`);

/* ---------- report ---------- */
const report = {
  collections: collections.map((c) => ({ key: c.key, source: `${c.e.m}.${c.e.name}`, kind: c.kind, count: c.count, type: seedAlias.get(c.key) })),
  kept: dataConsts.filter((e) => status.get(declKey(e)) === 'keep').map((e) => `${declKey(e)}${eligible(e) ? ' (view of another dataset)' : ' (not plain JSON or empty)'}`),
  removed: [...removed].sort(),
  effects: effectReport,
  lets: letRewrites.map((r) => `${declKey(r.e)} = ${r.value}`),
  movedTypes: Object.fromEntries(MODS.map((m) => [m, movedTypes[m].size])),
  keptTypes: MODS.flatMap((m) => A[m].types.filter((t) => !movedTypes[m].has(t.name)).map((t) => `${m}:${t.name}`)),
  sharedObjectsCopied: sharedReport,
  undefinedPropsDropped: undefProps,
  typeIssues, diffs,
};
fs.writeFileSync(path.join(SCRATCH, 'report.json'), JSON.stringify(report, null, 2));
console.log(`collections ${collections.length} (records ${collections.filter((c) => c.kind === 'records').length}), kept ${report.kept.length}, removed ${removed.size}, let rewrites ${letRewrites.length}, undefined props dropped ${undefProps}`);
console.log(`type issues ${typeIssues.length}, value differences ${diffs.length}`);
if (diffs.length || typeIssues.length) { console.log([...typeIssues, ...diffs].join('\n')); process.exit(1); }
if (DRY) { console.log(`dry run: report in ${SCRATCH}`); process.exit(0); }

/* ---------- write ---------- */
const legacy = path.join(SRC, 'data/legacy');
fs.mkdirSync(legacy, { recursive: true });
for (const m of MODS) fs.writeFileSync(path.join(legacy, `${m}.ts`), A[m].text.replaceAll("'@/data/seed/", "'@/data/legacy/"));
fs.mkdirSync(path.join(SRC, 'data/domain'), { recursive: true });
for (const m of MODS) fs.writeFileSync(path.join(SRC, 'data/domain', `${m}.ts`), domainFiles[m]);
fs.mkdirSync(path.join(SRC, 'types'), { recursive: true });
for (const [m, t] of Object.entries(typeFiles)) fs.writeFileSync(path.join(SRC, 'types', `${m}.ts`), t);
for (const c of collections) { const f = path.join(SEED_DIR, `${c.key}.json`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(c.value, null, 2) + '\n'); }
for (const m of MODS) fs.rmSync(path.join(SEED_DIR, `${m}.ts`));

const hash = crypto.createHash('sha256');
for (const c of [...collections].sort((x, y) => x.key.localeCompare(y.key))) hash.update(c.key).update(JSON.stringify(c.value));
const tmods = [...new Set(collections.map((c) => c.e.m))];
const manifest = `/* Demo-data seed manifest. Generated by scripts/migrate-demo-data.mjs (Milestone 3).
   Every JSON file under src/data/seed/ is one collection. \`SeedCollections\` maps each key to its TypeScript shape;
   \`SEED_COLLECTIONS\` says whether it is a record collection (array of objects with a unique string id,
   usable with Repository<T>) or a document (any other JSON value). */
${tmods.map((m) => `import type * as T_${m} from '@/types/${m}';`).join('\n')}

export interface SeedCollections {
${collections.map((c) => `  '${c.key}': T_${c.e.m}.${seedAlias.get(c.key)};`).join('\n')}
}

export type SeedKey = keyof SeedCollections;
export type SeedKind = 'records' | 'document';
export type SeedInfo = { kind: SeedKind; source: string };

export const SEED_COLLECTIONS: Record<SeedKey, SeedInfo> = {
${collections.map((c) => `  '${c.key}': { kind: '${c.kind}', source: '${c.e.m}.${c.e.name}' },`).join('\n')}
};

export const SEED_KEYS = Object.keys(SEED_COLLECTIONS) as SeedKey[];

/** Collections that are arrays of records with a unique string \`id\` (usable with Repository<T>). */
export type RecordKey =
${collections.filter((c) => c.kind === 'records').map((c) => `  | '${c.key}'`).join('\n')};

/** Every other collection: a JSON document (lookup table, settings, chart series, …). */
export type DocumentKey = Exclude<SeedKey, RecordKey>;

/** Changes whenever the seed JSON changes (recorded with the saved demo data). */
export const SEED_VERSION = '${hash.digest('hex').slice(0, 16)}';
`;
fs.writeFileSync(path.join(SEED_DIR, 'index.ts'), manifest);

// rewrite imports across src (legacy files keep their own)
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(path.join(d, x.name)) : [path.join(d, x.name)]));
let touched = 0;
for (const f of walk(SRC)) {
  if (!/\.(ts|tsx)$/.test(f) || fwd(f).includes('/data/legacy/')) continue;
  const s = fs.readFileSync(f, 'utf8');
  const o = s.replaceAll("'@/data/seed/", "'@/data/domain/");
  if (o !== s) { fs.writeFileSync(f, o); touched++; }
}
console.log(`written; imports rewritten in ${touched} files; report ${path.join(SCRATCH, 'report.json')}`);
