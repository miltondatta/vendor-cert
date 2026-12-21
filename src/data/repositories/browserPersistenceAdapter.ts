/* Browser persistence for demo-data collections (localStorage). Nothing leaves the browser.
   MemoryPersistenceAdapter is the fallback when browser storage is blocked, and is used by the validation script. */
import { RepositoryError, type PersistenceAdapter } from './types';

export const COLLECTION_PREFIX = 'vcs-demo:collections:v1:';

export class BrowserPersistenceAdapter implements PersistenceAdapter {
  readonly name = 'browser localStorage';

  constructor(private readonly storage: Storage = window.localStorage, private readonly prefix = COLLECTION_PREFIX) {}

  /** Keys whose saved value could not be parsed during this launch (they were treated as missing). */
  readonly damaged = new Set<string>();

  /** False when storage is disabled (private mode settings, blocked cookies) — use MemoryPersistenceAdapter then. */
  static isAvailable(): boolean {
    try {
      const probe = `${COLLECTION_PREFIX}__probe`;
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return true;
    } catch {
      return false;
    }
  }

  async read<T>(key: string): Promise<T | undefined> {
    const raw = this.storage.getItem(this.prefix + key);
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      this.damaged.add(key);
      return undefined; // damaged entry: treated as missing, so the seed is used again
    }
  }

  async write<T>(key: string, value: T): Promise<void> {
    try {
      this.storage.setItem(this.prefix + key, JSON.stringify(value));
    } catch (e) {
      throw new RepositoryError(`Could not save "${key}" in browser storage (${e instanceof Error ? e.message : 'unknown error'})`, 'storage');
    }
  }

  async remove(key: string): Promise<void> {
    this.storage.removeItem(this.prefix + key);
  }

  async keys(): Promise<string[]> {
    const out: string[] = [];
    for (let i = 0; i < this.storage.length; i++) {
      const k = this.storage.key(i);
      if (k?.startsWith(this.prefix)) out.push(k.slice(this.prefix.length));
    }
    return out;
  }

  async clear(): Promise<void> {
    for (const k of await this.keys()) this.storage.removeItem(this.prefix + k);
  }
}

export class MemoryPersistenceAdapter implements PersistenceAdapter {
  readonly name = 'memory (not saved between launches)';
  private readonly m = new Map<string, string>();

  async read<T>(key: string): Promise<T | undefined> {
    const raw = this.m.get(key);
    return raw === undefined ? undefined : (JSON.parse(raw) as T);
  }
  async write<T>(key: string, value: T): Promise<void> {
    this.m.set(key, JSON.stringify(value));
  }
  async remove(key: string): Promise<void> {
    this.m.delete(key);
  }
  async keys(): Promise<string[]> {
    return [...this.m.keys()];
  }
  async clear(): Promise<void> {
    this.m.clear();
  }
}
