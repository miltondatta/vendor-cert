import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TemplateChangeReport, TemplateChangeReportStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AuditService } from '../audit/audit.service';
import type { DownloadedDocument } from '../organization-applications/application-documents.service';
import { ObjectStorageService } from '../storage/object-storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { ChangeReportQueryDto } from './dto/change-report-query.dto';
import { OfficialTemplatesService } from './official-templates.service';

const OPEN: TemplateChangeReportStatus[] = ['submitted', 'clarification_requested'];

/** What a Platform Administrator sees of a report, with the Academy and template named. */
function platformView(r: TemplateChangeReport, academyName: string | null, templateTitle: string | null) {
  return {
    id: r.id,
    templateId: r.templateId,
    templateTitle,
    templateVersionId: r.templateVersionId,
    academyId: r.academyId,
    academyName,
    category: r.category,
    description: r.description,
    referenceNote: r.referenceNote ?? null,
    documentName: r.documentName ?? null,
    status: r.status,
    reviewerUserId: r.reviewerUserId ?? null,
    reviewNote: r.reviewNote ?? null,
    resultingVersionId: r.resultingVersionId ?? null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/**
 * Phase 5A §9 — the Platform Admin queue over Academy change reports.
 * Never writes to the official template itself; `createDraft` only ever
 * starts an ordinary new version through the existing governed workflow
 * (`OfficialTemplatesService.createVersion`), the same call a Platform
 * Administrator could make on their own — a report is justification, not
 * an automatic trigger (§9 "never treat a report as proof").
 */
@Injectable()
export class PlatformChangeReportsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly storage: ObjectStorageService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    private readonly templates: OfficialTemplatesService,
  ) {}

  async list(query: ChangeReportQueryDto) {
    const where = {
      status: query.status,
      category: query.category,
      templateId: query.templateId,
    };
    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.templateChangeReport.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.admin.templateChangeReport.count({ where }),
    ]);
    const [academies, templates] = await Promise.all([
      this.admin.academy.findMany({ where: { id: { in: data.map((r) => r.academyId) } } }),
      this.admin.certificationTemplate.findMany({ where: { id: { in: data.map((r) => r.templateId) } } }),
    ]);
    const rows = data.map((r) =>
      platformView(
        r,
        academies.find((a) => a.id === r.academyId)?.name ?? null,
        templates.find((t) => t.id === r.templateId)?.title ?? null,
      ),
    );
    return paginate(rows, total, query);
  }

  async getById(id: string) {
    const r = await this.one(id);
    const [academy, template] = await Promise.all([
      this.admin.academy.findFirst({ where: { id: r.academyId } }),
      this.admin.certificationTemplate.findFirst({ where: { id: r.templateId } }),
    ]);
    return platformView(r, academy?.name ?? null, template?.title ?? null);
  }

  async downloadDocument(id: string): Promise<DownloadedDocument> {
    const r = await this.one(id);
    if (!r.documentStorageKey) throw new NotFoundException('No document was attached to this report.');
    const body = await this.storage.get(r.documentStorageKey);
    return { name: r.documentName ?? 'document', contentType: r.documentMimeType ?? 'application/octet-stream', body };
  }

  requestClarification(actorUserId: string, id: string, note?: string) {
    return this.decide(actorUserId, id, 'clarification_requested', note, OPEN);
  }

  accept(actorUserId: string, id: string, note?: string) {
    return this.decide(actorUserId, id, 'accepted', note, OPEN);
  }

  reject(actorUserId: string, id: string, note?: string) {
    return this.decide(actorUserId, id, 'rejected', note, OPEN);
  }

  close(actorUserId: string, id: string, note?: string) {
    return this.decide(actorUserId, id, 'closed', note, [
      'submitted',
      'clarification_requested',
      'accepted',
      'rejected',
      'draft_created',
    ]);
  }

  /** Starts an ordinary new draft version from the template this report is about. */
  async createDraft(actorUserId: string, id: string) {
    const report = await this.one(id);
    if (!OPEN.includes(report.status) && report.status !== 'accepted') {
      throw new ConflictException(`A draft cannot be started from a report that is "${report.status}".`);
    }
    const version = await this.templates.createVersion(actorUserId, report.templateId);
    const updated = await this.admin.templateChangeReport.update({
      where: { id },
      data: {
        status: 'draft_created',
        reviewerUserId: actorUserId,
        resultingVersionId: version.id,
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'certification_template_change_report.create_draft',
      targetType: 'certification_template_change_report',
      targetId: id,
      metadata: { templateId: report.templateId, versionId: version.id },
    });
    await this.notify(updated, 'draft_created');
    return this.getById(id);
  }

  private async decide(
    actorUserId: string,
    id: string,
    status: TemplateChangeReportStatus,
    note: string | undefined,
    allowedFrom: TemplateChangeReportStatus[],
  ) {
    const report = await this.one(id);
    if (!allowedFrom.includes(report.status)) {
      throw new ConflictException(`This report is "${report.status}" and cannot move to "${status}".`);
    }
    const updated = await this.admin.templateChangeReport.update({
      where: { id },
      data: { status, reviewerUserId: actorUserId, reviewNote: note },
    });
    await this.audit.record({
      actorUserId,
      action: `certification_template_change_report.${status}`,
      targetType: 'certification_template_change_report',
      targetId: id,
      metadata: { templateId: report.templateId, note },
    });
    await this.notify(updated, status);
    return this.getById(id);
  }

  private async one(id: string): Promise<TemplateChangeReport> {
    const report = await this.admin.templateChangeReport.findFirst({ where: { id } });
    if (!report) throw new NotFoundException('Change report not found.');
    return report;
  }

  private async notify(report: TemplateChangeReport, status: TemplateChangeReportStatus): Promise<void> {
    const webUrl = String(this.config.get<string>('app.corsOrigin') ?? '').replace(/\/+$/, '');
    const [template, reporter] = await Promise.all([
      this.admin.certificationTemplate.findFirst({ where: { id: report.templateId } }),
      this.admin.user.findFirst({ where: { id: report.reportedByUserId } }),
    ]);
    await this.notifications.send({
      recipientUserId: report.reportedByUserId,
      eventType: `certification_template_change_report.${status}`,
      channels: ['in_app', 'email'],
      payload: {
        recipient: reporter?.firstName ?? reporter?.email ?? '',
        template: template?.title ?? '',
        reviewNote: report.reviewNote ?? '',
        link: `${webUrl}/academy/exam-templates/change-reports/${report.id}`,
      },
      referenceType: 'certification_template_change_report',
      referenceId: report.id,
      academyId: report.academyId,
    });
  }
}
