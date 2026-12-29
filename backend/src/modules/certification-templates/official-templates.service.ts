import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CertificationTemplate, CertificationTemplateVersion } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AuditService } from '../audit/audit.service';
import type { CreateTemplateDto } from './dto/create-template.dto';
import type { TemplateQueryDto } from './dto/template-query.dto';
import type { UpdateTemplateVersionDto } from './dto/update-template-version.dto';
import { TemplateSharedQueries } from './template-shared-queries.service';

/**
 * Task 2.2/2.3/2.4/2.5 — "Official template service: Create, edit drafts,
 * new version, compare." Only ever writes `kind = 'official'` rows (Task
 * 2.1's own module split keeps Academy custom/adapted templates, which
 * this phase never builds, out of this service entirely). All writes go
 * through `AdminPrismaService`: there is no Academy write path for an
 * official template at all (security doc §5), so unlike
 * `CertificationExamsService` there is no `TenantPrismaService` half to
 * this.
 */
@Injectable()
export class OfficialTemplatesService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly shared: TemplateSharedQueries,
  ) {}

  async list(query: TemplateQueryDto) {
    const where: Record<string, unknown> = { kind: 'official' };
    if (query.status) where.status = query.status;
    if (query.certificationId) where.certificationId = query.certificationId;
    if (query.authorityId) where.authorityId = query.authorityId;

    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.certificationTemplate.findMany({
        where,
        skip,
        take,
        orderBy: { title: 'asc' },
      }),
      this.admin.certificationTemplate.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getById(templateId: string) {
    const template = await this.shared.getTemplateOrThrow(templateId);
    const versions = await this.admin.certificationTemplateVersion.findMany({
      where: { templateId },
      orderBy: { versionNumber: 'desc' },
    });
    return { ...template, versions };
  }

  async getVersionById(templateId: string, versionId: string) {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    const [domains, sections, fieldRecords, contributors, reviews] = await Promise.all([
      this.admin.templateDomain.findMany({ where: { templateVersionId: versionId } }),
      this.admin.templateSection.findMany({ where: { templateVersionId: versionId } }),
      this.admin.templateFieldRecord.findMany({ where: { templateVersionId: versionId } }),
      this.admin.templateVersionContributor.findMany({ where: { templateVersionId: versionId } }),
      this.admin.templateReview.findMany({ where: { templateVersionId: versionId } }),
    ]);
    const domainIds = domains.map((d) => d.id);
    const topics = domainIds.length
      ? await this.admin.templateTopic.findMany({ where: { domainId: { in: domainIds } } })
      : [];
    const fieldRecordIds = fieldRecords.map((f) => f.id);
    const evidence = fieldRecordIds.length
      ? await this.admin.templateFieldEvidence.findMany({
          where: { fieldRecordId: { in: fieldRecordIds } },
        })
      : [];
    return {
      ...version,
      domains: domains.map((d) => ({ ...d, topics: topics.filter((t) => t.domainId === d.id) })),
      sections,
      fieldRecords: fieldRecords.map((f) => ({
        ...f,
        evidence: evidence.filter((e) => e.fieldRecordId === f.id),
      })),
      contributors,
      reviews,
    };
  }

  async create(
    actorUserId: string,
    dto: CreateTemplateDto,
  ): Promise<CertificationTemplate & { versions: CertificationTemplateVersion[] }> {
    const exam = await this.admin.certificationExam.findFirst({
      where: { id: dto.certificationExamId },
    });
    if (!exam) throw new NotFoundException('Certification exam not found.');

    const existing = await this.admin.certificationTemplate.findFirst({
      where: { certificationExamId: exam.id, kind: 'official' },
    });
    if (existing) {
      throw new ConflictException('This exam already has an official template.');
    }

    const result = await this.admin.$transaction(async (tx) => {
      const template = await tx.certificationTemplate.create({
        data: {
          kind: 'official',
          certificationExamId: exam.id,
          certificationId: exam.certificationId,
          authorityId: exam.authorityId,
          title: dto.title,
          createdByUserId: actorUserId,
        },
      });
      const version = await tx.certificationTemplateVersion.create({
        data: {
          templateId: template.id,
          versionNumber: 1,
          status: 'draft',
          revisionCounter: 0,
          createdByUserId: actorUserId,
        },
      });
      await this.shared.addContributor(tx, version.id, actorUserId, 'author');
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template.create',
        targetType: 'certification_template',
        targetId: template.id,
        metadata: { certificationExamId: exam.id, title: template.title, versionId: version.id },
      });
      return { template, version };
    });
    return { ...result.template, versions: [result.version] } as CertificationTemplate & {
      versions: CertificationTemplateVersion[];
    };
  }

  async createVersion(
    actorUserId: string,
    templateId: string,
    fromVersionId?: string,
  ): Promise<CertificationTemplateVersion> {
    await this.shared.getTemplateOrThrow(templateId);
    const source = fromVersionId
      ? await this.shared.getVersionOrThrow(templateId, fromVersionId)
      : await this.latestVersion(templateId);
    if (!source) throw new NotFoundException('No version exists to copy from.');

    const versionNumber = await this.shared.nextVersionNumber(templateId);
    const [domains, sections, fieldRecords] = await Promise.all([
      this.admin.templateDomain.findMany({ where: { templateVersionId: source.id } }),
      this.admin.templateSection.findMany({ where: { templateVersionId: source.id } }),
      this.admin.templateFieldRecord.findMany({ where: { templateVersionId: source.id } }),
    ]);
    const domainIds = domains.map((d) => d.id);
    const topics = domainIds.length
      ? await this.admin.templateTopic.findMany({ where: { domainId: { in: domainIds } } })
      : [];

    return this.admin.$transaction(async (tx) => {
      const version = await tx.certificationTemplateVersion.create({
        data: {
          templateId,
          versionNumber,
          status: 'draft',
          revisionCounter: 0,
          copiedFromVersionId: source.id,
          createdByUserId: actorUserId,
          totalQuestions: source.totalQuestions,
          minQuestions: source.minQuestions,
          maxQuestions: source.maxQuestions,
          scoredQuestions: source.scoredQuestions,
          unscoredQuestions: source.unscoredQuestions,
          durationMinutes: source.durationMinutes,
          sectionCount: source.sectionCount,
          questionTypes: source.questionTypes,
          deliveryMode: source.deliveryMode,
          languages: source.languages,
          navigationMode: source.navigationMode,
          allowBreaks: source.allowBreaks,
          scoringMethod: source.scoringMethod,
          passingScore: source.passingScore,
          passingScoreUnit: source.passingScoreUnit,
          negativeMarkingEnabled: source.negativeMarkingEnabled,
          negativeMarkingFraction: source.negativeMarkingFraction,
          partialCreditAllowed: source.partialCreditAllowed,
          frozenSources: source.frozenSources ?? undefined,
        },
      });
      for (const domain of domains) {
        const newDomain = await tx.templateDomain.create({
          data: {
            templateVersionId: version.id,
            domainKey: domain.domainKey,
            code: domain.code,
            name: domain.name,
            description: domain.description,
            order: domain.order,
            weightPct: domain.weightPct ?? undefined,
            weightMinPct: domain.weightMinPct ?? undefined,
            weightMaxPct: domain.weightMaxPct ?? undefined,
            officialQuestionCount: domain.officialQuestionCount,
            suggestedMockCount: domain.suggestedMockCount,
          },
        });
        for (const topic of topics.filter((t) => t.domainId === domain.id)) {
          await tx.templateTopic.create({
            data: {
              domainId: newDomain.id,
              code: topic.code,
              title: topic.title,
              description: topic.description,
              order: topic.order,
            },
          });
        }
      }
      for (const section of sections) {
        await tx.templateSection.create({
          data: {
            templateVersionId: version.id,
            name: section.name,
            order: section.order,
            durationMinutes: section.durationMinutes,
            questionCount: section.questionCount,
          },
        });
      }
      for (const field of fieldRecords) {
        await tx.templateFieldRecord.create({
          data: {
            templateVersionId: version.id,
            fieldPath: field.fieldPath,
            state: field.state,
            origin: field.origin,
            verification: 'unverified',
            note: field.note,
          },
        });
      }
      await this.shared.addContributor(tx, version.id, actorUserId, 'author');
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.create',
        targetType: 'certification_template_version',
        targetId: version.id,
        metadata: { templateId, copiedFromVersionId: source.id, versionNumber },
      });
      return version;
    });
  }

  async updateVersion(
    actorUserId: string,
    templateId: string,
    versionId: string,
    dto: UpdateTemplateVersionDto,
  ): Promise<CertificationTemplateVersion> {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    if (version.status !== 'draft') {
      throw new ConflictException(
        `Cannot edit a version whose status is "${version.status}". Create a new draft instead.`,
      );
    }
    if (version.revisionCounter !== dto.revision) {
      throw new ConflictException(
        'This version changed since you last read it. Reload and try again.',
      );
    }

    return this.admin.$transaction(async (tx) => {
      const { domains, sections, revision: _revision, ...rest } = dto;
      const updated = await tx.certificationTemplateVersion.update({
        where: { id: versionId },
        data: { ...rest, revisionCounter: { increment: 1 } },
      });

      if (domains) {
        const existingDomains = await tx.templateDomain.findMany({
          where: { templateVersionId: versionId },
        });
        for (const domain of existingDomains) {
          await tx.templateTopic.deleteMany({ where: { domainId: domain.id } });
        }
        await tx.templateDomain.deleteMany({ where: { templateVersionId: versionId } });
        for (const domain of domains) {
          const newDomain = await tx.templateDomain.create({
            data: {
              templateVersionId: versionId,
              domainKey: domain.domainKey,
              code: domain.code,
              name: domain.name,
              description: domain.description,
              order: domain.order,
              weightPct: domain.weightPct,
              weightMinPct: domain.weightMinPct,
              weightMaxPct: domain.weightMaxPct,
              officialQuestionCount: domain.officialQuestionCount,
              suggestedMockCount: domain.suggestedMockCount,
            },
          });
          for (const topic of domain.topics ?? []) {
            await tx.templateTopic.create({
              data: {
                domainId: newDomain.id,
                code: topic.code,
                title: topic.title,
                description: topic.description,
                order: topic.order,
              },
            });
          }
        }
      }

      if (sections) {
        await tx.templateSection.deleteMany({ where: { templateVersionId: versionId } });
        for (const section of sections) {
          await tx.templateSection.create({
            data: {
              templateVersionId: versionId,
              name: section.name,
              order: section.order,
              durationMinutes: section.durationMinutes,
              questionCount: section.questionCount,
            },
          });
        }
      }

      await this.shared.addContributor(tx, versionId, actorUserId, 'editor');
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.update',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { fields: Object.keys(rest), domainsReplaced: !!domains, sectionsReplaced: !!sections },
      });
      return updated;
    });
  }

  async compare(templateId: string, fromVersionId: string, toVersionId: string) {
    const [from, to] = await Promise.all([
      this.getVersionById(templateId, fromVersionId),
      this.getVersionById(templateId, toVersionId),
    ]);
    const scalarFields = [
      'label',
      'totalQuestions',
      'minQuestions',
      'maxQuestions',
      'scoredQuestions',
      'unscoredQuestions',
      'durationMinutes',
      'sectionCount',
      'deliveryMode',
      'navigationMode',
      'allowBreaks',
      'scoringMethod',
      'passingScore',
      'passingScoreUnit',
      'negativeMarkingEnabled',
      'negativeMarkingFraction',
      'partialCreditAllowed',
    ] as const;
    const changedFields = scalarFields.filter(
      (field) => JSON.stringify((from as Row)[field]) !== JSON.stringify((to as Row)[field]),
    );
    const fromDomainKeys = new Set(from.domains.map((d: Row) => d.domainKey));
    const toDomainKeys = new Set(to.domains.map((d: Row) => d.domainKey));
    return {
      changedFields,
      domainsAdded: [...toDomainKeys].filter((k) => !fromDomainKeys.has(k)),
      domainsRemoved: [...fromDomainKeys].filter((k) => !toDomainKeys.has(k)),
    };
  }

  private async latestVersion(templateId: string): Promise<CertificationTemplateVersion | null> {
    const versions = await this.admin.certificationTemplateVersion.findMany({
      where: { templateId },
    });
    if (versions.length === 0) return null;
    return versions.reduce((latest, v) => (v.versionNumber > latest.versionNumber ? v : latest));
  }
}

type Row = Record<string, unknown>;
