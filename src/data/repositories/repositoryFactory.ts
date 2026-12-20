/* Creates repositories for seed collections. Swap the adapter (or this factory) to move to an API or database. */
import { MemoryPersistenceAdapter } from './browserPersistenceAdapter';
import { JsonSeedRepository } from './jsonSeedRepository';
import { PersistentDocumentRepository, PersistentRepository } from './persistentRepository';
import { RepositoryError, type DocumentRepository, type Entity, type PersistenceAdapter, type RecordOf, type Repository, type SeedSource } from './types';
import type { RecordKey, SeedCollections, SeedKey } from '@/data/seed';

/** Record collections are arrays of entities: checked here at run time and by RECORD_KEYS_ARE_ENTITIES at compile time. */
function asRecords<T extends Entity>(value: unknown, key: string): readonly T[] {
  if (!Array.isArray(value) || !value.every((r) => typeof r === 'object' && r !== null && typeof (r as { id?: unknown }).id === 'string')) {
    throw new RepositoryError(`"${key}" is not a record collection`, 'seed-missing');
  }
  return value as readonly T[];
}

export type RepositoryMode = 'persistent' | 'seed-only';

export interface RepositoryFactory {
  readonly mode: RepositoryMode;
  records<K extends RecordKey>(key: K): Repository<RecordOf<K>>;
  document<K extends SeedKey>(key: K): DocumentRepository<SeedCollections[K]>;
}

export function createRepositoryFactory(opts: { seed: SeedSource; adapter: PersistenceAdapter; mode?: RepositoryMode }): RepositoryFactory {
  const { seed, adapter, mode = 'persistent' } = opts;
  const recordRepos = new Map<RecordKey, Repository<never>>();
  const documentRepos = new Map<SeedKey, DocumentRepository<unknown>>();
  const documentAdapter = mode === 'persistent' ? adapter : new MemoryPersistenceAdapter();

  return {
    mode,
    records<K extends RecordKey>(key: K): Repository<RecordOf<K>> {
      const known = recordRepos.get(key) as Repository<RecordOf<K>> | undefined;
      if (known) return known;
      const loadRows = async () => asRecords<RecordOf<K>>(await seed.load(key), key);
      const repo = mode === 'persistent' ? new PersistentRepository<RecordOf<K>>(adapter, key, loadRows) : new JsonSeedRepository<RecordOf<K>>(seed, key, loadRows);
      recordRepos.set(key, repo as Repository<never>);
      return repo;
    },
    document<K extends SeedKey>(key: K): DocumentRepository<SeedCollections[K]> {
      const known = documentRepos.get(key) as DocumentRepository<SeedCollections[K]> | undefined;
      if (known) return known;
      const repo = new PersistentDocumentRepository<SeedCollections[K]>(documentAdapter, key, () => seed.load(key));
      documentRepos.set(key, repo as DocumentRepository<unknown>);
      return repo;
    },
  };
}
