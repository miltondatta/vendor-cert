import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  type EmployeeTrainingAssignment,
  type TrainingAssignmentStatus,
} from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { EnrollmentsService } from '../candidates/enrollments.service';
import { CorporateEntitlementAllocationService } from './corporate-entitlement-allocation.service';
import type { AssignTrainingDto } from './dto/assign-training.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { WebhooksDispatchService } from '../integrations/webhooks-dispatch.service';

/**
 * Brief §12. The real integration point into the existing exam engine —
 * every "examination" assignment calls straight into
 * `EnrollmentsService.enroll(employeeUserId, examinationId, 'purchase')`,
 * never a second exam/enrollment engine (brief's own strict exclusion).
 * `EnrollmentsService.enroll` runs in its own tenant-context transaction
 * keyed off the employee's own global user id (it needs no `corporateId`
 * at all — see its own doc comment), so it is called *before* this
 * service's own corporate-scoped transaction that records the assignment
 * row and consumes any entitlement credit; if enrollment fails (already
 * enrolled, Academy-level subscription quota denied), nothing on the
 * Corporate side is ever created.
 */
@Injectable()
export class EmployeeAssignmentsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly enrollments: EnrollmentsService,
    private readonly allocations: CorporateEntitlementAllocationService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly webhooks: WebhooksDispatchService,
  ) {}

  async assign(
    actorUserId: string,
    corporateId: string,
    dto: AssignTrainingDto,
  ): Promise<EmployeeTrainingAssignment> {
    if (dto.assignmentType === 'examination' && !dto.examinationId) {
      throw new BadRequestException(
        'examinationId is required when assignmentType is "examination".',
      );
    }
    if (dto.assignmentType === 'certification_prep' && !dto.certificationId) {
      throw new BadRequestException(
        'certificationId is required when assignmentType is "certification_prep".',
      );
    }

    const employee = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const row = await tx.corporateEmployee.findUnique({ where: { id: dto.employeeId } });
        if (!row || row.corporateId !== corporateId || row.deletedAt) {
          throw new NotFoundException('Employee not found.');
        }
        if (row.status !== 'active') {
          throw new BadRequestException('Cannot assign training to an employee who is not active.');
        }
        if (dto.entitlementAllocationId) {
          const allocation = await tx.corporateEntitlementAllocation.findUnique({
            where: { id: dto.entitlementAllocationId },
          });
          if (!allocation || allocation.corporateId !== corporateId) {
            throw new NotFoundException('Entitlement allocation not found.');
          }
          if (dto.examinationId && allocation.examinationId !== dto.examinationId) {
            throw new BadRequestException(
              'entitlementAllocationId does not match the given examinationId.',
            );
          }
        }
        if (dto.campaignId) {
          const campaign = await tx.corporateCampaign.findUnique({ where: { id: dto.campaignId } });
          if (!campaign || campaign.corporateId !== corporateId) {
            throw new NotFoundException('Campaign not found.');
          }
        }
        return row;
      },
    );

    let enrollmentId: string | undefined;
    if (dto.assignmentType === 'examination') {
      const enrollment = await this.enrollments.enroll(
        employee.userId,
        dto.examinationId!,
        'purchase',
      );
      enrollmentId = enrollment.id;
    }

    try {
      const assignment = await this.tenantContext.withTenantContext(
        { userId: actorUserId, corporateId },
        async (tx) => {
          const created = await tx.employeeTrainingAssignment.create({
            data: {
              corporateId,
              employeeId: dto.employeeId,
              departmentIdSnapshot: employee.departmentId,
              campaignId: dto.campaignId,
              assignmentType: dto.assignmentType,
              examinationId: dto.examinationId,
              certificationId: dto.certificationId,
              entitlementAllocationId: dto.entitlementAllocationId,
              assignedByUserId: actorUserId,
              dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
              enrollmentId,
            },
          });
          if (dto.entitlementAllocationId) {
            await this.allocations.consume(tx, {
              allocationId: dto.entitlementAllocationId,
              actorUserId,
              employeeId: dto.employeeId,
              assignmentId: created.id,
            });
          }
          return created;
        },
      );

      await this.audit.record({
        actorUserId,
        action: 'corporate.assignment.create',
        targetType: 'employee_training_assignment',
        targetId: assignment.id,
        corporateId,
        metadata: { employeeId: dto.employeeId, assignmentType: dto.assignmentType },
      });

      await this.notifications.send({
        recipientUserId: employee.userId,
        corporateId,
        eventType: 'corporate.training.assigned',
        payload: { assignmentType: dto.assignmentType },
        referenceType: 'employee_training_assignment',
        referenceId: assignment.id,
      });
      await this.webhooks.dispatch({
        corporateId,
        eventType: 'corporate.training.assigned',
        payload: { assignmentId: assignment.id, assignmentType: dto.assignmentType },
      });

      return assignment;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'An active training assignment for this employee and examination already exists.',
        );
      }
      throw error;
    }
  }

  async list(
    actorUserId: string,
    corporateId: string,
    query: PaginationQueryDto & {
      employeeId?: string;
      campaignId?: string;
      status?: TrainingAssignmentStatus;
    },
  ) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const where: Prisma.EmployeeTrainingAssignmentWhereInput = {
          corporateId,
          ...(query.employeeId ? { employeeId: query.employeeId } : {}),
          ...(query.campaignId ? { campaignId: query.campaignId } : {}),
          ...(query.status ? { status: query.status } : {}),
        };
        const [data, total] = await Promise.all([
          tx.employeeTrainingAssignment.findMany({
            where,
            skip,
            take,
            orderBy: { assignedAt: 'desc' },
          }),
          tx.employeeTrainingAssignment.count({ where }),
        ]);
        return paginate(data, total, query);
      },
    );
  }

  async getById(actorUserId: string, corporateId: string, assignmentId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, corporateId }, (tx) =>
      this.requireAssignment(tx, corporateId, assignmentId),
    );
  }

  async cancel(
    actorUserId: string,
    corporateId: string,
    assignmentId: string,
    reason?: string,
  ): Promise<EmployeeTrainingAssignment> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const assignment = await this.requireAssignment(tx, corporateId, assignmentId);
        if (assignment.status === 'completed' || assignment.status === 'cancelled') {
          throw new BadRequestException(
            `Cannot cancel an assignment whose current status is "${assignment.status}".`,
          );
        }
        const result = await tx.employeeTrainingAssignment.update({
          where: { id: assignmentId },
          data: { status: 'cancelled', cancelledAt: new Date(), cancelReason: reason },
        });
        if (assignment.entitlementAllocationId) {
          await this.allocations.release(tx, {
            allocationId: assignment.entitlementAllocationId,
            actorUserId,
            employeeId: assignment.employeeId,
            assignmentId: assignment.id,
          });
        }
        return result;
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'corporate.assignment.cancel',
      targetType: 'employee_training_assignment',
      targetId: assignmentId,
      corporateId,
      metadata: { reason },
    });

    return updated;
  }

  private async requireAssignment(
    tx: Prisma.TransactionClient,
    corporateId: string,
    assignmentId: string,
  ): Promise<EmployeeTrainingAssignment> {
    const assignment = await tx.employeeTrainingAssignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment || assignment.corporateId !== corporateId) {
      throw new NotFoundException('Training assignment not found.');
    }
    return assignment;
  }
}
