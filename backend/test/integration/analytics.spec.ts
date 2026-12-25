import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcademyAnalyticsService } from '../../src/modules/analytics/academy-analytics.service';
import { CandidateAnalyticsService } from '../../src/modules/analytics/candidate-analytics.service';
import { CorporateAnalyticsService } from '../../src/modules/analytics/corporate-analytics.service';
import { PlatformAnalyticsService } from '../../src/modules/analytics/platform-analytics.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';

const canRun = Boolean(
  process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL && process.env.DATABASE_URL,
);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

/**
 * Milestone 15 Part B — proves every analytics aggregate is real (built
 * from one minimal but genuine academy → examination → attempt →
 * evaluation → result → corporate-assignment chain), and specifically
 * proves the new corporate-exam-visibility RLS policies (migrations
 * `20261226100000_analytics_corporate_exam_visibility` /
 * `..._enrollment_visibility`) grant exactly the intended corporate, and
 * no other.
 */
describe.skipIf(!canRun)('Analytics (integration — requires a live, seeded database)', () => {
  const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
  const tenantPrisma = new TenantPrismaService(fakeConfig(process.env.APP_DATABASE_URL as string));
  const tenantContext = new TenantContextService(tenantPrisma);
  const raw = new PrismaClient({
    datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
  });
  const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

  const platformAnalytics = new PlatformAnalyticsService(admin);
  const academyAnalytics = new AcademyAnalyticsService(tenantContext);
  const candidateAnalytics = new CandidateAnalyticsService(tenantContext);
  const corporateAnalytics = new CorporateAnalyticsService(tenantContext);

  const prefix = 'analytics-it';
  let reviewerUserId: string;
  let candidateUserId: string;
  let academyId: string;
  let certificationId: string;
  let corporateId: string;
  let otherCorporateId: string;

  async function cleanup() {
    await owner.$executeRawUnsafe(
      `DELETE FROM corporate_entitlement_allocations WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM employee_training_assignments WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM corporate_employees WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
    );
    await owner.$executeRawUnsafe(`DELETE FROM corporate_accounts WHERE code LIKE '${prefix}-%'`);
    await owner.$executeRawUnsafe(
      `DELETE FROM examination_results WHERE academy_id LIKE '${prefix}-%'`,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM evaluations WHERE attempt_id IN (SELECT id FROM examination_attempts WHERE academy_id LIKE '${prefix}-%')`,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM examination_attempts WHERE academy_id LIKE '${prefix}-%'`,
    );
    await owner.$executeRawUnsafe(`DELETE FROM enrollments WHERE academy_id LIKE '${prefix}-%'`);
    await owner.$executeRawUnsafe(`SET session_replication_role = 'replica'`);
    await owner.$executeRawUnsafe(
      `UPDATE examinations SET current_version_id = NULL WHERE academy_id LIKE '${prefix}-%'`,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%')`,
    );
    await owner.$executeRawUnsafe(`SET session_replication_role = 'origin'`);
    await owner.$executeRawUnsafe(`DELETE FROM examinations WHERE academy_id LIKE '${prefix}-%'`);
    await owner.$executeRawUnsafe(`DELETE FROM certifications WHERE academy_id LIKE '${prefix}-%'`);
    await owner.$executeRawUnsafe(
      `DELETE FROM academy_members WHERE academy_id LIKE '${prefix}-%'`,
    );
    await owner.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
    await owner.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
  }

  beforeAll(async () => {
    await admin.$connect();
    await cleanup();

    const reviewer = await raw.user.create({ data: { email: `${prefix}-reviewer@example.com` } });
    reviewerUserId = reviewer.id;
    const candidate = await raw.user.create({
      data: { email: `${prefix}-candidate@example.com` },
    });
    candidateUserId = candidate.id;

    const academy = await raw.academy.create({
      data: { id: `${prefix}-academy`, name: `${prefix} Academy`, status: 'active' },
    });
    academyId = academy.id;
    await raw.academyMember.create({
      data: {
        userId: reviewerUserId,
        academyId,
        status: 'active',
        invitationStatus: 'not_applicable',
        joinedAt: new Date(),
      },
    });

    const certification = await raw.certification.create({
      data: { ownerType: 'academy', academyId, name: `${prefix} Cert` },
    });
    certificationId = certification.id;

    const examination = await raw.examination.create({
      data: {
        id: `${prefix}-exam`,
        academyId,
        certificationId: certification.id,
        authorId: reviewerUserId,
        name: `${prefix} Examination`,
        examinationType: 'mock',
        status: 'active',
      },
    });
    const version = await raw.examinationVersion.create({
      data: {
        examinationId: examination.id,
        versionNumber: 1,
        authorId: reviewerUserId,
        status: 'published',
        totalQuestions: 1,
        totalMarks: 10,
        totalDurationMinutes: 30,
        passingThreshold: 5,
        passingThresholdType: 'marks',
      },
    });
    await raw.examination.update({
      where: { id: examination.id },
      data: { currentVersionId: version.id },
    });

    const enrollment = await raw.enrollment.create({
      data: {
        candidateId: candidateUserId,
        examinationId: examination.id,
        examinationVersionId: version.id,
        academyId,
        source: 'academy',
        status: 'active',
      },
    });

    const attempt = await raw.examinationAttempt.create({
      data: {
        candidateId: candidateUserId,
        examinationId: examination.id,
        examinationVersionId: version.id,
        academyId,
        enrollmentId: enrollment.id,
        attemptNumber: 1,
        status: 'submitted',
        submittedAt: new Date(),
        questionOrder: [],
        optionOrder: {},
      },
    });

    const evaluation = await raw.evaluation.create({
      data: { attemptId: attempt.id, status: 'completed', completedAt: new Date() },
    });

    await raw.examinationResult.create({
      data: {
        evaluationId: evaluation.id,
        attemptId: attempt.id,
        candidateId: candidateUserId,
        examinationId: examination.id,
        examinationVersionId: version.id,
        academyId,
        resultVersion: 1,
        isCurrent: true,
        totalMarksAwarded: 8,
        totalMaxMarks: 10,
        percentage: 80,
        classification: 'pass',
        scoringConfigSnapshot: {},
        evaluatedAt: new Date(),
        releaseStatus: 'released',
      },
    });

    const corporate = await raw.corporateAccount.create({
      data: { code: `${prefix}-corp`, legalName: `${prefix} Corp`, status: 'active' },
    });
    corporateId = corporate.id;
    const otherCorporate = await raw.corporateAccount.create({
      data: { code: `${prefix}-other-corp`, legalName: `${prefix} Other Corp`, status: 'active' },
    });
    otherCorporateId = otherCorporate.id;

    const employee = await raw.corporateEmployee.create({
      data: { corporateId, userId: candidateUserId, status: 'active' },
    });

    await raw.employeeTrainingAssignment.create({
      data: {
        corporateId,
        employeeId: employee.id,
        assignmentType: 'examination',
        examinationId: examination.id,
        enrollmentId: enrollment.id,
        assignedByUserId: reviewerUserId,
        status: 'completed',
      },
    });
    await raw.employeeTrainingAssignment.create({
      data: {
        corporateId,
        employeeId: employee.id,
        assignmentType: 'certification_prep',
        certificationId,
        assignedByUserId: reviewerUserId,
        status: 'overdue',
        dueDate: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      },
    });

    await raw.corporateEntitlementAllocation.create({
      data: {
        corporateId,
        examinationId: examination.id,
        totalQuantity: 10,
        consumedQuantity: 3,
        revokedQuantity: 1,
        status: 'active',
      },
    });
  });

  afterAll(async () => {
    await cleanup();
    await admin.$disconnect();
    await raw.$disconnect();
    await owner.$disconnect();
  });

  it('platform analytics aggregates real examination/result/corporate data', async () => {
    const overview = await platformAnalytics.overview();
    expect(
      overview.examinations.byStatus.find((r) => r.status === 'active')?.count,
    ).toBeGreaterThanOrEqual(1);
    expect(
      overview.results.byClassification.find((r) => r.classification === 'pass')?.count,
    ).toBeGreaterThanOrEqual(1);
    expect(
      overview.corporateAccounts.byStatus.find((r) => r.status === 'active')?.count,
    ).toBeGreaterThanOrEqual(2);
  });

  it('academy analytics scopes correctly to the academy and reflects its own attempts/results', async () => {
    const overview = await academyAnalytics.overview(reviewerUserId, academyId);
    expect(overview.staffCount).toBeGreaterThanOrEqual(1);
    expect(overview.candidateCount).toBeGreaterThanOrEqual(1);
    expect(overview.certificationCount).toBeGreaterThanOrEqual(1);
    expect(
      overview.examinationsByStatus.find((r) => r.status === 'active')?.count,
    ).toBeGreaterThanOrEqual(1);
    expect(
      overview.attemptsByStatus.find((r) => r.status === 'submitted')?.count,
    ).toBeGreaterThanOrEqual(1);
    expect(overview.results.byClassification).toEqual([{ classification: 'pass', count: 1 }]);
    expect(Number(overview.results.averagePercentage)).toBeCloseTo(80, 0);
  });

  it("candidate analytics is self-service and reflects the candidate's own results only", async () => {
    const overview = await candidateAnalytics.overview(candidateUserId);
    expect(
      overview.attemptsByStatus.find((r) => r.status === 'submitted')?.count,
    ).toBeGreaterThanOrEqual(1);
    expect(overview.results.byClassification).toEqual([{ classification: 'pass', count: 1 }]);
    expect(overview.examinationsPassed).toBe(1);
    expect(overview.recentResults.length).toBeGreaterThanOrEqual(1);

    const otherUser = await raw.user.create({
      data: { email: `${prefix}-other-candidate@example.com` },
    });
    const otherOverview = await candidateAnalytics.overview(otherUser.id);
    expect(otherOverview.attemptsByStatus).toEqual([]);
    expect(otherOverview.results.byClassification).toEqual([]);
    await raw.user.delete({ where: { id: otherUser.id } });
  });

  it('corporate analytics sees overdue assignments, entitlement utilization and — via the new RLS grant — its own exam result distribution', async () => {
    const overview = await corporateAnalytics.overview(reviewerUserId, corporateId);
    expect(overview.overdueAssignments).toBe(1);
    expect(overview.entitlementUtilization).toEqual([
      {
        status: 'active',
        totalQuantity: 10,
        consumedQuantity: 3,
        revokedQuantity: 1,
        available: 6,
      },
    ]);
    expect(overview.examinationResults.byClassification).toEqual([
      { classification: 'pass', count: 1 },
    ]);
    expect(Number(overview.examinationResults.averagePercentage)).toBeCloseTo(80, 0);
  });

  it('a different corporate — not party to the assignment — sees none of this (RLS, not an app-level filter)', async () => {
    const overview = await corporateAnalytics.overview(reviewerUserId, otherCorporateId);
    expect(overview.overdueAssignments).toBe(0);
    expect(overview.entitlementUtilization).toEqual([]);
    expect(overview.examinationResults.byClassification).toEqual([]);
  });
});
