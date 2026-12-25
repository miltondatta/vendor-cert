import { Injectable } from '@nestjs/common';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { EntitlementsService, type SubscriberRef } from './entitlements.service';

/**
 * Brief §12 "Academy APIs" / "Corporate APIs" — identical read-only
 * surface for both subscriber types, parameterized rather than
 * duplicated (brief §4's own "the same entitlement service must be
 * reusable across both subscriber types," extended here to the
 * self-service read surface too). Reads go through
 * `TenantContextService`/`app_user` — real, RLS-enforced isolation: an
 * Academy/Corporate caller only ever sees rows RLS resolves for their own
 * `academyId`/`corporateId` context, never another subscriber's, even if
 * this service had a bug — see the two thin controllers for exactly how
 * little they trust the caller (the route's own `:academyId`/
 * `:corporateId`, already proven by `TenantGuard`, is the only id ever
 * used). `EntitlementsService` itself still reads via `AdminPrismaService`
 * for the resolved-entitlement computation (it has no tenant context
 * concept at all, by design — see its own header), but every row this
 * service hands back about the subscription/history itself comes from
 * the RLS-bound connection.
 */
@Injectable()
export class SubscriptionSelfServiceService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async getCurrentSubscription(userId: string, subscriber: SubscriberRef) {
    return this.withContext(userId, subscriber, (tx) =>
      tx.subscription.findFirst({
        where: {
          subscriberType: subscriber.subscriberType,
          subscriberId: subscriber.subscriberId,
          status: { notIn: ['cancelled', 'expired'] },
        },
        include: { plan: true, planVersion: { include: { entitlements: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  async getHistory(userId: string, subscriber: SubscriberRef) {
    return this.withContext(userId, subscriber, async (tx) => {
      const subscriptions = await tx.subscription.findMany({
        where: { subscriberType: subscriber.subscriberType, subscriberId: subscriber.subscriberId },
        select: { id: true },
      });
      return tx.subscriptionHistory.findMany({
        where: { subscriptionId: { in: subscriptions.map((s) => s.id) } },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async getPeriods(userId: string, subscriber: SubscriberRef) {
    return this.withContext(userId, subscriber, async (tx) => {
      const subscriptions = await tx.subscription.findMany({
        where: { subscriberType: subscriber.subscriberType, subscriberId: subscriber.subscriberId },
        select: { id: true },
      });
      return tx.subscriptionPeriod.findMany({
        where: { subscriptionId: { in: subscriptions.map((s) => s.id) } },
        orderBy: { periodStart: 'desc' },
      });
    });
  }

  /**
   * Caller membership/permission (`subscription.view`/`corp.subscription.view`)
   * is already proven by `TenantGuard`/`PermissionGuard` before a
   * controller ever calls this — `EntitlementsService` itself has no
   * tenant-context concept (see its own header), so this is simply the
   * trusted internal resolution, not a second authorization check.
   */
  async getEntitlements(subscriber: SubscriberRef) {
    const resolved = await this.entitlements.getAllEntitlements(subscriber);
    return Promise.all(
      resolved.map(async (e) => ({
        ...e,
        usage: await this.entitlements.getUsage(subscriber, e.featureKey),
      })),
    );
  }

  private async withContext<T>(
    userId: string,
    subscriber: SubscriberRef,
    fn: Parameters<TenantContextService['withTenantContext']>[1],
  ): Promise<T> {
    return this.tenantContext.withTenantContext(
      {
        userId,
        academyId: subscriber.subscriberType === 'academy' ? subscriber.subscriberId : undefined,
        corporateId:
          subscriber.subscriberType === 'corporate' ? subscriber.subscriberId : undefined,
      },
      fn,
    ) as Promise<T>;
  }
}
