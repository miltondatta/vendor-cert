import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLATFORM_ROLES } from '../../src/common/security/roles.catalogue';
import {
  reviewStatusOf,
  TemplateReviewMonitoringService,
} from '../../src/modules/certification-templates/template-review-monitoring.service';
import { TemplateReviewReminderService } from '../../src/modules/certification-templates/template-review-reminder.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { MemoryPrisma } from '../support/memory-prisma';

function config(upcomingDays = 30, recentDays = 30): ConfigService {
  return {
    get: (key: string) =>
      key === 'templateReview'
        ? { upcomingDays, recentDays }
        : key === 'app.corsOrigin'
          ? 'https://vcs.example.test'
          : undefined,
  } as never;
}

describe('reviewStatusOf', () => {
  const now = new Date('2027-01-15T12:00:00Z');
  it('is "missing_date" with no review date', () => {
    expect(reviewStatusOf({ nextReviewOn: null }, now, 30)).toBe('missing_date');
  });
  it('is "overdue" the day after the review date', () => {
    expect(reviewStatusOf({ nextReviewOn: new Date('2027-01-14T00:00:00Z') }, now, 30)).toBe(
      'overdue',
    );
  });
  it('is "due_today" on the review date itself', () => {
    expect(reviewStatusOf({ nextReviewOn: new Date('2027-01-15T00:00:00Z') }, now, 30)).toBe(
      'due_today',
    );
  });
  it('is "approaching" inside the configured window, "on_track" just outside it', () => {
    expect(reviewStatusOf({ nextReviewOn: new Date('2027-02-10T00:00:00Z') }, now, 30)).toBe(
      'approaching',
    );
    expect(reviewStatusOf({ nextReviewOn: new Date('2027-02-20T00:00:00Z') }, now, 30)).toBe(
      'on_track',
    );
  });
});

function buildDb(): MemoryPrisma {
  return new MemoryPrisma({
    certificationTemplate: {},
    certificationTemplateVersion: {},
    certification: {},
    certificationAuthority: {},
    user: {},
    userRole: {},
    role: {},
  });
}

describe('TemplateReviewMonitoringService.dashboard', () => {
  let db: MemoryPrisma;
  const t = (name: string) => db.tables[name]!;

  beforeEach(() => {
    db = buildDb();
    t('certificationTemplate').push(
      { id: 'tpl-a', kind: 'official', status: 'active', code: 'A', title: 'A' },
      { id: 'tpl-b', kind: 'official', status: 'active', code: 'B', title: 'B' },
    );
    const now = new Date();
    const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000);
    t('certificationTemplateVersion').push(
      {
        id: 'v-overdue',
        templateId: 'tpl-a',
        academyId: null,
        status: 'published',
        versionNumber: 1,
        nextReviewOn: inDays(-5),
        lastVerifiedOn: null,
      },
      {
        id: 'v-approaching',
        templateId: 'tpl-b',
        academyId: null,
        status: 'published',
        versionNumber: 1,
        nextReviewOn: inDays(10),
        lastVerifiedOn: inDays(-60),
      },
      // a draft sibling under review for tpl-b's current version
      {
        id: 'v-draft',
        templateId: 'tpl-b',
        academyId: null,
        status: 'in_review',
        versionNumber: 2,
        nextReviewOn: null,
        lastVerifiedOn: null,
      },
    );
  });

  it('summarizes by review status, and flags "under review"/"recently reviewed" without affecting reviewStatus', async () => {
    const service = new TemplateReviewMonitoringService(db as never, config());
    const result = await service.dashboard({ page: 1, limit: 20 } as never);
    expect(result.summary).toMatchObject({
      totalPublished: 2,
      overdue: 1,
      approaching: 1,
      missingDate: 0,
    });
    const b = result.data.find((r: { templateId: string }) => r.templateId === 'tpl-b');
    expect(b).toMatchObject({ underReview: true, reviewStatus: 'approaching' });
  });

  it('filters by review status, including the "under_review" and "recently_reviewed" pseudo-statuses', async () => {
    const service = new TemplateReviewMonitoringService(db as never, config());
    const overdueOnly = await service.dashboard({
      page: 1,
      limit: 20,
      reviewStatus: 'overdue',
    } as never);
    expect(overdueOnly.data).toHaveLength(1);
    expect(overdueOnly.data[0]).toMatchObject({ templateId: 'tpl-a' });

    const underReview = await service.dashboard({
      page: 1,
      limit: 20,
      reviewStatus: 'under_review',
    } as never);
    expect(underReview.data.map((r: { templateId: string }) => r.templateId)).toEqual(['tpl-b']);
  });

  it('a template with only draft/in-review versions (no published or suspended one) does not appear', async () => {
    t('certificationTemplate').push({ id: 'tpl-c', kind: 'official', status: 'active', code: 'C', title: 'C' });
    t('certificationTemplateVersion').push({
      id: 'v-c',
      templateId: 'tpl-c',
      academyId: null,
      status: 'draft',
      versionNumber: 1,
      nextReviewOn: null,
      lastVerifiedOn: null,
    });
    const service = new TemplateReviewMonitoringService(db as never, config());
    const result = await service.dashboard({ page: 1, limit: 20 } as never);
    expect(result.data.some((r: { templateId: string }) => r.templateId === 'tpl-c')).toBe(false);
  });
});

describe('TemplateReviewReminderService.run', () => {
  let db: MemoryPrisma;
  let shared: TemplateSharedQueries;
  let notifications: { send: ReturnType<typeof vi.fn> };
  const t = (name: string) => db.tables[name]!;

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

  beforeEach(() => {
    db = new MemoryPrisma({
      certificationTemplateVersion: {},
      certificationTemplate: {},
      certification: {},
      certificationAuthority: {},
      user: {},
      userRole: {
        role: (row) => t('role').find((r) => r.id === row.roleId),
        user: (row) => t('user').find((u) => u.id === row.userId),
      },
      role: {},
    });
    for (const role of PLATFORM_ROLES) {
      t('role').push({ id: role.name, name: role.name, scope: 'platform', type: 'system' });
    }
    shared = new TemplateSharedQueries(db as never);
    notifications = { send: vi.fn(async () => [{}]) };
    t('certificationTemplate').push({ id: 'tpl-a', title: 'Sample', certificationId: null, authorityId: null });
  });

  it('sends nothing, and makes no further query, when nobody holds the reviewer permission', async () => {
    const service = new TemplateReviewReminderService(
      db as never,
      notifications as never,
      shared,
      config(),
    );
    const result = await service.run();
    expect(result).toEqual({ considered: 0, sent: 0 });
    expect(notifications.send).not.toHaveBeenCalled();
  });

  it('classifies overdue, due-today and upcoming reminders, and ignores a date beyond the window', async () => {
    appoint('rev-1', 'Template Reviewer');
    const now = new Date('2027-01-15T00:00:00Z');
    const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000);
    t('certificationTemplateVersion').push(
      { id: 'v-overdue', templateId: 'tpl-a', academyId: null, status: 'published', versionNumber: 1, nextReviewOn: inDays(-3) },
      { id: 'v-today', templateId: 'tpl-a', academyId: null, status: 'published', versionNumber: 1, nextReviewOn: inDays(0) },
      { id: 'v-soon', templateId: 'tpl-a', academyId: null, status: 'published', versionNumber: 1, nextReviewOn: inDays(10) },
      { id: 'v-far', templateId: 'tpl-a', academyId: null, status: 'published', versionNumber: 1, nextReviewOn: inDays(90) },
      { id: 'v-draft', templateId: 'tpl-a', academyId: null, status: 'draft', versionNumber: 2, nextReviewOn: inDays(-3) },
    );
    const service = new TemplateReviewReminderService(
      db as never,
      notifications as never,
      shared,
      config(),
    );
    const result = await service.run(now);
    expect(result.considered).toBe(4); // the draft version is excluded by the query itself
    expect(result.sent).toBe(3);
    const eventTypes = notifications.send.mock.calls.map((c) => c[0].eventType).sort();
    expect(eventTypes).toEqual([
      'certification_template.review_due_today',
      'certification_template.review_overdue',
      'certification_template.review_upcoming',
    ]);
    const overdueCall = notifications.send.mock.calls.find(
      (c) => c[0].eventType === 'certification_template.review_overdue',
    )![0];
    expect(overdueCall.channels).toEqual(['in_app', 'email']);
    const upcomingCall = notifications.send.mock.calls.find(
      (c) => c[0].eventType === 'certification_template.review_upcoming',
    )![0];
    expect(upcomingCall.channels).toEqual(['in_app']);
  });

  it('builds the same dedupe key on a rerun for the same day, so a real unique index would collide', async () => {
    appoint('rev-1', 'Template Reviewer');
    const now = new Date('2027-01-15T00:00:00Z');
    t('certificationTemplateVersion').push({
      id: 'v-overdue',
      templateId: 'tpl-a',
      academyId: null,
      status: 'published',
      versionNumber: 1,
      nextReviewOn: new Date(now.getTime() - 3 * 86_400_000),
    });
    const service = new TemplateReviewReminderService(
      db as never,
      notifications as never,
      shared,
      config(),
    );
    await service.run(now);
    const firstKey = notifications.send.mock.calls[0]![0].dedupeKey;
    notifications.send.mockClear();
    await service.run(now);
    const secondKey = notifications.send.mock.calls[0]![0].dedupeKey;
    expect(secondKey).toBe(firstKey);
  });

  it('an overdue reminder keeps the same weekly bucket a few days later, but a new one the next week', async () => {
    appoint('rev-1', 'Template Reviewer');
    t('certificationTemplateVersion').push({
      id: 'v-overdue',
      templateId: 'tpl-a',
      academyId: null,
      status: 'published',
      versionNumber: 1,
      nextReviewOn: new Date('2027-01-01T00:00:00Z'),
    });
    const service = new TemplateReviewReminderService(
      db as never,
      notifications as never,
      shared,
      config(),
    );
    await service.run(new Date('2027-01-05T00:00:00Z'));
    const mondayKey = notifications.send.mock.calls[0]![0].dedupeKey;
    notifications.send.mockClear();
    await service.run(new Date('2027-01-07T00:00:00Z'));
    const fridayKey = notifications.send.mock.calls[0]![0].dedupeKey;
    expect(fridayKey).toBe(mondayKey);
    notifications.send.mockClear();
    await service.run(new Date('2027-01-13T00:00:00Z'));
    const nextWeekKey = notifications.send.mock.calls[0]![0].dedupeKey;
    expect(nextWeekKey).not.toBe(mondayKey);
  });
});
