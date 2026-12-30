import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import { SourceReviewTasksService } from '../../src/modules/certification-templates/source-review-tasks.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { MemoryPrisma } from '../support/memory-prisma';

function buildDb(): MemoryPrisma {
  const db: MemoryPrisma = new MemoryPrisma({
    certificationTemplate: {},
    certificationTemplateVersion: {},
    templateDomain: {},
    templateTopic: {},
    templateSection: {},
    templateFieldRecord: {},
    templateFieldEvidence: {},
    templateVersionContributor: {},
    certificationAuthority: {},
    sourceCheck: {},
    sourceReviewTask: {},
    templateChangeReport: {},
    auditLog: {},
  });
  // Schema defaults MemoryPrisma does not apply on its own.
  const createTask = db.sourceReviewTask.create.bind(db.sourceReviewTask);
  db.sourceReviewTask.create = (args: { data: Record<string, unknown> }) =>
    createTask({ ...args, data: { status: 'open', ...args.data } });
  return db;
}

describe('SourceReviewTasksService', () => {
  let db: MemoryPrisma;
  let service: SourceReviewTasksService;
  let templates: OfficialTemplatesService;
  const t = (name: string) => db.tables[name]!;

  beforeEach(async () => {
    db = buildDb();
    const audit = new AuditService(db as never);
    const shared = new TemplateSharedQueries(db as never);
    templates = new OfficialTemplatesService(db as never, audit, shared);
    service = new SourceReviewTasksService(db as never, audit, templates);

    t('certificationAuthority').push({ id: 'auth-1', code: 'SAMPLE', name: 'Sample Authority', status: 'active', deletedAt: null });
    t('certificationTemplate').push({
      id: 'tpl-1',
      kind: 'official',
      status: 'active',
      title: 'Sample Template',
      authorityId: 'auth-1',
      certificationId: null,
      certificationExamId: null,
    });
    t('certificationTemplateVersion').push({
      id: 'v-1',
      templateId: 'tpl-1',
      academyId: null,
      versionNumber: 1,
      status: 'published',
      revisionCounter: 0,
    });
    t('sourceCheck').push({
      id: 'check-1',
      authorityId: 'auth-1',
      policyId: 'policy-1',
      checkedAt: new Date(),
      result: 'possible_change',
      sourceUrlChecked: 'https://authority.example.test/outline',
      methodUsed: 'approved_fetch',
      dedupeKey: 'key-1',
    });
    t('sourceReviewTask').push({ id: 'task-1', sourceCheckId: 'check-1', templateId: 'tpl-1', status: 'open' });
  });

  it('names the template and authority in the detail view', async () => {
    const view = await service.getById('task-1');
    expect(view).toMatchObject({ templateTitle: 'Sample Template', authorityId: 'auth-1', authorityName: 'Sample Authority', checkResult: 'possible_change' });
  });

  it('a non-existent task is a 404, not a silent empty result', async () => {
    await expect(service.getById('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('moves open -> investigating -> relevant, recording the reviewer and note each time', async () => {
    await service.markInvestigating('rev-1', 'task-1', 'looking into it');
    expect(t('sourceReviewTask')[0]!.status).toBe('investigating');
    await service.markRelevant('rev-1', 'task-1', 'confirmed');
    const row = t('sourceReviewTask')[0]!;
    expect(row.status).toBe('relevant');
    expect(row.reviewerUserId).toBe('rev-1');
    expect(row.reviewNote).toBe('confirmed');
  });

  it('refuses to mark relevant a task that is already closed', async () => {
    await service.close('rev-1', 'task-1');
    await expect(service.markRelevant('rev-1', 'task-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses markInvestigating from any status other than open', async () => {
    await service.markRelevant('rev-1', 'task-1');
    await expect(service.markInvestigating('rev-1', 'task-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('links to an existing change report without ever writing to that report', async () => {
    t('templateChangeReport').push({ id: 'report-1', templateId: 'tpl-1', status: 'submitted', description: 'x' });
    const before = structuredClone(t('templateChangeReport'));
    const view = await service.linkChangeReport('rev-1', 'task-1', 'report-1');
    expect(view.linkedChangeReportId).toBe('report-1');
    expect(t('templateChangeReport')).toEqual(before);
  });

  it('refuses to link a change report that does not exist', async () => {
    await expect(service.linkChangeReport('rev-1', 'task-1', 'missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('createDraft starts an ordinary new version and never touches the published one', async () => {
    const publishedBefore = structuredClone(t('certificationTemplateVersion').find((v) => v.id === 'v-1'));
    const view = await service.createDraft('rev-1', 'task-1');
    expect(view.status).toBe('draft_started');
    expect(view.resultingVersionId).toBeTruthy();

    const draft = t('certificationTemplateVersion').find((v) => v.id === view.resultingVersionId)!;
    expect(draft.status).toBe('draft');
    expect(draft.templateId).toBe('tpl-1');

    const publishedAfter = t('certificationTemplateVersion').find((v) => v.id === 'v-1');
    expect(publishedAfter).toEqual(publishedBefore);
  });

  it('refuses to start a draft from a task that is already closed', async () => {
    await service.close('rev-1', 'task-1');
    await expect(service.createDraft('rev-1', 'task-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('close is allowed from draft_started too', async () => {
    await service.createDraft('rev-1', 'task-1');
    const closed = await service.close('rev-1', 'task-1', 'done');
    expect(closed.status).toBe('closed');
  });
});
