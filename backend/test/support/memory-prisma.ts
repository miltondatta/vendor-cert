import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';

export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Relations = Record<string, (row: Row) => Row | Row[] | null | undefined>;

const isPlain = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);

const same = (a: unknown, b: unknown): boolean =>
  a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : (a ?? null) === b;

/** Prisma's marker for a database NULL in a JSON column is stored as null. */
const plainData = (data: Row): Row =>
  Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === Prisma.DbNull ? null : v]));

/**
 * The few Prisma calls the AI and examination modules make, over arrays. Transactions run one
 * after another and roll back when they throw — what the row lock and
 * PostgreSQL do for the real ones. It says nothing about SQL, grants,
 * triggers or row-level security; those need the integration tests.
 */
export class MemoryPrisma {
  tables: Record<string, Row[]> = {};
  /** Set to make every write to a table fail. */
  broken = new Set<string>();
  /** Tables whose rows get `createdAt` and a new `updatedAt` on every write, as in the schema. */
  stamped = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();
  [model: string]: any; // eslint-disable-line @typescript-eslint/no-explicit-any

  constructor(models: Record<string, Relations>) {
    for (const [name, relations] of Object.entries(models)) {
      this.tables[name] = [];
      this[name] = this.model(name, relations);
    }
  }

  $queryRaw = async () => [];

  $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const before = structuredClone(this.tables);
      try {
        return await fn(this);
      } catch (error) {
        for (const name of Object.keys(this.tables)) this.tables[name] = before[name]!;
        throw error;
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private model(name: string, relations: Relations) {
    const valueMatches = (value: unknown, want: unknown, where: string): boolean => {
      if (want === undefined) return true;
      if (!isPlain(want)) return same(value, want);
      if ('in' in want) return want.in.includes(value);
      if ('notIn' in want) return !want.notIn.includes(value);
      if ('not' in want) return !same(value, want.not);
      if ('path' in want) return (value as Row | null)?.[want.path[0]] === want.equals;
      if ('contains' in want)
        return String(value ?? '')
          .toLowerCase()
          .includes(String(want.contains).toLowerCase());
      if ('hasSome' in want)
        return want.hasSome.some((v: unknown) => (value as unknown[]).includes(v));
      throw new Error(`Unsupported filter on ${where}`);
    };
    const matches = (row: Row, where: Row = {}): boolean =>
      Object.entries(where).every(([key, wanted]) => {
        let want = wanted;
        if (want === undefined) return true;
        if (key === 'OR') return (want as Row[]).some((w) => matches(row, w));
        if (key === 'NOT') return !matches(row, want as Row);
        if (key === 'AND') return (want as Row[]).every((w) => matches(row, w));
        if (relations[key] && isPlain(want) && 'is' in want) want = want.is;
        if (relations[key]) {
          const related = relations[key](row);
          return (
            isPlain(related) &&
            Object.entries(want as Row).every(([k, v]) => valueMatches((related as Row)[k], v, k))
          );
        }
        return valueMatches(row[key], want, `${name}.${key}`);
      });
    const find = (where?: Row) => this.tables[name]!.filter((row) => matches(row, where));
    const load = (row: Row | undefined, args: Row = {}): Row | null => {
      if (!row) return null;
      const copy = structuredClone(row);
      for (const key of Object.keys({ ...args.include, ...args.select })) {
        if (key === '_count') {
          const counted: string[] = Object.keys((args.include ?? args.select)._count.select);
          copy._count = Object.fromEntries(
            counted.map((relation) => [relation, relations[relation]!(row)!.length]),
          );
        } else if (relations[key]) {
          const related = relations[key](row) ?? null;
          const only = { ...args.include, ...args.select }[key]?.where as Row | undefined;
          copy[key] = structuredClone(
            Array.isArray(related) && only
              ? related.filter((r) =>
                  Object.entries(only).every(([k, v]) => valueMatches(r[k], v, k)),
                )
              : related,
          );
        }
      }
      return copy;
    };
    const guard = () => {
      if (this.broken.has(name)) throw new Error(`${name} is not writable`);
    };
    const assign = (row: Row, data: Row) => {
      for (const [key, value] of Object.entries(data)) {
        if (value === undefined) continue;
        row[key] =
          isPlain(value) && 'increment' in value ? (row[key] ?? 0) + value.increment : value;
      }
    };
    const orThrow = <T>(value: T | null): T => {
      if (value === null) throw new Error(`${name}: not found`);
      return value;
    };
    const ordered = (args: Row): Row[] => {
      const rows = find(args.where);
      const [key, direction] = isPlain(args.orderBy) ? Object.entries(args.orderBy)[0]! : [];
      if (!key) return rows;
      const sign = direction === 'desc' ? -1 : 1;
      return [...rows].sort((a, b) => (a[key] < b[key] ? -sign : a[key] > b[key] ? sign : 0));
    };
    const stamp = (row: Row, data: Row) => {
      if (!this.stamped.has(name)) return;
      row.createdAt ??= new Date();
      if (data.updatedAt) return;
      row.updatedAt = new Date(Math.max(Date.now(), (row.updatedAt?.getTime() ?? 0) + 1));
    };
    const insert = (data: Row): Row => {
      const row: Row = { id: randomUUID() };
      assign(row, structuredClone(plainData(data)));
      stamp(row, data);
      this.tables[name]!.push(row);
      return row;
    };
    const first = async (args: Row = {}) => load(ordered(args)[0], args);
    return {
      findFirst: first,
      findUnique: first,
      findFirstOrThrow: async (args: Row) => orThrow(await first(args)),
      findUniqueOrThrow: async (args: Row) => orThrow(await first(args)),
      findMany: async (args: Row = {}) => ordered(args).map((row) => load(row, args)),
      count: async (args: Row = {}) => find(args.where).length,
      create: async ({ data }: Row) => {
        guard();
        return structuredClone(insert(data));
      },
      createMany: async ({ data }: Row) => {
        guard();
        for (const row of data) insert(row);
        return { count: data.length };
      },
      update: async ({ where, data }: Row) => {
        guard();
        const row = orThrow(find(where)[0] ?? null);
        assign(row, structuredClone(plainData(data)));
        stamp(row, data);
        return structuredClone(row);
      },
      updateMany: async ({ where, data }: Row) => {
        guard();
        const rows = find(where);
        for (const row of rows) {
          assign(row, structuredClone(plainData(data)));
          stamp(row, data);
        }
        return { count: rows.length };
      },
      delete: async ({ where }: Row) => {
        guard();
        const row = orThrow(find(where)[0] ?? null);
        this.tables[name] = this.tables[name]!.filter((other) => other !== row);
        return structuredClone(row);
      },
      deleteMany: async (args: Row = {}) => {
        guard();
        const toRemove = new Set(find(args.where));
        const before = this.tables[name]!.length;
        this.tables[name] = this.tables[name]!.filter((row) => !toRemove.has(row));
        return { count: before - this.tables[name]!.length };
      },
    };
  }
}

/** The AI blueprint tables, one platform certification, and one certification in each of two Academies. */
export function blueprintDatabase(): MemoryPrisma {
  const t = (name: string) => db.tables[name]!;
  const byId = (name: string, id: unknown) => t(name).find((row) => row.id === id);
  const certification = (row: Row) => {
    const found = byId('certification', row.certificationId);
    return found && { ...found, authority: byId('authority', found.authorityId) ?? null };
  };
  const versions = (row: Row) =>
    t('blueprintDraftVersion')
      .filter((v) => v.discoveryRequestId === row.id)
      .sort((a, b) => b.versionNumber - a.versionNumber);
  const sources = (row: Row) =>
    t('blueprintSourceDocument').filter((s) => s.discoveryRequestId === row.id);
  const db: MemoryPrisma = new MemoryPrisma({
    authority: {},
    certification: { authority: (row) => byId('authority', row.authorityId) },
    blueprintDiscoveryRequest: { certification, versions, sources },
    blueprintDraftVersion: {
      discoveryRequest: (row) => {
        const request = byId('blueprintDiscoveryRequest', row.discoveryRequestId);
        return request && { ...request, sources: sources(request) };
      },
    },
    blueprintSourceDocument: {},
    blueprintAnalysisRun: { certification },
    aiGenerationJob: {},
    aiUsageRecord: {},
    auditLog: {},
  });
  t('authority').push({ id: 'pmi', code: 'PMI', name: 'Project Management Institute' });
  t('certification').push(
    { id: 'cert', ownerType: 'platform', academyId: null, authorityId: 'pmi', name: 'Cert' },
    { id: 'cert-a', ownerType: 'academy', academyId: 'academy-a', name: 'A' },
    { id: 'cert-b', ownerType: 'academy', academyId: 'academy-b', name: 'B' },
  );
  return db;
}
