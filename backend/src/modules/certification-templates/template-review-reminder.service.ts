import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TemplateVersionStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import type { TemplateReviewConfig } from '../../common/config/configuration';
import { NotificationsService } from '../notifications/notifications.service';
import { TemplateSharedQueries } from './template-shared-queries.service';

const REVIEWED_FAMILY: TemplateVersionStatus[] = ['published', 'suspended'];
type Kind = 'upcoming' | 'due_today' | 'overdue';
const REQUIRED_ACTION: Record<Kind, string> = {
  upcoming: 'Review this template before its review date, or reschedule it.',
  due_today: 'This template is due for review today.',
  overdue: 'This template is overdue for review. Review it and set its next review date.',
};

/**
 * Phase 5A §6 — the daily sweep behind the review reminders. A repeatable
 * BullMQ job (see the processor) calls `run` once a day; this never changes
 * a template, only reads `nextReviewOn` and writes `NotificationEvent`s.
 *
 * Idempotent by construction: each reminder's `dedupeKey` names the
 * version, the kind of reminder and the review date (or, for an overdue
 * one, the calendar week), so a rerun of the same day's sweep — or a
 * worker retry — always collides with the row it already wrote instead of
 * writing a second one. The unique index on `dedupe_key` is what actually
 * enforces this: the write is attempted unconditionally, duplicates simply
 * never land.
 */
@Injectable()
export class TemplateReviewReminderService {
  private readonly logger = new Logger(TemplateReviewReminderService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly notifications: NotificationsService,
    private readonly shared: TemplateSharedQueries,
    private readonly config: ConfigService,
  ) {}

  async run(now = new Date()): Promise<{ considered: number; sent: number }> {
    const { upcomingDays } = this.config.get<TemplateReviewConfig>('templateReview')!;
    const recipients = await this.shared.holdersOf('certification.template.verify');
    if (!recipients.length) return { considered: 0, sent: 0 };
    const recipientUsers = await this.admin.user.findMany({ where: { id: { in: recipients } } });
    const nameOf = (id: string) => {
      const u = recipientUsers.find((r) => r.id === id);
      return u?.firstName ?? u?.email ?? '';
    };

    const versions = await this.admin.certificationTemplateVersion.findMany({
      where: { academyId: null, status: { in: REVIEWED_FAMILY }, nextReviewOn: { not: null } },
    });
    const webUrl = String(this.config.get<string>('app.corsOrigin') ?? '').replace(/\/+$/, '');
    let sent = 0;
    for (const version of versions) {
      const due = version.nextReviewOn!;
      const diffDays = daysBetween(startOfDay(now), startOfDay(due));
      const kind: Kind | null =
        diffDays < 0 ? 'overdue' : diffDays === 0 ? 'due_today' : diffDays <= upcomingDays ? 'upcoming' : null;
      if (!kind) continue;

      const template = await this.admin.certificationTemplate.findFirst({
        where: { id: version.templateId },
      });
      if (!template) continue;
      const [certification, authority] = await Promise.all([
        template.certificationId
          ? this.admin.certification.findFirst({ where: { id: template.certificationId } })
          : null,
        template.authorityId
          ? this.admin.certificationAuthority.findFirst({ where: { id: template.authorityId } })
          : null,
      ]);

      // One dedupe bucket per (version, kind, review date); overdue also buckets by
      // week, so a governance-critical reminder still repeats instead of going silent.
      const bucket =
        kind === 'overdue'
          ? `${isoWeekKey(now)}`
          : due.toISOString().slice(0, 10);
      const dedupeKey = `template-review:${version.id}:${kind}:${bucket}`;

      for (const recipientUserId of recipients) {
        const events = await this.notifications.send({
          recipientUserId,
          eventType: `certification_template.review_${kind}`,
          // §6 — an overdue governance reminder must reach the in-app inbox regardless
          // of preference; see MANDATORY_NOTIFICATION_EVENT_PREFIXES.
          channels: kind === 'overdue' ? ['in_app', 'email'] : ['in_app'],
          payload: {
            recipient: nameOf(recipientUserId),
            authority: authority?.name ?? '',
            certification: certification?.name ?? '',
            template: template.title,
            version: version.versionNumber,
            reviewStatus: kind,
            nextReviewOn: due.toISOString().slice(0, 10),
            requiredAction: REQUIRED_ACTION[kind],
            link: `${webUrl}/admin/template-reviews/${template.id}?version=${version.id}`,
          },
          referenceType: 'certification_template_version',
          referenceId: version.id,
          dedupeKey: `${dedupeKey}:${recipientUserId}`,
        });
        sent += events.length;
      }
    }
    this.logger.log({ event: 'template_review.sweep', considered: versions.length, sent });
    return { considered: versions.length, sent };
  }
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

/** A stable per-week bucket, coarse enough that an overdue reminder repeats roughly weekly. */
function isoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86_400_000 - 3) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
