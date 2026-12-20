/* Demo-data initialization and reset (Milestone 3). Frontend only: no backend, API or database.

   First launch:       every collection is loaded from its JSON seed (src/data/seed) and saved in browser storage.
   Later launches:     saved collections are loaded as they are; seed data never overwrites them. Only collections
                       that are missing (new in a later version, or cleared by the browser) are seeded.
   Reset demo data:    all saved collections and saved screen state are removed and every collection is seeded again.

   After initializeDemoData() resolves, the data modules (src/data/domain) read their collections with dataset(),
   and other code can use repositories() for asynchronous CRUD access. */
import { SEED_KEYS, SEED_VERSION, type SeedCollections, type SeedKey } from '@/data/seed';
import {
  BrowserPersistenceAdapter, MemoryPersistenceAdapter, RepositoryError, ViteJsonSeedSource, createRepositoryFactory,
  type PersistenceAdapter, type RepositoryFactory, type SeedSource,
} from '@/data/repositories';
import { demo } from '@/services/demoStore';

const META_KEY = '__meta';
/** Kept with the saved collections. */
export type DataMeta = { seedVersion: string; createdAt: string; resetAt?: string };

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
};

type State = { adapter: PersistenceAdapter; seed: SeedSource; values: Map<SeedKey, unknown>; repos: RepositoryFactory; status: DataStatus };
let state: State | null = null;

const defaultAdapter = (): PersistenceAdapter => (BrowserPersistenceAdapter.isAvailable() ? new BrowserPersistenceAdapter() : new MemoryPersistenceAdapter());

/** Loads saved demo data, seeding whatever is missing. Call once, before the application modules are loaded. */
export async function initializeDemoData(opts: { adapter?: PersistenceAdapter; seed?: SeedSource } = {}): Promise<DataStatus> {
  const adapter = opts.adapter ?? state?.adapter ?? defaultAdapter();
  const seed = opts.seed ?? state?.seed ?? new ViteJsonSeedSource();
  const meta = await adapter.read<DataMeta>(META_KEY);
  const seeded: SeedKey[] = [];
  const unsaved: SeedKey[] = [];

  const entries = await Promise.all(SEED_KEYS.map(async (key): Promise<[SeedKey, unknown]> => {
    const saved = await adapter.read<unknown>(key);
    if (saved !== undefined) return [key, saved];
    const fresh = await seed.load(key);
    seeded.push(key);
    try { await adapter.write(key, fresh); } catch { unsaved.push(key); }
    return [key, structuredClone(fresh)];
  }));

  const nextMeta: DataMeta = meta ?? { seedVersion: SEED_VERSION, createdAt: new Date().toISOString() };
  if (!meta) { try { await adapter.write(META_KEY, nextMeta); } catch { /* reported through `unsaved` */ } }

  const status: DataStatus = { firstLaunch: !meta, adapter: adapter.name, seedVersion: SEED_VERSION, savedSeedVersion: nextMeta.seedVersion, seeded, unsaved };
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
