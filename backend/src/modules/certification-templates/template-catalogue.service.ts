import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';

/**
 * Task 2.12 — Academy read access to published official templates only.
 * Uses `TenantPrismaService` (RLS, `app_user`): the migration's own
 * `certification_templates`/`certification_template_versions` policies
 * already restrict what this role can see to `kind='official' AND
 * status='active'` templates and their released versions, so an Academy
 * cannot see a draft or an in-review template even if this service had a
 * bug — enforced in the database, not just by this code (brief Task 2.12:
 * "enforced in the backend not just the UI").
 */
@Injectable()
export class TemplateCatalogueService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  async listPublished(query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.tenantPrisma.certificationTemplate.findMany({ skip, take, orderBy: { title: 'asc' } }),
      this.tenantPrisma.certificationTemplate.count({}),
    ]);
    return paginate(data, total, query);
  }

  async getPublished(templateId: string) {
    const template = await this.tenantPrisma.certificationTemplate.findFirst({
      where: { id: templateId },
    });
    if (!template) throw new NotFoundException('Certification template not found.');

    const version = await this.tenantPrisma.certificationTemplateVersion.findFirst({
      where: { templateId, status: 'published' },
    });
    if (!version) {
      return { ...template, version: null, domains: [], sections: [] };
    }
    const [domains, sections] = await Promise.all([
      this.tenantPrisma.templateDomain.findMany({ where: { templateVersionId: version.id } }),
      this.tenantPrisma.templateSection.findMany({ where: { templateVersionId: version.id } }),
    ]);
    const domainIds = domains.map((d) => d.id);
    const topics = domainIds.length
      ? await this.tenantPrisma.templateTopic.findMany({ where: { domainId: { in: domainIds } } })
      : [];
    return {
      ...template,
      version,
      domains: domains.map((d) => ({ ...d, topics: topics.filter((t) => t.domainId === d.id) })),
      sections,
    };
  }
}
