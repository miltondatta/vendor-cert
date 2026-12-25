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

  it('can read from the Milestone 02 baseline table', async () => {
    const count = await prisma.backendFoundationCheck.count();
    expect(count).toBeGreaterThanOrEqual(0);
  });
});
