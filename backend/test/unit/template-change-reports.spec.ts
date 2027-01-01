import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLATFORM_ROLES } from '../../src/common/security/roles.catalogue';
import { AcademyChangeReportsService } from '../../src/modules/certification-templates/academy-change-reports.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { CORE_FIELDS } from '../../src/modules/certification-templates/template-fields';
import { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import { PlatformChangeReportsService } from '../../src/modules/certification-templates/platform-change-reports.service';
import { TemplateAssignmentService } from '../../src/modules/certification-templates/template-assignment.service';
import { TemplateCatalogueService } from '../../src/modules/certification-templates/template-catalogue.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { TemplateSourceEvidenceService } from '../../src/modules/certification-templates/template-source-evidence.service';
import { TemplateValidationService } from '../../src/modules/certification-templates/template-validation.service';
import { TemplateWorkflowService } from '../../src/modules/certification-templates/template-workflow.service';
import { AuthoritySourcePoliciesService } from '../../src/modules/platform-governance/authority-source-policies.service';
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
    templateReview: {},
    templateChangeReport: {},
    templateAssignment: {},
    blueprintSourceDocument: {},
    certification: {},
    certificationExam: {},
    certificationAuthority: {},
    authoritySourcePolicy: {},
    academy: {},
    user: {},
    userRole: {
      role: (row) => db.tables.role!.find((r) => r.id === row.roleId),
      user: (row) => db.tables.user!.find((u) => u.id === row.userId),
    },
    role: {},
    auditLog: {},
  });
  return db;
}

/** Every actor behaves as exempt (Platform Admin/Super Admin): this file's tests predate
 *  Milestone 01's per-template assignment gating and are not about it. */
const unassignedExempt = { hasPermission: async () => true } as never;

const PDF = { originalname: 'outline.pdf', size: 9, buffer: Buffer.from('%PDF-1.7 ') };

describe('Phase 5A — Academy change reports and the Platform Admin queue', () => {
  let db: MemoryPrisma;
  const t = (name: string) => db.tables[name]!;
  const row = (id: string) => t('certificationTemplateVersion').find((v) => v.id === id)!;

  let templates: OfficialTemplatesService;
  let workflow: TemplateWorkflowService;
  let evidence: TemplateSourceEvidenceService;
  let catalogue: TemplateCatalogueService;
  let shared: TemplateSharedQueries;
  let academyReports: AcademyChangeReportsService;
  let platformReports: PlatformChangeReportsService;
  let notifications: { send: ReturnType<typeof vi.fn> };
  let tenant: { withTenantContext: (ctx: unknown, fn: (tx: MemoryPrisma) => unknown) => unknown };

  function appoint(userId: string, role: string) {
    t('user').push({ id: userId, email: `${userId}@example.test`, status: 'active', deletedAt: null });
    t('userRole').push({
      userId,
      roleId: role,
      status: 'active',
      deletedAt: null,
      academyId: null,
      corporateId: null,
    });
  }

  async function publishedVersion() {
    const created = await templates.create('author', { title: 'Sample', certificationExamId: 'exam-1' });
    const [tid, vid] = [created.id, created.versions[0]!.id];
    await templates.updateVersion('author', tid, vid, {
      revision: 0,
      domains: [
        {
          domainKey: 'd1',
          name: 'Domain 1',
          order: 0,
          weightPct: 100,
          topics: [{ title: 'Objective', order: 0, children: [{ title: 'Sub', order: 0 }] }],
        },
      ],
    });
    const doc = await evidence.uploadSourceDocument('author', tid, vid, PDF, {
      sourceType: 'official',
      title: 'Sample outline',
    });
    for (const path of CORE_FIELDS) {
      await evidence.setFieldValue(
        'author',
        tid,
        vid,
        path,
        path === 'domains'
          ? { state: 'known', sourceDocumentId: doc.id, quotation: 'A quotation' }
          : { state: 'not_disclosed' },
      );
    }
    await workflow.submit('author', tid, vid);
    for (const f of t('templateFieldRecord').filter((r) => r.templateVersionId === vid)) {
      await workflow.fieldDecision('reviewer', tid, vid, { fieldPath: f.fieldPath, verification: 'verified' });
    }
    await workflow.verify('reviewer', tid, vid);
    await workflow.publish('publisher', tid, vid);
    return { t: tid, v: vid };
  }

  beforeEach(() => {
    db = buildDb();
    // The schema default for `status` (`submitted`); MemoryPrisma applies no column defaults.
    const create = db.templateChangeReport.create.bind(db.templateChangeReport);
    db.templateChangeReport.create = (args: { data: Record<string, unknown> }) =>
      create({ ...args, data: { status: 'submitted', ...args.data } });
    t('certificationAuthority').push({
      id: 'auth-1',
      code: 'SAMPLE',
      name: 'Sample Authority',
      status: 'active',
      deletedAt: null,
    });
    t('certification').push({ id: 'cert-1', name: 'Sample Certification' });
    t('certificationExam').push({
      id: 'exam-1',
      name: 'Sample Exam',
      status: 'active',
      authorityId: 'auth-1',
      certificationId: 'cert-1',
    });
    t('academy').push(
      { id: 'academy-a', name: 'Academy A' },
      { id: 'academy-b', name: 'Academy B' },
    );
    for (const role of PLATFORM_ROLES) {
      t('role').push({ id: role.name, name: role.name, scope: 'platform', type: 'system' });
    }
    appoint('rev-1', 'Template Reviewer');

    const audit = new AuditService(db as never);
    shared = new TemplateSharedQueries(db as never);
    const policies = new AuthoritySourcePoliciesService(db as never, audit);
    const validation = new TemplateValidationService();
    const silent = { versionChanged: async () => [], deliver: async () => undefined } as never;
    templates = new OfficialTemplatesService(db as never, audit, shared);
    const assignments = new TemplateAssignmentService(db as never, audit, shared, unassignedExempt);
    workflow = new TemplateWorkflowService(
      db as never,
      audit,
      shared,
      validation,
      policies,
      silent,
      assignments,
    );
    evidence = new TemplateSourceEvidenceService(
      db as never,
      { buildKey: () => 'k', put: vi.fn(), get: vi.fn() } as never,
      audit,
      shared,
      policies,
    );
    catalogue = new TemplateCatalogueService(db as never, shared);
    notifications = { send: vi.fn(async () => [{}]) };
    tenant = { withTenantContext: (_ctx, fn) => fn(db) };
    academyReports = new AcademyChangeReportsService(
      tenant as never,
      audit,
      { buildKey: () => 'k', put: vi.fn() } as never,
      catalogue,
      db as never,
      notifications as never,
      shared,
      { get: (k: string) => (k === 'app.corsOrigin' ? 'https://vcs.example.test' : undefined) } as never,
    );
    platformReports = new PlatformChangeReportsService(
      db as never,
      audit,
      { get: vi.fn() } as never,
      notifications as never,
      { get: (k: string) => (k === 'app.corsOrigin' ? 'https://vcs.example.test' : undefined) } as never,
      templates,
    );
  });

  it('an Academy may report a change on a published template, and the reviewers are notified', async () => {
    const { t: tid, v: vid } = await publishedVersion();
    const report = await academyReports.submit('ann', 'academy-a', {
      templateVersionId: vid,
      category: 'incorrect_value',
      description: 'The passing score looks wrong compared to the authority’s page.',
    });
    expect(report).toMatchObject({ status: 'submitted', templateId: tid, templateVersionId: vid });
    expect(notifications.send).toHaveBeenCalledTimes(1);
    expect(notifications.send.mock.calls[0]![0]).toMatchObject({
      recipientUserId: 'rev-1',
      eventType: 'certification_template_change_report.submitted',
    });
    const audited = t('auditLog').map((a) => a.action);
    expect(audited).toContain('certification_template_change_report.submit');
  });

  it('refuses to report a change on a version that is not published', async () => {
    const created = await templates.create('author', { title: 'Draft only', certificationExamId: 'exam-1' });
    await expect(
      academyReports.submit('ann', 'academy-a', {
        templateVersionId: created.versions[0]!.id,
        category: 'incorrect_value',
        description: 'Not published yet.',
      }),
    ).rejects.toThrow();
  });

  it('an Academy sees only its own change reports, never another Academy’s', async () => {
    const { v: vid } = await publishedVersion();
    await academyReports.submit('ann', 'academy-a', {
      templateVersionId: vid,
      category: 'incorrect_value',
      description: 'Academy A’s report.',
    });
    await academyReports.submit('bob', 'academy-b', {
      templateVersionId: vid,
      category: 'inconsistency',
      description: 'Academy B’s report.',
    });
    const mine = await academyReports.listMine('ann', 'academy-a', undefined, { page: 1, limit: 20 } as never);
    expect(mine.data).toHaveLength(1);
    expect(mine.data[0]).toMatchObject({ description: 'Academy A’s report.' });
  });

  it('the Platform Admin queue lists every report, and a decision notifies the Academy that reported it', async () => {
    const { v: vid } = await publishedVersion();
    const report = await academyReports.submit('ann', 'academy-a', {
      templateVersionId: vid,
      category: 'retirement_suspected',
      description: 'The authority’s page for this exam is gone.',
    });
    notifications.send.mockClear();
    const decided = await platformReports.accept('admin-1', report.id, 'Looking into it.');
    expect(decided).toMatchObject({ status: 'accepted', reviewNote: 'Looking into it.' });
    expect(notifications.send).toHaveBeenCalledWith(
      expect.objectContaining({ recipientUserId: 'ann', eventType: 'certification_template_change_report.accepted' }),
    );
  });

  it('refuses to decide twice: a closed report cannot be accepted or rejected again', async () => {
    const { v: vid } = await publishedVersion();
    const report = await academyReports.submit('ann', 'academy-a', {
      templateVersionId: vid,
      category: 'inconsistency',
      description: 'Something looks off.',
    });
    await platformReports.reject('admin-1', report.id, 'Checked against the authority; it matches.');
    await expect(platformReports.accept('admin-1', report.id)).rejects.toThrow(ConflictException);
  });

  it('"create draft" starts an ordinary new draft version and never touches the published one', async () => {
    const { t: tid, v: vid } = await publishedVersion();
    const report = await academyReports.submit('ann', 'academy-a', {
      templateVersionId: vid,
      category: 'requirement_changed',
      description: 'The authority added a new domain.',
    });
    const before = row(vid).status;
    const result = await platformReports.createDraft('admin-1', report.id);
    expect(result.status).toBe('draft_created');
    expect(result.resultingVersionId).toBeTruthy();
    expect(row(vid).status).toBe(before); // published version untouched
    const draft = row(result.resultingVersionId!);
    expect(draft.templateId).toBe(tid);
    expect(draft.status).toBe('draft');
  });

  it('a change report can never be updated outside the decide/createDraft paths (no direct mutation exposed)', () => {
    expect((academyReports as unknown as { update?: unknown }).update).toBeUndefined();
  });
});
