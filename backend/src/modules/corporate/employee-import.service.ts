import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { parse } from 'csv-parse/sync';
import { AuditService } from '../audit/audit.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import {
  EMPLOYEE_IMPORT_MAX_FILE_BYTES,
  EMPLOYEE_IMPORT_MAX_ROWS,
  EMPLOYEE_IMPORT_QUEUE,
  EmployeeImportJobName,
  type EmployeeImportProcessJobData,
} from './employee-import.constants';

interface ParsedRow {
  rowNumber: number;
  email?: string;
  firstName?: string;
  lastName?: string;
  employeeCode?: string;
  departmentCode?: string;
  title?: string;
  roleId?: string;
  error?: string;
}

/**
 * Brief §7 — CSV upload → synchronous row validation (parse, email
 * format, department-code resolution, in-file duplicate email detection)
 * → BullMQ-processed create-or-link confirmation. Mirrors
 * `QuestionImportService`'s exact upload/validate/confirm/retry shape
 * (brief's own "existing BullMQ infrastructure," not S3 — see the plan's
 * own precedent note).
 */
@Injectable()
export class EmployeeImportService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    @InjectQueue(EMPLOYEE_IMPORT_QUEUE)
    private readonly queue: Queue<EmployeeImportProcessJobData>,
  ) {}

  async upload(
    actorUserId: string,
    corporateId: string,
    file: { buffer: Buffer; originalname: string; size: number },
  ) {
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      throw new BadRequestException('Only .csv files are accepted.');
    }
    if (file.size > EMPLOYEE_IMPORT_MAX_FILE_BYTES) {
      throw new BadRequestException(
        `File exceeds the ${EMPLOYEE_IMPORT_MAX_FILE_BYTES / (1024 * 1024)} MiB limit.`,
      );
    }

    let rawRows: Record<string, string>[];
    try {
      rawRows = parse(file.buffer, {
        columns: (header: string[]) => header.map((h) => h.trim().toLowerCase()),
        skip_empty_lines: true,
        trim: true,
      });
    } catch (error) {
      throw new BadRequestException(
        `Could not parse CSV: ${error instanceof Error ? error.message : 'invalid file'}`,
      );
    }
    if (rawRows.length === 0) throw new BadRequestException('CSV has no data rows.');
    if (rawRows.length > EMPLOYEE_IMPORT_MAX_ROWS) {
      throw new BadRequestException(`CSV exceeds the ${EMPLOYEE_IMPORT_MAX_ROWS}-row limit.`);
    }

    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const departments = await tx.corporateDepartment.findMany({
          where: { corporateId, deletedAt: null },
          select: { id: true, code: true },
        });
        const departmentByCode = new Map(departments.map((d) => [d.code.toLowerCase(), d.id]));

        const job = await tx.employeeImportJob.create({
          data: {
            corporateId,
            actorUserId,
            filename: file.originalname,
            status: 'validating',
            totalRows: rawRows.length,
          },
        });

        const seenEmails = new Set<string>();
        let validCount = 0;
        let invalidCount = 0;
        const rowsToInsert = rawRows.map((raw, i) => {
          const row = this.parseRow(raw, i + 1, departmentByCode);
          if (row.error) {
            invalidCount += 1;
            return {
              jobId: job.id,
              rowNumber: row.rowNumber,
              email: row.email ?? '',
              firstName: row.firstName,
              lastName: row.lastName,
              employeeCode: row.employeeCode,
              departmentCode: row.departmentCode,
              title: row.title,
              roleId: row.roleId,
              status: 'invalid' as const,
              errorMessage: row.error,
            };
          }
          if (seenEmails.has(row.email!)) {
            invalidCount += 1;
            return {
              jobId: job.id,
              rowNumber: row.rowNumber,
              email: row.email!,
              firstName: row.firstName,
              lastName: row.lastName,
              employeeCode: row.employeeCode,
              departmentCode: row.departmentCode,
              title: row.title,
              roleId: row.roleId,
              status: 'invalid' as const,
              errorMessage: 'Duplicate email within this file.',
            };
          }
          seenEmails.add(row.email!);
          validCount += 1;
          return {
            jobId: job.id,
            rowNumber: row.rowNumber,
            email: row.email!,
            firstName: row.firstName,
            lastName: row.lastName,
            employeeCode: row.employeeCode,
            departmentCode: row.departmentCode,
            title: row.title,
            roleId: row.roleId,
            status: 'pending' as const,
          };
        });

        await tx.employeeImportRow.createMany({ data: rowsToInsert });

        const updated = await tx.employeeImportJob.update({
          where: { id: job.id },
          data: {
            status: 'awaiting_confirmation',
            validRows: validCount,
            invalidRows: invalidCount,
          },
        });

        await this.audit.record({
          actorUserId,
          corporateId,
          action: 'corporate.employee_import.upload',
          targetType: 'employee_import_job',
          targetId: job.id,
          metadata: {
            filename: file.originalname,
            totalRows: rawRows.length,
            validCount,
            invalidCount,
          },
        });

        return updated;
      },
    );
  }

  private parseRow(
    raw: Record<string, string>,
    rowNumber: number,
    departmentByCode: Map<string, string>,
  ): ParsedRow {
    const email = raw.email?.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { rowNumber, error: `Row ${rowNumber}: missing or invalid "email".` };
    }

    let departmentCode: string | undefined;
    if (raw.departmentcode?.trim()) {
      departmentCode = raw.departmentcode.trim();
      if (!departmentByCode.has(departmentCode.toLowerCase())) {
        return {
          rowNumber,
          error: `Row ${rowNumber}: departmentcode "${departmentCode}" does not match an existing department.`,
        };
      }
    }

    return {
      rowNumber,
      email,
      firstName: raw.firstname?.trim() || undefined,
      lastName: raw.lastname?.trim() || undefined,
      employeeCode: raw.employeecode?.trim() || undefined,
      departmentCode,
      title: raw.title?.trim() || undefined,
      roleId: raw.roleid?.trim() || undefined,
    };
  }

  async confirm(actorUserId: string, corporateId: string, jobId: string) {
    const job = await this.getJobOrThrow(actorUserId, corporateId, jobId);
    if (job.status !== 'awaiting_confirmation') {
      throw new BadRequestException(`Cannot confirm a job in status "${job.status}".`);
    }
    if (job.validRows === 0) throw new BadRequestException('No valid rows to process.');

    await this.tenantContext.withTenantContext({ userId: actorUserId, corporateId }, (tx) =>
      tx.employeeImportJob.update({ where: { id: jobId }, data: { status: 'processing' } }),
    );
    await this.queue.add(EmployeeImportJobName.Process, { jobId });

    await this.audit.record({
      actorUserId,
      corporateId,
      action: 'corporate.employee_import.confirm',
      targetType: 'employee_import_job',
      targetId: jobId,
    });
    return this.getJobOrThrow(actorUserId, corporateId, jobId);
  }

  async retry(actorUserId: string, corporateId: string, jobId: string) {
    const job = await this.getJobOrThrow(actorUserId, corporateId, jobId);
    if (job.status !== 'completed_with_errors' && job.status !== 'failed') {
      throw new BadRequestException(`Cannot retry a job in status "${job.status}".`);
    }

    const retriable = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      (tx) => tx.employeeImportRow.count({ where: { jobId, status: 'failed' } }),
    );
    if (retriable === 0) throw new BadRequestException('No failed rows to retry.');

    await this.tenantContext.withTenantContext({ userId: actorUserId, corporateId }, async (tx) => {
      await tx.employeeImportRow.updateMany({
        where: { jobId, status: 'failed' },
        data: { status: 'pending', errorMessage: null },
      });
      await tx.employeeImportJob.update({ where: { id: jobId }, data: { status: 'processing' } });
    });
    await this.queue.add(EmployeeImportJobName.Process, { jobId });

    await this.audit.record({
      actorUserId,
      corporateId,
      action: 'corporate.employee_import.retry',
      targetType: 'employee_import_job',
      targetId: jobId,
      metadata: { retriedRows: retriable },
    });
    return this.getJobOrThrow(actorUserId, corporateId, jobId);
  }

  async listJobs(actorUserId: string, corporateId: string, query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const [data, total] = await Promise.all([
          tx.employeeImportJob.findMany({
            where: { corporateId },
            skip,
            take,
            orderBy: { createdAt: 'desc' },
          }),
          tx.employeeImportJob.count({ where: { corporateId } }),
        ]);
        return paginate(data, total, query);
      },
    );
  }

  async getJobOrThrow(actorUserId: string, corporateId: string, jobId: string) {
    const job = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      (tx) => tx.employeeImportJob.findFirst({ where: { id: jobId, corporateId } }),
    );
    if (!job) throw new NotFoundException('Import job not found.');
    return job;
  }

  async getErrors(actorUserId: string, corporateId: string, jobId: string) {
    await this.getJobOrThrow(actorUserId, corporateId, jobId);
    return this.tenantContext.withTenantContext({ userId: actorUserId, corporateId }, (tx) =>
      tx.employeeImportRow.findMany({
        where: { jobId, status: { in: ['invalid', 'failed'] } },
        orderBy: { rowNumber: 'asc' },
      }),
    );
  }
}
