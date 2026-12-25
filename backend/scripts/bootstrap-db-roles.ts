/**
 * One-time (or rotate-anytime) bootstrap for the `app_user` / `app_admin`
 * PostgreSQL roles that Milestone 03's Row-Level Security depends on.
 *
 * Why this exists: the migration (prisma/migrations/*_identity_rbac_tenant_isolation)
 * creates both roles as NOLOGIN, deliberately with no password, so a real
 * secret never sits in a committed SQL file. This script generates a random
 * password for each, applies it with `ALTER ROLE ... LOGIN PASSWORD ...`
 * using the existing superuser connection (DATABASE_URL), and prints (or,
 * with --write-env, appends to the repository-root .env) the two
 * connection strings the running application needs:
 *   APP_DATABASE_URL        — app_user (RLS-bound, ordinary request traffic)
 *   APP_ADMIN_DATABASE_URL  — app_admin (BYPASSRLS, narrow privileged use)
 *
 * Existing .env content is never read, removed or modified — only appended.
 * Safe to re-run: it rotates both passwords each time (expected; update the
 * running app's environment after rotating).
 *
 * Usage:
 *   npm run db:bootstrap-roles              # prints the two URLs
 *   npm run db:bootstrap-roles -- --write-env  # also appends them to ../.env
 */
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

function parseDatabaseUrl(url: string): URL {
  return new URL(url);
}

function buildUrl(base: URL, user: string, password: string): string {
  const u = new URL(base.toString());
  u.username = user;
  u.password = password;
  return u.toString();
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set — load it from the repository-root .env first.');
  }

  const base = parseDatabaseUrl(databaseUrl);
  const appUserPassword = randomBytes(24).toString('hex');
  const appAdminPassword = randomBytes(24).toString('hex');

  const prisma = new PrismaClient();
  try {
    await prisma.$executeRawUnsafe(`ALTER ROLE app_user WITH LOGIN PASSWORD '${appUserPassword}'`);
    await prisma.$executeRawUnsafe(
      `ALTER ROLE app_admin WITH LOGIN PASSWORD '${appAdminPassword}'`,
    );
  } finally {
    await prisma.$disconnect();
  }

  const appDatabaseUrl = buildUrl(base, 'app_user', appUserPassword);
  const appAdminDatabaseUrl = buildUrl(base, 'app_admin', appAdminPassword);

  console.log('app_user and app_admin passwords rotated.');
  console.log('');
  console.log(`APP_DATABASE_URL=${appDatabaseUrl}`);
  console.log(`APP_ADMIN_DATABASE_URL=${appAdminDatabaseUrl}`);

  if (process.argv.includes('--write-env')) {
    const envPath = resolve(__dirname, '../../.env');
    if (!existsSync(envPath)) {
      throw new Error(`Expected a repository-root .env at ${envPath} — not found.`);
    }
    const existing = readFileSync(envPath, 'utf8');
    const lines: string[] = [];
    if (!existing.includes('APP_DATABASE_URL=')) {
      lines.push(`APP_DATABASE_URL=${appDatabaseUrl}`);
    } else {
      console.warn(
        'APP_DATABASE_URL already present in .env — not duplicated; edit it manually to rotate.',
      );
    }
    if (!existing.includes('APP_ADMIN_DATABASE_URL=')) {
      lines.push(`APP_ADMIN_DATABASE_URL=${appAdminDatabaseUrl}`);
    } else {
      console.warn(
        'APP_ADMIN_DATABASE_URL already present in .env — not duplicated; edit it manually to rotate.',
      );
    }
    if (lines.length > 0) {
      appendFileSync(
        envPath,
        `\n# Added by scripts/bootstrap-db-roles.ts (Milestone 03)\n${lines.join('\n')}\n`,
      );
      console.log(`\nAppended ${lines.length} line(s) to ${envPath}.`);
    }
  } else {
    console.log('\n(Not written to .env — pass --write-env to append the two lines above.)');
  }
}

main().catch((error) => {
  console.error('bootstrap-db-roles failed:', error);
  process.exit(1);
});
