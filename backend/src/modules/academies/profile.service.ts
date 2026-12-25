import { Injectable, NotFoundException } from '@nestjs/common';
import type { Academy } from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { UpdateAcademyProfileDto } from './dto/update-academy-profile.dto';

const COMPLETION_FIELDS: readonly (keyof Academy)[] = [
  'name',
  'academyType',
  'description',
  'contactEmail',
  'contactPhone',
  'addressLine',
  'city',
  'country',
  'primaryContactName',
];

/**
 * Brief §6. `academies` carries no tenant-scoping column of its own and
 * is not RLS-protected (Milestone 03's schema header comment); reads and
 * writes go through the ordinary `TenantPrismaService` connection
 * directly, with no `withTenantContext` needed — the caller's membership
 * in *this exact* academyId was already verified by TenantGuard before
 * this service is ever reached, and PermissionGuard has already checked
 * `org.view`/`org.settings` for that exact academy. Using the privileged
 * `AdminPrismaService` here would be an unnecessary bypass for a read/
 * write that the ordinary connection already serves safely.
 */
@Injectable()
export class ProfileService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(academyId: string): Promise<Academy> {
    return this.getOrThrow(academyId);
  }

  async update(
    actorUserId: string,
    academyId: string,
    dto: UpdateAcademyProfileDto,
  ): Promise<Academy> {
    await this.getOrThrow(academyId);
    const updated = await this.tenantPrisma.academy.update({
      where: { id: academyId },
      data: { ...dto },
    });

    await this.audit.record({
      actorUserId,
      action: 'academy.profile.update',
      targetType: 'academy',
      targetId: academyId,
      academyId,
      metadata: { fields: Object.keys(dto) },
    });

    return updated;
  }

  async completion(academyId: string): Promise<{
    percentage: number;
    completedFields: string[];
    missingFields: string[];
  }> {
    const academy = await this.getOrThrow(academyId);
    const completedFields: string[] = [];
    const missingFields: string[] = [];
    for (const field of COMPLETION_FIELDS) {
      const value = academy[field];
      if (typeof value === 'string' && value.trim().length > 0) {
        completedFields.push(field);
      } else {
        missingFields.push(field);
      }
    }
    return {
      percentage: Math.round((completedFields.length / COMPLETION_FIELDS.length) * 100),
      completedFields,
      missingFields,
    };
  }

  private async getOrThrow(academyId: string): Promise<Academy> {
    const academy = await this.tenantPrisma.academy.findUnique({ where: { id: academyId } });
    if (!academy) {
      throw new NotFoundException('Academy not found.');
    }
    return academy;
  }
}
