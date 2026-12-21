/* Shared CRUD logic. Subclasses only say how the whole collection is read and written. */
import { RepositoryError, type Entity, type Repository } from './types';

const copy = <T>(v: T): T => structuredClone(v);

export abstract class BaseRepository<T extends Entity> implements Repository<T> {
  /** Writes run one after another so concurrent calls cannot overwrite each other's changes. */
  private queue: Promise<unknown> = Promise.resolve();

  protected constructor(readonly key: string) {}

  protected abstract readAll(): Promise<T[]>;
  protected abstract writeAll(rows: T[]): Promise<void>;
  /** Where create() puts a new record. Default: at the end. */
  protected place(rows: T[], row: T): T[] {
    return [...rows, row];
  }

  private serial<R>(job: () => Promise<R>): Promise<R> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  async getAll(): Promise<T[]> {
    await this.queue;
    return copy(await this.readAll());
  }

  async getById(id: string): Promise<T | null> {
    await this.queue;
    const row = (await this.readAll()).find((r) => r.id === id);
    return row ? copy(row) : null;
  }

  create(data: T): Promise<T> {
    return this.serial(async () => {
      const rows = await this.readAll();
      if (rows.some((r) => r.id === data.id)) throw new RepositoryError(`${this.key}: a record with id "${data.id}" already exists`, 'duplicate-id');
      const row = copy(data);
      await this.writeAll(this.place(rows, row));
      return copy(row);
    });
  }

  update(id: string, data: Partial<T>): Promise<T> {
    return this.serial(async () => {
      const rows = await this.readAll();
      const i = rows.findIndex((r) => r.id === id);
      if (i < 0) throw new RepositoryError(`${this.key}: no record with id "${id}"`, 'not-found');
      const row: T = { ...rows[i], ...copy(data), id };
      const next = [...rows];
      next[i] = row;
      await this.writeAll(next);
      return copy(row);
    });
  }

  delete(id: string): Promise<boolean> {
    return this.serial(async () => {
      const rows = await this.readAll();
      const next = rows.filter((r) => r.id !== id);
      if (next.length === rows.length) return false;
      await this.writeAll(next);
      return true;
    });
  }
}
