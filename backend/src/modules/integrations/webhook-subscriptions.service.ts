import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { Prisma, type WebhookSubscription } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import type { CreateWebhookSubscriptionDto } from './dto/create-webhook-subscription.dto';
import type { UpdateWebhookSubscriptionDto } from './dto/update-webhook-subscription.dto';

export type RedactedWebhookSubscription = Omit<WebhookSubscription, 'secret'> & {
  secretPreview: string;
};

/**
 * Milestone 15 Part C §16 — webhook subscription management for all three
 * owner scopes. Platform-owned rows go through `AdminPrismaService`
 * (BYPASSRLS — the same precedent every platform-only table in this schema
 * uses); academy/corporate rows go through `TenantContextService`, the
 * table's own RLS being the real enforcement. The raw `secret` is returned
 * in full only from `create*` — every other read goes through `redact()`.
 */
@Injectable()
export class WebhookSubscriptionsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  private generateSecret(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private redact(subscription: WebhookSubscription): RedactedWebhookSubscription {
    const { secret, ...rest } = subscription;
    return { ...rest, secretPreview: `...${secret.slice(-4)}` } as RedactedWebhookSubscription;
  }

  // --- Academy scope ---------------------------------------------------

  async listForAcademy(actorUserId: string, academyId: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const rows = await tx.webhookSubscription.findMany({
        where: { academyId },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map((r) => this.redact(r));
    });
  }

  async createForAcademy(
    actorUserId: string,
    academyId: string,
    dto: CreateWebhookSubscriptionDto,
  ) {
    const secret = this.generateSecret();
    const created = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      (tx) =>
        tx.webhookSubscription.create({
          data: {
            ownerType: 'academy',
            academyId,
            url: dto.url,
            secret,
            eventTypes: dto.eventTypes,
            createdByUserId: actorUserId,
          },
        }),
    );
    await this.audit.record({
      actorUserId,
      action: 'webhook.subscription.create',
      targetType: 'webhook_subscription',
      targetId: created.id,
      academyId,
      metadata: { url: dto.url, eventTypes: dto.eventTypes },
    });
    return { ...this.redact(created), secret };
  }

  async updateForAcademy(
    actorUserId: string,
    academyId: string,
    subscriptionId: string,
    dto: UpdateWebhookSubscriptionDto,
  ) {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const existing = await tx.webhookSubscription.findUnique({
          where: { id: subscriptionId },
        });
        if (!existing || existing.academyId !== academyId) {
          throw new NotFoundException('Webhook subscription not found.');
        }
        return tx.webhookSubscription.update({
          where: { id: subscriptionId },
          data: { status: dto.status },
        });
      },
    );
    await this.audit.record({
      actorUserId,
      action: 'webhook.subscription.update',
      targetType: 'webhook_subscription',
      targetId: subscriptionId,
      academyId,
      metadata: { status: dto.status },
    });
    return this.redact(updated);
  }

  // --- Corporate scope ---------------------------------------------------

  async listForCorporate(actorUserId: string, corporateId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const rows = await tx.webhookSubscription.findMany({
          where: { corporateId },
          orderBy: { createdAt: 'desc' },
        });
        return rows.map((r) => this.redact(r));
      },
    );
  }

  async createForCorporate(
    actorUserId: string,
    corporateId: string,
    dto: CreateWebhookSubscriptionDto,
  ) {
    const secret = this.generateSecret();
    const created = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      (tx) =>
        tx.webhookSubscription.create({
          data: {
            ownerType: 'corporate',
            corporateId,
            url: dto.url,
            secret,
            eventTypes: dto.eventTypes,
            createdByUserId: actorUserId,
          },
        }),
    );
    await this.audit.record({
      actorUserId,
      action: 'webhook.subscription.create',
      targetType: 'webhook_subscription',
      targetId: created.id,
      corporateId,
      metadata: { url: dto.url, eventTypes: dto.eventTypes },
    });
    return { ...this.redact(created), secret };
  }

  async updateForCorporate(
    actorUserId: string,
    corporateId: string,
    subscriptionId: string,
    dto: UpdateWebhookSubscriptionDto,
  ) {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const existing = await tx.webhookSubscription.findUnique({
          where: { id: subscriptionId },
        });
        if (!existing || existing.corporateId !== corporateId) {
          throw new NotFoundException('Webhook subscription not found.');
        }
        return tx.webhookSubscription.update({
          where: { id: subscriptionId },
          data: { status: dto.status },
        });
      },
    );
    await this.audit.record({
      actorUserId,
      action: 'webhook.subscription.update',
      targetType: 'webhook_subscription',
      targetId: subscriptionId,
      corporateId,
      metadata: { status: dto.status },
    });
    return this.redact(updated);
  }

  // --- Platform scope ---------------------------------------------------

  async listForPlatform() {
    const rows = await this.admin.webhookSubscription.findMany({
      where: { ownerType: 'platform' },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.redact(r));
  }

  async createForPlatform(actorUserId: string, dto: CreateWebhookSubscriptionDto) {
    const secret = this.generateSecret();
    const created = await this.admin.webhookSubscription.create({
      data: {
        ownerType: 'platform',
        url: dto.url,
        secret,
        eventTypes: dto.eventTypes,
        createdByUserId: actorUserId,
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'webhook.subscription.create',
      targetType: 'webhook_subscription',
      targetId: created.id,
      metadata: { url: dto.url, eventTypes: dto.eventTypes },
    });
    return { ...this.redact(created), secret };
  }

  async updateForPlatform(
    actorUserId: string,
    subscriptionId: string,
    dto: UpdateWebhookSubscriptionDto,
  ) {
    const existing = await this.admin.webhookSubscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!existing || existing.ownerType !== 'platform') {
      throw new NotFoundException('Webhook subscription not found.');
    }
    const updated = await this.admin.webhookSubscription.update({
      where: { id: subscriptionId },
      data: { status: dto.status },
    });
    await this.audit.record({
      actorUserId,
      action: 'webhook.subscription.update',
      targetType: 'webhook_subscription',
      targetId: subscriptionId,
      metadata: { status: dto.status },
    });
    return this.redact(updated);
  }

  // --- Delivery history (read-only, any scope) --------------------------

  async listDeliveries(
    actorUserId: string,
    subscriptionId: string,
    scope: { academyId?: string; corporateId?: string },
  ) {
    if (scope.academyId) {
      return this.tenantContext.withTenantContext(
        { userId: actorUserId, academyId: scope.academyId },
        (tx) => this.deliveriesFor(tx, subscriptionId, scope),
      );
    }
    if (scope.corporateId) {
      return this.tenantContext.withTenantContext(
        { userId: actorUserId, corporateId: scope.corporateId },
        (tx) => this.deliveriesFor(tx, subscriptionId, scope),
      );
    }
    const subscription = await this.admin.webhookSubscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!subscription || subscription.ownerType !== 'platform') {
      throw new ForbiddenException('Webhook subscription not found.');
    }
    return this.admin.webhookDelivery.findMany({
      where: { subscriptionId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  private async deliveriesFor(
    tx: Prisma.TransactionClient,
    subscriptionId: string,
    scope: { academyId?: string; corporateId?: string },
  ) {
    const subscription = await tx.webhookSubscription.findUnique({
      where: { id: subscriptionId },
    });
    if (
      !subscription ||
      (scope.academyId && subscription.academyId !== scope.academyId) ||
      (scope.corporateId && subscription.corporateId !== scope.corporateId)
    ) {
      throw new NotFoundException('Webhook subscription not found.');
    }
    return tx.webhookDelivery.findMany({
      where: { subscriptionId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
