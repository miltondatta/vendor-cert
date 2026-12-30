import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { fetchSourceForMonitoring } from '../../src/modules/certification-templates/source-fetch';
import { SourceMonitoringService } from '../../src/modules/certification-templates/source-monitoring.service';
import { TemplateSharedQueries } from '../../src/modules/certification-templates/template-shared-queries.service';
import { NotificationPreferencesService } from '../../src/modules/notifications/notification-preferences.service';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { AuthoritySourcePoliciesService } from '../../src/modules/platform-governance/authority-source-policies.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { assertTestDatabase, connect, type Tx } from '../support/official-template-library';

/**
 * Phase 5B inside PostgreSQL: the platform-only grants on `source_checks`/
 * `source_review_tasks` (no `app_user` privilege at all — mirroring
 * `authority_source_policies`), the real unique index behind
 * `source_checks.dedupe_key`, and the real, unmocked SSRF guard running
 * through the full `SourceMonitoringService.checkOne` path against a real
 * Postgres-backed policy row. All data is synthetic and named so; each run
 * uses its own ids and removes nothing. No real external source is ever
 * contacted — every authority's policy defaults to disabled (see
 * docs/PHASE_5B_COMPLETION_REPORT.md), and the one network-touching test
 * here targets a loopback address specifically to prove it is refused.
 */
const owner = connect('DATABASE_URL');
const admin = connect('APP_ADMIN_DATABASE_URL');
const app = connect('APP_DATABASE_URL');

const run = `syn-${randomUUID().slice(0, 8)}`;
const id = (name: string) => `${run}-${name}`;
const [ANN] = [id('ann')];
const A = id('academy-a');

const audit = new AuditService(admin as never);
const shared = new TemplateSharedQueries(admin as never);
const policies = new AuthoritySourcePoliciesService(admin as never, audit);
const tenant = new TenantContextService(app as never);
const queued: string[] = [];
const notifications = new NotificationsService(
  admin as never,
  tenant,
  new NotificationPreferencesService(tenant),
  { add: async (_n: string, d: { eventId: string }) => queued.push(d.eventId) } as never,
);
const config = { get: (k: string) => (k === 'app.corsOrigin' ? 'https://vcs.example.test' : undefined) };
const monitoring = new SourceMonitoringService(admin as never, audit, notifications, shared, config as never);

let authorityId: string;
beforeAll(async () => {
  await assertTestDatabase([owner, admin, app]);
  await admin.user.create({ data: { id: ANN, email: `${ANN}@example.test` } });
  await admin.academy.create({ data: { id: A, name: `SYNTHETIC ${A}` } });
  await admin.role.create({
    data: { id: `${A}-Academy-Owner`, scope: 'academy', type: 'system', name: 'Academy Owner', academyId: A },
  });
  await admin.userRole.create({ data: { userId: ANN, roleId: `${A}-Academy-Owner`, academyId: A } });
  const authority = await admin.certificationAuthority.create({
    data: { id: id('authority'), code: id('authority'), name: 'SYNTHETIC authority' },
  });
  authorityId = authority.id;
}, 120_000);
afterAll(() => Promise.all([owner, admin, app].map((db) => db.$disconnect())));

describe('source_checks / source_review_tasks — grants', () => {
  it('an Academy’s own database session has no privilege at all on source_checks', async () => {
    await expect(
      tenant.withTenantContext({ userId: ANN, academyId: A }, (tx: Tx) => tx.sourceCheck.findMany()),
    ).rejects.toThrow(/permission denied|privilege/i);
  }, 30_000);

  it('an Academy’s own database session has no privilege at all on source_review_tasks', async () => {
    await expect(
      tenant.withTenantContext({ userId: ANN, academyId: A }, (tx: Tx) => tx.sourceReviewTask.findMany()),
    ).rejects.toThrow(/permission denied|privilege/i);
  }, 30_000);
});

describe('source_checks.dedupe_key — the scheduled sweep’s idempotency, enforced by a real unique index', () => {
  it('a second scheduled check for the same authority on the same day is a true no-op, not a second row', async () => {
    await policies.upsert('system', authorityId, {
      monitoringAllowed: true,
      collectionMode: 'approved_fetch',
      monitoringSourceUrl: 'https://authority.example.test/outline',
      monitoringFrequencyHours: 24,
    });
    const now = new Date();
    const simulate = async () => ({ outcome: 'ok' as const, fingerprint: undefined });
    const first = await monitoring.checkOne(authorityId, now, false, undefined, simulate);
    expect(first).toBeTruthy();
    const second = await monitoring.checkOne(authorityId, now, false, undefined, simulate);
    expect(second).toBeNull();
    const rows = await admin.sourceCheck.findMany({ where: { authorityId } });
    expect(rows).toHaveLength(1);
  }, 30_000);
});

describe('fetchSourceForMonitoring — the real SSRF guard, run through the full checkOne path', () => {
  it('refuses a loopback monitoringSourceUrl before ever connecting to it, and records that refusal', async () => {
    const loopbackAuthority = await admin.certificationAuthority.create({
      data: { id: id('authority-loopback'), code: id('authority-loopback'), name: 'SYNTHETIC loopback authority' },
    });
    await policies.upsert('system', loopbackAuthority.id, {
      monitoringAllowed: true,
      collectionMode: 'approved_fetch',
      monitoringSourceUrl: 'https://127.0.0.1:1/never-reached',
      monitoringFrequencyHours: 24,
    });
    const check = await monitoring.checkOne(loopbackAuthority.id, new Date(), true, undefined, fetchSourceForMonitoring);
    expect(check?.result).toBe('invalid_response');
    expect(check?.errorSummary).toMatch(/not a public address/i);
  }, 30_000);
});
