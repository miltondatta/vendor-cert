import { PrismaClient } from '@prisma/client';
import type { Job } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import type { WebhookDeliverJobData } from '../../src/modules/integrations/webhooks.constants';
import { WebhookSubscriptionsService } from '../../src/modules/integrations/webhook-subscriptions.service';
import { WebhooksDispatchService } from '../../src/modules/integrations/webhooks-dispatch.service';
import { WebhooksProcessor } from '../../src/modules/integrations/webhooks.processor';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';

const canRun = Boolean(
  process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL && process.env.DATABASE_URL,
);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

function fakeJob(deliveryId: string, attempts = 5): Job<WebhookDeliverJobData> {
  return {
    data: { deliveryId },
    opts: { attempts },
    timestamp: Date.now(),
  } as unknown as Job<WebhookDeliverJobData>;
}

/**
 * Milestone 15 Part C — proves the real dispatch → match-by-event-type →
 * delivery-row → processor pipeline, against the real database, using the
 * real (unmocked) SSRF guard — not a fake deliverer. A webhook pointed at
 * any address reachable from this test environment is necessarily a
 * loopback/private one, so the one case this suite can prove end-to-end
 * without a real external receiver is exactly the security-critical one:
 * the guard really is wired into the processor, and blocks what it should,
 * terminally (never retried, since no retry makes a private address safe).
 */
describe.skipIf(!canRun)('Webhooks (integration — requires a live, seeded database)', () => {
  const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
  const tenantPrisma = new TenantPrismaService(fakeConfig(process.env.APP_DATABASE_URL as string));
  const tenantContext = new TenantContextService(tenantPrisma);
  const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

  const audit = new AuditService(admin);
  const subscriptions = new WebhookSubscriptionsService(admin, tenantContext, audit);
  const queuedJobs: WebhookDeliverJobData[] = [];
  const fakeQueue = {
    add: async (_name: string, data: WebhookDeliverJobData) => {
      queuedJobs.push(data);
    },
  };
  const dispatch = new WebhooksDispatchService(admin, fakeQueue as never);
  const processor = new WebhooksProcessor(admin);

  const prefix = 'webhooks-it';
  let reviewerUserId: string;
  let academyAId: string;
  let academyBId: string;

  async function cleanup() {
    await owner.$executeRawUnsafe(
      `DELETE FROM webhook_deliveries WHERE subscription_id IN (SELECT id FROM webhook_subscriptions WHERE created_by_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%'))`,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM webhook_subscriptions WHERE created_by_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM academy_members WHERE academy_id LIKE '${prefix}-%'`,
    );
    await owner.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
    await owner.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
  }

  beforeAll(async () => {
    await admin.$connect();
    await cleanup();
    const reviewer = await admin.user.create({
      data: { email: `${prefix}-reviewer@example.com` },
    });
    reviewerUserId = reviewer.id;
    const academyA = await admin.academy.create({
      data: { id: `${prefix}-academy-a`, name: `${prefix} Academy A`, status: 'active' },
    });
    academyAId = academyA.id;
    const academyB = await admin.academy.create({
      data: { id: `${prefix}-academy-b`, name: `${prefix} Academy B`, status: 'active' },
    });
    academyBId = academyB.id;
    for (const academyId of [academyAId, academyBId]) {
      await admin.academyMember.create({
        data: {
          userId: reviewerUserId,
          academyId,
          status: 'active',
          invitationStatus: 'not_applicable',
          joinedAt: new Date(),
        },
      });
    }
  });

  afterAll(async () => {
    await cleanup();
    await admin.$disconnect();
    await owner.$disconnect();
  });

  it('create returns the raw secret once; every subsequent read redacts it', async () => {
    const created = await subscriptions.createForAcademy(reviewerUserId, academyAId, {
      url: 'http://127.0.0.1:9/hook',
      eventTypes: ['academy.approved'],
    });
    expect(created.secret).toMatch(/^[0-9a-f]{64}$/);

    const list = await subscriptions.listForAcademy(reviewerUserId, academyAId);
    const found = list.find((s) => s.id === created.id);
    expect(found).toBeDefined();
    expect((found as unknown as Record<string, unknown>).secret).toBeUndefined();
    expect(found?.secretPreview).toBe(`...${created.secret.slice(-4)}`);
  });

  it('academy B cannot see academy A subscriptions (RLS, not an app-level filter)', async () => {
    const listFromB = await subscriptions.listForAcademy(reviewerUserId, academyBId);
    expect(listFromB).toEqual([]);
  });

  it('dispatch matches only subscriptions whose eventTypes include the exact event type', async () => {
    const sub = await subscriptions.createForAcademy(reviewerUserId, academyAId, {
      url: 'http://127.0.0.1:9/match-test',
      eventTypes: ['academy.suspended'],
    });

    await dispatch.dispatch({
      academyId: academyAId,
      eventType: 'academy.approved', // not subscribed
      payload: { academyId: academyAId },
    });
    let deliveries = await admin.webhookDelivery.findMany({ where: { subscriptionId: sub.id } });
    expect(deliveries).toEqual([]);

    await dispatch.dispatch({
      academyId: academyAId,
      eventType: 'academy.suspended', // subscribed
      payload: { academyId: academyAId },
    });
    deliveries = await admin.webhookDelivery.findMany({ where: { subscriptionId: sub.id } });
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]?.status).toBe('pending');
    expect(queuedJobs.some((j) => j.deliveryId === deliveries[0]?.id)).toBe(true);
  });

  it('a platform-wide subscription is matched regardless of which academy the event belongs to', async () => {
    const platformSub = await subscriptions.createForPlatform(reviewerUserId, {
      url: 'http://127.0.0.1:9/platform-hook',
      eventTypes: ['academy.terminated'],
    });

    await dispatch.dispatch({
      academyId: academyBId,
      eventType: 'academy.terminated',
      payload: { academyId: academyBId },
    });

    const deliveries = await admin.webhookDelivery.findMany({
      where: { subscriptionId: platformSub.id },
    });
    expect(deliveries).toHaveLength(1);
  });

  it('the processor blocks a loopback URL via the real SSRF guard, terminally (never retried)', async () => {
    const sub = await subscriptions.createForAcademy(reviewerUserId, academyAId, {
      url: 'http://127.0.0.1:9/ssrf-test',
      eventTypes: ['academy.approved'],
    });
    const delivery = await admin.webhookDelivery.create({
      data: {
        subscriptionId: sub.id,
        eventType: 'academy.approved',
        payload: { academyId: academyAId },
        status: 'pending',
      },
    });

    await expect(processor.process(fakeJob(delivery.id, 5))).resolves.toBeUndefined();

    const updated = await admin.webhookDelivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });
    expect(updated.status).toBe('abandoned');
    expect(updated.attempts).toBe(1);
    expect(updated.lastError).toMatch(/not a public address/);
  });

  it('disabling a subscription stops it from matching future dispatches', async () => {
    const sub = await subscriptions.createForAcademy(reviewerUserId, academyAId, {
      url: 'http://127.0.0.1:9/toggle-test',
      eventTypes: ['academy.approved'],
    });
    await subscriptions.updateForAcademy(reviewerUserId, academyAId, sub.id, {
      status: 'disabled',
    });

    await dispatch.dispatch({
      academyId: academyAId,
      eventType: 'academy.approved',
      payload: { academyId: academyAId },
    });
    const deliveries = await admin.webhookDelivery.findMany({
      where: { subscriptionId: sub.id },
    });
    expect(deliveries).toEqual([]);
  });
});
