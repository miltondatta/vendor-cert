import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Requires a reachable PostgreSQL instance per DATABASE_URL (repository-root
 * .env by default). Not mocked: the whole point of this milestone's
 * acceptance criteria is proving the real connection works
 * (docs/backend/MILESTONE_02_REPORT.md documents the verification runs).
 */
describe('PostgreSQL connectivity (integration — requires a live database)', () => {
  const prisma = new PrismaClient();

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('executes a trivial query against the configured database', async () => {
    const result = await prisma.$queryRaw<Array<{ one: number }>>`SELECT 1 as one`;
    expect(result[0]?.one).toBe(1);
  });

  it('can read from a Milestone 03 schema table', async () => {
    // The Milestone 02 throwaway table (_backend_foundation_check) was
    // dropped by Milestone 03's own first migration, as that milestone's
    // report said it would be.
    const count = await prisma.permission.count();
    expect(count).toBeGreaterThanOrEqual(0);
  });
});
