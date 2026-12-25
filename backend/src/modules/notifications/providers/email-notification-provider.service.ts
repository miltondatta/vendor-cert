import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationChannel } from '@prisma/client';
import { createTransport, type Transporter } from 'nodemailer';
import type { SmtpConfig } from '../../../common/config/configuration';
import {
  NotificationProviderError,
  type NotificationProvider,
  type NotificationSendResult,
  type RenderedNotificationMessage,
} from '../notification-provider.interface';

/**
 * Real SMTP delivery via `nodemailer`, against the exact `SMTP_*`
 * configuration that has been present in `.env`/`configuration.ts` since
 * Milestone 02 but never used by any code until this milestone — the same
 * "existing, unused config" discovery pattern Milestone 14 found for S3.
 * `isAvailable()` is false, and `send()` throws `kind: 'unavailable'`,
 * whenever `SMTP_HOST`/`SMTP_FROM` are not both set — never a fabricated
 * send against absent configuration.
 */
@Injectable()
export class EmailNotificationProvider implements NotificationProvider {
  readonly name = 'smtp';
  readonly channel = NotificationChannel.email;
  private readonly logger = new Logger(EmailNotificationProvider.name);
  private transporter: Transporter | null = null;

  constructor(private readonly config: ConfigService) {}

  private get smtp(): SmtpConfig {
    return this.config.get<SmtpConfig>('smtp') ?? {};
  }

  isAvailable(): boolean {
    const { host, from } = this.smtp;
    return Boolean(host && from);
  }

  private getTransporter(): Transporter {
    if (this.transporter) return this.transporter;
    const { host, port, user, password } = this.smtp;
    this.transporter = createTransport({
      host,
      port: port ?? 587,
      secure: false,
      auth: user ? { user, pass: password } : undefined,
    });
    return this.transporter;
  }

  async send(message: RenderedNotificationMessage): Promise<NotificationSendResult> {
    if (!this.isAvailable()) {
      throw new NotificationProviderError(
        'No SMTP configuration present (SMTP_HOST/SMTP_FROM unset) — email delivery is unavailable in this deployment.',
        'unavailable',
        this.name,
      );
    }
    try {
      const info = await this.getTransporter().sendMail({
        from: this.smtp.from,
        to: message.recipientEmail,
        subject: message.subject ?? '(No subject)',
        text: message.body,
        headers: { 'X-Correlation-Id': message.correlationId },
      });
      return { providerMessageId: info.messageId };
    } catch (error) {
      this.logger.warn(`SMTP send failed: ${(error as Error).message}`);
      throw new NotificationProviderError(
        `SMTP send failed: ${(error as Error).message}`,
        'send_failed',
        this.name,
      );
    }
  }
}
