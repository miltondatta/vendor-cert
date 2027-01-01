import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AcademyChangeReportsService } from '../../src/modules/certification-templates/academy-change-reports.service';
import { OfficialTemplatesService } from '../../src/modules/certification-templates/official-templates.service';
import { PlatformChangeReportsService } from '../../src/modules/certification-templates/platform-change-reports.service';
import { TemplateCatalogueService } from '../../src/modules/certification-templates/template-catalogue.service';
import { TemplateNotifier } from '../../src/modules/certification-templates/template-notifier.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { TemplateSourceEvidenceService } from '../../src/modules/certification-templates/template-source-evidence.service';
import { TemplateValidationService } from '../../src/modules/certification-templates/template-validation.service';
import { TemplateWorkflowService } from '../../src/modules/certification-templates/template-workflow.service';
import { NotificationPreferencesService } from '../../src/modules/notifications/notification-preferences.service';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { AuthoritySourcePoliciesService } from '../../src/modules/platform-governance/authority-source-policies.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { assertTestDatabase, connect, library, type Tx } from '../support/official-template-library';

/**
 * Phase 5A inside PostgreSQL: the new `template_change_reports` table's RLS
 * and immutability trigger, and the `notification_events.dedupe_key`
 * unique index the reminder sweep's idempotency depends on. All data is
 * synthetic and named so; each run uses its own ids and removes nothing.
 */
const owner = connect('DATABASE_URL');
const admin = connect('APP_ADMIN_DATABASE_URL');
const app = connect('APP_DATABASE_URL');

const run = `syn-${randomUUID().slice(0, 8)}`;
const id = (name: string) => `${run}-${name}`;
const [A, B] = [id('academy-a'), id('academy-b')];
const [ANN, BOB, REV, AUTHOR, VERIFIER, PUBLISHER] = [
  id('ann'),
  id('bob'),
  id('rev'),
  id('author'),
  id('verifier'),
  id('publisher'),
];

const audit = new AuditService(admin as never);
const shared = new TemplateSharedQueries(admin as never);
const policies = new AuthoritySourcePoliciesService(admin as never, audit);
const validation = new TemplateValidationService();
const tenant = new TenantContextService(app as never);
const queued: string[] = [];
const notifications = new NotificationsService(
  admin as never,
  tenant,
  new NotificationPreferencesService(tenant),
  { add: async (_n: string, d: { eventId: string }) => queued.push(d.eventId) } as never,
);
const notifier = new TemplateNotifier(
  { get: () => 'https://vcs.example.test/' } as never,
  notifications,
);
const templates = new OfficialTemplatesService(admin as never, audit, shared);
// Assignment gating (Milestone 01) is an application-layer concern on top of these database
// rules — exempt every actor here, same as before this module existed.
const assignments = { assertMayActOnAssignedTemplate: async () => undefined } as never;
const workflow = new TemplateWorkflowService(
  admin as never,
  audit,
  shared,
  validation,
  policies,
  notifier,
  assignments,
);
const evidence = new TemplateSourceEvidenceService(
  admin as never,
  { buildKey: () => `synthetic/${randomUUID()}`, put: async () => undefined } as never,
  audit,
  shared,
  policies,
);
const catalogue = new TemplateCatalogueService(app as never, shared);
const config = { get: (k: string) => (k === 'app.corsOrigin' ? 'https://vcs.example.test' : undefined) };
const academyReports = new AcademyChangeReportsService(
  tenant,
  audit,
  { buildKey: () => `synthetic/${randomUUID()}`, put: async () => undefined } as never,
  catalogue,
  admin as never,
  notifications,
  shared,
  config as never,
);
const platformReports = new PlatformChangeReportsService(
  admin as never,
  audit,
  {} as never,
  notifications,
  config as never,
  templates,
);
const official = library(
  { templates, workflow, evidence },
  { author: AUTHOR, verifier: VERIFIER, publisher: PUBLISHER },
);

const CONTENT = {
  totalQuestions: 10,
  totalMarks: 100,
  durationMinutes: 60,
  questionTypes: ['true_false'],
  passingScore: 70,
  passingScoreUnit: 'percent',
  scoringMethod: 'Weighted domain',
  domains: [
    {
      domainKey: 'net',
      name: `SYNTHETIC networks ${run}`,
      order: 0,
      weightPct: 100,
      topics: [{ title: 'SYNTHETIC topic', order: 0, children: [{ title: 'SYNTHETIC part', order: 0 }] }],
    },
  ],
};

let published: { t: string; v: string };
beforeAll(async () => {
  await assertTestDatabase([owner, admin, app]);
  await admin.user.createMany({
    data: [ANN, BOB, REV, AUTHOR, VERIFIER, PUBLISHER].map((u) => ({ id: u, email: `${u}@example.test` })),
  });
  await admin.academy.createMany({ data: [A, B].map((a) => ({ id: a, name: `SYNTHETIC ${a}` })) });
  for (const [userId, academyId] of [
    [ANN, A],
    [BOB, B],
  ] as const) {
    const roleId = `${academyId}-Academy-Owner`;
    await admin.role.create({
      data: { id: roleId, scope: 'academy', type: 'system', name: 'Academy Owner', academyId },
    });
    await admin.userRole.create({ data: { userId, roleId, academyId } });
    await admin.academyMember.create({
      data: { userId, academyId, invitationStatus: 'accepted', provisioningStatus: 'confirmed' },
    });
  }
  const reviewerRoleId = id('Template-Reviewer');
  await admin.role.create({
    data: { id: reviewerRoleId, scope: 'platform', type: 'system', name: 'Template Reviewer' },
  });
  await admin.userRole.create({ data: { userId: REV, roleId: reviewerRoleId } });
  await admin.certificationAuthority.create({
    data: { id: id('authority'), code: id('authority'), name: 'SYNTHETIC authority' },
  });
  await admin.certification.create({
    data: {
      id: id('cert'),
      ownerType: 'platform',
      authorityId: id('authority'),
      name: 'SYNTHETIC cert',
      status: 'active',
    },
  });
  await admin.certificationExam.create({
    data: {
      id: id('exam'),
      certificationId: id('cert'),
      ownerType: 'platform',
      authorityId: id('authority'),
      name: 'SYNTHETIC exam',
      status: 'active',
    },
  });
  published = await official.publish(`SYNTHETIC ${run}`, id('exam'), CONTENT);
}, 120_000);
afterAll(() => Promise.all([owner, admin, app].map((db) => db.$disconnect())));

describe('template_change_reports — row-level security and immutability', () => {
  it('an Academy reads only its own change report, never another Academy’s', async () => {
    const mine = await academyReports.submit(ANN, A, {
      templateVersionId: published.v,
      category: 'incorrect_value',
      description: `SYNTHETIC report by A ${run}`,
    });
    await academyReports.submit(BOB, B, {
      templateVersionId: published.v,
      category: 'inconsistency',
      description: `SYNTHETIC report by B ${run}`,
    });
    const listA = await academyReports.listMine(ANN, A, undefined, { page: 1, limit: 20 } as never);
    expect(listA.data).toHaveLength(1);
    expect(listA.data[0]).toMatchObject({ id: mine.id });
    await expect(academyReports.getMine(BOB, B, mine.id)).rejects.toThrow(/not found/i);

    const direct = await app.$transaction((tx: Tx) =>
      tenant.withTenantContext({ userId: BOB, academyId: B }, () => tx.templateChangeReport.findMany()),
    );
    expect(direct.every((r) => r.academyId === B)).toBe(true);
  }, 30_000);

  it('an Academy’s own database session cannot update a change report, published or not', async () => {
    const report = await academyReports.submit(ANN, A, {
      templateVersionId: published.v,
      category: 'requirement_changed',
      description: `SYNTHETIC immutable-by-grant ${run}`,
    });
    await expect(
      tenant.withTenantContext({ userId: ANN, academyId: A }, (tx: Tx) =>
        tx.templateChangeReport.update({ where: { id: report.id }, data: { description: 'changed' } }),
      ),
    ).rejects.toThrow(/permission denied|privilege/i);
  }, 30_000);

  it('even as the platform account, the reported facts cannot be rewritten — only status and review fields', async () => {
    const report = await academyReports.submit(ANN, A, {
      templateVersionId: published.v,
      category: 'exam_structure_changed',
      description: `SYNTHETIC trigger-checked ${run}`,
    });
    await expect(
      admin.templateChangeReport.update({ where: { id: report.id }, data: { description: 'rewritten' } }),
    ).rejects.toThrow(/never changes/i);
    await expect(
      admin.templateChangeReport.update({ where: { id: report.id }, data: { academyId: B } }),
    ).rejects.toThrow(/never changes/i);
    // status and reviewer fields are exactly what the platform queue is for.
    const decided = await platformReports.accept(REV, report.id, 'Looking into it.');
    expect(decided).toMatchObject({ status: 'accepted', reviewNote: 'Looking into it.' });
  }, 30_000);

  it('"create draft" never touches the published version it is about', async () => {
    const before = await admin.certificationTemplateVersion.findUniqueOrThrow({ where: { id: published.v } });
    const report = await academyReports.submit(ANN, A, {
      templateVersionId: published.v,
      category: 'retirement_suspected',
      description: `SYNTHETIC create-draft ${run}`,
    });
    const result = await platformReports.createDraft(REV, report.id);
    expect(result.status).toBe('draft_created');
    const after = await admin.certificationTemplateVersion.findUniqueOrThrow({ where: { id: published.v } });
    expect(after).toEqual(before);
    const draft = await admin.certificationTemplateVersion.findUniqueOrThrow({
      where: { id: result.resultingVersionId! },
    });
    expect(draft).toMatchObject({ templateId: published.t, status: 'draft' });
  }, 30_000);
});

describe('notification_events.dedupe_key — the reminder sweep’s idempotency', () => {
  it('a second notification with the same dedupe key is a silent no-op, not a duplicate or a thrown error', async () => {
    const dedupeKey = `${id('dedupe')}`;
    const first = await notifications.send({
      recipientUserId: REV,
      eventType: 'certification_template.review_overdue',
      channels: ['in_app'],
      payload: { recipient: 'Rev', template: 'SYNTHETIC', nextReviewOn: '2027-01-01', requiredAction: 'Review it.' },
      dedupeKey,
    });
    expect(first).toHaveLength(1);
    const second = await notifications.send({
      recipientUserId: REV,
      eventType: 'certification_template.review_overdue',
      channels: ['in_app'],
      payload: { recipient: 'Rev', template: 'SYNTHETIC', nextReviewOn: '2027-01-01', requiredAction: 'Review it.' },
      dedupeKey,
    });
    expect(second).toHaveLength(0);
    const rows = await admin.notificationEvent.findMany({ where: { dedupeKey: `${dedupeKey}:in_app` } });
    expect(rows).toHaveLength(1);
  }, 30_000);
});
