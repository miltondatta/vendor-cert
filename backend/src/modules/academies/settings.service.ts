import { Injectable } from '@nestjs/common';
import type { AcademySettings, Prisma } from '@prisma/client';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import type { UpdateSettingsDto } from './dto/update-settings.dto';

/**
 * Brief §11. `academy_settings` is RLS-protected (schema.prisma /
 * migration doc comments), so every read/write goes through
 * `TenantContextService.withTenantContext`. A row is lazily created with
 * column defaults on first read/write rather than at academy-creation
 * time, so every already-existing academy (from before this milestone)
 * gets sensible settings without a backfill migration.
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async get(actorUserId: string, academyId: string): Promise<AcademySettings> {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      this.getOrCreate(tx, academyId),
    );
  }

  async update(
    actorUserId: string,
    academyId: string,
    dto: UpdateSettingsDto,
  ): Promise<AcademySettings> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        await this.getOrCreate(tx, academyId);
        return tx.academySettings.update({
          where: { academyId },
          data: { ...dto, preferences: dto.preferences as Prisma.InputJsonValue | undefined },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'academy.settings.update',
      targetType: 'academy',
      targetId: academyId,
      academyId,
      metadata: { fields: Object.keys(dto) },
    });

    return updated;
  }

  private async getOrCreate(
    tx: Prisma.TransactionClient,
    academyId: string,
  ): Promise<AcademySettings> {
    const existing = await tx.academySettings.findUnique({ where: { academyId } });
    if (existing) return existing;
    return tx.academySettings.create({ data: { academyId } });
  }
}
