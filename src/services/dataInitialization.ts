/* Demo-data initialization and reset (Milestone 3). Frontend only: no backend, API or database.

   First launch:       every collection is loaded from its JSON seed (src/data/seed) and saved in browser storage.
   Later launches:     saved collections are loaded as they are; seed data never overwrites them. Only collections
                       that are missing (new in a later version, or cleared by the browser) are seeded.
   Older saved data:   collections that still use the old Vendor names are rewritten to the Academy names (same records
                       and ids) and saved again.
   Reset demo data:    all saved collections and saved screen state are removed and every collection is seeded again.

   After initializeDemoData() resolves, the data modules (src/data/domain) read their collections with dataset(),
   and other code can use repositories() for asynchronous CRUD access. */
import { CATALOGUE_STORE, PRE_SAMPLES_SEED_VERSION, PRE_TEMPLATES_SEED_VERSION, isCatalogueKey, upgradeCatalogue } from '@/data/migrations/examTemplates';
import { PRE_EXAMPLES_SEED_VERSION, addStandardExamples, updateTemplateTitles } from '@/data/migrations/standardExamples';
import { PRE_ACADEMY_SEED_VERSION, normalizeAcademyData } from '@/data/migrations/academyTerminology';
import { SEED_COLLECTIONS, SEED_KEYS, SEED_VERSION, type SeedCollections, type SeedKey } from '@/data/seed';
import {
  BrowserPersistenceAdapter, MemoryPersistenceAdapter, RepositoryError, ViteJsonSeedSource, createRepositoryFactory,
  type PersistenceAdapter, type RepositoryFactory, type SeedSource,
} from '@/data/repositories';
import { demo, reportIssue } from '@/services/demoStore';

const META_KEY = '__meta';
/** Storage format of the saved collections. 1 = Milestone 3 (no schema field), 2 = Vendor names,
    3 = Academy names, 4 = Certification Authority and template fields, 5 = illustrative samples,
    6 = Standard Certification examples, 7 = sample records removed. Increase when the saved shape changes. */
export const COLLECTIONS_SCHEMA = 7;
/** Data saved before this schema holds the removed sample records, so it is dropped instead of upgraded. */
const NO_SAMPLES_SCHEMA = 7;
const ACADEMY_SCHEMA = 3;
const CATALOGUE_SCHEMA = 5;
const EXAMPLES_SCHEMA = 6;
/** Collections of the schema 6 upgrade → where changes to them are kept in the screen state. */
const EXAMPLE_STORE: Partial<Record<SeedKey, string>> = { 'vendor/examinations/exams': 'ven:exams', 'certifications/blueprints': 'adm:bp:blueprints' };
/** Its role names became Academy Owner and Academy Admin in schema 6. */
const ROLES_KEY: SeedKey = 'vendor/organization/system-roles';
/** Kept with the saved collections. */
export type DataMeta = { schema?: number; seedVersion: string; createdAt: string; resetAt?: string };

export type DataStatus = {
  /** True when nothing was saved before this launch (or after a reset). */
  firstLaunch: boolean;
  adapter: string;
  seedVersion: string;
  /** Seed version the saved data was created from; differs from seedVersion after the seed files change. */
  savedSeedVersion: string;
  /** Collections loaded from the seed during this launch. */
  seeded: SeedKey[];
  /** Collections that could not be saved (storage full or blocked); they live in memory for this launch. */
  unsaved: SeedKey[];
  /** Saved collections that were damaged or had the wrong shape, and were restored from the seed. */
  repaired: SeedKey[];
};

type State = { adapter: PersistenceAdapter; seed: SeedSource; values: Map<SeedKey, unknown>; repos: RepositoryFactory; status: DataStatus };
let state: State | null = null;

const defaultAdapter = (): PersistenceAdapter => {
  if (BrowserPersistenceAdapter.isAvailable()) return new BrowserPersistenceAdapter();
  reportIssue({ kind: 'unavailable', detail: 'Browser storage is blocked, so changes last only until the page is closed.' });
  return new MemoryPersistenceAdapter();
};

/** Loads saved demo data, seeding whatever is missing. Call once, before the application modules are loaded. */
export async function initializeDemoData(opts: { adapter?: PersistenceAdapter; seed?: SeedSource } = {}): Promise<DataStatus> {
  const adapter = opts.adapter ?? state?.adapter ?? defaultAdapter();
  const seed = opts.seed ?? state?.seed ?? new ViteJsonSeedSource();
  let meta = await adapter.read<DataMeta>(META_KEY);
  const seeded: SeedKey[] = [];
  const unsaved: SeedKey[] = [];
  const repaired: SeedKey[] = [];
  let migrated = 0;

  // Saved by a newer build of the prototype: its collections may not fit this version, so start from the seed.
  if (meta && (meta.schema ?? 1) > COLLECTIONS_SCHEMA) {
    await adapter.clear();
    meta = undefined;
    reportIssue({ kind: 'newer-version', detail: 'Saved sample data comes from a newer version of the prototype and was replaced with this version’s sample data.' });
  }

  // Copies of the removed sample records, and screen state built on them, may still be saved in this browser.
  if ((meta?.schema ?? 1) < NO_SAMPLES_SCHEMA) {
    await adapter.clear();
    demo.clear();
    meta = undefined;
  }

  const beforeAcademy = (meta?.schema ?? 1) < ACADEMY_SCHEMA;
  const beforeTemplates = (meta?.schema ?? 1) < CATALOGUE_SCHEMA;
  const beforeExamples = (meta?.schema ?? 1) < EXAMPLES_SCHEMA;
  const upgradeExamples = (key: SeedKey, value: unknown[], fresh: unknown): unknown[] => (key === 'vendor/examinations/exams' ? addStandardExamples(value, fresh) : key === 'certifications/blueprints' ? updateTemplateTitles(value, fresh) : value);
  const missing: SeedKey[] = [];
  const loadSeed = async (key: SeedKey) => { try { return await seed.load(key); } catch { missing.push(key); return undefined; } };
  const shapeOk = (key: SeedKey, v: unknown) => SEED_COLLECTIONS[key].kind !== 'records' || Array.isArray(v);

  const entries = await Promise.all(SEED_KEYS.map(async (key): Promise<[SeedKey, unknown]> => {
    const saved = await adapter.read<unknown>(key);
    if (saved !== undefined && saved !== null && shapeOk(key, saved)) {
      let current = normalizeAcademyData(saved, beforeAcademy && !/^vendor\/(questions|examinations)\//.test(key));
      if (beforeTemplates && isCatalogueKey(key)) { const fresh = await loadSeed(key); if (fresh !== undefined) current = upgradeCatalogue(key, current, fresh); }
      if (beforeExamples && key === ROLES_KEY) current = normalizeAcademyData(current);
      if (beforeExamples && EXAMPLE_STORE[key] && Array.isArray(current)) { const fresh = await loadSeed(key); if (fresh !== undefined) current = upgradeExamples(key, current, fresh); }
      if (current !== saved) { migrated++; try { await adapter.write(key, current); } catch { unsaved.push(key); } }
      return [key, current];
    }
    const damaged = saved !== undefined || ('damaged' in adapter && (adapter.damaged as Set<string>).has(key));
    const fresh = await loadSeed(key);
    if (fresh === undefined) return [key, undefined];
    (damaged ? repaired : seeded).push(key);
    try { await adapter.write(key, fresh); } catch { unsaved.push(key); }
    return [key, structuredClone(fresh)];
  }));
  if (missing.length) {
    throw new RepositoryError(`Sample data files are missing from this build: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}.`, 'seed-missing');
  }
  if (repaired.length) reportIssue({ kind: 'damaged', detail: `${repaired.length} saved data collection${repaired.length > 1 ? 's were' : ' was'} damaged and restored from the sample data (${repaired.slice(0, 3).join(', ')}${repaired.length > 3 ? ', …' : ''}).` });
  if (unsaved.length) reportIssue({ kind: 'unsaved', detail: 'Some sample data could not be saved in this browser (storage full or blocked). Changes are kept until the page is closed.' });
  if (migrated) reportIssue({ kind: 'migrated', detail: `${migrated} saved data collections were updated to the current data format. No records were removed.` });
  // Platform Admin's own changes to the catalogue live in the screen state: upgrade them once, the same way.
  if (beforeTemplates) for (const [key, value] of entries) {
    if (!isCatalogueKey(key) || !Array.isArray(demo.get(CATALOGUE_STORE[key]))) continue;
    demo.set(CATALOGUE_STORE[key], upgradeCatalogue(key, demo.get(CATALOGUE_STORE[key]), value));
  }
  // The same for the Academies' own examinations and the template titles kept in the screen state.
  if (beforeExamples) for (const [key, value] of entries) {
    const at = EXAMPLE_STORE[key]; const own = at ? demo.get(at) : undefined; if (!at || !Array.isArray(own) || !Array.isArray(value)) continue;
    const next = upgradeExamples(key, own, value); if (next !== own) demo.set(at, next);
  }
  // Upgraded data of an earlier sample-data version equals the current one, so no reset is suggested for it.
  if (meta && [PRE_ACADEMY_SEED_VERSION, PRE_TEMPLATES_SEED_VERSION, PRE_SAMPLES_SEED_VERSION, PRE_EXAMPLES_SEED_VERSION].includes(meta.seedVersion)) meta = { ...meta, seedVersion: SEED_VERSION };
  if (meta && meta.seedVersion !== SEED_VERSION) reportIssue({ kind: 'seed-changed', detail: 'Saved data was created with a different version of the sample data. Some screens may not match until you reset the demo data.' });

  const nextMeta: DataMeta = meta ? { ...meta, schema: COLLECTIONS_SCHEMA } : { schema: COLLECTIONS_SCHEMA, seedVersion: SEED_VERSION, createdAt: new Date().toISOString() };
  if (!meta || meta.schema !== COLLECTIONS_SCHEMA) { try { await adapter.write(META_KEY, nextMeta); } catch { /* reported through `unsaved` */ } }

  const status: DataStatus = { firstLaunch: !meta, adapter: adapter.name, seedVersion: SEED_VERSION, savedSeedVersion: nextMeta.seedVersion, seeded, unsaved, repaired };
  state = { adapter, seed, values: new Map(entries), repos: createRepositoryFactory({ seed, adapter }), status };
  return status;
}

/** A collection's value as loaded at launch. Used by the data modules in src/data/domain. */
export function dataset<K extends SeedKey>(key: K): SeedCollections[K] {
  if (!state) throw new RepositoryError('Demo data is not initialized: initializeDemoData() must finish before the application modules load.', 'not-initialized');
  if (!state.values.has(key)) throw new RepositoryError(`Unknown demo-data collection "${key}"`, 'seed-missing');
  // Values were saved from, or are, the typed seed for this key.
  return state.values.get(key) as SeedCollections[K];
}

/** Asynchronous CRUD access to the saved collections. */
export function repositories(): RepositoryFactory {
  if (!state) throw new RepositoryError('Demo data is not initialized.', 'not-initialized');
  return state.repos;
}

export function dataStatus(): DataStatus | null {
  return state?.status ?? null;
}

/** Restores the original seed: removes every saved collection and all saved screen state, then seeds again.
    The running page still holds the data it loaded at launch, so callers reload the page afterwards. */
export async function resetDemoData(): Promise<DataStatus> {
  if (!state) throw new RepositoryError('Demo data is not initialized.', 'not-initialized');
  await state.adapter.clear();
  demo.clear();
  const status = await initializeDemoData();
  const meta = await state.adapter.read<DataMeta>(META_KEY);
  if (meta) await state.adapter.write(META_KEY, { ...meta, resetAt: new Date().toISOString() });
  return status;
}
