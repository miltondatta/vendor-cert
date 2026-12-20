/* Repository over the original JSON seed only. Changes stay in memory for the lifetime of the instance and are
   never saved — useful for read-only views, previews and checks. */
import { BaseRepository } from './baseRepository';
import type { Entity, SeedSource } from './types';
import type { RecordKey } from '@/data/seed';

export class JsonSeedRepository<T extends Entity> extends BaseRepository<T> {
  private rows: T[] | null = null;

  constructor(private readonly seed: SeedSource, key: RecordKey, private readonly loadRows: () => Promise<readonly T[]>) {
    super(key);
  }

  protected async readAll(): Promise<T[]> {
    if (!this.rows) this.rows = structuredClone([...(await this.loadRows())]);
    return this.rows;
  }

  protected async writeAll(rows: T[]): Promise<void> {
    this.rows = rows;
  }

  /** The seed source this repository reads from. */
  get source(): SeedSource {
    return this.seed;
  }
}
