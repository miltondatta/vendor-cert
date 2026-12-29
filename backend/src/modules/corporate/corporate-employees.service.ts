import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CorporateEmployee, EmployeeStatus, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import { newInvitationExpiry } from '../identity/invitation.constants';
import { RoleAssignmentService } from '../identity/role-assignment.service';
import { EntitlementsService } from '../subscriptions/entitlements.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import type { AddEmployeeDto } from './dto/add-employee.dto';
import type { InviteEmployeeDto } from './dto/invite-employee.dto';
import type { TransferDepartmentDto, UpdateEmployeeDto } from './dto/update-employee.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { WebhooksDispatchService } from '../integrations/webhooks-dispatch.service';
import { UsersService } from '../identity/users.service';

export interface ListEmployeesQuery extends PaginationQueryDto {
  status?: EmployeeStatus;
  departmentId?: string;
}

/**
 * Brief §6/§9. Mirrors `MembershipService` 1:1: never creates a
 * duplicate global identity (brief's own repeated instruction), wraps
 * every new/reactivated employee in a `CORPORATE_EMPLOYEES` quota the
 * same way `MembershipService.withStaffSeat` wraps `ACADEMY_STAFF_ACCOUNTS`.
 */
@Injectable()
export class CorporateEmployeesService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly users: UsersService,
    private readonly roleAssignment: RoleAssignmentService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
    private readonly notifications: NotificationsService,
    private readonly webhooks: WebhooksDispatchService,
  ) {}

  async list(actorUserId: string, corporateId: string, query: ListEmployeesQuery) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const where: Prisma.CorporateEmployeeWhereInput = {
          corporateId,
          deletedAt: null,
          ...(query.status ? { status: query.status } : {}),
          ...(query.departmentId ? { departmentId: query.departmentId } : {}),
        };
        const [data, total] = await Promise.all([
          tx.corporateEmployee.findMany({
            where,
            skip,
            take,
            orderBy: { createdAt: 'desc' },
            include: {
              user: {
                select: { id: true, email: true, firstName: true, lastName: true, status: true },
              },
              department: { select: { id: true, name: true, code: true } },
            },
          }),
          tx.corporateEmployee.count({ where }),
        ]);
        return paginate(data, total, query);
      },
    );
  }

  async getById(actorUserId: string, corporateId: string, employeeId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const employee = await this.requireEmployeeById(tx, corporateId, employeeId);
        const roles = await tx.userRole.findMany({
          where: { userId: employee.userId, corporateId, status: 'active' },
          include: { role: true },
        });
        return {
          ...employee,
          roles: roles.map((r) => ({ id: r.id, roleId: r.roleId, roleName: r.role.name })),
        };
      },
    );
  }

  /** Brief §6: "Add an existing global user as an employee" — never creates a new global identity. They join once they accept (InvitationsService). */
  async add(
    actorUserId: string,
    corporateId: string,
    dto: AddEmployeeDto,
  ): Promise<CorporateEmployee> {
    await this.roleAssignment.assertMayGrant(actorUserId, dto.roleId, { corporateId });
    const targetUserId = await this.resolveExistingUserId(dto.userId, dto.email);
    const employee = await this.withEmployeeSeat(corporateId, () =>
      this.upsertEmployee(actorUserId, corporateId, targetUserId, {
        departmentId: dto.departmentId,
        employeeCode: dto.employeeCode,
        title: dto.title,
        reportsToEmployeeId: dto.reportsToEmployeeId,
        invitationStatus: 'invited',
        invitedByUserId: actorUserId,
        invitationExpiresAt: newInvitationExpiry(),
        joinedAt: null,
      }),
    );

    if (dto.roleId) {
      await this.roleAssignment.assignTenantRole({
        actorUserId,
        targetUserId,
        roleId: dto.roleId,
        corporateId,
      });
    }

    await this.audit.record({
      actorUserId,
      action: 'corporate.employee.add',
      targetType: 'user',
      targetId: targetUserId,
      corporateId,
      metadata: { roleId: dto.roleId },
    });

    return employee;
  }

  /** Brief §6: "Invite a new user through the configured identity provider" — same documented no-real-Keycloak-admin-call gap as `MembershipService.invite`. */
  async invite(
    actorUserId: string,
    corporateId: string,
    dto: InviteEmployeeDto,
  ): Promise<CorporateEmployee> {
    await this.roleAssignment.assertMayGrant(actorUserId, dto.roleId, { corporateId });
    const { user } = await this.users.createPendingUser(actorUserId, {
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
    });

    const employee = await this.withEmployeeSeat(corporateId, () =>
      this.upsertEmployee(actorUserId, corporateId, user.id, {
        departmentId: dto.departmentId,
        employeeCode: dto.employeeCode,
        title: dto.title,
        reportsToEmployeeId: undefined,
        invitationStatus: 'invited',
        invitedByUserId: actorUserId,
        invitationExpiresAt: newInvitationExpiry(),
        joinedAt: null,
      }),
    );

    if (dto.roleId) {
      await this.roleAssignment.assignTenantRole({
        actorUserId,
        targetUserId: user.id,
        roleId: dto.roleId,
        corporateId,
      });
    }

    await this.audit.record({
      actorUserId,
      action: 'corporate.employee.invite',
      targetType: 'user',
      targetId: user.id,
      corporateId,
      metadata: { email: dto.email, roleId: dto.roleId },
    });

    await this.notifications.send({
      recipientUserId: user.id,
      corporateId,
      eventType: 'corporate.employee.invited',
      payload: { email: dto.email },
      referenceType: 'corporate_employee',
      referenceId: employee.id,
    });
    await this.webhooks.dispatch({
      corporateId,
      eventType: 'corporate.employee.invited',
      payload: { employeeId: employee.id, email: dto.email },
    });

    return employee;
  }

  async update(
    actorUserId: string,
    corporateId: string,
    employeeId: string,
    dto: UpdateEmployeeDto,
  ): Promise<CorporateEmployee> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const { userId } = await this.requireEmployeeById(tx, corporateId, employeeId);
        await this.roleAssignment.assertCanEditMember(tx, actorUserId, userId, { corporateId });
        await this.assertReferences(tx, corporateId, dto);
        return tx.corporateEmployee.update({ where: { id: employeeId }, data: { ...dto } });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'corporate.employee.update',
      targetType: 'corporate_employee',
      targetId: employeeId,
      corporateId,
      metadata: { fields: Object.keys(dto) },
    });

    return updated;
  }

  /** Brief §5: "Transfer employees between departments." Cross-corporate destination is rejected by `requireDepartment`-style membership check inline. */
  async transferDepartment(
    actorUserId: string,
    corporateId: string,
    employeeId: string,
    dto: TransferDepartmentDto,
  ): Promise<CorporateEmployee> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        await this.requireEmployeeById(tx, corporateId, employeeId);
        await this.assertReferences(tx, corporateId, dto);
        return tx.corporateEmployee.update({
          where: { id: employeeId },
          data: { departmentId: dto.departmentId ?? null },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'corporate.employee.transfer',
      targetType: 'corporate_employee',
      targetId: employeeId,
      corporateId,
      metadata: { departmentId: dto.departmentId ?? null },
    });

    return updated;
  }

  async setStatus(
    actorUserId: string,
    corporateId: string,
    employeeId: string,
    action: 'activate' | 'suspend' | 'terminate',
    reason?: string,
  ): Promise<CorporateEmployee> {
    const transitions: Record<typeof action, { from: EmployeeStatus[]; to: EmployeeStatus }> = {
      activate: { from: ['invited', 'inactive', 'suspended'], to: 'active' },
      suspend: { from: ['active'], to: 'suspended' },
      terminate: { from: ['invited', 'active', 'inactive', 'suspended'], to: 'terminated' },
    };
    const transition = transitions[action];

    const { updated, removedRoles } = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const employee = await this.requireEmployeeById(tx, corporateId, employeeId);
        await this.roleAssignment.assertCanChangeMember(
          tx,
          actorUserId,
          employee.userId,
          { corporateId },
          action !== 'activate',
        );
        const pending = !['not_applicable', 'accepted'].includes(employee.invitationStatus);
        if (action === 'activate' && pending) {
          throw new BadRequestException('Only the invited person can accept their invitation.');
        }
        if (!transition.from.includes(employee.status)) {
          throw new BadRequestException(
            `Cannot ${action} an employee whose current status is "${employee.status}".`,
          );
        }
        const row = await tx.corporateEmployee.update({
          where: { id: employeeId },
          data: {
            status: transition.to,
            ...(action === 'terminate' ? { deletedAt: new Date() } : {}),
            ...(action === 'terminate' && employee.invitationStatus === 'invited'
              ? { invitationStatus: 'revoked' }
              : {}),
          },
        });
        return {
          updated: row,
          removedRoles:
            action === 'terminate'
              ? await this.roleAssignment.removeAllTenantRoles(tx, employee.userId, { corporateId })
              : [],
        };
      },
    );

    if (action === 'terminate') {
      await this.roleAssignment.reportRemoved(
        actorUserId,
        updated.userId,
        { corporateId },
        removedRoles,
      );
      await this.releaseEmployeeSeat(corporateId);
    } else {
      await this.roleAssignment.pushMembership(updated.userId, { corporateId });
    }

    await this.audit.record({
      actorUserId,
      action: `corporate.employee.${action}`,
      targetType: 'corporate_employee',
      targetId: employeeId,
      corporateId,
      metadata: { reason },
    });

    return updated;
  }

  async history(actorUserId: string, corporateId: string, employeeId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const employee = await this.requireEmployeeById(tx, corporateId, employeeId);
        return tx.auditLog.findMany({
          where: { corporateId, OR: [{ targetId: employeeId }, { targetId: employee.userId }] },
          orderBy: { createdAt: 'desc' },
        });
      },
    );
  }

  /** `users` carries no RLS — direct `TenantPrismaService` lookup, same precedent `MembershipService.resolveExistingUserId` documents. */
  private async resolveExistingUserId(
    userId: string | undefined,
    email: string | undefined,
  ): Promise<string> {
    const user = userId
      ? await this.tenantPrisma.user.findUnique({ where: { id: userId } })
      : await this.tenantPrisma.user.findUnique({ where: { email: email?.trim().toLowerCase() } });
    if (!user) {
      throw new NotFoundException(
        'No existing user matches that userId/email — use the invitations endpoint to invite a new user.',
      );
    }
    return user.id;
  }

  /** Brief §9's own `CORPORATE_EMPLOYEES` feature key, wired exactly like `MembershipService.withStaffSeat`. */
  private async withEmployeeSeat<T>(corporateId: string, fn: () => Promise<T>): Promise<T> {
    const subscriber = { subscriberType: 'corporate' as const, subscriberId: corporateId };
    const subscription = await this.entitlements.resolveActiveSubscription(subscriber);
    if (!subscription) {
      return fn();
    }
    await this.entitlements.consumeQuota(subscriber, FEATURE_KEYS.CORPORATE_EMPLOYEES);
    try {
      return await fn();
    } catch (err) {
      await this.entitlements.releaseQuota(subscriber, FEATURE_KEYS.CORPORATE_EMPLOYEES);
      throw err;
    }
  }

  private async releaseEmployeeSeat(corporateId: string): Promise<void> {
    const subscriber = { subscriberType: 'corporate' as const, subscriberId: corporateId };
    const subscription = await this.entitlements.resolveActiveSubscription(subscriber);
    if (!subscription) return;
    await this.entitlements.releaseQuota(subscriber, FEATURE_KEYS.CORPORATE_EMPLOYEES);
  }

  private async upsertEmployee(
    actorUserId: string,
    corporateId: string,
    userId: string,
    data: {
      departmentId?: string;
      employeeCode?: string;
      title?: string;
      reportsToEmployeeId?: string;
      invitationStatus: 'invited';
      invitedByUserId: string;
      invitationExpiresAt: Date;
      joinedAt: null;
    },
  ): Promise<CorporateEmployee> {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        await this.assertReferences(tx, corporateId, data);
        const existing = await tx.corporateEmployee.findUnique({
          where: { corporateId_userId: { corporateId, userId } },
        });
        if (existing && existing.status !== 'terminated') {
          throw new ConflictException(
            'This user is already an employee of this corporate account.',
          );
        }
        if (existing) {
          return tx.corporateEmployee.update({
            where: { corporateId_userId: { corporateId, userId } },
            data: {
              ...data,
              status: 'invited',
              deletedAt: null,
            },
          });
        }
        return tx.corporateEmployee.create({
          data: {
            corporateId,
            userId,
            status: 'invited',
            ...data,
          },
        });
      },
    );
  }

  /** Foreign keys ignore RLS, so an id from another organization has to be refused here. */
  private async assertReferences(
    tx: Prisma.TransactionClient,
    corporateId: string,
    ids: { departmentId?: string | null; reportsToEmployeeId?: string | null },
  ): Promise<void> {
    if (ids.departmentId) {
      const department = await tx.corporateDepartment.findUnique({
        where: { id: ids.departmentId },
      });
      if (!department || department.corporateId !== corporateId) {
        throw new NotFoundException('Destination department not found.');
      }
    }
    if (ids.reportsToEmployeeId) {
      await this.requireEmployeeById(tx, corporateId, ids.reportsToEmployeeId);
    }
  }

  private async requireEmployeeById(
    tx: Prisma.TransactionClient,
    corporateId: string,
    employeeId: string,
  ): Promise<CorporateEmployee> {
    const employee = await tx.corporateEmployee.findUnique({ where: { id: employeeId } });
    if (!employee || employee.corporateId !== corporateId || employee.deletedAt) {
      throw new NotFoundException('Employee not found.');
    }
    return employee;
  }
}
