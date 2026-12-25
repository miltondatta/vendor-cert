import { PrismaClient } from '@prisma/client';
import { execSync } from 'node:child_process';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Demonstrates the Testcontainers capability called for by
 * BACKEND_ARCHITECTURE.md §11 ("Testcontainers to spin up real
 * Postgres/Redis in CI rather than mocking the database"): a disposable
 * Postgres container, schema applied via `prisma db push`, queried, torn
 * down. This is independent of the developer's own PostgreSQL instance —
 * it needs only a reachable Docker daemon, which this sandboxed session
 * does not have, so the whole suite is skipped (not failed) when the
 * daemon can't be reached. CI must have Docker available for this to run.
 */
function dockerAvailable(): boolean {
  try {
    execSync('docker info', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!dockerAvailable())(
  'PostgreSQL via Testcontainers (integration — requires a reachable Docker daemon)',
  () => {
    let container: StartedTestContainer;
    let prisma: PrismaClient;

    beforeAll(async () => {
      container = await new GenericContainer('postgres:16-alpine')
        .withEnvironment({ POSTGRES_USER: 'test', POSTGRES_PASSWORD: 'test', POSTGRES_DB: 'test' })
        .withExposedPorts(5432)
        .start();

      const url = `postgresql://test:test@${container.getHost()}:${container.getMappedPort(5432)}/test?schema=public`;

      execSync('npx prisma db push --skip-generate', {
        cwd: `${__dirname}/../..`,
        env: { ...process.env, DATABASE_URL: url },
        stdio: 'pipe',
      });

      prisma = new PrismaClient({ datasources: { db: { url } } });
      await prisma.$connect();
    }, 60000);

    afterAll(async () => {
      await prisma?.$disconnect();
      await container?.stop();
    });

    it('applies the baseline schema and accepts a row', async () => {
      // `prisma db push` applies schema.prisma directly (no migration.sql),
      // so this only proves the table shape, not the hand-written RLS/role
      // additions — those are proven for real against the shared dev
      // database in test/integration/tenant-isolation.spec.ts.
      const row = await prisma.academy.create({
        data: { name: 'testcontainers-check' },
      });
      expect(row.id).toBeTruthy();

      const count = await prisma.academy.count();
      expect(count).toBe(1);
    });
  },
);
