import { Injectable } from '@nestjs/common';
import { NotificationChannel } from '@prisma/client';
import type { NotificationProvider } from './notification-provider.interface';
import { EmailNotificationProvider } from './providers/email-notification-provider.service';
import { InAppNotificationProvider } from './providers/in-app-notification-provider.service';

/**
 * The one place "which provider for this channel" is resolved — mirrors
 * `AiProviderRegistry`'s own shape (Milestone 14). No SMS provider is
 * registered: none is configured anywhere in this deployment, and the
 * brief itself only asks for SMS "if a provider is configured" — never
 * invented.
 */
@Injectable()
export class NotificationProviderRegistry {
  private readonly providers = new Map<NotificationChannel, NotificationProvider>();

  constructor(inApp: InAppNotificationProvider, email: EmailNotificationProvider) {
    this.providers.set(inApp.channel, inApp);
    this.providers.set(email.channel, email);
  }

  resolve(channel: NotificationChannel): NotificationProvider | undefined {
    return this.providers.get(channel);
  }

  /** Platform-admin visibility — never exposes a credential (SMTP password is never read here). */
  describeStatus() {
    return {
      channels: [...this.providers.entries()].map(([channel, provider]) => ({
        channel,
        providerName: provider.name,
        isAvailable: provider.isAvailable(),
      })),
      note: 'SMS has no registered provider in this deployment — no credential is configured anywhere, and none is invented.',
    };
  }
}
