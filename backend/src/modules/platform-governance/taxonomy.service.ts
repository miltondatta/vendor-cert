import { Injectable } from '@nestjs/common';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';

/**
 * Milestone 06 §7. Read-only in this milestone — the brief's own §13
 * endpoint list only asks for `GET /certification-categories` and
 * `GET /certification-levels`; no write endpoint is built here (see
 * `permissions.catalogue.ts`'s header note — `taxonomy.manage` stays
 * reserved, seeded but unused by any route, for whichever future
 * milestone adds taxonomy management). Both tables are global reference
 * data, no RLS, so a direct `TenantPrismaService` read is enough.
 */
@Injectable()
export class TaxonomyService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  async listCategories() {
    return this.tenantPrisma.category.findMany({
      where: { status: 'active', deletedAt: null },
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
      include: { industry: { select: { id: true, name: true, code: true } } },
    });
  }

  async listLevels() {
    return this.tenantPrisma.certificationLevel.findMany({
      where: { status: 'active' },
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
    });
  }
}
