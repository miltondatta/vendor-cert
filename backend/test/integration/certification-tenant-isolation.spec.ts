import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Milestone 06 §16 — real PostgreSQL RLS proof for the unified
 * `certifications` table and `academy_certification_associations`, the
 * same style as `tenant-isolation.spec.ts` (nothing here is a mocked
 * application-level check). Requires APP_DATABASE_URL /
 * APP_ADMIN_DATABASE_URL against the same live PostgreSQL instance as
 * DATABASE_URL.
 */
const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

describe.skipIf(!canRun)(
  'Certification tenant isolation via real PostgreSQL RLS (integration — requires a live database)',
  () => {
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const appUser = new PrismaClient({
      datasources: { db: { url: process.env.APP_DATABASE_URL } },
    });

    const prefix = 'cert-rls-it';
    let academyA: string;
    let academyB: string;
    let authorityId: string;
    let platformCertId: string;
    let academyACertId: string;
    let academyBCertId: string;

    async function setContext(
      tx: { $executeRaw: PrismaClient['$executeRaw'] },
      ctx: { userId: string; academyId?: string },
    ): Promise<void> {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${ctx.userId}, true)`;
      if (ctx.academyId) {
        await tx.$executeRaw`SELECT set_config('app.current_academy_id', ${ctx.academyId}, true)`;
      }
    }

    async function cleanup(): Promise<void> {
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_certification_associations WHERE academy_id LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM certifications WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(
        `DELETE FROM certification_authorities WHERE code LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
    }

    beforeAll(async () => {
      await cleanup();

      const a = await admin.academy.create({
        data: { id: `${prefix}-academy-a`, name: 'Cert RLS Academy A' },
      });
      const b = await admin.academy.create({
        data: { id: `${prefix}-academy-b`, name: 'Cert RLS Academy B' },
      });
      academyA = a.id;
      academyB = b.id;

      const authority = await admin.certificationAuthority.create({
        data: { code: `${prefix}-authority`, name: 'RLS Test Authority' },
      });
      authorityId = authority.id;

      const platformCert = await admin.certification.create({
        data: {
          id: `${prefix}-platform-cert`,
          ownerType: 'platform',
          authorityId,
          name: 'RLS Test Platform Cert',
        },
      });
      platformCertId = platformCert.id;

      const certA = await admin.certification.create({
        data: {
          id: `${prefix}-academy-a-cert`,
          ownerType: 'academy',
          academyId: academyA,
          name: 'Academy A Custom Cert',
        },
      });
      academyACertId = certA.id;

      const certB = await admin.certification.create({
        data: {
          id: `${prefix}-academy-b-cert`,
          ownerType: 'academy',
          academyId: academyB,
          name: 'Academy B Custom Cert',
        },
      });
      academyBCertId = certB.id;
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await appUser.$disconnect();
    });

    it('platform-owned certifications are visible with no tenant context at all', async () => {
      const rows = await appUser.certification.findMany({ where: { id: platformCertId } });
      expect(rows).toHaveLength(1);
    });

    it("an Academy's own context sees platform rows plus only its own academy-owned rows", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: 'nobody', academyId: academyA });
        const platform = await tx.certification.findMany({ where: { id: platformCertId } });
        const own = await tx.certification.findMany({ where: { id: academyACertId } });
        const other = await tx.certification.findMany({ where: { id: academyBCertId } });
        expect(platform).toHaveLength(1);
        expect(own).toHaveLength(1);
        expect(other).toEqual([]);
      });
    });

    it('Academy B context never sees Academy A certifications, and vice versa', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: 'nobody', academyId: academyB });
        const fromA = await tx.certification.findMany({ where: { id: academyACertId } });
        expect(fromA).toEqual([]);
      });
    });

    it('an app_user connection with no context cannot read an academy-owned certification', async () => {
      const rows = await appUser.certification.findMany({ where: { id: academyACertId } });
      expect(rows).toEqual([]);
    });

    it("Academy B's context cannot UPDATE Academy A's certification (RLS blocks the write, not just the read)", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: 'nobody', academyId: academyB });
        const result = await tx.certification.updateMany({
          where: { id: academyACertId },
          data: { name: 'Hijacked' },
        });
        expect(result.count).toBe(0);
      });

      const unchanged = await admin.certification.findUniqueOrThrow({
        where: { id: academyACertId },
      });
      expect(unchanged.name).toBe('Academy A Custom Cert');
    });

    it('app_admin (BYPASSRLS) can see every certification regardless of context', async () => {
      const rows = await admin.certification.findMany({
        where: { id: { in: [platformCertId, academyACertId, academyBCertId] } },
      });
      expect(rows).toHaveLength(3);
    });

    it('a CHECK constraint rejects a platform-owned row with no authorityId, or with an academyId set', async () => {
      await expect(
        admin.certification.create({
          data: { ownerType: 'platform', name: 'Bad platform cert (no authority)' },
        }),
      ).rejects.toThrow();

      await expect(
        admin.certification.create({
          data: {
            ownerType: 'platform',
            authorityId,
            academyId: academyA,
            name: 'Bad platform cert (has academyId)',
          },
        }),
      ).rejects.toThrow();
    });

    it('a CHECK constraint rejects an academy-owned row with no academyId, or with an authorityId set', async () => {
      await expect(
        admin.certification.create({
          data: { ownerType: 'academy', name: 'Bad academy cert (no academyId)' },
        }),
      ).rejects.toThrow();

      await expect(
        admin.certification.create({
          data: {
            ownerType: 'academy',
            academyId: academyA,
            authorityId,
            name: 'Bad academy cert (has authorityId)',
          },
        }),
      ).rejects.toThrow();
    });

    it('the partial unique index only constrains platform-owned codes — two different Academies may reuse the same code', async () => {
      await admin.certification.update({
        where: { id: academyACertId },
        data: { code: `${prefix}-shared-code` },
      });
      await expect(
        admin.certification.update({
          where: { id: academyBCertId },
          data: { code: `${prefix}-shared-code` },
        }),
      ).resolves.toBeTruthy();
    });

    describe('academy_certification_associations', () => {
      afterAll(async () => {
        await admin.$executeRawUnsafe(
          `DELETE FROM academy_certification_associations WHERE academy_id LIKE '${prefix}-%'`,
        );
      });

      it('a trigger rejects an association whose certification is not platform-owned', async () => {
        await expect(
          admin.academyCertificationAssociation.create({
            data: { academyId: academyA, certificationId: academyBCertId },
          }),
        ).rejects.toThrow();
      });

      it('a valid association can be created, and is isolated to its owning Academy via RLS', async () => {
        await appUser.$transaction(async (tx) => {
          await setContext(tx, { userId: 'nobody', academyId: academyA });
          await tx.academyCertificationAssociation.create({
            data: { academyId: academyA, certificationId: platformCertId },
          });
        });

        await appUser.$transaction(async (tx) => {
          await setContext(tx, { userId: 'nobody', academyId: academyA });
          const own = await tx.academyCertificationAssociation.findMany({
            where: { academyId: academyA },
          });
          expect(own).toHaveLength(1);
        });

        await appUser.$transaction(async (tx) => {
          await setContext(tx, { userId: 'nobody', academyId: academyB });
          const crossTenant = await tx.academyCertificationAssociation.findMany({
            where: { academyId: academyA },
          });
          expect(crossTenant).toEqual([]);
        });
      });
    });
  },
);
