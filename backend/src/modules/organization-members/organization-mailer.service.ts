import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailNotificationProvider } from '../notifications/providers/email-notification-provider.service';

/**
 * Invitation and ownership emails, through the platform's own mail server
 * settings. They bypass the notification queue on purpose: queued
 * notifications store their content, and an invitation link is a secret.
 */
@Injectable()
export class OrganizationMailer {
  private readonly logger = new Logger(OrganizationMailer.name);
  private readonly webUrl: string;

  constructor(
    config: ConfigService,
    private readonly email: EmailNotificationProvider,
  ) {
    this.webUrl = (config.get<string>('app.corsOrigin') ?? '').replace(/\/+$/, '');
  }

  invitation(
    to: { id: string; email: string },
    details: {
      organization: string;
      role: string;
      invitedBy: string;
      expiresAt: Date;
      token: string;
    },
  ): Promise<boolean> {
    // After '#', so the token never reaches a server log or a Referer header.
    const link = `${this.webUrl}/invitations#token=${details.token}`;
    return this.send(to, `You are invited to join ${details.organization}`, [
      `${details.invitedBy} has invited you to join ${details.organization} on the Vendor Certification Platform as ${details.role}.`,
      `Open this link to accept or decline:\n${link}`,
      `Sign in with ${to.email}. If you have no account yet, register with that same address first.`,
      `The invitation expires on ${date(details.expiresAt)}. If you did not expect it, you can ignore this email.`,
    ]);
  }

  ownershipRequest(
    to: { id: string; email: string },
    details: { organization: string; from: string; expiresAt: Date },
  ): Promise<boolean> {
    return this.send(to, `You are asked to become Owner of ${details.organization}`, [
      `${details.from} wants to hand over ownership of ${details.organization} to you.`,
      `Nothing changes until you accept. Sign in and open:\n${this.webUrl}/invitations`,
      `The request expires on ${date(details.expiresAt)}.`,
    ]);
  }

  /** False when the email could not be handed to the mail server. Never throws: the invitation exists either way. */
  private async send(
    to: { id: string; email: string },
    subject: string,
    paragraphs: string[],
  ): Promise<boolean> {
    try {
      await this.email.send({
        recipientUserId: to.id,
        recipientEmail: to.email,
        // Organization names are free text; a line break would forge a header.
        subject: subject.replace(/[\r\n]+/g, ' '),
        body: paragraphs.join('\n\n'),
        correlationId: randomUUID(),
      });
      return true;
    } catch {
      this.logger.warn({ event: 'organization.email.not_sent', userId: to.id });
      return false;
    }
  }
}

const date = (value: Date): string => `${value.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
