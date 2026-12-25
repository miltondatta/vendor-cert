import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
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
          metadata: entry.metadata as Prisma.InputJsonValue | undefined,
        },
      });
    } catch (error) {
      // Audit logging must never take down the request it's describing,
      // but a failure here is itself worth surfacing loudly in the logs.
      this.logger.error(`Failed to record audit event "${entry.action}"`, error as Error);
    }
  }
}
