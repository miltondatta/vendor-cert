import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { parse } from 'csv-parse/sync';
import { RoleScope } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { PermissionsService } from '../../auth/permissions.service';
import { RoleAssignmentService } from '../identity/role-assignment.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import {
  BULK_IMPORT_MAX_FILE_BYTES,
  BULK_IMPORT_MAX_ROWS,
  BULK_IMPORT_QUEUE,
  BulkImportJobName,
  type BulkImportProcessJobData,
} from './bulk-import.constants';

interface ParsedRow {
  rowNumber: number;
  email: string;
  firstName?: string;
  lastName?: string;
  userContext?: string;
  academyId?: string;
  corporateId?: string;
  roleId?: string;
}

/**
 * Brief §7, steps 1–10: upload → validate → produce a summary, entirely
 * synchronous (rows are capped at `BULK_IMPORT_MAX_ROWS`, so this never
 * risks blocking the event loop for long). Only step 11 onward (actually
 * creating/linking users) runs asynchronously via BullMQ — see
 * bulk-import.processor.ts, which calls `processJob` below from the
 * separate worker process.
 */
@Injectable()
export class BulkImportService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly permissions: PermissionsService,
    private readonly roleAssignment: RoleAssignmentService,
    @InjectQueue(BULK_IMPORT_QUEUE) private readonly queue: Queue<BulkImportProcessJobData>,
  ) {}

  async upload(actorUserId: string, file: { buffer: Buffer; originalname: string; size: number }) {
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      throw new BadRequestException('Only .csv files are accepted.');
    }
    if (file.size > BULK_IMPORT_MAX_FILE_BYTES) {
      throw new BadRequestException(
        `File exceeds the ${BULK_IMPORT_MAX_FILE_BYTES / (1024 * 1024)} MiB limit.`,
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
    if (rawRows.length === 0) {
      throw new BadRequestException('CSV has no data rows.');
    }
    if (rawRows.length > BULK_IMPORT_MAX_ROWS) {
      throw new BadRequestException(`CSV exceeds the ${BULK_IMPORT_MAX_ROWS}-row limit.`);
    }

    const job = await this.admin.bulkImportJob.create({
      data: {
        actorUserId,
        filename: file.originalname,
        status: 'validating',
        totalRows: rawRows.length,
      },
    });

    const parsedRows: ParsedRow[] = rawRows.map((r, index) => ({
      rowNumber: index + 1,
      email: (r.email ?? '').trim().toLowerCase(),
      firstName: r.firstname || undefined,
      lastName: r.lastname || undefined,
      userContext: r.usercontext || undefined,
      academyId: r.academyid || undefined,
      corporateId: r.corporateid || undefined,
      roleId: r.roleid || undefined,
    }));

    const { validCount, invalidCount, rows } = await this.validateRows(actorUserId, parsedRows);

    await this.admin.bulkImportRow.createMany({
      data: rows.map((r) => ({
        jobId: job.id,
        rowNumber: r.rowNumber,
        email: r.email,
        firstName: r.firstName,
        lastName: r.lastName,
        userContext: r.userContext,
        academyId: r.academyId,
        corporateId: r.corporateId,
        roleId: r.roleId,
        status: r.status,
        errorMessage: r.errorMessage,
      })),
    });

    const updated = await this.admin.bulkImportJob.update({
      where: { id: job.id },
      data: { status: 'awaiting_confirmation', validRows: validCount, invalidRows: invalidCount },
    });

    await this.audit.record({
      actorUserId,
      action: 'user.bulk_import.upload',
      targetType: 'bulk_import_job',
      targetId: job.id,
      metadata: {
        filename: file.originalname,
        totalRows: rawRows.length,
        validCount,
        invalidCount,
      },
    });

    return updated;
  }

  private async validateRows(
    actorUserId: string,
    rows: ParsedRow[],
  ): Promise<{
    validCount: number;
    invalidCount: number;
    rows: (ParsedRow & { status: 'valid' | 'invalid'; errorMessage?: string })[];
  }> {
    const seenEmails = new Set<string>();
    const academyIds = new Set(rows.map((r) => r.academyId).filter(Boolean) as string[]);
    const corporateIds = new Set(rows.map((r) => r.corporateId).filter(Boolean) as string[]);
    const roleIds = new Set(rows.map((r) => r.roleId).filter(Boolean) as string[]);

    const [existingAcademies, existingCorporates, existingRoles, isSuperAdmin] = await Promise.all([
      academyIds.size
        ? this.admin.academy.findMany({ where: { id: { in: [...academyIds] } } })
        : Promise.resolve([]),
      corporateIds.size
        ? this.admin.corporateAccount.findMany({ where: { id: { in: [...corporateIds] } } })
        : Promise.resolve([]),
      roleIds.size
        ? this.admin.role.findMany({ where: { id: { in: [...roleIds] } } })
        : Promise.resolve([]),
      this.roleAssignment.isSuperAdmin(actorUserId),
    ]);
    const academyById = new Map(existingAcademies.map((a) => [a.id, a]));
    const corporateById = new Map(existingCorporates.map((c) => [c.id, c]));
    const roleById = new Map(existingRoles.map((r) => [r.id, r]));

    // Permission checks are per distinct (role, academy/corporate) pair,
    // not per row — the same role/tenant combination repeated across many
    // rows (the common case) is checked once.
    const authorizationCache = new Map<string, boolean>();
    const checkRoleAuthorization = async (row: ParsedRow): Promise<string | undefined> => {
      if (!row.roleId) return undefined;
      const role = roleById.get(row.roleId);
      if (!role) return 'roleId does not refer to an existing role.';
      if (role.scope === RoleScope.candidate) {
        return 'The Candidate role is granted automatically; do not specify it.';
      }
      if (role.scope === RoleScope.platform) {
        if (!isSuperAdmin)
          return 'Only Super Admin may assign a platform-scope role via bulk import.';
        return undefined;
      }
      if (role.scope === RoleScope.academy) {
        if (!row.academyId) return 'academyId is required to assign an academy-scope role.';
        if (!academyById.has(row.academyId))
          return 'academyId does not refer to an existing academy.';
        const key = `academy:${row.academyId}`;
        if (!authorizationCache.has(key)) {
          authorizationCache.set(
            key,
            await this.permissions.hasPermission(actorUserId, 'team.manage', {
              academyId: row.academyId,
            }),
          );
        }
        if (!authorizationCache.get(key)) {
          return 'You are not authorized to assign roles in that academy (team.manage required there).';
        }
        return undefined;
      }
      // corporate
      if (!row.corporateId) return 'corporateId is required to assign a corporate-scope role.';
      if (!corporateById.has(row.corporateId))
        return 'corporateId does not refer to an existing corporate account.';
      const key = `corporate:${row.corporateId}`;
      if (!authorizationCache.has(key)) {
        authorizationCache.set(
          key,
          await this.permissions.hasPermission(actorUserId, 'corp.emp.manage', {
            corporateId: row.corporateId,
          }),
        );
      }
      if (!authorizationCache.get(key)) {
        return 'You are not authorized to assign roles in that corporate account (corp.emp.manage required there).';
      }
      return undefined;
    };

    let validCount = 0;
    let invalidCount = 0;
    const result: (ParsedRow & { status: 'valid' | 'invalid'; errorMessage?: string })[] = [];

    for (const row of rows) {
      let error: string | undefined;
      if (!row.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) {
        error = 'Missing or invalid email.';
      } else if (seenEmails.has(row.email)) {
        error = 'Duplicate email within this file.';
      } else {
        seenEmails.add(row.email);
        error = await checkRoleAuthorization(row);
      }

      if (error) {
        invalidCount += 1;
        result.push({ ...row, status: 'invalid', errorMessage: error });
      } else {
        validCount += 1;
        result.push({ ...row, status: 'valid' });
      }
    }

    return { validCount, invalidCount, rows: result };
  }

  async confirm(actorUserId: string, jobId: string) {
    const job = await this.getJobOrThrow(jobId);
    if (job.status !== 'awaiting_confirmation') {
      throw new BadRequestException(`Cannot confirm a job in status "${job.status}".`);
    }
    if (job.validRows === 0) {
      throw new BadRequestException('No valid rows to process.');
    }

    await this.admin.bulkImportJob.update({ where: { id: jobId }, data: { status: 'processing' } });
    await this.queue.add(BulkImportJobName.Process, { jobId });

    await this.audit.record({
      actorUserId,
      action: 'user.bulk_import.confirm',
      targetType: 'bulk_import_job',
      targetId: jobId,
    });

    return this.getJobOrThrow(jobId);
  }

  async retry(actorUserId: string, jobId: string) {
    const job = await this.getJobOrThrow(jobId);
    if (job.status !== 'completed_with_errors' && job.status !== 'failed') {
      throw new BadRequestException(`Cannot retry a job in status "${job.status}".`);
    }

    const retriable = await this.admin.bulkImportRow.count({ where: { jobId, status: 'failed' } });
    if (retriable === 0) {
      throw new BadRequestException('No failed rows to retry.');
    }

    await this.admin.bulkImportRow.updateMany({
      where: { jobId, status: 'failed' },
      data: { status: 'valid', errorMessage: null },
    });
    await this.admin.bulkImportJob.update({ where: { id: jobId }, data: { status: 'processing' } });
    await this.queue.add(BulkImportJobName.Process, { jobId });

    await this.audit.record({
      actorUserId,
      action: 'user.bulk_import.retry',
      targetType: 'bulk_import_job',
      targetId: jobId,
      metadata: { retriedRows: retriable },
    });

    return this.getJobOrThrow(jobId);
  }

  async listJobs(query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.bulkImportJob.findMany({ skip, take, orderBy: { createdAt: 'desc' } }),
      this.admin.bulkImportJob.count(),
    ]);
    return paginate(data, total, query);
  }

  async getJobOrThrow(jobId: string) {
    const job = await this.admin.bulkImportJob.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Import job not found.');
    return job;
  }

  async getErrors(jobId: string) {
    await this.getJobOrThrow(jobId);
    return this.admin.bulkImportRow.findMany({
      where: { jobId, status: { in: ['invalid', 'failed'] } },
      orderBy: { rowNumber: 'asc' },
    });
  }
}
