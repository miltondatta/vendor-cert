/* Repositories over the shared workspace store (src/services/demoStore.ts), the browser store every workspace screen
   reads through useKeep. Workflows write through these, so a record exists once and every workspace sees the same copy. */
import { BaseRepository, type Entity, type Repository } from '@/data/repositories';
import { demo } from '@/services/demoStore';

export class KeepRepository<T extends Entity> extends BaseRepository<T> {
  constructor(key: string, private readonly seed: () => readonly T[], private readonly newestFirst = true) {
    super(key);
  }
  protected async readAll(): Promise<T[]> {
    return (demo.get(this.key) as T[] | undefined) ?? structuredClone([...this.seed()]);
  }
  protected async writeAll(rows: T[]): Promise<void> {
    demo.set(this.key, rows);
  }
  protected place(rows: T[], row: T): T[] {
    return this.newestFirst ? [row, ...rows] : [...rows, row];
  }
}

/** Synchronous read of a workspace-store list (for the synchronisation steps that run before a workspace opens). */
export const readKeep = <T,>(key: string, seed: () => T): T => (demo.get(key) as T | undefined) ?? seed();
export const writeKeep = <T,>(key: string, value: T) => demo.set(key, value);

const cache = new Map<string, Repository<Entity>>();
/** One repository instance per store key, shared by all callers. */
export function keepRepository<T extends Entity>(key: string, seed: () => readonly T[], newestFirst = true): Repository<T> {
  const known = cache.get(key) as Repository<T> | undefined;
  if (known) return known;
  const repo = new KeepRepository<T>(key, seed, newestFirst);
  cache.set(key, repo as unknown as Repository<Entity>);
  return repo;
}
