import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Milestone 13 §17 — real PostgreSQL RLS proof for the new Corporate
 * Management and Employee Training tables, plus the cross-reference/
 * cycle-prevention triggers the migration adds (`check_corporate_
 * department_hierarchy`, `check_training_assignment_consistency`, etc.).
 * Same `SET LOCAL`-per-transaction style every other tenant-isolation
 * spec in this codebase uses — nothing here is a mocked
 * application-level check.
 */
const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

describe.skipIf(!canRun)(
  'Corporate management tenant isolation via real PostgreSQL RLS (integration — requires a live database)',
  () => {
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const appUser = new PrismaClient({
      datasources: { db: { url: process.env.APP_DATABASE_URL } },
    });
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

    const prefix = 'corp-mgmt-rls-it';
    let corpXId: string;
    let corpYId: string;
    let academyId: string;
    let examinationId: string;
    let employeeXUserId: string;
    let employeeXId: string;
    let deptXId: string;
    let campaignXId: string;
    let allocationXId: string;
    let assignmentXId: string;

    async function setContext(
      tx: { $executeRaw: PrismaClient['$executeRaw'] },
      ctx: { userId?: string; corporateId?: string },
    ): Promise<void> {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${ctx.userId ?? ''}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_corporate_id', ${ctx.corporateId ?? ''}, true)`;
    }

    async function cleanup(): Promise<void> {
      await owner.$executeRawUnsafe(
        `DELETE FROM notification_events WHERE event_type LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM corporate_entitlement_consumptions WHERE actor_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM employee_training_assignments WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM corporate_entitlement_allocations WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM campaign_employees WHERE campaign_id IN (SELECT id FROM corporate_campaigns WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM campaign_departments WHERE campaign_id IN (SELECT id FROM corporate_campaigns WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM corporate_campaigns WHERE code LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM corporate_employees WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM corporate_departments WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM corporate_settings WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(`DELETE FROM corporate_accounts WHERE code LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM certifications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    }

    beforeAll(async () => {
      await cleanup();

      const corpX = await admin.corporateAccount.create({
        data: { code: `${prefix}-x`, legalName: `${prefix} Corp X`, status: 'active' },
      });
      const corpY = await admin.corporateAccount.create({
        data: { code: `${prefix}-y`, legalName: `${prefix} Corp Y`, status: 'active' },
      });
      corpXId = corpX.id;
      corpYId = corpY.id;

      const employeeXUser = await admin.user.create({
        data: { email: `${prefix}-employee-x@example.com`, status: 'active' },
      });
      employeeXUserId = employeeXUser.id;
      const actorUser = await admin.user.create({
        data: { email: `${prefix}-actor@example.com`, status: 'active' },
      });

      const deptX = await admin.corporateDepartment.create({
        data: { corporateId: corpXId, code: 'ENG', name: 'Engineering' },
      });
      deptXId = deptX.id;

      const employeeX = await admin.corporateEmployee.create({
        data: { corporateId: corpXId, userId: employeeXUserId, departmentId: deptXId },
      });
      employeeXId = employeeX.id;

      const academy = await admin.academy.create({ data: { name: `${prefix}-academy` } });
      academyId = academy.id;
      const certification = await admin.certification.create({
        data: {
          name: `${prefix}-cert`,
          ownerType: 'academy',
          academyId,
          createdByUserId: actorUser.id,
        },
      });
      const examination = await admin.examination.create({
        data: {
          academyId,
          certificationId: certification.id,
          authorId: actorUser.id,
          name: `${prefix}-exam`,
          examinationType: 'practice',
        },
      });
      examinationId = examination.id;

      const campaignX = await admin.corporateCampaign.create({
        data: {
          corporateId: corpXId,
          code: `${prefix}-camp`,
          name: 'Onboarding',
          ownerUserId: actorUser.id,
        },
      });
      campaignXId = campaignX.id;

      const allocationX = await admin.corporateEntitlementAllocation.create({
        data: { corporateId: corpXId, examinationId, totalQuantity: 10 },
      });
      allocationXId = allocationX.id;

      const assignmentX = await admin.employeeTrainingAssignment.create({
        data: {
          corporateId: corpXId,
          employeeId: employeeXId,
          assignmentType: 'examination',
          examinationId,
          assignedByUserId: actorUser.id,
        },
      });
      assignmentXId = assignmentX.id;

      await admin.notificationEvent.create({
        data: {
          recipientUserId: employeeXUserId,
          corporateId: corpXId,
          eventType: `${prefix}-test-event`,
          status: 'unavailable',
        },
      });
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await appUser.$disconnect();
      await owner.$disconnect();
    });

    it('corporate_settings: direct corporate_id match only', async () => {
      await owner.corporateSettings.create({ data: { corporateId: corpXId } });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { corporateId: corpYId });
        expect(
          await tx.corporateSettings.findMany({ where: { corporateId: corpXId } }),
        ).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { corporateId: corpXId });
        expect(
          await tx.corporateSettings.findMany({ where: { corporateId: corpXId } }),
        ).toHaveLength(1);
      });
    });

    it('corporate_campaigns: direct corporate_id match only', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { corporateId: corpYId });
        expect(await tx.corporateCampaign.findMany({ where: { id: campaignXId } })).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { corporateId: corpXId });
        expect(await tx.corporateCampaign.findMany({ where: { id: campaignXId } })).toHaveLength(1);
      });
    });

    it('campaign_employees: visible to the owning corporate tenant OR the employee themselves, never a different corporate tenant', async () => {
      await owner.campaignEmployee.create({
        data: { campaignId: campaignXId, employeeId: employeeXId },
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { corporateId: corpYId });
        expect(
          await tx.campaignEmployee.findMany({ where: { campaignId: campaignXId } }),
        ).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { corporateId: corpXId });
        expect(
          await tx.campaignEmployee.findMany({ where: { campaignId: campaignXId } }),
        ).toHaveLength(1);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: employeeXUserId });
        expect(
          await tx.campaignEmployee.findMany({ where: { campaignId: campaignXId } }),
        ).toHaveLength(1);
      });
    });

    it("employee_training_assignments: visible to the owning corporate tenant OR the assigned employee, never a sibling corporate's tenant context", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { corporateId: corpYId });
        expect(
          await tx.employeeTrainingAssignment.findMany({ where: { id: assignmentXId } }),
        ).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: employeeXUserId });
        expect(
          await tx.employeeTrainingAssignment.findMany({ where: { id: assignmentXId } }),
        ).toHaveLength(1);
      });
    });

    it('corporate_entitlement_allocations: direct corporate_id match only', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { corporateId: corpYId });
        expect(
          await tx.corporateEntitlementAllocation.findMany({ where: { id: allocationXId } }),
        ).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { corporateId: corpXId });
        expect(
          await tx.corporateEntitlementAllocation.findMany({ where: { id: allocationXId } }),
        ).toHaveLength(1);
      });
    });

    it('corporate_entitlement_consumptions: read-only for app_user even inside the owning tenant (no insert grant)', async () => {
      await expect(
        appUser.$transaction(async (tx) => {
          await setContext(tx, { corporateId: corpXId });
          await tx.$executeRawUnsafe(
            `INSERT INTO corporate_entitlement_consumptions (id, allocation_id, action, amount, actor_user_id, created_at) VALUES ('${prefix}-bad-row', '${allocationXId}', 'consume', 1, '${employeeXUserId}', now())`,
          );
        }),
      ).rejects.toThrow();
    });

    it('notification_events: visible only to the addressed recipient, not to the corporate tenant context or anyone else', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { corporateId: corpXId });
        expect(
          await tx.notificationEvent.findMany({ where: { eventType: `${prefix}-test-event` } }),
        ).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: employeeXUserId });
        expect(
          await tx.notificationEvent.findMany({ where: { eventType: `${prefix}-test-event` } }),
        ).toHaveLength(1);
      });
    });

    it('trigger: a department cannot be made a cross-corporate parent of another department', async () => {
      const deptY = await admin.corporateDepartment.create({
        data: { corporateId: corpYId, code: 'HR', name: 'HR' },
      });
      await expect(
        owner.corporateDepartment.update({
          where: { id: deptXId },
          data: { parentDepartmentId: deptY.id },
        }),
      ).rejects.toThrow();
    });

    it('trigger: a circular department hierarchy is rejected', async () => {
      const child = await admin.corporateDepartment.create({
        data: { corporateId: corpXId, code: 'QA', name: 'QA', parentDepartmentId: deptXId },
      });
      await expect(
        owner.corporateDepartment.update({
          where: { id: deptXId },
          data: { parentDepartmentId: child.id },
        }),
      ).rejects.toThrow();
    });

    it("trigger: a training assignment's entitlement allocation must belong to the same corporate account", async () => {
      const allocationY = await admin.corporateEntitlementAllocation.create({
        data: { corporateId: corpYId, examinationId, totalQuantity: 5 },
      });
      await expect(
        owner.employeeTrainingAssignment.create({
          data: {
            corporateId: corpXId,
            employeeId: employeeXId,
            assignmentType: 'examination',
            examinationId,
            entitlementAllocationId: allocationY.id,
            assignedByUserId: employeeXUserId,
          },
        }),
      ).rejects.toThrow();
    });

    it('CHECK constraint: consumed + revoked quantity can never exceed total_quantity', async () => {
      await expect(
        owner.$executeRawUnsafe(
          `UPDATE corporate_entitlement_allocations SET consumed_quantity = 999 WHERE id = '${allocationXId}'`,
        ),
      ).rejects.toThrow();
    });
  },
);
