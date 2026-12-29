import { randomUUID } from 'node:crypto';

export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Relations = Record<string, (row: Row) => Row | Row[] | null | undefined>;

const isPlain = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);

/**
 * The few Prisma calls the AI module makes, over arrays. Transactions run one
 * after another and roll back when they throw — what the row lock and
 * PostgreSQL do for the real ones. It says nothing about SQL, grants,
 * triggers or row-level security; those need the integration tests.
 */
export class MemoryPrisma {
  tables: Record<string, Row[]> = {};
  /** Set to make every write to a table fail. */
  broken = new Set<string>();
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
    const matches = (row: Row, where: Row = {}): boolean =>
      Object.entries(where).every(([key, want]) => {
        if (want === undefined) return true;
        if (relations[key]) {
          const related = relations[key](row);
          return (
            isPlain(related) && Object.entries(want).every(([k, v]) => (related as Row)[k] === v)
          );
        }
        if (!isPlain(want)) return (row[key] ?? null) === want;
        if ('in' in want) return want.in.includes(row[key]);
        if ('notIn' in want) return !want.notIn.includes(row[key]);
        if ('not' in want) return (row[key] ?? null) !== want.not;
        throw new Error(`Unsupported filter on ${name}.${key}`);
      });
    const find = (where?: Row) => this.tables[name]!.filter((row) => matches(row, where));
    const load = (row: Row | undefined, args: Row = {}): Row | null => {
      if (!row) return null;
      const copy = structuredClone(row);
      for (const key of Object.keys({ ...args.include, ...args.select })) {
        if (key === '_count') copy._count = { versions: relations.versions!(row)!.length };
        else if (relations[key]) copy[key] = structuredClone(relations[key](row) ?? null);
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
    const first = async (args: Row = {}) => load(find(args.where)[0], args);
    return {
      findFirst: first,
      findUnique: first,
      findFirstOrThrow: async (args: Row) => orThrow(await first(args)),
      findUniqueOrThrow: async (args: Row) => orThrow(await first(args)),
      findMany: async (args: Row = {}) => find(args.where).map((row) => load(row, args)),
      count: async (args: Row = {}) => find(args.where).length,
      create: async ({ data }: Row) => {
        guard();
        const row: Row = { id: randomUUID() };
        assign(row, structuredClone(data));
        this.tables[name]!.push(row);
        return structuredClone(row);
      },
      update: async ({ where, data }: Row) => {
        guard();
        const row = orThrow(find(where)[0] ?? null);
        assign(row, structuredClone(data));
        return structuredClone(row);
      },
      updateMany: async ({ where, data }: Row) => {
        guard();
        const rows = find(where);
        for (const row of rows) assign(row, structuredClone(data));
        return { count: rows.length };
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
