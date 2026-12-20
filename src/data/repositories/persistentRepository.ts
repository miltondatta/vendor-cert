/* Repositories over the persistence adapter. A collection that has never been saved starts from its JSON seed. */
import { BaseRepository } from './baseRepository';
import type { DocumentRepository, Entity, PersistenceAdapter } from './types';

export class PersistentRepository<T extends Entity> extends BaseRepository<T> {
  constructor(private readonly adapter: PersistenceAdapter, key: string, private readonly loadSeed: () => Promise<readonly T[]>) {
    super(key);
  }

  protected async readAll(): Promise<T[]> {
    const saved = await this.adapter.read<T[]>(this.key);
    if (saved !== undefined) return saved;
    const seeded = structuredClone([...(await this.loadSeed())]);
    await this.adapter.write(this.key, seeded);
    return seeded;
  }

  protected async writeAll(rows: T[]): Promise<void> {
    await this.adapter.write(this.key, rows);
  }
}

export class PersistentDocumentRepository<T> implements DocumentRepository<T> {
  constructor(private readonly adapter: PersistenceAdapter, readonly key: string, private readonly loadSeed: () => Promise<T>) {}

  async get(): Promise<T> {
    const saved = await this.adapter.read<T>(this.key);
    if (saved !== undefined) return saved;
    return this.reset();
  }

  async set(value: T): Promise<T> {
    await this.adapter.write(this.key, value);
    return structuredClone(value);
  }

  async reset(): Promise<T> {
    const seed = structuredClone(await this.loadSeed());
    await this.adapter.write(this.key, seed);
    return seed;
  }
}
