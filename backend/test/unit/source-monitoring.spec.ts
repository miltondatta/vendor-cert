import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLATFORM_ROLES } from '../../src/common/security/roles.catalogue';
import { AuditService } from '../../src/modules/audit/audit.service';
import type { SourceFetchResult } from '../../src/modules/certification-templates/source-fetch';
import { SourceMonitoringService, type SourceFetcher } from '../../src/modules/certification-templates/source-monitoring.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { MemoryPrisma } from '../support/memory-prisma';

function config(): ConfigService {
  return { get: (key: string) => (key === 'app.corsOrigin' ? 'https://vcs.example.test' : undefined) } as never;
}

/** §14 "use simulated sources where no real authorized source is available" — a stand-in fetcher, never a real request. */
function simulate(result: SourceFetchResult): SourceFetcher {
  return async () => result;
}
const neverCalled: SourceFetcher = async () => {
  throw new Error('the fetcher must not be called when the authorization gate refuses the check');
};

function buildDb(): MemoryPrisma {
  const db: MemoryPrisma = new MemoryPrisma({
    authoritySourcePolicy: {},
    sourceCheck: {},
    sourceReviewTask: {},
    certificationAuthority: {},
    certificationTemplate: {},
    user: {},
    userRole: {
      role: (row) => db.tables.role!.find((r) => r.id === row.roleId),
      user: (row) => db.tables.user!.find((u) => u.id === row.userId),
    },
    role: {},
    auditLog: {},
  });
  // The schema default for `status` (`open`); MemoryPrisma applies no column defaults.
  const create = db.sourceReviewTask.create.bind(db.sourceReviewTask);
  db.sourceReviewTask.create = (args: { data: Record<string, unknown> }) =>
    create({ ...args, data: { status: 'open', ...args.data } });
  return db;
}

const basePolicy = (overrides: Record<string, unknown> = {}) => ({
  id: 'policy-1',
  authorityId: 'auth-1',
  monitoringAllowed: true,
  collectionMode: 'approved_fetch',
  monitoringSourceUrl: 'https://authority.example.test/cert-outline',
  monitoringFrequencyHours: 24,
  policyExpiresOn: null,
  contentStorageAllowed: false,
  ...overrides,
});

describe('SourceMonitoringService.authorize', () => {
  let service: SourceMonitoringService;
  const now = new Date('2027-01-15T00:00:00Z');

  beforeEach(() => {
    const db = buildDb();
    service = new SourceMonitoringService(
      db as never,
      new AuditService(db as never),
      { send: vi.fn() } as never,
      new TemplateSharedQueries(db as never),
      config(),
    );
  });

  it('refuses when there is no policy row at all', () => {
    expect(service.authorize(null, now)).toEqual({ ok: false, result: 'monitoring_disabled' });
  });

  it('refuses when monitoringAllowed is false', () => {
    expect(service.authorize(basePolicy({ monitoringAllowed: false }) as never, now)).toEqual({
      ok: false,
      result: 'monitoring_disabled',
    });
  });

  it('refuses a manual-only collection mode', () => {
    expect(service.authorize(basePolicy({ collectionMode: 'manual_only' }) as never, now)).toEqual({
      ok: false,
      result: 'monitoring_disabled',
    });
  });

  it('refuses with no monitoring URL, or no authorized frequency', () => {
    expect(service.authorize(basePolicy({ monitoringSourceUrl: null }) as never, now).ok).toBe(false);
    expect(service.authorize(basePolicy({ monitoringFrequencyHours: null }) as never, now).ok).toBe(false);
  });

  it('refuses a non-https URL, even if everything else is in order', () => {
    expect(
      service.authorize(basePolicy({ monitoringSourceUrl: 'http://authority.example.test/outline' }) as never, now),
    ).toEqual({ ok: false, result: 'monitoring_disabled' });
  });

  it('refuses an expired policy, distinctly from a disabled one', () => {
    expect(service.authorize(basePolicy({ policyExpiresOn: new Date('2027-01-01') }) as never, now)).toEqual({
      ok: false,
      result: 'policy_expired',
    });
  });

  it('allows a complete, enabled, unexpired, https policy', () => {
    expect(service.authorize(basePolicy() as never, now)).toEqual({ ok: true });
  });
});

describe('SourceMonitoringService.checkOne — no eligible source today (every authority defaults to disabled)', () => {
  let db: MemoryPrisma;
  let service: SourceMonitoringService;
  const t = (name: string) => db.tables[name]!;
  const now = new Date('2027-01-15T00:00:00Z');

  beforeEach(() => {
    db = buildDb();
    service = new SourceMonitoringService(
      db as never,
      new AuditService(db as never),
      { send: vi.fn() } as never,
      new TemplateSharedQueries(db as never),
      config(),
    );
  });

  it('writes nothing for an authority with no policy row — there is no FK target to record a check against', async () => {
    const check = await service.checkOne('auth-none', now, false, undefined, neverCalled);
    expect(check).toBeNull();
    expect(t('sourceCheck')).toEqual([]);
  });

  it('a manual check-now on an authority with no policy at all is refused, not silently a no-op', async () => {
    await expect(service.checkOne('auth-none', now, true, 'admin-1', neverCalled)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('a disabled policy writes "monitoring_disabled" and never calls the fetcher', async () => {
    t('authoritySourcePolicy').push(basePolicy({ monitoringAllowed: false }));
    const check = await service.checkOne('auth-1', now, false, undefined, neverCalled);
    expect(check?.result).toBe('monitoring_disabled');
  });

  it('an expired policy writes "policy_expired" and never calls the fetcher', async () => {
    t('authoritySourcePolicy').push(basePolicy({ policyExpiresOn: new Date('2027-01-01') }));
    const check = await service.checkOne('auth-1', now, false, undefined, neverCalled);
    expect(check?.result).toBe('policy_expired');
  });
});

describe('SourceMonitoringService.checkOne — a simulated, authorized source', () => {
  let db: MemoryPrisma;
  let service: SourceMonitoringService;
  let notifications: { send: ReturnType<typeof vi.fn> };
  const t = (name: string) => db.tables[name]!;
  const now = new Date('2027-01-15T00:00:00Z');

  function appoint(userId: string, role: string) {
    t('user').push({ id: userId, email: `${userId}@example.test`, status: 'active', deletedAt: null });
    t('userRole').push({ userId, roleId: role, status: 'active', deletedAt: null, academyId: null, corporateId: null });
  }

  beforeEach(() => {
    db = buildDb();
    for (const role of PLATFORM_ROLES) t('role').push({ id: role.name, name: role.name, scope: 'platform', type: 'system' });
    t('certificationAuthority').push({ id: 'auth-1', code: 'SAMPLE', name: 'Sample Authority', status: 'active', deletedAt: null });
    notifications = { send: vi.fn(async () => [{}]) };
    service = new SourceMonitoringService(
      db as never,
      new AuditService(db as never),
      notifications as never,
      new TemplateSharedQueries(db as never),
      config(),
    );
  });

  it('maps a reachable source straight through to "unavailable"/"access_denied"/"invalid_response"', async () => {
    t('authoritySourcePolicy').push(basePolicy());
    const cases: Array<[SourceFetchResult['outcome'], string]> = [
      ['unavailable', 'unavailable'],
      ['access_denied', 'access_denied'],
      ['invalid_response', 'invalid_response'],
    ];
    for (const [outcome, expected] of cases) {
      db.tables.sourceCheck = [];
      const check = await service.checkOne('auth-1', now, true, undefined, simulate({ outcome }));
      expect(check?.result).toBe(expected);
    }
  });

  it('without content storage permission, a successful check is always "unchanged" — never "possible_change" (§8)', async () => {
    t('authoritySourcePolicy').push(basePolicy({ contentStorageAllowed: false }));
    const first = await service.checkOne('auth-1', now, true, undefined, simulate({ outcome: 'ok' }));
    expect(first?.result).toBe('unchanged');
    expect(first?.fingerprint ?? null).toBeNull();
    const second = await service.checkOne(
      'auth-1',
      new Date(now.getTime() + 86_400_000),
      true,
      undefined,
      simulate({ outcome: 'ok', fingerprint: 'would-be-different-but-never-stored' }),
    );
    expect(second?.result).toBe('unchanged');
  });

  it('with content storage permission, the first check is "unchanged" and a later different fingerprint is "possible_change"', async () => {
    t('authoritySourcePolicy').push(basePolicy({ contentStorageAllowed: true }));
    const first = await service.checkOne('auth-1', now, true, undefined, simulate({ outcome: 'ok', fingerprint: 'aaa' }));
    expect(first?.result).toBe('unchanged');
    expect(first?.fingerprint).toBe('aaa');

    const same = await service.checkOne(
      'auth-1',
      new Date(now.getTime() + 86_400_000),
      true,
      undefined,
      simulate({ outcome: 'ok', fingerprint: 'aaa' }),
    );
    expect(same?.result).toBe('unchanged');

    const changed = await service.checkOne(
      'auth-1',
      new Date(now.getTime() + 2 * 86_400_000),
      true,
      undefined,
      simulate({ outcome: 'ok', fingerprint: 'bbb' }),
    );
    expect(changed?.result).toBe('possible_change');
  });

  it('a possible change creates one review task per active official template under that authority, and notifies every holder of the reviewer permission — never touching the template', async () => {
    t('certificationTemplate').push(
      { id: 'tpl-active', kind: 'official', status: 'active', authorityId: 'auth-1', title: 'Active Template' },
      { id: 'tpl-archived', kind: 'official', status: 'archived', authorityId: 'auth-1', title: 'Archived Template' },
      { id: 'tpl-other-authority', kind: 'official', status: 'active', authorityId: 'auth-2', title: 'Other' },
      { id: 'tpl-academy-custom', kind: 'academy_custom', status: 'active', authorityId: 'auth-1', title: 'Custom' },
    );
    const before = structuredClone(t('certificationTemplate'));
    appoint('rev-1', 'Template Reviewer');
    appoint('rev-2', 'Template Reviewer');
    t('authoritySourcePolicy').push(basePolicy({ contentStorageAllowed: true }));
    await service.checkOne('auth-1', now, true, undefined, simulate({ outcome: 'ok', fingerprint: 'aaa' }));
    await service.checkOne(
      'auth-1',
      new Date(now.getTime() + 86_400_000),
      true,
      undefined,
      simulate({ outcome: 'ok', fingerprint: 'bbb' }),
    );

    const tasks = t('sourceReviewTask');
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.templateId).toBe('tpl-active');
    expect(tasks[0]!.status).toBe('open');
    expect(t('certificationTemplate')).toEqual(before); // never modified
    expect(notifications.send).toHaveBeenCalledTimes(2); // one per Template Reviewer
    const recipients = notifications.send.mock.calls.map((c) => c[0].recipientUserId).sort();
    expect(recipients).toEqual(['rev-1', 'rev-2']);
  });
});

describe('SourceMonitoringService.runSweep', () => {
  let db: MemoryPrisma;
  let service: SourceMonitoringService;
  const t = (name: string) => db.tables[name]!;

  beforeEach(() => {
    db = buildDb();
    for (const role of PLATFORM_ROLES) t('role').push({ id: role.name, name: role.name, scope: 'platform', type: 'system' });
    service = new SourceMonitoringService(
      db as never,
      new AuditService(db as never),
      { send: vi.fn(async () => [{}]) } as never,
      new TemplateSharedQueries(db as never),
      config(),
    );
  });

  it('considers only monitoring-allowed policies, and checks only one due by its own frequency', async () => {
    t('certificationAuthority').push(
      { id: 'auth-1', code: 'A', name: 'A', status: 'active', deletedAt: null },
      { id: 'auth-2', code: 'B', name: 'B', status: 'active', deletedAt: null },
      { id: 'auth-3', code: 'C', name: 'C', status: 'active', deletedAt: null },
    );
    t('authoritySourcePolicy').push(
      basePolicy({ id: 'p1', authorityId: 'auth-1', monitoringFrequencyHours: 24 }),
      basePolicy({ id: 'p2', authorityId: 'auth-2', monitoringAllowed: false }),
      basePolicy({ id: 'p3', authorityId: 'auth-3', monitoringFrequencyHours: 24 }),
    );
    const now = new Date('2027-01-15T12:00:00Z');
    // auth-3 was checked 2 hours ago — not due yet under a 24h frequency.
    t('sourceCheck').push({
      id: 'prior',
      authorityId: 'auth-3',
      policyId: 'p3',
      checkedAt: new Date(now.getTime() - 2 * 3_600_000),
      result: 'unchanged',
      sourceUrlChecked: 'https://authority.example.test/cert-outline',
      methodUsed: 'approved_fetch',
      dedupeKey: 'prior-key',
    });
    const checkOne = vi.spyOn(service, 'checkOne').mockResolvedValue(null);
    const result = await service.runSweep(now);
    expect(result.considered).toBe(2); // only monitoringAllowed policies (auth-1, auth-3)
    expect(checkOne).toHaveBeenCalledTimes(1);
    expect(checkOne).toHaveBeenCalledWith('auth-1', now);
  });
});
