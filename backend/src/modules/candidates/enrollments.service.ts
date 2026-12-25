import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { EnrollmentSource, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { requireOwnEnrollment, requirePublishedExamination } from './candidate-access';
import { EligibilityService } from './eligibility.service';
import { AuditService } from '../audit/audit.service';

/**
 * Brief §9. `examinationVersionId` is pinned to whatever is currently
 * published at enroll time and never moves forward on its own (brief:
 * "Do not allow an enrollment to silently change to a newer examination
 * version") — if the exam republishes a new version later, this
 * enrollment still points at the version the candidate actually enrolled
 * against; a brand-new enrollment would be required to attempt a newer
 * one. The partial unique index (`enrollments_one_active_per_candidate_exam`,
 * migration `20261225071326`) is what actually stops a duplicate *active*
 * enrollment — `P2002` here is a defense-in-depth catch, not the primary
 * mechanism (a race between two concurrent enroll calls is resolved by
 * the database, not by this service's own read-then-write check).
 */
@Injectable()
export class EnrollmentsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly eligibility: EligibilityService,
    private readonly audit: AuditService,
  ) {}

  /**
   * `source` defaults to `'self'` (the ordinary candidate-initiated path);
   * Milestone 12's commerce fulfillment passes `'purchase'` after a
   * verified order-line payment (`OrderFulfillmentService`) — the
   * eligibility check and duplicate-active-enrollment guard are identical
   * either way, so a paying candidate is still subject to the Academy's
   * own subscription-level `exam_attempts` quota (Milestone 11), never a
   * bypass of it.
   */
  async enroll(candidateId: string, examinationId: string, source: EnrollmentSource = 'self') {
    await this.eligibility.assertEligible(candidateId, examinationId);

    try {
      const enrollment = await this.tenantContext.withTenantContext(
        { userId: candidateId },
        async (tx) => {
          const { examination, version } = await requirePublishedExamination(tx, examinationId);
          return tx.enrollment.create({
            data: {
              candidateId,
              examinationId,
              examinationVersionId: version.id,
              academyId: examination.academyId,
              source,
              status: 'active',
            },
          });
        },
      );

      await this.audit.record({
        actorUserId: candidateId,
        action: 'enrollment.create',
        targetType: 'enrollment',
        targetId: enrollment.id,
        academyId: enrollment.academyId,
        metadata: { examinationId, examinationVersionId: enrollment.examinationVersionId, source },
      });

      return enrollment;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An active enrollment for this examination already exists.');
      }
      throw error;
    }
  }

  async getById(candidateId: string, enrollmentId: string) {
    return this.tenantContext.withTenantContext({ userId: candidateId }, (tx) =>
      requireOwnEnrollment(tx, candidateId, enrollmentId),
    );
  }

  async list(candidateId: string, query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: candidateId }, async (tx) => {
      const where = { candidateId };
      const [data, total] = await Promise.all([
        tx.enrollment.findMany({ where, skip, take, orderBy: { enrolledAt: 'desc' } }),
        tx.enrollment.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  async cancel(candidateId: string, enrollmentId: string) {
    const updated = await this.tenantContext.withTenantContext(
      { userId: candidateId },
      async (tx) => {
        const enrollment = await requireOwnEnrollment(tx, candidateId, enrollmentId);
        if (enrollment.status !== 'active') {
          throw new BadRequestException(
            `Cannot cancel an enrollment that is "${enrollment.status}".`,
          );
        }
        return tx.enrollment.update({
          where: { id: enrollmentId },
          data: { status: 'cancelled', cancelledAt: new Date() },
        });
      },
    );

    await this.audit.record({
      actorUserId: candidateId,
      action: 'enrollment.cancel',
      targetType: 'enrollment',
      targetId: enrollmentId,
      academyId: updated.academyId,
    });

    return updated;
  }
}
