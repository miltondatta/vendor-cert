/* Demo-data validation suite (Milestone 3). Run with `npm run validate:data` (scripts/validate-demo-data.mjs runs it
   in Node with an in-memory adapter; nothing in the browser is touched). Covers: JSON parsing, equivalence with the
   original TypeScript datasets, record ids, relationships, CRUD, persistence across launches, reset, and that the
   data modules expose the same values as before the conversion. */
import { PRE_ACADEMY_SEED_VERSION, normalizeAcademyData } from '@/data/migrations/academyTerminology';
import { demo } from '@/services/demoStore';
import { PRE_EXAMPLES_SEED_VERSION, STANDARD_EXAMPLE_IDS } from '@/data/migrations/standardExamples';
import { SEED_COLLECTIONS, SEED_KEYS, SEED_VERSION, type SeedKey } from '@/data/seed';
import { MemoryPersistenceAdapter, RepositoryError, type SeedSource } from '@/data/repositories';
import { COLLECTIONS_SCHEMA, dataset, initializeDemoData, repositories, resetDemoData } from '@/services/dataInitialization';
import { findQuestionContent, academySelectableVersions, versionIssues } from '@/services/blueprints/validation';
import type { BlueprintsSeed, BlueprintSourcesSeed, BlueprintDiscoveryJobsSeed, CertificationsSeed } from '@/types/certifications';

type Mod = Record<string, unknown>;
export type ValidationInput = {
  seed: SeedSource;
  /** Seed JSON files found on disk, as keys ('marketplace/products'). */
  seedFiles: string[];
  /** The original modules (src/data/legacy), by module name. */
  legacy: Record<string, Mod>;
  /** Imports the converted data modules (src/data/domain). Called only after initialization. */
  loadDomain: () => Promise<Record<string, Mod>>;
};
export type CheckResult = { area: string; name: string; ok: boolean; detail?: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
/** Deep equality for JSON-like values. Object properties whose value is undefined count as absent (JSON drops them). */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => sameData(x, b[i]));
  }
  if (!isObj(a) || !isObj(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => k in b && sameData(a[k], b[k]));
}

/** Export names of the original modules (src/data/legacy, which keeps the old Vendor names) in the current modules. */
const currentExport = (name: string) => name.replace(/VENDORS/g, 'ACADEMIES').replace(/VENDOR/g, 'ACADEMY').replace(/Vendors(?![a-z])/g, 'Academies').replace(/vendors(?![a-z])/g, 'academies').replace(/Vendor/g, 'Academy').replace(/vendor/g, 'academy');
/** "Vendor" keeps its meaning only for technology vendors, certification-vendor affiliation and the product name. */
const EXTERNAL_VENDOR = /technology vendor|networking vendor|vendor-neutral|vendor affiliation|vendor certification simulator/gi;

const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
const field = (v: unknown, f: string): unknown[] => rows(v).flatMap((r) => (Array.isArray(r[f]) ? (r[f] as unknown[]) : [r[f]]));
const byPersona = (v: unknown): Record<string, unknown>[] => (isObj(v) ? Object.values(v).flatMap(rows) : []);

/** Without the Standard Certification examples, which the original data doesn't have (Milestone 8). */
const original = (v: unknown) => (Array.isArray(v) && v.some((r) => isObj(r) && STANDARD_EXAMPLE_IDS.includes(r.id as string)) ? v.filter((r) => !(isObj(r) && STANDARD_EXAMPLE_IDS.includes(r.id as string))) : v);

/** Links between collections that the sample data guarantees. */
type Link = { name: string; from: () => unknown[]; to: () => Set<unknown> };
const LINKS: Link[] = [
  { name: 'marketplace products → Academies', from: () => field(dataset('marketplace/products'), 'academyId'), to: () => new Set(field(dataset('marketplace/vendors'), 'id')) },
  { name: 'marketplace products → certifications', from: () => field(dataset('marketplace/products'), 'certId'), to: () => new Set(field(dataset('marketplace/certs'), 'id')) },
  { name: 'Academy members → Academies', from: () => field(dataset('vendor/organization/members'), 'orgId'), to: () => new Set(field(dataset('vendor/organization/orgs'), 'id')) },
  { name: 'Academy members → global users', from: () => field(dataset('vendor/organization/members'), 'userId'), to: () => new Set(field(dataset('vendor/organization/global-users'), 'id')) },
  { name: 'questions → question banks', from: () => field(dataset('vendor/questions/questions'), 'bankId'), to: () => new Set(field(dataset('vendor/questions/banks'), 'id')) },
  { name: 'exams → Academies', from: () => field(dataset('vendor/examinations/exams'), 'orgId'), to: () => new Set(field(dataset('vendor/organization/orgs'), 'id')) },
  { name: 'examination questions → question versions', from: () => rows(dataset('vendor/examinations/exams')).flatMap((e) => rows(e.versions)).flatMap((v) => rows((v.cfg as Record<string, unknown>).items)).map((i) => `${i.qid} v${i.v}`), to: () => new Set(rows(dataset('vendor/questions/questions')).flatMap((q) => rows(q.versions).map((v) => `${q.id} v${v.v}`))) },
  { name: 'certifications → authorities', from: () => field(dataset('certifications/certifications'), 'providerId'), to: () => new Set(field(dataset('certifications/providers'), 'id')) },
  { name: 'templates → certifications', from: () => field(dataset('certifications/blueprints'), 'certificationId'), to: () => new Set(field(dataset('certifications/certifications'), 'id')) },
  { name: 'Standard examinations → template versions', from: () => rows(dataset('vendor/examinations/exams')).flatMap((e) => rows(e.versions)).map((v) => ((v.cfg as Record<string, unknown>).certification as Record<string, unknown> | undefined)?.blueprintVersion).filter(Boolean), to: () => new Set(rows(dataset('certifications/blueprints')).flatMap((b) => field(b.versions, 'id'))) },
  { name: 'corporate members → departments', from: () => field(dataset('corporate/members'), 'deptId'), to: () => new Set(field(dataset('corporate/depts'), 'id')) },
  { name: 'department managers → corporate members', from: () => field(dataset('corporate/depts'), 'managerId'), to: () => new Set(field(dataset('corporate/members'), 'id')) },
  { name: 'corporate orders → marketplace products', from: () => field(dataset('corporate/orders'), 'productId'), to: () => new Set(field(dataset('marketplace/products'), 'id')) },
  { name: 'campaigns → marketplace products', from: () => field(dataset('corporate/campaigns'), 'productIds'), to: () => new Set(field(dataset('marketplace/products'), 'id')) },
  { name: 'campaigns → departments', from: () => field(dataset('corporate/campaigns'), 'deptIds'), to: () => new Set(field(dataset('corporate/depts'), 'id')) },
  { name: 'payouts → finance Academies', from: () => field(dataset('platform/finance/payouts'), 'academyId'), to: () => new Set(field(dataset('platform/finance/fin-vendors'), 'orgId')) },
  { name: 'transactions → finance products', from: () => field(dataset('platform/finance/txns'), 'productId'), to: () => new Set(field(dataset('platform/finance/products6'), 'id')) },
  { name: 'exam profiles → marketplace products', from: () => field(dataset('examination/profiles'), 'productId'), to: () => new Set(field(dataset('marketplace/products'), 'id')) },
  { name: 'candidate entitlements → marketplace products', from: () => byPersona(dataset('candidate/entitlements')).map((e) => e.productId), to: () => new Set(field(dataset('marketplace/products'), 'id')) },
  { name: 'candidate order lines → marketplace products', from: () => byPersona(dataset('candidate/orders')).flatMap((o) => field(o.lines, 'productId')), to: () => new Set(field(dataset('marketplace/products'), 'id')) },
  { name: 'admin memberships → admin organizations', from: () => rows(dataset('platform/admin/users')).flatMap((u) => field(u.memberships, 'orgId')), to: () => new Set(field(dataset('platform/admin/orgs'), 'id')) },
  { name: 'persona entry points → people', from: () => field(dataset('platform/personas/roles'), 'person'), to: () => new Set(field(dataset('platform/personas/people'), 'id')) },
];

export async function runDemoDataValidation(input: ValidationInput): Promise<CheckResult[]> {
  const out: CheckResult[] = [];
  const check = (area: string, name: string, ok: boolean, detail?: string) => out.push({ area, name, ok, detail });
  const attempt = async (area: string, name: string, fn: () => Promise<string | void>) => {
    try { const d = await fn(); check(area, name, true, d || undefined); } catch (e) { check(area, name, false, e instanceof Error ? e.message : String(e)); }
  };
  const fail = (msg: string): never => { throw new Error(msg); };

  /* 1 · JSON parsing and manifest */
  const files = new Set(input.seedFiles);
  check('JSON', 'every collection has a seed file', SEED_KEYS.every((k) => files.has(k)), SEED_KEYS.filter((k) => !files.has(k)).join(', ') || `${SEED_KEYS.length} collections`);
  check('JSON', 'no seed file outside the manifest', input.seedFiles.every((f) => f in SEED_COLLECTIONS), input.seedFiles.filter((f) => !(f in SEED_COLLECTIONS)).join(', ') || undefined);
  const seedValues = new Map<SeedKey, unknown>();
  let parseErrors = 0;
  for (const k of SEED_KEYS) { try { seedValues.set(k, await input.seed.load(k)); } catch (e) { parseErrors++; check('JSON', `parse ${k}`, false, e instanceof Error ? e.message : String(e)); } }
  check('JSON', 'all seed files parse', parseErrors === 0, `${seedValues.size} parsed`);

  /* 2 · equivalence with the original TypeScript datasets */
  // Collections that were private constants in the original module cannot be compared by name; they are covered by the
  // module-equivalence check at the end (every exported value built from them is compared).
  const privateKeys = SEED_KEYS.filter((k) => { const [mod, name] = SEED_COLLECTIONS[k].source.split('.'); return !(input.legacy[mod] && name in input.legacy[mod]); });
  const unequal = SEED_KEYS.filter((k) => !privateKeys.includes(k)).filter((k) => {
    const [mod, name] = SEED_COLLECTIONS[k].source.split('.');
    return !sameData(original(seedValues.get(k)), normalizeAcademyData(input.legacy[mod]?.[name]));
  });
  check('Original data', 'JSON equals the original datasets (ids, relationships, dates, amounts, questions and answers)', unequal.length === 0, unequal.join(', ') || `${SEED_KEYS.length - privateKeys.length} collections compared directly; ${privateKeys.length} private to their module, covered by the module check`);

  const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : isObj(v) ? Object.entries(v).flatMap(([k, x]) => [k, ...strings(x)]) : []);
  const oldTerms = SEED_KEYS.flatMap((k) => strings(seedValues.get(k)).filter((s) => s !== 'vendor1' && /vendor/i.test(s.replace(EXTERNAL_VENDOR, ''))).map((s) => `${k}: ${s.slice(0, 60)}`));
  check('Terminology', 'sample data uses Academy, not Vendor, for training providers', oldTerms.length === 0, oldTerms.slice(0, 5).join(' | ') || undefined);

  /* 3 · record collections */
  const badIds = SEED_KEYS.filter((k) => SEED_COLLECTIONS[k].kind === 'records').filter((k) => {
    const ids = field(seedValues.get(k), 'id');
    return ids.some((i) => typeof i !== 'string') || new Set(ids).size !== ids.length;
  });
  check('Records', 'record collections have unique string ids', badIds.length === 0, badIds.join(', ') || undefined);

  /* 4 · first launch, relationships */
  const adapter = new MemoryPersistenceAdapter();
  await attempt('Initialization', 'first launch seeds every collection', async () => {
    const s = await initializeDemoData({ adapter, seed: input.seed });
    if (!s.firstLaunch) fail('first launch not detected');
    if (s.seeded.length !== SEED_KEYS.length) fail(`seeded ${s.seeded.length} of ${SEED_KEYS.length}`);
    const saved = (await adapter.keys()).filter((k) => k !== '__meta').length;
    if (saved !== SEED_KEYS.length) fail(`saved ${saved} of ${SEED_KEYS.length}`);
    return `${saved} collections saved`;
  });
  for (const l of LINKS) {
    await attempt('Relationships', l.name, async () => {
      const to = l.to(); const bad = l.from().filter((v) => v != null && !to.has(v));
      if (bad.length) fail(`missing: ${[...new Set(bad)].slice(0, 5).join(', ')}`);
    });
  }

  /* 5 · CRUD */
  await attempt('CRUD', 'create, read, update, delete on corporate/depts', async () => {
    const repo = repositories().records('corporate/depts');
    const before = await repo.getAll();
    const base = before[0];
    const created = await repo.create({ ...base, id: 'D-VALIDATE', code: 'VAL', name: 'Validation department' });
    if ((await repo.getAll()).length !== before.length + 1) fail('create did not add a record');
    if ((await repo.getById('D-VALIDATE'))?.name !== created.name) fail('getById did not return the created record');
    if ((await repo.update('D-VALIDATE', { name: 'Renamed' })).name !== 'Renamed') fail('update did not change the record');
    if ((await repo.getById('D-VALIDATE'))?.name !== 'Renamed') fail('update was not saved');
    let dup = false; try { await repo.create(created); } catch (e) { dup = e instanceof RepositoryError && e.code === 'duplicate-id'; }
    if (!dup) fail('duplicate id was accepted');
    let missing = false; try { await repo.update('D-NOPE', { name: 'x' }); } catch (e) { missing = e instanceof RepositoryError && e.code === 'not-found'; }
    if (!missing) fail('update of an unknown id did not reject');
    if (!(await repo.delete('D-VALIDATE'))) fail('delete returned false');
    if (await repo.delete('D-VALIDATE')) fail('second delete returned true');
    if (!sameData(await repo.getAll(), before)) fail('collection differs after delete');
    const copy = await repo.getById(base.id); if (copy) copy.name = 'mutated';
    if ((await repo.getById(base.id))?.name !== base.name) fail('getById returned a live reference');
  });
  await attempt('CRUD', 'document get/set/reset on corporate/notif-settings', async () => {
    const doc = repositories().document('corporate/notif-settings');
    const orig = await doc.get();
    await doc.set(structuredClone(orig));
    if (!sameData(await doc.reset(), seedValues.get('corporate/notif-settings'))) fail('reset did not restore the seed');
  });

  /* 6 · persistence across launches */
  await attempt('Persistence', 'saved changes survive the next launch and are not overwritten by the seed', async () => {
    await repositories().records('corporate/depts').update('D-FIN', { name: 'Finance (edited)' });
    const s = await initializeDemoData({ adapter, seed: input.seed });
    if (s.firstLaunch) fail('second launch treated as first launch');
    if (s.seeded.length) fail(`re-seeded ${s.seeded.join(', ')}`);
    if (field(dataset('corporate/depts'), 'name').indexOf('Finance (edited)') < 0) fail('change not loaded');
  });
  await attempt('Persistence', 'a missing collection is seeded on the next launch, others are kept', async () => {
    await adapter.remove('marketplace/products');
    const s = await initializeDemoData({ adapter, seed: input.seed });
    if (s.seeded.join() !== 'marketplace/products') fail(`seeded: ${s.seeded.join(', ')}`);
    if (field(dataset('corporate/depts'), 'name').indexOf('Finance (edited)') < 0) fail('other saved changes were lost');
  });
  await attempt('Recovery', 'a saved collection with the wrong shape is restored from the seed, others are kept', async () => {
    await adapter.write('marketplace/products', { broken: true });
    const s = await initializeDemoData({ adapter, seed: input.seed });
    if (s.repaired.join() !== 'marketplace/products') fail(`repaired: ${s.repaired.join(', ')}`);
    if (!Array.isArray(dataset('marketplace/products'))) fail('collection still damaged');
    if (field(dataset('corporate/depts'), 'name').indexOf('Finance (edited)') < 0) fail('other saved changes were lost');
  });
  await attempt('Recovery', 'collections saved by a newer storage version are replaced with the seed', async () => {
    const meta = await adapter.read<Record<string, unknown>>('__meta');
    await adapter.write('__meta', { ...meta, schema: 999 });
    const s = await initializeDemoData({ adapter, seed: input.seed });
    if (s.seeded.length !== SEED_KEYS.length) fail(`seeded ${s.seeded.length} of ${SEED_KEYS.length}`);
    if (field(dataset('corporate/depts'), 'name').indexOf('Finance (edited)') >= 0) fail('newer data was used');
    const after = await adapter.read<{ schema?: number }>('__meta');
    if (after?.schema !== COLLECTIONS_SCHEMA) fail(`schema saved as ${after?.schema}`);
  });

  await attempt('Migration', 'data saved with the old Vendor names is kept: same records, ids and owners, current names', async () => {
    const old = new MemoryPersistenceAdapter();
    const oldKeys = SEED_KEYS.filter((k) => !privateKeys.includes(k));
    for (const k of oldKeys) { const [mod, name] = SEED_COLLECTIONS[k].source.split('.'); await old.write(k, input.legacy[mod][name]); }
    const txns = (await old.read<Record<string, unknown>[]>('platform/finance/txns'))!;
    await old.write('platform/finance/txns', [{ ...txns[0], id: 'TX-USER-1' }, ...txns]);
    await old.write('__meta', { schema: 2, seedVersion: PRE_ACADEMY_SEED_VERSION, createdAt: '2026-12-01T00:00:00.000Z' });
    const s = await initializeDemoData({ adapter: old, seed: input.seed });
    if (s.firstLaunch || s.repaired.length || s.unsaved.length) fail('old data was not accepted');
    if (s.savedSeedVersion !== SEED_VERSION) fail('a reset would be suggested');
    const differ = oldKeys.filter((k) => k !== 'platform/finance/txns' && !sameData(dataset(k), seedValues.get(k)));
    if (differ.length) fail(`differs: ${differ.join(', ')}`);
    const now = rows(dataset('platform/finance/txns'));
    if (now.length !== txns.length + 1 || now[0].id !== 'TX-USER-1' || now[0].academyId !== txns[0].vendorId || 'vendorId' in now[0]) fail('user record changed');
    if (!sameData(await old.read('platform/finance/txns'), now)) fail('current names were not saved');
    return `${oldKeys.length} collections`;
  });

  await attempt('Migration', 'data saved before the Standard examples gets them in both saved places; own examinations are kept', async () => {
    const old = new MemoryPersistenceAdapter(); const seedExams = rows(await input.seed.load('vendor/examinations/exams' as never));
    const before = [...seedExams.filter((e) => !STANDARD_EXAMPLE_IDS.includes(e.id as string)), { ...seedExams[0], id: 'EX-NW-12' }];
    await old.write('vendor/examinations/exams', before); demo.set('ven:exams', before.slice(1));
    const roles = rows(await input.seed.load('vendor/organization/system-roles' as never)); await old.write('vendor/organization/system-roles', roles.map((r) => (r.id === 'owner' ? { ...r, name: 'Organization Owner' } : r)));
    await old.write('__meta', { schema: 5, seedVersion: PRE_EXAMPLES_SEED_VERSION, createdAt: '2026-12-01T00:00:00.000Z' });
    try {
      const s = await initializeDemoData({ adapter: old, seed: input.seed });
      if (s.savedSeedVersion !== SEED_VERSION) fail('a reset would be suggested');
      if (!sameData(dataset('vendor/organization/system-roles'), roles)) fail('role names');
      for (const [now, was] of [[rows(dataset('vendor/examinations/exams')), before], [rows(demo.get('ven:exams')), before.slice(1)]]) if (!sameData(now, [...was, ...seedExams.filter((e) => STANDARD_EXAMPLE_IDS.includes(e.id as string))])) fail('records changed or examples missing');
      // removed later by the user: not added again
      demo.set('ven:exams', before); await initializeDemoData({ adapter: old, seed: input.seed }); if (!sameData(demo.get('ven:exams'), before)) fail('examples were added again');
    } finally { demo.delete('ven:exams'); await initializeDemoData({ adapter, seed: input.seed }); }
  });

  /* 7 · reset */
  await attempt('Reset', 'reset restores every seed collection', async () => {
    await repositories().records('vendor/organization/orgs').delete('ORG-2001');
    const s = await resetDemoData();
    if (!s.firstLaunch) fail('reset did not start from the seed');
    const differ = SEED_KEYS.filter((k) => !sameData(dataset(k), seedValues.get(k)));
    if (differ.length) fail(`differs after reset: ${differ.join(', ')}`);
    return 'personas, organizations, settings and all other collections restored';
  });

  /* 8 · data modules and cross-workspace consistency */
  await attempt('Data modules', 'converted modules export the same values as the originals', async () => {
    const domain = await input.loadDomain();
    const diffs: string[] = [];
    for (const [mod, legacy] of Object.entries(input.legacy)) {
      for (const [name, v] of Object.entries(legacy)) {
        const cur = domain[mod]?.[currentExport(name)];
        if (typeof v === 'function') { if (typeof cur !== 'function') diffs.push(`${mod}.${name} (function)`); continue; }
        if (!sameData(original(cur), normalizeAcademyData(v))) diffs.push(`${mod}.${name}`);
      }
    }
    if (diffs.length) fail(diffs.slice(0, 10).join(', '));
    // Workspaces that share a dataset must see the same records, not copies.
    if (domain.candidate?.PRODUCTS !== domain.marketplace?.PRODUCTS) fail('candidate and marketplace hold different product lists');
    if (domain.corporate?.PRODUCTS !== undefined && domain.corporate.PRODUCTS !== domain.marketplace?.PRODUCTS) fail('corporate and marketplace hold different product lists');
    return `${Object.keys(domain).length} modules compared`;
  });

  /* 9 · certification blueprints (Blueprint Milestone 1) */
  {
    const bps = (seedValues.get('certifications/blueprints') ?? []) as BlueprintsSeed;
    const ev = (seedValues.get('certifications/blueprint-sources') ?? []) as BlueprintSourcesSeed;
    const certs = (seedValues.get('certifications/certifications') ?? []) as CertificationsSeed;
    const jobs = (seedValues.get('certifications/blueprint-discovery-jobs') ?? []) as BlueprintDiscoveryJobsSeed;
    const versions = bps.flatMap((b) => b.versions);
    const qc = findQuestionContent(bps);
    check('Blueprints', 'no exam questions, options or answer keys in blueprints', qc.length === 0, qc.slice(0, 5).join(', ') || `${versions.length} versions checked`);
    const errs = versions.flatMap((v) => versionIssues(v, ev).filter((i) => i.severity === 'error').map((i) => `${v.id}: ${i.message}`));
    check('Blueprints', 'every known value cites existing official evidence; numbers valid; weights total 100%', errs.length === 0, errs.slice(0, 5).join(' | ') || undefined);
    const ids = new Set(versions.map((v) => v.id));
    const results = new Set(jobs.flatMap((j) => (j.findings ? [j.findings.id] : [])));
    check('Blueprints', 'version ids unique', ids.size === versions.length);
    const badEv = ev.filter((e) => !/^https:\/\//.test(e.url) || !e.reference || !e.statement || !e.extractedAt);
    check('Blueprints', 'evidence has an https URL, reference, statement and extraction date', badEv.length === 0, badEv.map((e) => e.id).join(', ') || `${ev.length} statements`);
    const certIds = new Set(certs.map((c) => c.id));
    const orphan = [...bps.filter((b) => !certIds.has(b.certificationId)).map((b) => b.id), ...jobs.filter((j) => j.certificationId && !certIds.has(j.certificationId)).map((j) => j.id), ...jobs.filter((j) => j.resultVersionId && !ids.has(j.resultVersionId) && !results.has(j.resultVersionId)).map((j) => j.id)];
    check('Blueprints', 'blueprints and jobs reference catalogue records and versions', orphan.length === 0, orphan.join(', ') || undefined);
    const sel = academySelectableVersions(bps);
    check('Blueprints', 'only Published versions are Academy-selectable', sel.every((v) => v.status === 'Published'), `${sel.length} selectable in the seed`);
  }

  return out;
}
