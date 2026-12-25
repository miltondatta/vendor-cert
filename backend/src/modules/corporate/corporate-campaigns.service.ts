import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CampaignStatus, CorporateCampaign, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import type { CreateCampaignDto } from './dto/create-campaign.dto';
import type { UpdateCampaignDto } from './dto/update-campaign.dto';

/**
 * Brief §11: "not a full LMS" — a campaign is a named grouping of
 * target departments/employees against one optional certification goal,
 * with a status lifecycle; it holds no content of its own (brief's own
 * exclusion). Department/employee cross-tenant consistency is enforced
 * at the database level by the migration's own triggers.
 */
@Injectable()
export class CorporateCampaignsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async list(
    actorUserId: string,
    corporateId: string,
    query: PaginationQueryDto & { status?: CampaignStatus },
  ) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const where: Prisma.CorporateCampaignWhereInput = {
          corporateId,
          deletedAt: null,
          ...(query.status ? { status: query.status } : {}),
        };
        const [data, total] = await Promise.all([
          tx.corporateCampaign.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
          tx.corporateCampaign.count({ where }),
        ]);
        return paginate(data, total, query);
      },
    );
  }

  async getById(actorUserId: string, corporateId: string, campaignId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const campaign = await this.requireCampaign(tx, corporateId, campaignId);
        const [departments, employees] = await Promise.all([
          tx.campaignDepartment.findMany({ where: { campaignId }, include: { department: true } }),
          tx.campaignEmployee.findMany({ where: { campaignId }, include: { employee: true } }),
        ]);
        return { ...campaign, departments, employees };
      },
    );
  }

  async create(
    actorUserId: string,
    corporateId: string,
    dto: CreateCampaignDto,
  ): Promise<CorporateCampaign> {
    const campaign = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const created = await tx.corporateCampaign.create({
          data: {
            corporateId,
            code: dto.code,
            name: dto.name,
            description: dto.description,
            objective: dto.objective,
            targetCertificationId: dto.targetCertificationId,
            ownerUserId: actorUserId,
            startDate: dto.startDate ? new Date(dto.startDate) : undefined,
            endDate: dto.endDate ? new Date(dto.endDate) : undefined,
          },
        });
        if (dto.departmentIds?.length) {
          await tx.campaignDepartment.createMany({
            data: dto.departmentIds.map((departmentId) => ({
              campaignId: created.id,
              departmentId,
            })),
          });
        }
        if (dto.employeeIds?.length) {
          await tx.campaignEmployee.createMany({
            data: dto.employeeIds.map((employeeId) => ({ campaignId: created.id, employeeId })),
          });
        }
        return created;
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'corporate.campaign.create',
      targetType: 'corporate_campaign',
      targetId: campaign.id,
      corporateId,
      metadata: { code: dto.code },
    });

    return campaign;
  }

  async update(
    actorUserId: string,
    corporateId: string,
    campaignId: string,
    dto: UpdateCampaignDto,
  ): Promise<CorporateCampaign> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        await this.requireCampaign(tx, corporateId, campaignId);
        return tx.corporateCampaign.update({
          where: { id: campaignId },
          data: {
            name: dto.name,
            description: dto.description,
            objective: dto.objective,
            status: dto.status,
            startDate: dto.startDate ? new Date(dto.startDate) : undefined,
            endDate: dto.endDate ? new Date(dto.endDate) : undefined,
          },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'corporate.campaign.update',
      targetType: 'corporate_campaign',
      targetId: campaignId,
      corporateId,
      metadata: { fields: Object.keys(dto) },
    });

    return updated;
  }

  async addDepartment(
    actorUserId: string,
    corporateId: string,
    campaignId: string,
    departmentId: string,
  ) {
    await this.tenantContext.withTenantContext({ userId: actorUserId, corporateId }, async (tx) => {
      await this.requireCampaign(tx, corporateId, campaignId);
      await tx.campaignDepartment.upsert({
        where: { campaignId_departmentId: { campaignId, departmentId } },
        create: { campaignId, departmentId },
        update: {},
      });
    });
    await this.audit.record({
      actorUserId,
      action: 'corporate.campaign.department.add',
      targetType: 'corporate_campaign',
      targetId: campaignId,
      corporateId,
      metadata: { departmentId },
    });
  }

  async addEmployee(
    actorUserId: string,
    corporateId: string,
    campaignId: string,
    employeeId: string,
  ) {
    await this.tenantContext.withTenantContext({ userId: actorUserId, corporateId }, async (tx) => {
      await this.requireCampaign(tx, corporateId, campaignId);
      await tx.campaignEmployee.upsert({
        where: { campaignId_employeeId: { campaignId, employeeId } },
        create: { campaignId, employeeId },
        update: { status: 'assigned' },
      });
    });
    await this.audit.record({
      actorUserId,
      action: 'corporate.campaign.employee.add',
      targetType: 'corporate_campaign',
      targetId: campaignId,
      corporateId,
      metadata: { employeeId },
    });
  }

  async removeEmployee(
    actorUserId: string,
    corporateId: string,
    campaignId: string,
    employeeId: string,
  ) {
    await this.tenantContext.withTenantContext({ userId: actorUserId, corporateId }, async (tx) => {
      await this.requireCampaign(tx, corporateId, campaignId);
      await tx.campaignEmployee.update({
        where: { campaignId_employeeId: { campaignId, employeeId } },
        data: { status: 'cancelled' },
      });
    });
  }

  async cancel(actorUserId: string, corporateId: string, campaignId: string, reason?: string) {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const campaign = await this.requireCampaign(tx, corporateId, campaignId);
        if (campaign.status === 'completed' || campaign.status === 'cancelled') {
          throw new BadRequestException(
            `Cannot cancel a campaign whose current status is "${campaign.status}".`,
          );
        }
        return tx.corporateCampaign.update({
          where: { id: campaignId },
          data: { status: 'cancelled' },
        });
      },
    );
    await this.audit.record({
      actorUserId,
      action: 'corporate.campaign.cancel',
      targetType: 'corporate_campaign',
      targetId: campaignId,
      corporateId,
      metadata: { reason },
    });
    return updated;
  }

  private async requireCampaign(
    tx: Prisma.TransactionClient,
    corporateId: string,
    campaignId: string,
  ): Promise<CorporateCampaign> {
    const campaign = await tx.corporateCampaign.findUnique({ where: { id: campaignId } });
    if (!campaign || campaign.corporateId !== corporateId || campaign.deletedAt) {
      throw new NotFoundException('Campaign not found.');
    }
    return campaign;
  }
}
