import type { NotificationChannel } from '@prisma/client';

export interface RenderedNotificationMessage {
  recipientUserId: string;
  recipientEmail: string;
  subject?: string;
  body: string;
  correlationId: string;
}

export interface NotificationSendResult {
  providerMessageId?: string;
}

/** Thrown by a provider's own `send()`. `kind: 'unavailable'` is the honest, non-retrying terminal state for a channel with no configured provider (never a fabricated success). `kind: 'send_failed'` is a transient failure BullMQ should retry. */
export class NotificationProviderError extends Error {
  constructor(
    message: string,
    public readonly kind: 'unavailable' | 'send_failed',
    public readonly providerName: string,
  ) {
    super(message);
    this.name = 'NotificationProviderError';
  }
}

export interface NotificationProvider {
  readonly name: string;
  readonly channel: NotificationChannel;
  /** Whether this provider has real, usable configuration — never true for a channel with no credentials/endpoint configured anywhere in `.env`. */
  isAvailable(): boolean;
  send(message: RenderedNotificationMessage): Promise<NotificationSendResult>;
}
