import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Proves Postgres RLS for real (SECURITY_REQUIREMENTS.md §23) — nothing
 * here is mocked or simulated at the application layer. Requires
 * APP_DATABASE_URL / APP_ADMIN_DATABASE_URL (see
 * scripts/bootstrap-db-roles.ts) against the same live PostgreSQL instance
 * as DATABASE_URL.
 */
const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

describe.skipIf(!canRun)(
  'Tenant isolation via real PostgreSQL RLS (integration — requires a live database)',
  () => {
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const appUser = new PrismaClient({
      datasources: { db: { url: process.env.APP_DATABASE_URL } },
    });

    const prefix = 'rls-it';
    let academyA: string;
    let academyB: string;
    let corporateX: string;
    let corporateY: string;
    let userInA: string;
    let userInX: string;
    let candidateUser: string;

    // `tx` is typed loosely (Prisma's transaction-client type is awkward to
    // name standalone) — this helper only ever needs `$executeRaw`, which
    // both PrismaClient and its transaction client expose identically.
    async function setContext(
      tx: { $executeRaw: PrismaClient['$executeRaw'] },
      ctx: { userId: string; academyId?: string; corporateId?: string },
    ): Promise<void> {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${ctx.userId}, true)`;
      if (ctx.academyId) {
        await tx.$executeRaw`SELECT set_config('app.current_academy_id', ${ctx.academyId}, true)`;
      }
      if (ctx.corporateId) {
        await tx.$executeRaw`SELECT set_config('app.current_corporate_id', ${ctx.corporateId}, true)`;
      }
    }

    beforeAll(async () => {
      await admin.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM corporate_employees WHERE corporate_id LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM corporate_accounts WHERE id LIKE '${prefix}-%'`);

      const a = await admin.academy.create({
        data: { id: `${prefix}-academy-a`, name: 'RLS IT Academy A' },
      });
      const b = await admin.academy.create({
        data: { id: `${prefix}-academy-b`, name: 'RLS IT Academy B' },
      });
      const x = await admin.corporateAccount.create({
        data: { id: `${prefix}-corp-x`, code: `${prefix}-corp-x`, legalName: 'RLS IT Corp X' },
      });
      const y = await admin.corporateAccount.create({
        data: { id: `${prefix}-corp-y`, code: `${prefix}-corp-y`, legalName: 'RLS IT Corp Y' },
      });
      academyA = a.id;
      academyB = b.id;
      corporateX = x.id;
      corporateY = y.id;

      const uA = await appUser.user.create({ data: { email: `${prefix}-user-a@example.com` } });
      const uX = await appUser.user.create({ data: { email: `${prefix}-user-x@example.com` } });
      const uCandidate = await appUser.user.create({
        data: { email: `${prefix}-candidate@example.com` },
      });
      userInA = uA.id;
      userInX = uX.id;
      candidateUser = uCandidate.id;

      await admin.academyMember.create({ data: { userId: userInA, academyId: academyA } });
      await admin.corporateEmployee.create({ data: { userId: userInX, corporateId: corporateX } });
    });

    afterAll(async () => {
      await admin.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM corporate_employees WHERE corporate_id LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM corporate_accounts WHERE id LIKE '${prefix}-%'`);
      await admin.$disconnect();
      await appUser.$disconnect();
    });

    it('denies all tenant-scoped rows with no context set at all (deny by default)', async () => {
      const rows = await appUser.$queryRawUnsafe(
        `SELECT academy_id FROM academy_members WHERE academy_id LIKE '${prefix}-%'`,
      );
      expect(rows).toEqual([]);
    });

    it('Academy A context sees only Academy A membership rows, never Academy B (404-shape isolation)', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: 'nobody', academyId: academyA });
        const rowsA = await tx.academyMember.findMany({ where: { academyId: academyA } });
        expect(rowsA.length).toBeGreaterThan(0);
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: 'nobody', academyId: academyB });
        const rowsFromAWhileInB = await tx.academyMember.findMany({
          where: { academyId: academyA },
        });
        expect(rowsFromAWhileInB).toEqual([]);
      });
    });

    it('Corporate X context sees only Corporate X employees, never Corporate Y', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: 'nobody', corporateId: corporateX });
        const rowsX = await tx.corporateEmployee.findMany({ where: { corporateId: corporateX } });
        expect(rowsX.length).toBeGreaterThan(0);
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: 'nobody', corporateId: corporateY });
        const rowsXWhileInY = await tx.corporateEmployee.findMany({
          where: { corporateId: corporateX },
        });
        expect(rowsXWhileInY).toEqual([]);
      });
    });

    it('a user can always see their own membership row via the self-match clause, with no tenant context set', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: userInA });
        const own = await tx.academyMember.findMany({ where: { userId: userInA } });
        expect(own.length).toBe(1);
        expect(own[0]?.academyId).toBe(academyA);

        const other = await tx.academyMember.findMany({ where: { userId: userInX } });
        expect(other).toEqual([]);
      });
    });

    it('candidate/global rows (no academy_id/corporate_id) are isolated to the owning user via self-match', async () => {
      const candidateRole = await admin.role.findFirst({
        where: { scope: 'candidate', name: 'Candidate' },
      });
      if (!candidateRole)
        throw new Error('Seed must be run before this test (Candidate role missing).');

      await admin.userRole.deleteMany({
        where: { userId: candidateUser, roleId: candidateRole.id },
      });
      await admin.userRole.create({ data: { userId: candidateUser, roleId: candidateRole.id } });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateUser });
        const own = await tx.userRole.findMany({
          where: { userId: candidateUser, roleId: candidateRole.id },
        });
        expect(own.length).toBe(1);
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: userInA });
        const someoneElses = await tx.userRole.findMany({
          where: { userId: candidateUser, roleId: candidateRole.id },
        });
        expect(someoneElses).toEqual([]);
      });
    });

    it('app_admin (BYPASSRLS) can see rows across every tenant regardless of context', async () => {
      const rowsA = await admin.academyMember.findMany({ where: { academyId: academyA } });
      const rowsX = await admin.corporateEmployee.findMany({ where: { corporateId: corporateX } });
      expect(rowsA.length).toBeGreaterThan(0);
      expect(rowsX.length).toBeGreaterThan(0);
    });

    it('SET LOCAL tenant context does not leak across a reused pooled connection (the hazard SECURITY_REQUIREMENTS.md §23 requires a test for)', async () => {
      const singleConnUrl = new URL(process.env.APP_DATABASE_URL as string);
      singleConnUrl.searchParams.set('connection_limit', '1');
      const singleConn = new PrismaClient({
        datasources: { db: { url: singleConnUrl.toString() } },
      });

      try {
        // Transaction 1: set Academy A context, prove it's visible inside, then commit.
        await singleConn.$transaction(async (tx) => {
          await setContext(tx, { userId: 'nobody', academyId: academyA });
          const current = await tx.$queryRaw<{ current_setting: string | null }[]>`
            SELECT current_setting('app.current_academy_id', true)
          `;
          expect(current[0]?.current_setting).toBe(academyA);
        });

        // Transaction 2, on the same forced-singleton connection pool: the
        // GUC must already be cleared at the very start, before this
        // transaction sets anything itself — proving SET LOCAL truly
        // reverted at the previous transaction's COMMIT, not just "until
        // overwritten". Postgres resets a custom GUC that has been
        // referenced at least once in the session to '' (not SQL NULL) —
        // still never equal to a real tenant id, which is the actual
        // security property this test exists to prove.
        await singleConn.$transaction(async (tx) => {
          const current = await tx.$queryRaw<{ current_setting: string | null }[]>`
            SELECT current_setting('app.current_academy_id', true)
          `;
          expect(current[0]?.current_setting).not.toBe(academyA);

          const leaked = await tx.academyMember.findMany({ where: { academyId: academyA } });
          expect(leaked).toEqual([]);
        });
      } finally {
        await singleConn.$disconnect();
      }
    });
  },
);
