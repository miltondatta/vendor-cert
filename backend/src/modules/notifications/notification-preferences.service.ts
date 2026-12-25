import { Injectable } from '@nestjs/common';
import type { NotificationChannel } from '@prisma/client';
import { TenantContextService } from '../../prisma/tenant-context.service';
import type { SetNotificationPreferenceDto } from './dto/notification-preference.dto';

/**
 * Brief §6 — self-owned, self-editable, mirrors `candidate_profiles`' own
 * self-row RLS/grant shape (real `app_user` writes, never admin-only).
 * A missing row for a given (eventCategory, channel) means "use the
 * default" — resolved as `enabled: true` by `NotificationsService`, never
 * defaulted to disabled by a merely-absent row.
 */
@Injectable()
export class NotificationPreferencesService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async list(userId: string) {
    return this.tenantContext.withTenantContext({ userId }, (tx) =>
      tx.notificationPreference.findMany({ where: { userId } }),
    );
  }

  async set(userId: string, dto: SetNotificationPreferenceDto) {
    return this.tenantContext.withTenantContext({ userId }, (tx) =>
      tx.notificationPreference.upsert({
        where: {
          userId_eventCategory_channel: {
            userId,
            eventCategory: dto.eventCategory,
            channel: dto.channel,
          },
        },
        create: {
          userId,
          eventCategory: dto.eventCategory,
          channel: dto.channel,
          enabled: dto.enabled,
        },
        update: { enabled: dto.enabled },
      }),
    );
  }

  /** Resolved by `NotificationsService` — `undefined` means "no explicit preference row", distinct from an explicit `false`. */
  async resolve(
    userId: string,
    eventCategory: string,
    channel: NotificationChannel,
  ): Promise<boolean | undefined> {
    const pref = await this.tenantContext.withTenantContext({ userId }, (tx) =>
      tx.notificationPreference.findUnique({
        where: { userId_eventCategory_channel: { userId, eventCategory, channel } },
      }),
    );
    return pref?.enabled;
  }
}
