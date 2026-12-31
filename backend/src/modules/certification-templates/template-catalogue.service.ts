import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  Certification,
  CertificationAuthority,
  CertificationExam,
  CertificationTemplate,
  CertificationTemplateVersion,
  Prisma,
  TemplateVersionStatus,
} from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { CatalogueQueryDto } from './dto/catalogue-query.dto';
import { examDetailsOf } from './template-fields';
import { TemplateSharedQueries } from './template-shared-queries.service';

export const INDEPENDENCE_NOTICE =
  'This is an independent description of the exam’s structure. It is not issued, endorsed or approved by the certification authority.';

/** What row-level security shows an Academy. Only `published` can be selected. */
const RELEASED: TemplateVersionStatus[] = ['published', 'superseded', 'retired', 'suspended'];

interface Context {
  exam?: CertificationExam;
  certification?: Certification;
  authority?: CertificationAuthority;
  categoryName: string | null;
}

/**
 * Why a new examination cannot be based on this version, or null. Worked out
 * when asked, so a late background job cannot offer the wrong version
 * (target database design §6).
 */
export function selectionBlocker(
  version: Pick<CertificationTemplateVersion, 'status' | 'effectiveFrom' | 'effectiveTo'>,
  { exam, certification, authority }: Omit<Context, 'categoryName'>,
  now = new Date(),
): string | null {
  if (version.status === 'superseded') return 'A newer version has replaced this one.';
  if (version.status === 'suspended') return 'The platform has suspended this version.';
  if (version.status !== 'published') return 'This version is no longer published.';
  if (version.effectiveFrom && version.effectiveFrom > now) {
    return 'This version is not in effect yet.';
  }
  if (version.effectiveTo && version.effectiveTo <= now) {
    return 'This version is no longer in effect.';
  }
  if (!exam || exam.status === 'retired' || (exam.retiresOn && exam.retiresOn <= now)) {
    return 'The certification exam has been retired.';
  }
  if (certification?.status !== 'active') return 'The certification is not active.';
  if (authority && authority.status !== 'active') {
    return 'The certification authority is not active.';
  }
  return null;
}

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

  async listPublished(query: CatalogueQueryDto) {
    let published = await this.published();
    if (query.domain) {
      const domains = await this.tenantPrisma.templateDomain.findMany({
        where: { name: query.domain, templateVersionId: { in: published.map((v) => v.id) } },
      });
      const having = new Set(domains.map((d) => d.templateVersionId));
      published = published.filter((v) => having.has(v.id));
    }
    const versionOf = new Map(published.map((v) => [v.templateId, v]));
    const text = query.q?.trim()
      ? { contains: query.q.trim(), mode: 'insensitive' as const }
      : undefined;
    const where: Prisma.CertificationTemplateWhereInput = {
      kind: 'official',
      status: 'active',
      id: { in: [...versionOf.keys()] },
      ...(query.authorityId ? { authorityId: query.authorityId } : {}),
      ...(query.certificationId ? { certificationId: query.certificationId } : {}),
      ...(query.categoryId ? { certification: { is: { categoryId: query.categoryId } } } : {}),
      ...(text ? { OR: [{ title: text }, { code: text }] } : {}),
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
    const contexts = await this.contextsOf(templates);
    const rows = templates.map((t, i) => {
      const v = versionOf.get(t.id)!;
      const blocker = selectionBlocker(v, contexts[i]!);
      return {
        ...identityOf(t, contexts[i]!),
        versionNumber: v.versionNumber,
        effectiveFrom: v.effectiveFrom ?? null,
        totalQuestions: v.totalQuestions ?? null,
        durationMinutes: v.durationMinutes ?? null,
        selectable: !blocker,
        notSelectableReason: blocker,
      };
    });
    return paginate(rows, total, query);
  }

  /** Only values that lead to at least one published template. */
  async filters() {
    const published = await this.published();
    const templates = await this.tenantPrisma.certificationTemplate.findMany({
      where: {
        kind: 'official',
        status: 'active',
        id: { in: published.map((v) => v.templateId) },
      },
    });
    const shown = new Set(templates.map((t) => t.id));
    const [contexts, domains] = await Promise.all([
      this.contextsOf(templates),
      this.tenantPrisma.templateDomain.findMany({
        where: {
          templateVersionId: {
            in: published.filter((v) => shown.has(v.templateId)).map((v) => v.id),
          },
        },
      }),
    ]);
    const choices = (pairs: [string | null | undefined, string | null | undefined][]) =>
      [...new Map(pairs.flatMap(([id, name]) => (id && name ? [[id, name] as const] : [])))]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name));
    return {
      authorities: choices(contexts.map((c) => [c.authority?.id, c.authority?.name])),
      certifications: choices(contexts.map((c) => [c.certification?.id, c.certification?.name])),
      categories: choices(contexts.map((c) => [c.certification?.categoryId, c.categoryName])),
      domains: [...new Set(domains.map((d) => d.name))].sort((a, b) => a.localeCompare(b)),
    };
  }

  async getPublished(templateId: string) {
    const v = await this.tenantPrisma.certificationTemplateVersion.findFirst({
      where: { templateId, academyId: null, status: 'published' },
    });
    if (!v) throw new NotFoundException('Certification template not found.');
    const { released, blocker } = await this.read(templateId, v);
    return {
      ...released,
      // What can be chosen from. The database allows one published version per template.
      versions: [
        {
          id: v.id,
          versionNumber: v.versionNumber,
          label: v.label ?? null,
          effectiveFrom: v.effectiveFrom ?? null,
          effectiveTo: v.effectiveTo ?? null,
          selectable: !blocker,
          notSelectableReason: blocker,
        },
      ],
    };
  }

  /**
   * Exactly this version, for a new examination. Never a newer one in its
   * place. An unreleased version is answered like one that does not exist.
   */
  async requireSelectable(templateId: string, versionId: string) {
    const v = await this.tenantPrisma.certificationTemplateVersion.findFirst({
      where: { id: versionId, templateId, academyId: null },
    });
    if (!v || !RELEASED.includes(v.status)) {
      throw new NotFoundException('Certification template version not found.');
    }
    const { released, blocker } = await this.read(templateId, v);
    if (blocker) throw new ConflictException(`This template version cannot be used. ${blocker}`);
    return released;
  }

  /**
   * One released version whatever became of it, and what prevents a new
   * examination from it. `standIn` describes the template once the platform
   * has archived it, when Academies no longer see its title.
   */
  async released(versionId: string, standIn?: CertificationTemplate) {
    const v = await this.tenantPrisma.certificationTemplateVersion.findFirst({
      where: { id: versionId, academyId: null },
    });
    if (!v || !RELEASED.includes(v.status)) {
      throw new NotFoundException('Certification template version not found.');
    }
    return this.read(
      v.templateId,
      v,
      standIn && {
        ...standIn,
        id: v.templateId,
        code: null,
        title: 'Official template that is no longer in the library',
      },
    );
  }

  /** The versions of one official template that were ever released, newest first. */
  releasedVersions(templateId: string) {
    return this.tenantPrisma.certificationTemplateVersion.findMany({
      where: { templateId, academyId: null, status: { in: RELEASED } },
      orderBy: { versionNumber: 'desc' },
    });
  }

  private published() {
    return this.tenantPrisma.certificationTemplateVersion.findMany({
      where: { academyId: null, status: 'published' },
    });
  }

  private async read(
    templateId: string,
    v: CertificationTemplateVersion,
    standIn?: CertificationTemplate,
  ) {
    const template =
      (await this.tenantPrisma.certificationTemplate.findFirst({
        where: { id: templateId, kind: 'official', status: 'active' },
      })) ?? standIn;
    if (!template) throw new NotFoundException('Certification template not found.');
    const [[context], structure] = await Promise.all([
      this.contextsOf([template]),
      this.shared.structure(v.id, this.tenantPrisma),
    ]);
    const released = {
      ...identityOf(template, context!),
      independenceNotice: INDEPENDENCE_NOTICE,
      version: versionView(v),
      ...structure,
    };
    return { released, blocker: selectionBlocker(v, context!) };
  }

  /** For an Academy's own template, which has the same relations. */
  async identity(template: CertificationTemplate) {
    const [context] = await this.contextsOf([template]);
    return {
      ...identityOf(template, context!),
      certificationStatus: context!.certification?.status,
    };
  }

  private async contextsOf(templates: CertificationTemplate[]): Promise<Context[]> {
    const ids = (found: (string | null | undefined)[]) => ({
      where: { id: { in: [...new Set(found.filter((id): id is string => !!id))] } },
    });
    const [exams, certifications, authorities] = await Promise.all([
      this.tenantPrisma.certificationExam.findMany(
        ids(templates.map((t) => t.certificationExamId)),
      ),
      this.tenantPrisma.certification.findMany(ids(templates.map((t) => t.certificationId))),
      this.tenantPrisma.certificationAuthority.findMany(ids(templates.map((t) => t.authorityId))),
    ]);
    const categoryIds = ids(certifications.map((c) => c.categoryId));
    const categories = categoryIds.where.id.in.length
      ? await this.tenantPrisma.category.findMany(categoryIds)
      : [];
    return templates.map((t) => {
      const certification = certifications.find((c) => c.id === t.certificationId);
      return {
        exam: exams.find((e) => e.id === t.certificationExamId),
        certification,
        authority: authorities.find((a) => a.id === t.authorityId),
        categoryName: categories.find((c) => c.id === certification?.categoryId)?.name ?? null,
      };
    });
  }
}

/** The named fields of a version that an Academy may see. */
export const versionView = (v: CertificationTemplateVersion) => ({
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
  examDetails: examDetailsOf(v),
  fields: v.frozenFields ?? {},
  sources: v.frozenSources ?? [],
});

const identityOf = (t: CertificationTemplate, c: Context) => ({
  id: t.id,
  code: t.code ?? null,
  title: t.title,
  authorityId: t.authorityId ?? null,
  authorityName: c.authority?.name ?? null,
  certificationId: t.certificationId ?? null,
  certificationName: c.certification?.name ?? null,
  categoryName: c.categoryName,
  examName: c.exam?.name ?? null,
  examCode: c.exam?.code ?? null,
});

/** One released version as an Academy sees it, and as an examination keeps it. */
export type ReleasedTemplate = Awaited<ReturnType<TemplateCatalogueService['requireSelectable']>>;

/** What an examination can be made from: an official version, or a published one of the Academy's own. */
export type UsableTemplate = ReleasedTemplate & {
  /** Only on an Academy's own template. */
  kind?: 'academy_custom' | 'academy_adapted';
  /** The official version an adapted template is based on. */
  basedOn?: ReleasedTemplate | null;
};
