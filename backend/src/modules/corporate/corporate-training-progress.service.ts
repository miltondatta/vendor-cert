import { Injectable, NotFoundException } from '@nestjs/common';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';

/**
 * Brief §13: "Employee training progress... read-only, authoritative
 * from the existing Academy examination/results data, never duplicated."
 * `enrollments`/`examination_attempts`/`examination_results` are
 * candidate/academy-scoped tables (RLS keyed on `app.current_user_id`/
 * academy membership, not `app.current_corporate_id`) — a Corporate HR
 * or Training Manager actor has no RLS-recognized access path onto them
 * directly. The only sound way to surface them here without weakening
 * that RLS is a two-step read: first resolve the specific
 * `enrollmentId`s this Corporate account's own
 * `EmployeeTrainingAssignment` rows reference (that lookup IS
 * RLS-protected, under the normal corporate tenant context), then fetch
 * exactly those enrollments/attempts/results by id via
 * `AdminPrismaService` — never an open-ended query over all candidates'
 * data. This mirrors the same "resolve the allowed id set under RLS,
 * then read the cross-domain detail by id" shape `FinancialReportsService`
 * uses for its own cross-module aggregation.
 */
@Injectable()
export class CorporateTrainingProgressService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly admin: AdminPrismaService,
  ) {}

  async forEmployee(actorUserId: string, corporateId: string, employeeId: string) {
    const assignments = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const employee = await tx.corporateEmployee.findUnique({ where: { id: employeeId } });
        if (!employee || employee.corporateId !== corporateId) {
          throw new NotFoundException('Employee not found.');
        }
        return tx.employeeTrainingAssignment.findMany({
          where: { employeeId },
          orderBy: { assignedAt: 'desc' },
        });
      },
    );

    const enrollmentIds = assignments.map((a) => a.enrollmentId).filter((id): id is string => !!id);
    const [enrollments, latestAttempts] = await Promise.all([
      this.admin.enrollment.findMany({ where: { id: { in: enrollmentIds } } }),
      this.admin.examinationAttempt.findMany({
        where: { enrollmentId: { in: enrollmentIds } },
        orderBy: { attemptNumber: 'desc' },
      }),
    ]);
    const results = await this.admin.examinationResult.findMany({
      where: { attemptId: { in: latestAttempts.map((a) => a.id) }, isCurrent: true },
    });

    const enrollmentById = new Map(enrollments.map((e) => [e.id, e]));
    const attemptsByEnrollment = new Map<string, typeof latestAttempts>();
    for (const attempt of latestAttempts) {
      if (!attempt.enrollmentId) continue;
      const list = attemptsByEnrollment.get(attempt.enrollmentId) ?? [];
      list.push(attempt);
      attemptsByEnrollment.set(attempt.enrollmentId, list);
    }
    const resultByAttempt = new Map(results.map((r) => [r.attemptId, r]));

    return assignments.map((assignment) => {
      const enrollment = assignment.enrollmentId
        ? enrollmentById.get(assignment.enrollmentId)
        : undefined;
      const attempts = assignment.enrollmentId
        ? (attemptsByEnrollment.get(assignment.enrollmentId) ?? [])
        : [];
      const latestAttempt = attempts[0];
      const result = latestAttempt ? resultByAttempt.get(latestAttempt.id) : undefined;
      return {
        assignment,
        enrollmentStatus: enrollment?.status ?? null,
        latestAttemptStatus: latestAttempt?.status ?? null,
        attemptCount: attempts.length,
        result:
          result && result.releaseStatus === 'released'
            ? {
                percentage: result.percentage,
                classification: result.classification,
                grade: result.grade,
                evaluatedAt: result.evaluatedAt,
              }
            : null,
      };
    });
  }
}
