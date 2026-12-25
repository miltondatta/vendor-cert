import { ConflictException, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { CorporateEmployeesService } from './corporate-employees.service';
import {
  EMPLOYEE_IMPORT_QUEUE,
  type EmployeeImportProcessJobData,
} from './employee-import.constants';

/**
 * Brief §7 steps — the worker-process-only consumer of
 * `EmployeeImportService.confirm`/`retry`, mirroring
 * `QuestionImportProcessor`'s exact shape. Reuses
 * `CorporateEmployeesService.add`/`.invite` directly (never re-derives
 * the "link existing user" / "invite new user" / seat-quota logic) — this
 * is also where the brief's "existing user → link, never duplicate"
 * guarantee is enforced for bulk import, by construction.
 */
@Processor(EMPLOYEE_IMPORT_QUEUE)
export class EmployeeImportProcessor extends WorkerHost {
  private readonly logger = new Logger(EmployeeImportProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly employees: CorporateEmployeesService,
    private readonly audit: AuditService,
  ) {
    super();
  }

  async process(job: Job<EmployeeImportProcessJobData>): Promise<void> {
    const { jobId } = job.data;
    const importJob = await this.admin.employeeImportJob.findUnique({ where: { id: jobId } });
    if (!importJob) {
      this.logger.warn(`Employee import job ${jobId} no longer exists; skipping.`);
      return;
    }

    const rows = await this.admin.employeeImportRow.findMany({
      where: { jobId, status: 'pending' },
    });
    const departments = await this.admin.corporateDepartment.findMany({
      where: { corporateId: importJob.corporateId, deletedAt: null },
      select: { id: true, code: true },
    });
    const departmentByCode = new Map(departments.map((d) => [d.code.toLowerCase(), d.id]));

    for (const row of rows) {
      try {
        const departmentId = row.departmentCode
          ? departmentByCode.get(row.departmentCode.toLowerCase())
          : undefined;
        const existingUser = await this.admin.user.findUnique({ where: { email: row.email } });

        const employee = existingUser
          ? await this.employees.add(importJob.actorUserId, importJob.corporateId, {
              email: row.email,
              departmentId,
              employeeCode: row.employeeCode ?? undefined,
              title: row.title ?? undefined,
              roleId: row.roleId ?? undefined,
            })
          : await this.employees.invite(importJob.actorUserId, importJob.corporateId, {
              email: row.email,
              firstName: row.firstName ?? undefined,
              lastName: row.lastName ?? undefined,
              departmentId,
              employeeCode: row.employeeCode ?? undefined,
              title: row.title ?? undefined,
              roleId: row.roleId ?? undefined,
            });

        await this.admin.employeeImportRow.update({
          where: { id: row.id },
          data: {
            status: existingUser ? 'linked_existing' : 'created',
            resultUserId: employee.userId,
            errorMessage: null,
          },
        });
      } catch (error) {
        const message =
          error instanceof ConflictException
            ? ((error.getResponse() as { message?: string }).message ?? error.message)
            : error instanceof Error
              ? error.message
              : 'Unknown error';
        this.logger.warn(`Employee import row ${row.id} (job ${jobId}) failed: ${message}`);
        await this.admin.employeeImportRow.update({
          where: { id: row.id },
          data: { status: 'failed', errorMessage: message },
        });
      }
    }

    const succeeded = await this.admin.employeeImportRow.count({
      where: { jobId, status: { in: ['created', 'linked_existing'] } },
    });
    const failed = await this.admin.employeeImportRow.count({ where: { jobId, status: 'failed' } });

    await this.admin.employeeImportJob.update({
      where: { id: jobId },
      data: {
        succeededRows: succeeded,
        failedRows: failed,
        processedRows: succeeded + failed,
        status: failed > 0 ? 'completed_with_errors' : 'completed',
        completedAt: new Date(),
      },
    });

    await this.audit.record({
      actorUserId: importJob.actorUserId,
      corporateId: importJob.corporateId,
      action: 'corporate.employee_import.process',
      targetType: 'employee_import_job',
      targetId: jobId,
      metadata: { processedThisRun: rows.length, succeeded, failed },
    });
  }
}
