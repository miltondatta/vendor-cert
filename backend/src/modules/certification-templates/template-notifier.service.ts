import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CertificationTemplate,
  CertificationTemplateVersion,
  NotificationEvent,
  Prisma,
} from '@prisma/client';
import { staffWith } from '../identity/staff-with';
import { NotificationsService } from '../notifications/notifications.service';
import { selectionBlocker } from './template-catalogue.service';
import { usageOf } from './template-usage';

export type TemplateNotice = 'new_version' | 'suspended' | 'retired' | 'unavailable';
type Tx = Prisma.TransactionClient;

/** A change with many recipients writes many rows: more time than the default ten seconds. */
export const NOTICE_TRANSACTION = { timeout: 60_000, maxWait: 10_000 };

/**
 * Phase 3B — tells the Academies that use an official template what became
 * of it. Written in the transaction of the change itself, which happens once,
 * so nobody is told twice and no change goes unreported; sent after it
 * commits. A notice names the template and its version, never another
 * Academy, nor the reason the platform recorded for itself.
 */
@Injectable()
export class TemplateNotifier {
  constructor(
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  /** A version of an official template was published, suspended or retired. */
  async versionChanged(
    tx: Tx,
    notice: Exclude<TemplateNotice, 'unavailable'>,
    templateId: string,
    versionId: string,
  ): Promise<NotificationEvent[]> {
    const versions = await tx.certificationTemplateVersion.findMany({ where: { templateId } });
    // A new version concerns whoever uses an older one; the rest only those who use this one.
    const concerned =
      notice === 'new_version' ? versions.filter((v) => v.id !== versionId) : [{ id: versionId }];
    return this.record(
      tx,
      notice,
      templateId,
      versions.find((v) => v.id === versionId)!,
      concerned.map((v) => v.id),
    );
  }

  /** The exam, certification or authority behind published templates is no longer in use. */
  async catalogueClosed(
    tx: Tx,
    of: { certificationExamId: string } | { certificationId: string } | { authorityId: string },
  ): Promise<NotificationEvent[]> {
    const templates = await tx.certificationTemplate.findMany({
      where: { ...of, kind: 'official', status: 'active' },
    });
    const events: NotificationEvent[] = [];
    for (const template of templates) {
      const { id } = template;
      const versions = await tx.certificationTemplateVersion.findMany({
        where: { templateId: id },
      });
      const published = versions.find((v) => v.status === 'published');
      // Without one, nothing could be made from the template before either.
      if (!published) continue;
      if (await this.wasUnusable(tx, template, published, of)) continue;
      const ids = versions.map((v) => v.id);
      events.push(...(await this.record(tx, 'unavailable', id, published, ids)));
    }
    return events;
  }

  /** Closed for another reason already, which was reported then: this change makes no difference. */
  private async wasUnusable(
    tx: Tx,
    template: CertificationTemplate,
    published: CertificationTemplateVersion,
    of: object,
  ): Promise<boolean> {
    const [exam, certification, authority] = await Promise.all([
      tx.certificationExam.findFirst({ where: { id: template.certificationExamId ?? '' } }),
      tx.certification.findFirst({ where: { id: template.certificationId ?? '' } }),
      tx.certificationAuthority.findFirst({ where: { id: template.authorityId ?? '' } }),
    ]);
    // As it was before: what has just been closed was still in use.
    if (exam && 'certificationExamId' in of) exam.status = 'active';
    if (certification && 'certificationId' in of) certification.status = 'active';
    if (authority && 'authorityId' in of) authority.status = 'active';
    return !!selectionBlocker(published, {
      exam: exam ?? undefined,
      certification: certification ?? undefined,
      authority: authority ?? undefined,
    });
  }

  deliver(events: readonly NotificationEvent[]): Promise<void> {
    return this.notifications.deliver(events);
  }

  private async record(
    tx: Tx,
    notice: TemplateNotice,
    templateId: string,
    version: { id: string; versionNumber: number },
    concernedVersionIds: string[],
  ): Promise<NotificationEvent[]> {
    const usage = await usageOf(tx, concernedVersionIds);
    const academyIds = [...new Set(usage.map((u) => u.academyId))];
    if (!academyIds.length) return [];
    const template = await tx.certificationTemplate.findFirst({ where: { id: templateId } });
    const academies = await tx.academy.findMany({ where: { id: { in: academyIds } } });
    const webUrl = String(this.config.get<string>('app.corsOrigin') ?? '').replace(/\/+$/, '');

    const events: NotificationEvent[] = [];
    for (const academyId of academyIds) {
      const staff = await staffWith(tx, academyId, 'exam.manage');
      const users = await tx.user.findMany({ where: { id: { in: staff } } });
      const own = usage.filter((u) => u.academyId === academyId);
      const count = (kind: string) =>
        new Set(own.filter((u) => u.kind === kind).map((u) => u.id)).size;
      for (const user of users) {
        events.push(
          ...(await this.notifications.record(tx, {
            recipientUserId: user.id,
            eventType: `certification_template.${notice}`,
            channels: ['in_app', 'email'],
            payload: {
              recipient: user.firstName ?? user.email,
              academy: academies.find((a) => a.id === academyId)?.name ?? '',
              template: template?.title ?? '',
              templateId,
              version: version.versionNumber,
              examinations: count('examination'),
              templates: count('template'),
              link: `${webUrl}/academy/examinations/updates/${templateId}`,
            },
            referenceType: 'certification_template_version',
            referenceId: version.id,
            academyId,
          })),
        );
      }
    }
    return events;
  }
}
