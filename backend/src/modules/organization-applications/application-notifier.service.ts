import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type NotificationEvent, type OrganizationApplication, type User } from '@prisma/client';
import { SUPER_ADMIN } from '../../common/security/role-policy';
import { NotificationsService } from '../notifications/notifications.service';
import type { Tx } from './application-records.service';

export type ApplicantNotice =
  | 'submitted'
  | 'under_review'
  | 'information_requested'
  | 'resubmitted'
  | 'approved'
  | 'rejected'
  | 'activated';
export type ReviewerNotice = 'awaiting_review' | 'activation_failed';

/**
 * Notifications are written in the transaction of the change they report
 * and sent after it. They name the application and link to it; what a
 * reviewer or applicant wrote is only shown after signing in.
 */
@Injectable()
export class ApplicationNotifier {
  private readonly webUrl: string;

  constructor(
    config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {
    this.webUrl = (config.get<string>('app.corsOrigin') ?? '').replace(/\/+$/, '');
  }

  async applicant(
    tx: Tx,
    application: OrganizationApplication,
    notice: ApplicantNotice,
  ): Promise<NotificationEvent[]> {
    if (!application.applicantUserId) return [];
    const user = await tx.user.findUniqueOrThrow({ where: { id: application.applicantUserId } });
    const path = notice === 'activated' ? '/' : '/apply/organization';
    return this.record(tx, application, user, notice, path);
  }

  /** Every active Super Admin, because no reviewer is assigned before the review starts. */
  async superAdmins(
    tx: Tx,
    application: OrganizationApplication,
    notice: ReviewerNotice,
  ): Promise<NotificationEvent[]> {
    const reviewers = await tx.user.findMany({
      where: {
        id: { not: application.applicantUserId ?? '' },
        status: 'active',
        deletedAt: null,
        userRoles: {
          some: {
            status: 'active',
            deletedAt: null,
            role: { scope: 'platform', name: SUPER_ADMIN, type: 'system' },
          },
        },
      },
    });
    const events: NotificationEvent[] = [];
    for (const user of reviewers) {
      const path = `/admin/applications/application/${application.id}`;
      events.push(...(await this.record(tx, application, user, notice, path)));
    }
    return events;
  }

  deliver(events: readonly NotificationEvent[]): Promise<void> {
    return this.notifications.deliver(events);
  }

  private record(
    tx: Tx,
    application: OrganizationApplication,
    to: User,
    notice: ApplicantNotice | ReviewerNotice,
    path: string,
  ): Promise<NotificationEvent[]> {
    return this.notifications.record(tx, {
      recipientUserId: to.id,
      eventType: `organization_application.${notice}`,
      channels: ['in_app', 'email'],
      payload: {
        recipient: to.firstName ?? to.email,
        organization: application.organizationName,
        reference: application.reference,
        link: `${this.webUrl}${path}`,
      },
      referenceType: 'organization_application',
      referenceId: application.id,
      academyId: application.academyId ?? undefined,
      corporateId: application.corporateId ?? undefined,
    });
  }
}
