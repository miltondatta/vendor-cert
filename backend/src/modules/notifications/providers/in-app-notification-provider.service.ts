import { Injectable } from '@nestjs/common';
import { NotificationChannel } from '@prisma/client';
import type {
  NotificationProvider,
  NotificationSendResult,
  RenderedNotificationMessage,
} from '../notification-provider.interface';

/**
 * The in-app channel's own "delivery" is simply the `NotificationEvent` row
 * being queryable via `GET /me/notifications` — there is no external
 * network call to make or fail. Always available; `send()` never throws.
 */
@Injectable()
export class InAppNotificationProvider implements NotificationProvider {
  readonly name = 'in-app';
  readonly channel = NotificationChannel.in_app;

  isAvailable(): boolean {
    return true;
  }

  async send(_message: RenderedNotificationMessage): Promise<NotificationSendResult> {
    return {};
  }
}
