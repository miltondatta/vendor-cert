import { Injectable, NotFoundException } from '@nestjs/common';
import type { CertificationTemplate } from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TemplateSharedQueries } from './template-shared-queries.service';

export const INDEPENDENCE_NOTICE =
  'This is an independent description of the exam’s structure. It is not issued, endorsed or approved by the certification authority.';

/**
 * Task 2.12 — what Academies may browse: official templates with a published
 * version, and that version only. Reads through `TenantPrismaService`, where
 * row-level security already hides everything unreleased, and returns named
 * fields only: who wrote, verified or published a version, quotations and
 * internal notes stay with the platform (API design doc §6).
 */
@Injectable()
export class TemplateCatalogueService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly shared: TemplateSharedQueries,
  ) {}

  async listPublished(query: PaginationQueryDto) {
    const published = await this.tenantPrisma.certificationTemplateVersion.findMany({
      where: { academyId: null, status: 'published' },
    });
    const versionOf = new Map(published.map((v) => [v.templateId, v]));
    const where = {
      kind: 'official' as const,
      status: 'active' as const,
      id: { in: [...versionOf.keys()] },
    };
    const { skip, take } = paginationArgs(query);
    const [templates, total] = await Promise.all([
      this.tenantPrisma.certificationTemplate.findMany({
        where,
        skip,
        take,
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
      }),
      this.tenantPrisma.certificationTemplate.count({ where }),
    ]);
    const identities = await this.identitiesOf(templates);
    const rows = templates.map((t, i) => {
      const v = versionOf.get(t.id)!;
      return {
        ...identities[i]!,
        versionNumber: v.versionNumber,
        effectiveFrom: v.effectiveFrom ?? null,
        totalQuestions: v.totalQuestions ?? null,
        durationMinutes: v.durationMinutes ?? null,
      };
    });
    return paginate(rows, total, query);
  }

  async getPublished(templateId: string) {
    const [template, v] = await Promise.all([
      this.tenantPrisma.certificationTemplate.findFirst({
        where: { id: templateId, kind: 'official', status: 'active' },
      }),
      this.tenantPrisma.certificationTemplateVersion.findFirst({
        where: { templateId, academyId: null, status: 'published' },
      }),
    ]);
    if (!template || !v) throw new NotFoundException('Certification template not found.');
    const [[identity], structure] = await Promise.all([
      this.identitiesOf([template]),
      this.shared.structure(v.id, this.tenantPrisma),
    ]);
    return {
      ...identity!,
      independenceNotice: INDEPENDENCE_NOTICE,
      version: {
        id: v.id,
        versionNumber: v.versionNumber,
        label: v.label ?? null,
        status: v.status,
        changeSummary: v.changeSummary ?? null,
        effectiveFrom: v.effectiveFrom ?? null,
        lastVerifiedOn: v.lastVerifiedOn ?? null,
        totalQuestions: v.totalQuestions ?? null,
        totalMarks: v.totalMarks ?? null,
        minQuestions: v.minQuestions ?? null,
        maxQuestions: v.maxQuestions ?? null,
        scoredQuestions: v.scoredQuestions ?? null,
        unscoredQuestions: v.unscoredQuestions ?? null,
        durationMinutes: v.durationMinutes ?? null,
        sectionCount: v.sectionCount ?? null,
        questionTypes: v.questionTypes ?? [],
        deliveryMode: v.deliveryMode ?? null,
        languages: v.languages ?? [],
        navigationMode: v.navigationMode ?? null,
        allowBreaks: v.allowBreaks ?? null,
        scoringMethod: v.scoringMethod ?? null,
        passingScore: v.passingScore ?? null,
        passingScoreUnit: v.passingScoreUnit ?? null,
        negativeMarkingEnabled: v.negativeMarkingEnabled ?? null,
        negativeMarkingFraction: v.negativeMarkingFraction ?? null,
        partialCreditAllowed: v.partialCreditAllowed ?? null,
        fields: v.frozenFields ?? {},
        sources: v.frozenSources ?? [],
      },
      ...structure,
    };
  }

  private async identitiesOf(templates: CertificationTemplate[]) {
    const ids = (pick: (t: CertificationTemplate) => string | null) => ({
      where: { id: { in: templates.map(pick).filter((id): id is string => !!id) } },
    });
    const [exams, certifications, authorities] = await Promise.all([
      this.tenantPrisma.certificationExam.findMany(ids((t) => t.certificationExamId)),
      this.tenantPrisma.certification.findMany(ids((t) => t.certificationId)),
      this.tenantPrisma.certificationAuthority.findMany(ids((t) => t.authorityId)),
    ]);
    return templates.map((t) => {
      const exam = exams.find((e) => e.id === t.certificationExamId);
      return {
        id: t.id,
        code: t.code ?? null,
        title: t.title,
        authorityName: authorities.find((a) => a.id === t.authorityId)?.name ?? null,
        certificationName: certifications.find((c) => c.id === t.certificationId)?.name ?? null,
        examName: exam?.name ?? null,
        examCode: exam?.code ?? null,
      };
    });
  }
}
