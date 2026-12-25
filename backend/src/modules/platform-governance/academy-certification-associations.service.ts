import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AcademyCertificationAssociation, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import type { OfferingMetadataDto } from './dto/offering-metadata.dto';

/**
 * Milestone 06 §10 — a new entity (no "Academy certification association"
 * exists anywhere in the approved design docs to literally reuse; see
 * schema.prisma's doc comment on `AcademyCertificationAssociation` and
 * MILESTONE_06_REPORT.md §1). Declares that an Academy offers preparation
 * for an existing *platform-owned* certification — never ownership,
 * never write access to the Certification/Authority row itself.
 *
 * Audit `targetId` is always the **certification id**, not the
 * association row's own id: `remove()` is a real hard delete (§10
 * distinguishes "deactivate" from "remove ... where permitted"), so a
 * key tied to the row's own lifetime could not be used to retrieve
 * history after removal — the certification id is stable regardless.
 */
@Injectable()
export class AcademyCertificationAssociationsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async list(actorUserId: string, academyId: string, query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const where = { academyId };
      const [data, total] = await Promise.all([
        tx.academyCertificationAssociation.findMany({
          where,
          skip,
          take,
          orderBy: { createdAt: 'desc' },
          include: {
            certification: {
              select: { id: true, name: true, code: true, status: true, authorityId: true },
            },
          },
        }),
        tx.academyCertificationAssociation.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  async getById(
    actorUserId: string,
    academyId: string,
    certificationId: string,
  ): Promise<AcademyCertificationAssociation> {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      this.requireAssociation(tx, academyId, certificationId),
    );
  }

  async history(actorUserId: string, academyId: string, certificationId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      tx.auditLog.findMany({
        where: {
          academyId,
          targetType: 'academy_certification_association',
          targetId: certificationId,
        },
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  async associate(
    actorUserId: string,
    academyId: string,
    certificationId: string,
    dto: OfferingMetadataDto,
  ): Promise<AcademyCertificationAssociation> {
    const association = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const certification = await tx.certification.findFirst({
          where: { id: certificationId, ownerType: 'platform' },
        });
        if (!certification) {
          throw new BadRequestException(
            'certificationId must reference an existing platform-owned certification.',
          );
        }
        const existing = await tx.academyCertificationAssociation.findUnique({
          where: { academyId_certificationId: { academyId, certificationId } },
        });
        if (existing) {
          throw new ConflictException(
            'This Academy is already associated with this certification.',
          );
        }
        return tx.academyCertificationAssociation.create({
          data: { academyId, certificationId, createdByUserId: actorUserId, ...dto },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'academy_certification_association.create',
      targetType: 'academy_certification_association',
      targetId: certificationId,
      academyId,
    });
    return association;
  }

  async updateMetadata(
    actorUserId: string,
    academyId: string,
    certificationId: string,
    dto: OfferingMetadataDto,
  ): Promise<AcademyCertificationAssociation> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        await this.requireAssociation(tx, academyId, certificationId);
        return tx.academyCertificationAssociation.update({
          where: { academyId_certificationId: { academyId, certificationId } },
          data: { ...dto },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'academy_certification_association.update',
      targetType: 'academy_certification_association',
      targetId: certificationId,
      academyId,
      metadata: { fields: Object.keys(dto) },
    });
    return updated;
  }

  async setStatus(
    actorUserId: string,
    academyId: string,
    certificationId: string,
    action: 'deactivate' | 'reactivate',
  ): Promise<AcademyCertificationAssociation> {
    const transitions = {
      deactivate: { from: 'active' as const, to: 'inactive' as const },
      reactivate: { from: 'inactive' as const, to: 'active' as const },
    };
    const transition = transitions[action];

    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const association = await this.requireAssociation(tx, academyId, certificationId);
        if (association.status !== transition.from) {
          throw new BadRequestException(
            `Cannot ${action} an association whose current status is "${association.status}".`,
          );
        }
        return tx.academyCertificationAssociation.update({
          where: { academyId_certificationId: { academyId, certificationId } },
          data: { status: transition.to },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: `academy_certification_association.${action}`,
      targetType: 'academy_certification_association',
      targetId: certificationId,
      academyId,
    });
    return updated;
  }

  /** §10: "Remove an association where permitted" — a real delete, distinct from `deactivate` above; see this class's own doc comment for why audit history still survives it. */
  async remove(actorUserId: string, academyId: string, certificationId: string): Promise<void> {
    await this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await this.requireAssociation(tx, academyId, certificationId);
      await tx.academyCertificationAssociation.delete({
        where: { academyId_certificationId: { academyId, certificationId } },
      });
    });

    await this.audit.record({
      actorUserId,
      action: 'academy_certification_association.remove',
      targetType: 'academy_certification_association',
      targetId: certificationId,
      academyId,
    });
  }

  private async requireAssociation(
    tx: Prisma.TransactionClient,
    academyId: string,
    certificationId: string,
  ): Promise<AcademyCertificationAssociation> {
    const association = await tx.academyCertificationAssociation.findUnique({
      where: { academyId_certificationId: { academyId, certificationId } },
    });
    if (!association) throw new NotFoundException('Association not found.');
    return association;
  }
}
