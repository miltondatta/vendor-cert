import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CertificationTemplate,
  CertificationTemplateVersion,
  TemplateFieldRecord,
} from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { type AuditEntry, AuditService } from '../audit/audit.service';
import type { CreateTemplateDto } from './dto/create-template.dto';
import type { TemplateQueryDto } from './dto/template-query.dto';
import type { UpdateTemplateVersionDto } from './dto/update-template-version.dto';
import {
  compareContent,
  contentOf,
  editOf,
  replaceStructure,
  writeDomains,
  writeSections,
} from './template-content';
import { TemplateSharedQueries } from './template-shared-queries.service';
import { documentView } from './template-source-evidence.service';
import { usageOf } from './template-usage';

/** How much of a version is confirmed, not confirmed, missing, or the platform's own suggestion. */
export function informationOf(
  fields: Pick<TemplateFieldRecord, 'state' | 'origin' | 'verification'>[],
) {
  const count = (matches: (f: (typeof fields)[number]) => boolean) => fields.filter(matches).length;
  const known = (f: (typeof fields)[number]) => f.state === 'known';
  const suggested = (f: (typeof fields)[number]) =>
    known(f) && f.origin === 'platform_recommendation';
  const official = (f: (typeof fields)[number]) =>
    known(f) && f.origin === 'official_source' && f.verification === 'verified';
  return {
    verifiedOfficial: count(official),
    platformRecommended: count(suggested),
    unverified: count(
      (f) => f.state === 'needs_verification' || (known(f) && !suggested(f) && !official(f)),
    ),
    notDisclosed: count((f) => f.state === 'not_disclosed'),
    unknown: count((f) => f.state === 'unknown'),
  };
}

const RELEASED = ['published', 'superseded', 'retired', 'suspended'];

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
    const text = query.q?.trim()
      ? { contains: query.q.trim(), mode: 'insensitive' as const }
      : undefined;
    const byName = { where: { OR: [{ name: text }, { code: text }] }, select: { id: true } };
    const [namedCertifications, namedExams] = text
      ? await Promise.all([
          this.admin.certification.findMany(byName),
          this.admin.certificationExam.findMany(byName),
        ])
      : [[], []];
    const where = {
      kind: 'official' as const,
      status: query.status,
      certificationId: query.certificationId,
      authorityId: query.authorityId,
      ...(inStatus && { id: { in: inStatus.map((v) => v.templateId) } }),
      ...(text && {
        OR: [
          { title: text },
          { code: text },
          { certificationId: { in: namedCertifications.map((c) => c.id) } },
          { certificationExamId: { in: namedExams.map((e) => e.id) } },
        ],
      }),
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
    const idsOf = (found: (string | null)[]) => ({
      where: { id: { in: [...new Set(found.filter((id): id is string => !!id))] } },
    });
    const latestOf = (templateId: string) => versions.find((v) => v.templateId === templateId);
    const [authorities, certifications, exams, fields] = await Promise.all([
      this.admin.certificationAuthority.findMany(idsOf(data.map((t) => t.authorityId))),
      this.admin.certification.findMany(idsOf(data.map((t) => t.certificationId))),
      this.admin.certificationExam.findMany(idsOf(data.map((t) => t.certificationExamId))),
      this.admin.templateFieldRecord.findMany({
        where: { templateVersionId: { in: data.flatMap((t) => latestOf(t.id)?.id ?? []) } },
      }),
    ]);
    const rows = data.map((template) => ({
      ...template,
      authorityName: authorities.find((a) => a.id === template.authorityId)?.name ?? null,
      certificationName:
        certifications.find((c) => c.id === template.certificationId)?.name ?? null,
      examCode: exams.find((e) => e.id === template.certificationExamId)?.code ?? null,
      information: informationOf(
        fields.filter((f) => f.templateVersionId === latestOf(template.id)?.id),
      ),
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

  /**
   * Phase 5A §10 — what retiring this version would affect, shown before a
   * Platform Administrator confirms it: the existing examinations and
   * adapted templates that rest on it, by Academy. This is read-only:
   * nothing here is changed, an existing examination keeps its frozen
   * snapshot whatever happens next, and only a *new* examination can no
   * longer be started from a version once it is retired.
   */
  async retirementImpact(templateId: string, versionId: string) {
    await this.shared.getTemplateOrThrow(templateId);
    const version = await this.shared.getVersionOrThrow(templateId, versionId);
    const usage = await this.admin.$transaction((tx) => usageOf(tx, [versionId]));
    const academyIds = [...new Set(usage.map((u) => u.academyId))];
    const academies = await this.admin.academy.findMany({ where: { id: { in: academyIds } } });
    return {
      versionStatus: version.status,
      affectedAcademies: academyIds.length,
      existingExaminations: usage.filter((u) => u.kind === 'examination').length,
      adaptedTemplates: usage.filter((u) => u.kind === 'template').length,
      byAcademy: academyIds.map((id) => ({
        academyId: id,
        academyName: academies.find((a) => a.id === id)?.name ?? '',
        examinations: usage.filter((u) => u.academyId === id && u.kind === 'examination').length,
        templates: usage.filter((u) => u.academyId === id && u.kind === 'template').length,
      })),
      note: 'Existing examinations and their results keep this version’s frozen content and are not changed by a retirement. A new examination can no longer be started from this version once it is retired; an existing one can still be started from a later version.',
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
          ...contentOf(source),
        },
      });
      const { domains, sections } = await this.shared.structure(source.id, tx);
      await writeDomains(tx, version.id, domains);
      await writeSections(tx, version.id, sections);
      for (const field of await this.shared.fields(source.id, tx)) {
        const copy = await tx.templateFieldRecord.create({
          data: {
            templateVersionId: version.id,
            fieldPath: field.fieldPath,
            state: field.state,
            origin: field.origin,
            aiConfidence: field.aiConfidence ?? undefined,
            note: field.note,
            citations: field.citations ?? undefined,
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
    const { revision, values, domains, sections, changed } = editOf(dto);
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
      const updated = await tx.certificationTemplateVersion.update({
        where: { id: versionId },
        data: { ...values, revisionCounter: { increment: 1 } },
      });
      await replaceStructure(tx, versionId, { domains, sections });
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
    return compareContent(from!, to!);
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
