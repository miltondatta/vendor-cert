/**
 * The isolated test database, `vendor_cert_test`, on the existing server.
 *
 *   npm run test-database              show what exists; changes nothing
 *   npm run test-database -- create    create it, empty; refuses if it exists
 *   npm run test-database -- migrate   apply the migrations, the newest one separately
 *
 * It connects with the accounts in .env and only replaces the database name.
 * It never writes to another database, never changes a database role or a
 * password, and has no delete command.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { TEST_DATABASE, loadEnvironment, testDatabaseUrl } from './test-database-url';

const PRISMA = resolve(__dirname, '../prisma');
const client = (url: string) => new PrismaClient({ datasources: { db: { url } } });

async function databases(server: PrismaClient): Promise<{ name: string; owner: string }[]> {
  return server.$queryRaw`
    SELECT datname AS name, pg_get_userbyid(datdba)::text AS owner
    FROM pg_database WHERE NOT datistemplate ORDER BY datname`;
}

async function create(server: PrismaClient): Promise<void> {
  if ((await databases(server)).some((d) => d.name === TEST_DATABASE)) {
    throw new Error(`${TEST_DATABASE} already exists. Nothing was changed.`);
  }
  await server.$executeRawUnsafe(
    `CREATE DATABASE ${TEST_DATABASE} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'en_US.utf8' LC_CTYPE 'en_US.utf8'`,
  );
  // An ordinary database lets every account of the server connect. This one is for ours only.
  await server.$executeRawUnsafe(
    `REVOKE CONNECT, TEMPORARY ON DATABASE ${TEST_DATABASE} FROM PUBLIC`,
  );
  await server.$executeRawUnsafe(
    `GRANT CONNECT ON DATABASE ${TEST_DATABASE} TO app_user, app_admin`,
  );
}

function deploy(schema: string, url: string): void {
  const run = spawnSync('npx', ['prisma', 'migrate', 'deploy', '--schema', `"${schema}"`], {
    cwd: resolve(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: url },
    shell: true,
    stdio: 'inherit',
  });
  if (run.status !== 0) throw new Error('The migrations stopped with an error.');
}

/** Everything in the schema that a migration could change: columns, constraints, indexes, triggers, policies, grants, functions. */
async function fingerprint(db: PrismaClient): Promise<Set<string>> {
  const rows = await db.$queryRaw<{ item: string }[]>`
    SELECT 'column ' || table_name || '.' || column_name || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '') AS item
      FROM information_schema.columns WHERE table_schema = 'public'
    UNION ALL SELECT 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid)
      FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND conrelid <> 0
    UNION ALL SELECT 'index ' || indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL SELECT 'trigger ' || pg_get_triggerdef(t.oid) FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      WHERE NOT tgisinternal AND c.relnamespace = 'public'::regnamespace
    UNION ALL SELECT 'policy ' || tablename || ' ' || policyname || ' ' || cmd || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '')
      FROM pg_policies WHERE schemaname = 'public'
    UNION ALL SELECT 'rls ' || relname || ' ' || relrowsecurity || ' ' || relforcerowsecurity
      FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
    UNION ALL SELECT 'grant ' || table_name || ' ' || grantee || ' ' || privilege_type
      FROM information_schema.role_table_grants WHERE table_schema = 'public'
    UNION ALL SELECT 'function ' || md5(pg_get_functiondef(p.oid)) || ' ' || proname
      FROM pg_proc p WHERE pronamespace = 'public'::regnamespace AND prokind = 'f'
    UNION ALL SELECT 'enum ' || t.typname || ' ' || string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)
      FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid GROUP BY t.typname`;
  return new Set(rows.map((r) => r.item).filter((i) => !i.includes('_prisma_migrations')));
}

async function migrate(url: string): Promise<void> {
  const names = readdirSync(join(PRISMA, 'migrations'))
    .filter((n) => /^\d/.test(n))
    .sort();
  const newest = names.at(-1)!;
  const db = client(url);
  const work = mkdtempSync(join(tmpdir(), 'vcs-migrations-'));
  try {
    const [{ name }] = await db.$queryRaw<
      [{ name: string }]
    >`SELECT current_database()::text AS name`;
    if (name !== TEST_DATABASE) throw new Error(`Connected to ${name}. Nothing was changed.`);

    // First all migrations but the newest, to see exactly what the newest one changes.
    cpSync(PRISMA, work, {
      recursive: true,
      filter: (source) => !source.includes(newest),
    });
    deploy(join(work, 'schema.prisma'), url);
    const before = await fingerprint(db);
    deploy(join(PRISMA, 'schema.prisma'), url);
    const after = await fingerprint(db);

    const lost = [...before].filter((item) => !after.has(item));
    console.log(`\n${newest}: ${after.size - before.size + lost.length} additions to the schema.`);
    if (lost.length) {
      throw new Error(
        `It changed or removed ${lost.length} existing definitions:\n${lost.join('\n')}`,
      );
    }
    console.log('It changed and removed nothing that existed before.');
  } finally {
    rmSync(work, { recursive: true, force: true });
    await db.$disconnect();
  }
}

async function main(): Promise<void> {
  loadEnvironment();
  const command = process.argv[2] ?? 'plan';
  const url = testDatabaseUrl(process.env.DATABASE_URL, 'DATABASE_URL');
  if (command === 'migrate') return migrate(url);
  if (command !== 'create' && command !== 'plan') throw new Error(`Unknown command: ${command}`);

  const server = client(process.env.DATABASE_URL!);
  try {
    if (command === 'create') await create(server);
    for (const d of await databases(server)) console.log(`${d.name} (owner ${d.owner})`);
  } finally {
    await server.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
