/* Demo-data repository contracts. Storage-independent: the JSON/browser implementations in this folder can later be
   replaced by an API- or database-backed implementation of the same interfaces without changing their callers. */
import type { RecordKey, SeedCollections, SeedKey } from '@/data/seed';

/** A stored record: every record collection is keyed by a unique string id. */
export type Entity = { id: string };

/** CRUD access to one record collection. All methods are asynchronous and return copies, never live references. */
export interface Repository<T extends Entity> {
  getAll(): Promise<T[]>;
  getById(id: string): Promise<T | null>;
  /** Rejects when a record with the same id exists. */
  create(data: T): Promise<T>;
  /** Shallow-merges `data` into the record; the id never changes. Rejects when the id is unknown. */
  update(id: string, data: Partial<T>): Promise<T>;
  /** Resolves false when the id is unknown. */
  delete(id: string): Promise<boolean>;
}

/** Access to a collection that is a single JSON document (lookup table, settings, chart series). */
export interface DocumentRepository<T> {
  get(): Promise<T>;
  set(value: T): Promise<T>;
  /** Restores the seed value. */
  reset(): Promise<T>;
}

/** Where collections are kept between launches. Values are JSON; reads return fresh copies. */
export interface PersistenceAdapter {
  readonly name: string;
  read<T>(key: string): Promise<T | undefined>;
  write<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
  /** Removes every key this adapter owns (nothing else in browser storage). */
  clear(): Promise<void>;
}

/** Where the original seed datasets come from (the JSON files in src/data/seed). */
export interface SeedSource {
  load<K extends SeedKey>(key: K): Promise<SeedCollections[K]>;
}

/** Element type of a record collection. */
export type RecordOf<K extends RecordKey> = SeedCollections[K] extends readonly (infer E)[] ? (E extends Entity ? E : never) : never;

export class RepositoryError extends Error {
  constructor(message: string, readonly code: 'duplicate-id' | 'not-found' | 'storage' | 'seed-missing' | 'not-initialized' | 'invalid') {
    super(message);
    this.name = 'RepositoryError';
  }
}

/** Compile-time check: every collection listed as a record collection really is an array of entities. */
type InvalidRecordKeys = { [K in RecordKey]: SeedCollections[K] extends readonly Entity[] ? never : K }[RecordKey];
export const RECORD_KEYS_ARE_ENTITIES: [InvalidRecordKeys] extends [never] ? true : InvalidRecordKeys = true;
