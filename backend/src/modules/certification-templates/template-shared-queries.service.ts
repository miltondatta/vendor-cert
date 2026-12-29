import { Injectable, NotFoundException } from '@nestjs/common';
import type { CertificationTemplate, CertificationTemplateVersion, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';

/**
 * Lookups shared by `OfficialTemplateService` and `TemplateWorkflowService`.
 * Always queried by flat fields (`findFirst({ where: { a, b } })`), never a
 * Prisma compound-unique object (`findUnique({ where: { a_b: {...} } })`):
 * the unit tests run against `MemoryPrisma`, which only ever matches flat
 * `where` keys — the same convention Phase 1's services already settled on.
 */
@Injectable()
export class TemplateSharedQueries {
  constructor(private readonly admin: AdminPrismaService) {}

  async getTemplateOrThrow(templateId: string): Promise<CertificationTemplate> {
    const template = await this.admin.certificationTemplate.findFirst({
      where: { id: templateId },
    });
    if (!template) throw new NotFoundException('Certification template not found.');
    return template;
  }

  async getVersionOrThrow(
    templateId: string,
    versionId: string,
  ): Promise<CertificationTemplateVersion> {
    const version = await this.admin.certificationTemplateVersion.findFirst({
      where: { id: versionId, templateId },
    });
    if (!version) throw new NotFoundException('Template version not found.');
    return version;
  }

  async contributorIds(versionId: string): Promise<Set<string>> {
    const rows = await this.admin.templateVersionContributor.findMany({
      where: { templateVersionId: versionId },
    });
    return new Set(rows.map((row) => row.userId));
  }

  async addContributor(
    tx: Prisma.TransactionClient,
    versionId: string,
    userId: string,
    role?: string,
  ): Promise<void> {
    const existing = await tx.templateVersionContributor.findFirst({
      where: { templateVersionId: versionId, userId },
    });
    if (!existing) {
      await tx.templateVersionContributor.create({
        data: { templateVersionId: versionId, userId, role },
      });
    }
  }

  async nextVersionNumber(templateId: string): Promise<number> {
    const versions = await this.admin.certificationTemplateVersion.findMany({
      where: { templateId },
    });
    return versions.reduce((max, v) => Math.max(max, v.versionNumber), 0) + 1;
  }
}
