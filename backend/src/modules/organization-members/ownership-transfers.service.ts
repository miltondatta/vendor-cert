import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type OwnershipTransfer, type OwnershipTransferStatus, Prisma } from '@prisma/client';
import type { Tenant } from '../../common/security/keycloak-target';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { AssignmentAuthorityService, ownerRole } from '../identity/assignment-authority.service';
import { newInvitationExpiry } from '../identity/invitation.constants';
import { personName } from '../identity/invitations.service';
import { RoleAssignmentService } from '../identity/role-assignment.service';
import { OrganizationMailer } from './organization-mailer.service';

type Tx = Prisma.TransactionClient;

export interface TransferView {
  id: string;
  organization: { type: 'academy' | 'corporate'; id: string; name: string };
  from: { id: string; name: string };
  to: { id: string; name: string };
  status: OwnershipTransferStatus;
  reason: string | null;
  createdAt: Date;
  expiresAt: Date;
  /** Acceptances that Keycloak could not confirm. Nothing changed; accepting again retries. */
  failedAttempts: number;
}

const PERSON = { select: { id: true, firstName: true, lastName: true, email: true } } as const;
const DETAILS = {
  from: PERSON,
  to: PERSON,
  academy: { select: { name: true } },
  corporate: { select: { legalName: true } },
} satisfies Prisma.OwnershipTransferInclude;
type Row = Prisma.OwnershipTransferGetPayload<{ include: typeof DETAILS }>;

/**
 * Two people decide: a current Owner asks, the new Owner accepts. Until
 * then nothing changes. The hand-over itself is
 * RoleAssignmentService.transferOwnership, one transaction under the
 * organization's lock, in which this request is marked completed as well.
 */
@Injectable()
export class OwnershipTransfersService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly authority: AssignmentAuthorityService,
    private readonly roleAssignment: RoleAssignmentService,
    private readonly mailer: OrganizationMailer,
  ) {}

  async start(
    actorUserId: string,
    tenant: Tenant,
    newOwnerUserId: string,
    reason?: string,
  ): Promise<TransferView> {
    const entry = this.entry(actorUserId, tenant, 'ownership.request', newOwnerUserId);
    const id = await this.audit.recordingRefusal(entry, async () => {
      if (actorUserId === newOwnerUserId) {
        throw new BadRequestException('Choose another member to transfer ownership to.');
      }
      try {
        return await this.tenantContext.withTenantContext(
          { userId: actorUserId, ...tenant },
          async (tx) => {
            await this.authority.lock(tx, tenant);
            await this.assertOwner(tx, actorUserId, tenant);
            await this.assertSuitable(tx, newOwnerUserId, tenant);
            await tx.ownershipTransfer.updateMany({
              where: { ...tenant, status: 'pending', expiresAt: { lte: new Date() } },
              data: { status: 'expired', resolvedAt: new Date() },
            });
            const created = await tx.ownershipTransfer.create({
              data: {
                ...tenant,
                fromUserId: actorUserId,
                toUserId: newOwnerUserId,
                reason,
                expiresAt: newInvitationExpiry(),
              },
            });
            return created.id;
          },
        );
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('An ownership transfer is already waiting for an answer.');
        }
        throw error;
      }
    });
    const row = await this.find(id);
    const emailSent = await this.mailer.ownershipRequest(row.to, {
      organization: toView(row).organization.name,
      from: personName(row.from) as string,
      expiresAt: row.expiresAt,
    });
    await this.audit.record({
      ...entry,
      metadata: { result: 'success', reason, next: { transfer: 'pending' }, emailSent },
    });
    return toView(row);
  }

  /** The open request, if any, for the organization's own administrators. */
  async current(tenant: Tenant): Promise<TransferView | null> {
    const row = await this.admin.ownershipTransfer.findFirst({
      where: { ...tenant, ...open() },
      include: DETAILS,
    });
    return row ? toView(row) : null;
  }

  async listOwn(userId: string): Promise<TransferView[]> {
    const rows = await this.admin.ownershipTransfer.findMany({
      where: { toUserId: userId, ...open() },
      include: DETAILS,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toView);
  }

  /** Any current Owner may withdraw it, not only the one who asked. */
  async cancel(actorUserId: string, tenant: Tenant, id: string): Promise<void> {
    const entry = this.entry(actorUserId, tenant, 'ownership.cancel');
    const row = await this.audit.recordingRefusal(entry, () =>
      this.tenantContext.withTenantContext({ userId: actorUserId, ...tenant }, async (tx) => {
        await this.authority.lock(tx, tenant);
        await this.assertOwner(tx, actorUserId, tenant);
        const found = await tx.ownershipTransfer.findFirst({ where: { id, ...tenant } });
        if (!found) throw new NotFoundException('Ownership transfer not found.');
        await this.resolve(tx, id, 'cancelled');
        return found;
      }),
    );
    await this.audit.record({
      ...entry,
      targetId: row.toUserId,
      metadata: { result: 'success', next: { transfer: 'cancelled' } },
    });
  }

  async reject(actorUserId: string, id: string): Promise<void> {
    const { tenant } = await this.addressedTo(actorUserId, id);
    await this.tenantContext.withTenantContext({ userId: actorUserId, ...tenant }, async (tx) => {
      await this.authority.lock(tx, tenant);
      await this.resolve(tx, id, 'rejected');
    });
    await this.audit.record({
      ...this.entry(actorUserId, tenant, 'ownership.reject', actorUserId),
      metadata: { result: 'success', next: { transfer: 'rejected' } },
    });
  }

  async accept(actorUserId: string, id: string): Promise<void> {
    const { row, tenant } = await this.addressedTo(actorUserId, id);
    const entry = this.entry(actorUserId, tenant, 'ownership.accept', actorUserId);
    await this.audit.recordingRefusal(entry, async () => {
      if (row.status !== 'pending') throw alreadyAnswered();
      if (row.expiresAt <= new Date()) {
        await this.admin.ownershipTransfer.updateMany({
          where: { id, status: 'pending' },
          data: { status: 'expired', resolvedAt: new Date() },
        });
        throw new GoneException('This request has expired. Ask the Owner for a new one.');
      }
      try {
        await this.roleAssignment.transferOwnership(
          row.fromUserId,
          actorUserId,
          tenant,
          async (tx) => {
            await this.assertSuitable(tx, actorUserId, tenant);
            await this.resolve(tx, id, 'completed');
          },
        );
      } catch (error) {
        if (error instanceof ForbiddenException) {
          // Whoever asked is no longer an Owner, so the request can never succeed.
          await this.admin.ownershipTransfer.updateMany({
            where: { id, status: 'pending' },
            data: { status: 'cancelled', lastError: 'owner_changed', resolvedAt: new Date() },
          });
          throw new ConflictException('This request is no longer valid. Ask for a new one.');
        }
        if (!(error instanceof HttpException) || error.getStatus() >= 500) {
          // Rolled back completely. The request stays open, so accepting again is the retry.
          await this.admin.ownershipTransfer.updateMany({
            where: { id, status: 'pending' },
            data: { attempts: { increment: 1 }, lastError: 'provisioning' },
          });
          await this.audit.record({
            ...entry,
            action: 'ownership.accept.failed',
            metadata: { result: 'failed', reason: 'provisioning' },
          });
        }
        throw error;
      }
    });
  }

  private async assertOwner(tx: Tx, userId: string, tenant: Tenant): Promise<void> {
    if (!(await this.authority.activeRoles(tx, userId, tenant)).has(ownerRole(tenant))) {
      throw new ForbiddenException('Only a current Owner may transfer ownership.');
    }
  }

  private async assertSuitable(tx: Tx, userId: string, tenant: Tenant): Promise<void> {
    await this.roleAssignment.requireSuitableOwner(tx, userId, tenant);
    const { emailVerifiedAt } = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (!emailVerifiedAt) {
      throw new BadRequestException('The new Owner must have a verified email address.');
    }
  }

  /** Exactly one answer wins. */
  private async resolve(
    tx: Tx,
    id: string,
    status: 'completed' | 'rejected' | 'cancelled',
  ): Promise<void> {
    const { count } = await tx.ownershipTransfer.updateMany({
      where: { id, status: 'pending' },
      data: { status, resolvedAt: new Date() },
    });
    if (count === 0) throw alreadyAnswered();
  }

  private async addressedTo(
    userId: string,
    id: string,
  ): Promise<{ row: OwnershipTransfer; tenant: Tenant }> {
    const row = await this.admin.ownershipTransfer.findFirst({ where: { id, toUserId: userId } });
    if (!row) throw new NotFoundException('Ownership transfer not found.');
    return {
      row,
      tenant: row.academyId
        ? { academyId: row.academyId }
        : { corporateId: row.corporateId as string },
    };
  }

  private find(id: string): Promise<Row> {
    return this.admin.ownershipTransfer.findUniqueOrThrow({ where: { id }, include: DETAILS });
  }

  private entry(actorUserId: string, tenant: Tenant, action: string, targetId?: string) {
    return { actorUserId, action, targetType: 'user', targetId, ...tenant };
  }
}

const open = () => ({ status: 'pending' as const, expiresAt: { gt: new Date() } });
const alreadyAnswered = () => new ConflictException('This request has already been answered.');

const toView = (row: Row): TransferView => ({
  id: row.id,
  organization: row.academy
    ? { type: 'academy', id: row.academyId as string, name: row.academy.name }
    : {
        type: 'corporate',
        id: row.corporateId as string,
        name: row.corporate?.legalName ?? '',
      },
  from: { id: row.from.id, name: personName(row.from) as string },
  to: { id: row.to.id, name: personName(row.to) as string },
  status: row.status,
  reason: row.reason,
  createdAt: row.createdAt,
  expiresAt: row.expiresAt,
  failedAttempts: row.attempts,
});
