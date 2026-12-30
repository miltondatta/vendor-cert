import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { SourceReviewTask, SourceReviewTaskStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AuditService } from '../audit/audit.service';
import type { ReviewTaskQueryDto } from './dto/review-task-query.dto';
import { OfficialTemplatesService } from './official-templates.service';

const OPEN_STATUSES: SourceReviewTaskStatus[] = ['open', 'investigating', 'relevant'];

/**
 * Phase 5B §9/§10 — a Platform Admin's triage of one source-monitoring
 * review task. Never itself changes the official template: `createDraft`
 * only ever starts an ordinary new version through the existing governed
 * workflow (`OfficialTemplatesService.createVersion`), exactly like
 * `PlatformChangeReportsService.createDraft` — a possible source change is
 * justification for a human to look, never an automatic trigger.
 * `linkChangeReport` only ever points this task at an existing Academy
 * report; it never writes to that report, so one Academy's report is never
 * disclosed to another through this path (§10).
 */
@Injectable()
export class SourceReviewTasksService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly templates: OfficialTemplatesService,
  ) {}

  async list(query: ReviewTaskQueryDto) {
    const checkIds = query.authorityId
      ? (await this.admin.sourceCheck.findMany({ where: { authorityId: query.authorityId }, select: { id: true } })).map(
          (c) => c.id,
        )
      : undefined;
    const where = {
      templateId: query.templateId,
      status: query.status,
      sourceCheckId: checkIds ? { in: checkIds } : undefined,
    };
    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.sourceReviewTask.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.admin.sourceReviewTask.count({ where }),
    ]);
    const rows = await Promise.all(data.map((t) => this.view(t)));
    return paginate(rows, total, query);
  }

  async getById(id: string) {
    return this.view(await this.one(id));
  }

  markRelevant(actorUserId: string, id: string, note?: string) {
    return this.setStatus(actorUserId, id, 'relevant', note, ['open', 'investigating']);
  }

  markIrrelevant(actorUserId: string, id: string, note?: string) {
    return this.setStatus(actorUserId, id, 'irrelevant', note, ['open', 'investigating']);
  }

  markInvestigating(actorUserId: string, id: string, note?: string) {
    return this.setStatus(actorUserId, id, 'investigating', note, ['open']);
  }

  close(actorUserId: string, id: string, note?: string) {
    return this.setStatus(actorUserId, id, 'closed', note, [
      'open',
      'investigating',
      'relevant',
      'irrelevant',
      'draft_started',
    ]);
  }

  /** Links this task to an existing Academy change report it corroborates. Never writes to the report. */
  async linkChangeReport(actorUserId: string, id: string, changeReportId: string) {
    const task = await this.one(id);
    if (!OPEN_STATUSES.includes(task.status)) {
      throw new ConflictException(`A task that is "${task.status}" can no longer be linked.`);
    }
    const report = await this.admin.templateChangeReport.findFirst({ where: { id: changeReportId } });
    if (!report) throw new NotFoundException('Change report not found.');
    await this.admin.sourceReviewTask.update({ where: { id }, data: { linkedChangeReportId: changeReportId } });
    await this.audit.record({
      actorUserId,
      action: 'source_review_task.link_change_report',
      targetType: 'source_review_task',
      targetId: id,
      metadata: { changeReportId },
    });
    return this.getById(id);
  }

  /** Starts an ordinary new draft version from the template this task is about. */
  async createDraft(actorUserId: string, id: string) {
    const task = await this.one(id);
    if (!OPEN_STATUSES.includes(task.status)) {
      throw new ConflictException(`A draft cannot be started from a task that is "${task.status}".`);
    }
    const version = await this.templates.createVersion(actorUserId, task.templateId);
    await this.admin.sourceReviewTask.update({
      where: { id },
      data: { status: 'draft_started', reviewerUserId: actorUserId, resultingVersionId: version.id },
    });
    await this.audit.record({
      actorUserId,
      action: 'source_review_task.create_draft',
      targetType: 'source_review_task',
      targetId: id,
      metadata: { templateId: task.templateId, versionId: version.id },
    });
    return this.getById(id);
  }

  private async setStatus(
    actorUserId: string,
    id: string,
    status: SourceReviewTaskStatus,
    note: string | undefined,
    allowedFrom: SourceReviewTaskStatus[],
  ) {
    const task = await this.one(id);
    if (!allowedFrom.includes(task.status)) {
      throw new ConflictException(`This task is "${task.status}" and cannot move to "${status}".`);
    }
    await this.admin.sourceReviewTask.update({
      where: { id },
      data: { status, reviewerUserId: actorUserId, reviewNote: note },
    });
    await this.audit.record({
      actorUserId,
      action: `source_review_task.${status}`,
      targetType: 'source_review_task',
      targetId: id,
      metadata: { templateId: task.templateId, note },
    });
    return this.getById(id);
  }

  private async one(id: string): Promise<SourceReviewTask> {
    const task = await this.admin.sourceReviewTask.findFirst({ where: { id } });
    if (!task) throw new NotFoundException('Source review task not found.');
    return task;
  }

  private async view(task: SourceReviewTask) {
    const [template, check] = await Promise.all([
      this.admin.certificationTemplate.findFirst({ where: { id: task.templateId } }),
      this.admin.sourceCheck.findFirst({ where: { id: task.sourceCheckId } }),
    ]);
    const authority = check
      ? await this.admin.certificationAuthority.findFirst({ where: { id: check.authorityId } })
      : null;
    return {
      id: task.id,
      templateId: task.templateId,
      templateTitle: template?.title ?? null,
      authorityId: check?.authorityId ?? null,
      authorityName: authority?.name ?? null,
      sourceCheckId: task.sourceCheckId,
      checkedAt: check?.checkedAt ?? null,
      checkResult: check?.result ?? null,
      status: task.status,
      reviewerUserId: task.reviewerUserId ?? null,
      reviewNote: task.reviewNote ?? null,
      linkedChangeReportId: task.linkedChangeReportId ?? null,
      resultingVersionId: task.resultingVersionId ?? null,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    };
  }
}
