/* Seed source for the browser build: the JSON files under src/data/seed, loaded on demand (one chunk per file). */
import { RepositoryError, type SeedSource } from './types';
import type { SeedCollections, SeedKey } from '@/data/seed';

// Called lazily so that importing this module outside Vite (validation script) does not touch import.meta.glob.
const seedFiles = () => import.meta.glob<unknown>('../seed/**/*.json', { import: 'default' });

export class ViteJsonSeedSource implements SeedSource {
  private files: Record<string, () => Promise<unknown>> | null = null;

  async load<K extends SeedKey>(key: K): Promise<SeedCollections[K]> {
    this.files ??= seedFiles();
    const loader = this.files[`../seed/${key}.json`];
    if (!loader) throw new RepositoryError(`No seed file for "${key}"`, 'seed-missing');
    // The JSON files are generated from the typed datasets; SeedCollections records their shapes.
    return (await loader()) as SeedCollections[K];
  }
}
