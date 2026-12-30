import { HttpException, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { sourceIp } from '../../common/request-context';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';

export interface AuditEntry {
  actorUserId?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  academyId?: string;
  corporateId?: string;
  correlationId?: string;
  /** Never put a raw token, password or other secret in here — it is persisted indefinitely. */
  metadata?: Record<string, unknown>;
}

/**
 * Writes security-sensitive audit events (Milestone 03 §14): auth
 * success/failure, identity sync, role assignment/revocation, membership
 * changes, context selection, unauthorized attempts.
 *
 * Deliberately writes via `AdminPrismaService` (the BYPASSRLS `app_admin`
 * connection), not the ordinary tenant-scoped `app_user` connection: an
 * audit event is written by a trusted system component describing what
 * happened, independent of whatever (if any) tenant transaction the
 * request itself was running in — e.g. an "unauthorized cross-tenant
 * attempt" event has no legitimate tenant context of its own to run inside.
 * `audit_logs` has no UPDATE/DELETE grant for any role, including
 * app_admin (enforced at the database level — see the migration) to keep
 * it tamper-resistant/append-only.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly admin: AdminPrismaService) {}

  /**
   * For privileged platform changes: the entry commits or rolls back with
   * the change itself, and a failure to write it stops the change. Needs an
   * `AdminPrismaService` transaction; `app_user` cannot insert audit rows.
   */
  async recordIn(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
    await tx.auditLog.create({
      data: { ...entry, metadata: withSource(entry) },
    });
  }

  /**
   * For a change that a later decision depends on, such as who may review
   * it: call it before the change commits, and a failure to write the entry
   * stops the change.
   */
  async recordOrFail(entry: AuditEntry): Promise<void> {
    await this.recordIn(this.admin, entry);
  }

  /** Runs a privileged operation and, when it is refused, records who tried it and why it was refused. */
  async recordingRefusal<T>(entry: AuditEntry, operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500) {
        await this.record({
          ...entry,
          action: `${entry.action}.refused`,
          metadata: { ...entry.metadata, result: 'refused', reason: error.message },
        });
      }
      throw error;
    }
  }

  async record(entry: AuditEntry): Promise<void> {
    try {
      await this.admin.auditLog.create({
        data: {
          actorUserId: entry.actorUserId,
          action: entry.action,
          targetType: entry.targetType,
          targetId: entry.targetId,
          academyId: entry.academyId,
          corporateId: entry.corporateId,
          correlationId: entry.correlationId,
          metadata: withSource(entry),
        },
      });
    } catch (error) {
      // Audit logging must never take down the request it's describing,
      // but a failure here is itself worth surfacing loudly in the logs.
      this.logger.error(`Failed to record audit event "${entry.action}"`, error as Error);
    }
  }
}

/** Changes to who may do what in an organization also record where the request came from. */
const RECORDS_SOURCE = /^(member|role|invitation|ownership|application)\./;

function withSource({ action, metadata }: AuditEntry): Prisma.InputJsonValue | undefined {
  const ip = RECORDS_SOURCE.test(action) ? sourceIp() : undefined;
  return (ip ? { ...metadata, sourceIp: ip } : metadata) as Prisma.InputJsonValue | undefined;
}
