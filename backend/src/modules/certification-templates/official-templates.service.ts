import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CertificationTemplate, CertificationTemplateVersion, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { type AuditEntry, AuditService } from '../audit/audit.service';
import type { CreateTemplateDto } from './dto/create-template.dto';
import type { TemplateQueryDto } from './dto/template-query.dto';
import type { TemplateDomainInputDto, TemplateSectionInputDto } from './dto/template-structure.dto';
import type { UpdateTemplateVersionDto } from './dto/update-template-version.dto';
import { type Db, TemplateSharedQueries } from './template-shared-queries.service';
import { documentView } from './template-source-evidence.service';

const RELEASED = ['published', 'superseded', 'retired', 'suspended'];
const COMPARED = [
  'totalQuestions',
  'totalMarks',
  'minQuestions',
  'maxQuestions',
  'scoredQuestions',
  'unscoredQuestions',
  'durationMinutes',
  'sectionCount',
  'questionTypes',
  'deliveryMode',
  'languages',
  'navigationMode',
  'allowBreaks',
  'scoringMethod',
  'passingScore',
  'passingScoreUnit',
  'negativeMarkingEnabled',
  'negativeMarkingFraction',
  'partialCreditAllowed',
] as const;

/**
 * Task 2.2–2.5 — official templates: create, edit drafts, new version,
 * compare, archive. Only ever touches `kind = 'official'` rows, and always
 * through `AdminPrismaService`: an Academy has no write path to an official
 * template (security doc §5). Status changes belong to
 * `TemplateWorkflowService`.
 */
@Injectable()
export class OfficialTemplatesService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly shared: TemplateSharedQueries,
  ) {}

  async list(query: TemplateQueryDto) {
    const inStatus = query.versionStatus
      ? await this.admin.certificationTemplateVersion.findMany({
          where: { academyId: null, status: query.versionStatus },
          select: { templateId: true },
        })
      : null;
    const where = {
      kind: 'official' as const,
      status: query.status,
      certificationId: query.certificationId,
      authorityId: query.authorityId,
      ...(inStatus && { id: { in: inStatus.map((v) => v.templateId) } }),
    };
    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.certificationTemplate.findMany({
        where,
        skip,
        take,
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
      }),
      this.admin.certificationTemplate.count({ where }),
    ]);
    const versions = await this.admin.certificationTemplateVersion.findMany({
      where: { templateId: { in: data.map((t) => t.id) } },
      orderBy: { versionNumber: 'desc' },
    });
    const rows = data.map((template) => ({
      ...template,
      versions: versions
        .filter((v) => v.templateId === template.id)
        .map(({ id, versionNumber, status, submittedAt }) => ({
          id,
          versionNumber,
          status,
          submittedAt,
        })),
    }));
    return paginate(rows, total, query);
  }

  async getById(templateId: string) {
    const template = await this.shared.getTemplateOrThrow(templateId);
    const [versions, certification, exam, authority] = await Promise.all([
      this.admin.certificationTemplateVersion.findMany({
        where: { templateId },
        orderBy: { versionNumber: 'desc' },
      }),
      this.admin.certification.findFirst({ where: { id: template.certificationId ?? '' } }),
      this.admin.certificationExam.findFirst({ where: { id: template.certificationExamId ?? '' } }),
      this.admin.certificationAuthority.findFirst({ where: { id: template.authorityId ?? '' } }),
    ]);
    return {
      ...template,
      certificationName: certification?.name ?? null,
      examName: exam?.name ?? null,
      examCode: exam?.code ?? null,
      authorityName: authority?.name ?? null,
      versions,
    };
  }

  async getVersionById(templateId: string, versionId: string) {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    const [structure, fields, contributors, reviews] = await Promise.all([
      this.shared.structure(versionId, this.admin),
      this.shared.fields(versionId),
      this.admin.templateVersionContributor.findMany({ where: { templateVersionId: versionId } }),
      this.admin.templateReview.findMany({
        where: { templateVersionId: versionId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return {
      ...version,
      ...structure,
      fieldRecords: fields.map((f) => ({
        ...f,
        evidence: f.evidence.map(({ document, ...e }) => ({
          ...e,
          document: document ? documentView(document) : null,
        })),
      })),
      contributors,
      reviews,
      people: await this.shared.namesOf([
        version.verifiedByUserId,
        version.publishedByUserId,
        ...contributors.map((c) => c.userId),
        ...reviews.map((r) => r.actorUserId),
        ...fields.map((f) => f.verifiedByUserId),
      ]),
    };
  }

  /** The audit entries about one version and its template, newest first, refused attempts included. */
  async history(templateId: string, versionId: string) {
    await this.shared.getTemplateOrThrow(templateId);
    await this.shared.getVersionOrThrow(templateId, versionId);
    const entries = await this.admin.auditLog.findMany({
      where: { targetId: { in: [templateId, versionId] } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const names = await this.shared.namesOf(entries.map((e) => e.actorUserId));
    return entries.map((e) => ({
      id: e.id,
      action: e.action,
      actorName: (e.actorUserId && names[e.actorUserId]) || null,
      createdAt: e.createdAt,
      metadata: e.metadata ?? null,
    }));
  }

  async create(
    actorUserId: string,
    dto: CreateTemplateDto,
  ): Promise<CertificationTemplate & { versions: CertificationTemplateVersion[] }> {
    const exam = await this.admin.certificationExam.findFirst({
      where: { id: dto.certificationExamId },
    });
    if (!exam) throw new NotFoundException('Certification exam not found.');
    if (exam.academyId) {
      throw new BadRequestException(
        'This exam belongs to an Academy. Official templates are for the platform’s own certifications.',
      );
    }
    if (exam.status === 'retired') {
      throw new ConflictException('This certification exam is retired.');
    }
    const official = { kind: 'official' as const };
    if (
      await this.admin.certificationTemplate.findFirst({
        where: { ...official, certificationExamId: exam.id },
      })
    ) {
      throw new ConflictException('This exam already has an official template.');
    }
    const code = dto.code?.trim() || undefined;
    if (
      code &&
      (await this.admin.certificationTemplate.findFirst({ where: { ...official, code } }))
    ) {
      throw new ConflictException(`The code "${code}" is used by another official template.`);
    }

    return this.uniquely('This exam already has an official template, or the code is taken.', () =>
      this.admin.$transaction(async (tx) => {
        const template = await tx.certificationTemplate.create({
          data: {
            ...official,
            certificationExamId: exam.id,
            certificationId: exam.certificationId,
            authorityId: exam.authorityId,
            code,
            title: dto.title,
            status: 'active',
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
        return { ...template, versions: [version] };
      }),
    );
  }

  /** A new draft with the content, declarations and evidence of an existing version. */
  async createVersion(
    actorUserId: string,
    templateId: string,
    fromVersionId?: string,
  ): Promise<CertificationTemplateVersion> {
    return this.admin.$transaction(async (tx) => {
      const template = await this.shared.lockTemplate(tx, templateId);
      if (template.status === 'archived') {
        throw new ConflictException('This template is archived. Restore it first.');
      }
      const versions = await tx.certificationTemplateVersion.findMany({ where: { templateId } });
      const latest = versions.reduce((a, b) => (b.versionNumber > a.versionNumber ? b : a));
      const source = fromVersionId ? versions.find((v) => v.id === fromVersionId) : latest;
      if (!source) throw new NotFoundException('Template version not found.');

      const version = await tx.certificationTemplateVersion.create({
        data: {
          templateId,
          versionNumber: latest.versionNumber + 1,
          status: 'draft',
          revisionCounter: 0,
          copiedFromVersionId: source.id,
          createdByUserId: actorUserId,
          ...Object.fromEntries(COMPARED.map((field) => [field, source[field] ?? undefined])),
        },
      });
      const { domains, sections } = await this.shared.structure(source.id, tx);
      await this.writeDomains(tx, version.id, domains);
      await this.writeSections(tx, version.id, sections);
      for (const field of await this.shared.fields(source.id, tx)) {
        const copy = await tx.templateFieldRecord.create({
          data: {
            templateVersionId: version.id,
            fieldPath: field.fieldPath,
            state: field.state,
            origin: field.origin,
            aiConfidence: field.aiConfidence ?? undefined,
            verification: 'unverified',
          },
        });
        for (const e of field.evidence) {
          await tx.templateFieldEvidence.create({
            data: {
              fieldRecordId: copy.id,
              sourceDocumentId: e.sourceDocumentId,
              pageOrSection: e.pageOrSection,
              quotation: e.quotation,
            },
          });
        }
      }

      await this.shared.addContributor(tx, version.id, actorUserId, 'author');
      // Work nobody has approved yet is still its authors' work: without this, an
      // author could have a colleague copy the draft and then verify the copy.
      if (!RELEASED.includes(source.status)) {
        for (const userId of await this.shared.contributorIds(source.id, tx)) {
          await this.shared.addContributor(tx, version.id, userId, 'author of the copied version');
        }
      }
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.create',
        targetType: 'certification_template_version',
        targetId: version.id,
        metadata: {
          templateId,
          copiedFromVersionId: source.id,
          versionNumber: version.versionNumber,
        },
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
    const { domains, sections, revision, questionTypes, languages, ...rest } = dto;
    const keys = (domains ?? []).map((d) => d.domainKey);
    if (new Set(keys).size !== keys.length) {
      throw new BadRequestException('Two domains have the same key.');
    }

    return this.admin.$transaction(async (tx) => {
      const { version } = await this.shared.lockForEditing(
        tx,
        templateId,
        versionId,
        actorUserId,
        'editor',
      );
      if (version.revisionCounter !== revision) {
        throw new ConflictException(
          'This version changed since you last read it. Reload and try again.',
        );
      }
      // null clears a value; the two lists are cleared by an empty one.
      const values = {
        ...rest,
        ...(questionTypes !== undefined && { questionTypes: questionTypes ?? [] }),
        ...(languages !== undefined && { languages: languages ?? [] }),
      };
      const updated = await tx.certificationTemplateVersion.update({
        where: { id: versionId },
        data: { ...values, revisionCounter: { increment: 1 } },
      });

      if (domains) {
        const existing = await tx.templateDomain.findMany({
          where: { templateVersionId: versionId },
        });
        await tx.templateTopic.deleteMany({
          where: { domainId: { in: existing.map((d) => d.id) } },
        });
        await tx.templateDomain.deleteMany({ where: { templateVersionId: versionId } });
        await this.writeDomains(tx, versionId, domains);
      }
      if (sections) {
        await tx.templateSection.deleteMany({ where: { templateVersionId: versionId } });
        await this.writeSections(tx, versionId, sections);
      }

      const changed = Object.entries({ ...values, domains, sections })
        .filter(([, value]) => value !== undefined)
        .map(([name]) => name);
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'certification_template_version.update',
        targetType: 'certification_template_version',
        targetId: versionId,
        metadata: { templateId, fields: changed },
      });
      return updated;
    });
  }

  async compare(templateId: string, fromVersionId: string, toVersionId: string) {
    await this.shared.getTemplateOrThrow(templateId);
    const [from, to] = await Promise.all(
      [fromVersionId, toVersionId].map(async (id) => ({
        version: await this.shared.getVersionOrThrow(templateId, id),
        ...(await this.shared.structure(id, this.admin)),
      })),
    );
    const same = (a: unknown, b: unknown) =>
      JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    // Ids differ between versions even where the content does not.
    const content = (value: unknown) =>
      JSON.parse(JSON.stringify(value, (key, v) => (key === 'id' ? undefined : v))) as unknown;
    const before = new Map(from!.domains.map((d) => [d.domainKey, d]));
    const after = new Map(to!.domains.map((d) => [d.domainKey, d]));
    return {
      changedFields: COMPARED.filter((f) => !same(from!.version[f], to!.version[f])).map(
        (field) => ({
          field,
          from: from!.version[field] ?? null,
          to: to!.version[field] ?? null,
        }),
      ),
      domainsAdded: to!.domains.filter((d) => !before.has(d.domainKey)).map((d) => d.name),
      domainsRemoved: from!.domains.filter((d) => !after.has(d.domainKey)).map((d) => d.name),
      domainsChanged: to!.domains
        .filter((d) => {
          const old = before.get(d.domainKey);
          return old && !same(content(old), content(d));
        })
        .map((d) => d.name),
      sectionsChanged: !same(content(from!.sections), content(to!.sections)),
    };
  }

  /** Takes a template out of use. Versions and history stay; nothing may still be under way or published. */
  archive(actorUserId: string, templateId: string, reason?: string) {
    return this.setStatus(actorUserId, templateId, 'archived', reason);
  }

  restore(actorUserId: string, templateId: string) {
    return this.setStatus(actorUserId, templateId, 'active');
  }

  private setStatus(
    actorUserId: string,
    templateId: string,
    status: 'active' | 'archived',
    reason?: string,
  ): Promise<CertificationTemplate> {
    const entry: AuditEntry = {
      actorUserId,
      action: `certification_template.${status === 'archived' ? 'archive' : 'restore'}`,
      targetType: 'certification_template',
      targetId: templateId,
      metadata: reason ? { reason } : {},
    };
    return this.audit.recordingRefusal(entry, () =>
      this.admin.$transaction(async (tx) => {
        const template = await this.shared.lockTemplate(tx, templateId);
        if (template.status === status) {
          throw new ConflictException(`This template is already ${status}.`);
        }
        if (status === 'archived') {
          if (!reason?.trim()) throw new BadRequestException('A reason is required to archive.');
          const inUse = await tx.certificationTemplateVersion.findFirst({
            where: {
              templateId,
              status: { in: ['in_review', 'verified', 'published', 'suspended'] },
            },
          });
          if (inUse) {
            throw new ConflictException(
              `Version ${inUse.versionNumber} is ${inUse.status.replace('_', ' ')}. Retire or return it first.`,
            );
          }
        }
        const updated = await tx.certificationTemplate.update({
          where: { id: templateId },
          data: { status },
        });
        await this.audit.recordIn(tx, entry);
        return updated;
      }),
    );
  }

  private async writeDomains(tx: Db, versionId: string, domains: DomainContent[]): Promise<void> {
    for (const { topics, ...domain } of domains) {
      const created = await tx.templateDomain.create({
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
      const add = (topic: TopicContent, parentTopicId?: string) =>
        tx.templateTopic.create({
          data: {
            domainId: created.id,
            parentTopicId,
            code: topic.code,
            title: topic.title,
            description: topic.description,
            order: topic.order,
          },
        });
      for (const topic of topics ?? []) {
        const parent = await add(topic);
        for (const child of topic.children ?? []) await add(child, parent.id);
      }
    }
  }

  private async writeSections(
    tx: Db,
    versionId: string,
    sections: Omit<TemplateSectionInputDto, 'id'>[],
  ): Promise<void> {
    for (const { name, order, durationMinutes, questionCount } of sections) {
      await tx.templateSection.create({
        data: { templateVersionId: versionId, name, order, durationMinutes, questionCount },
      });
    }
  }

  /** The unique indexes decide when two requests arrive together. */
  private async uniquely<T>(message: string, operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException(message);
      throw error;
    }
  }
}

type Weight = number | Prisma.Decimal | null;
type TopicContent = {
  code?: string | null;
  title: string;
  description?: string | null;
  order: number;
};
type DomainContent = Omit<
  TemplateDomainInputDto,
  'weightPct' | 'weightMinPct' | 'weightMaxPct' | 'topics'
> & {
  weightPct?: Weight;
  weightMinPct?: Weight;
  weightMaxPct?: Weight;
  topics?: (TopicContent & { children?: TopicContent[] })[];
};
