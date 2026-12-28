import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Prisma, RoleScope } from '@prisma/client';
import type { Job } from 'bullmq';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { RoleAssignmentService } from '../identity/role-assignment.service';
import { UsersService } from '../identity/users.service';
import { BULK_IMPORT_QUEUE, type BulkImportProcessJobData } from './bulk-import.constants';

/**
 * Brief §7, steps 12–14, run in the separate worker process (never the API
 * process — see queue-worker.module.ts / worker.ts), consuming
 * `BulkImportService.confirm`/`retry`'s enqueued jobs. Only rows still in
 * status "valid" are picked up, so a retried job never reprocesses a row
 * that already succeeded ("created"/"linked_existing") — brief §7
 * "ensure idempotency"/"support retrying eligible failed records safely."
 */
@Processor(BULK_IMPORT_QUEUE)
export class BulkImportProcessor extends WorkerHost {
  private readonly logger = new Logger(BulkImportProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly users: UsersService,
    private readonly roleAssignment: RoleAssignmentService,
    private readonly audit: AuditService,
  ) {
    super();
  }

  async process(job: Job<BulkImportProcessJobData>): Promise<void> {
    const { jobId } = job.data;
    const importJob = await this.admin.bulkImportJob.findUnique({ where: { id: jobId } });
    if (!importJob) {
      this.logger.warn(`Bulk import job ${jobId} no longer exists; skipping.`);
      return;
    }

    const rows = await this.admin.bulkImportRow.findMany({ where: { jobId, status: 'valid' } });
    let succeeded = 0;
    let failed = 0;

    for (const row of rows) {
      try {
        const { user, created } = await this.users.createPendingUser(importJob.actorUserId, {
          email: row.email,
          firstName: row.firstName ?? undefined,
          lastName: row.lastName ?? undefined,
        });

        if (row.roleId) {
          await this.assignRole(
            importJob.actorUserId,
            user.id,
            row.roleId,
            row.academyId,
            row.corporateId,
          );
        }

        await this.admin.bulkImportRow.update({
          where: { id: row.id },
          data: {
            status: created ? 'created' : 'linked_existing',
            resultUserId: user.id,
            errorMessage: null,
          },
        });
        succeeded += 1;
      } catch (error) {
        failed += 1;
        const message = error instanceof Error ? error.message : 'Unknown error';
        this.logger.warn(`Bulk import row ${row.id} (job ${jobId}) failed: ${message}`);
        await this.admin.bulkImportRow.update({
          where: { id: row.id },
          data: { status: 'failed', errorMessage: message },
        });
      }

      await this.admin.bulkImportJob.update({
        where: { id: jobId },
        data: { processedRows: { increment: 1 } },
      });
    }

    const succeededTotal = await this.admin.bulkImportRow.count({
      where: { jobId, status: { in: ['created', 'linked_existing'] } },
    });
    const failedTotal = await this.admin.bulkImportRow.count({
      where: { jobId, status: 'failed' },
    });

    await this.admin.bulkImportJob.update({
      where: { id: jobId },
      data: {
        succeededRows: succeededTotal,
        failedRows: failedTotal,
        status: failedTotal > 0 ? 'completed_with_errors' : 'completed',
        completedAt: new Date(),
      },
    });

    await this.audit.record({
      actorUserId: importJob.actorUserId,
      action: 'user.bulk_import.process',
      targetType: 'bulk_import_job',
      targetId: jobId,
      metadata: { processedThisRun: rows.length, succeeded, failed, succeededTotal, failedTotal },
    });
  }

  private async assignRole(
    actorUserId: string,
    targetUserId: string,
    roleId: string,
    academyId: string | null,
    corporateId: string | null,
  ): Promise<void> {
    const role = await this.admin.role.findUnique({ where: { id: roleId } });
    if (!role) throw new Error('roleId no longer refers to an existing role.');

    try {
      if (role.scope === RoleScope.platform) {
        await this.roleAssignment.assignPlatformRole(actorUserId, targetUserId, roleId);
      } else if (role.scope === RoleScope.academy) {
        if (!academyId) throw new Error('academyId missing for an academy-scope role.');
        await this.roleAssignment.assignTenantRole({
          actorUserId,
          targetUserId,
          roleId,
          academyId,
          inviteIfMissing: true,
        });
      } else if (role.scope === RoleScope.corporate) {
        if (!corporateId) throw new Error('corporateId missing for a corporate-scope role.');
        await this.roleAssignment.assignTenantRole({
          actorUserId,
          targetUserId,
          roleId,
          corporateId,
          inviteIfMissing: true,
        });
      }
    } catch (error) {
      // A unique-constraint violation here means the role was already
      // assigned (e.g. a prior partial run of this same job got far enough
      // to grant the role before failing on a later step) — idempotently
      // treated as success, not a failure to surface.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return;
      }
      throw error;
    }
  }
}
