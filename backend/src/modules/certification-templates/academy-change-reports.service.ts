import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TemplateChangeReport } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  MAX_DOCUMENT_BYTES,
  cleanName,
  detectType,
} from '../organization-applications/application-documents.service';
import { ObjectStorageService } from '../storage/object-storage.service';
import type { CreateChangeReportDto } from './dto/create-change-report.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { TemplateCatalogueService } from './template-catalogue.service';
import { TemplateSharedQueries } from './template-shared-queries.service';

type UploadedFile = { originalname: string; size: number; buffer: Buffer };

const CATEGORY_LABEL: Record<string, string> = {
  requirement_changed: 'A suspected change in an official certification requirement',
  exam_structure_changed: 'A changed examination code or structure',
  retirement_suspected: 'A possible retirement or suspension',
  inconsistency: 'An inconsistency in a published official template',
  incorrect_value: 'An incorrect or outdated value',
};

/** The named fields an Academy may read back of its own report. */
export function changeReportView(r: TemplateChangeReport) {
  return {
    id: r.id,
    templateId: r.templateId,
    templateVersionId: r.templateVersionId,
    category: r.category,
    categoryLabel: CATEGORY_LABEL[r.category] ?? r.category,
    description: r.description,
    referenceNote: r.referenceNote ?? null,
    documentName: r.documentName ?? null,
    status: r.status,
    reviewNote: r.reviewNote ?? null,
    resultingVersionId: r.resultingVersionId ?? null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/**
 * Phase 5A §9 — an Academy's "Report a Change" on a published official
 * template. Writes in the Academy's own tenant context, same as
 * `AcademyTemplatesService`: RLS lets it insert and read back only its own
 * rows, and grants no UPDATE at all for `app_user` — a report, once
 * submitted, is the platform's to act on (security doc §11 reuse rule:
 * never a write path to the official template itself).
 */
@Injectable()
export class AcademyChangeReportsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly storage: ObjectStorageService,
    private readonly catalogue: TemplateCatalogueService,
    private readonly admin: AdminPrismaService,
    private readonly notifications: NotificationsService,
    private readonly shared: TemplateSharedQueries,
    private readonly config: ConfigService,
  ) {}

  async submit(
    actorUserId: string,
    academyId: string,
    dto: CreateChangeReportDto,
    file?: UploadedFile,
  ) {
    // Published only: a report is evidence about what an Academy can actually see.
    const { released } = await this.catalogue.released(dto.templateVersionId);
    let document: { name: string; mimeType: string; sizeBytes: number; storageKey: string } | null =
      null;
    if (file) {
      if (file.size > MAX_DOCUMENT_BYTES) throw new BadRequestException('File exceeds 10 MB.');
      const mimeType = detectType(file.buffer);
      if (!mimeType) throw new BadRequestException('Unsupported file type. Use a PDF, PNG or JPEG.');
      const key = this.storage.buildKey(`change-reports/${academyId}`, file.originalname);
      await this.storage.put(key, file.buffer, mimeType);
      document = { name: cleanName(file.originalname), mimeType, sizeBytes: file.size, storageKey: key };
    }

    const report = await this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      tx.templateChangeReport.create({
        data: {
          templateId: released.id,
          templateVersionId: dto.templateVersionId,
          academyId,
          reportedByUserId: actorUserId,
          category: dto.category,
          description: dto.description,
          referenceNote: dto.referenceNote,
          documentName: document?.name,
          documentMimeType: document?.mimeType,
          documentSizeBytes: document?.sizeBytes,
          documentStorageKey: document?.storageKey,
        },
      }),
    );
    await this.audit.record({
      actorUserId,
      action: 'certification_template_change_report.submit',
      targetType: 'certification_template_version',
      targetId: dto.templateVersionId,
      academyId,
      metadata: { reportId: report.id, category: dto.category },
    });
    await this.notifyReviewers(report, released.title);
    return changeReportView(report);
  }

  /** Whoever may review a change report (same permission as verifying a template) is told a new one is waiting. */
  private async notifyReviewers(report: TemplateChangeReport, templateTitle: string): Promise<void> {
    const webUrl = String(this.config.get<string>('app.corsOrigin') ?? '').replace(/\/+$/, '');
    const reviewers = await this.shared.holdersOf('certification.template.verify');
    const users = await this.admin.user.findMany({ where: { id: { in: reviewers } } });
    for (const recipientUserId of reviewers) {
      const user = users.find((u) => u.id === recipientUserId);
      await this.notifications.send({
        recipientUserId,
        eventType: 'certification_template_change_report.submitted',
        channels: ['in_app'],
        payload: {
          recipient: user?.firstName ?? user?.email ?? '',
          template: templateTitle,
          category: report.category,
          link: `${webUrl}/admin/template-change-reports/${report.id}`,
        },
        referenceType: 'certification_template_change_report',
        referenceId: report.id,
      });
    }
  }

  async listMine(actorUserId: string, academyId: string, templateId: string | undefined, query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    const where = { academyId, ...(templateId ? { templateId } : {}) };
    const { data, total } = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const [data, total] = await Promise.all([
          tx.templateChangeReport.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
          tx.templateChangeReport.count({ where }),
        ]);
        return { data, total };
      },
    );
    return paginate(data.map(changeReportView), total, query);
  }

  async getMine(actorUserId: string, academyId: string, reportId: string) {
    const report = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      (tx) => tx.templateChangeReport.findFirst({ where: { id: reportId, academyId } }),
    );
    if (!report) throw new NotFoundException('Change report not found.');
    return changeReportView(report);
  }
}
