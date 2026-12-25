import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { NotificationTemplateStatus, type NotificationChannel } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateNotificationTemplateDto,
  CreateNotificationTemplateVersionDto,
} from './dto/notification-template.dto';

/**
 * Brief §6 — centralized, versioned notification content. Platform-admin
 * only (`notification.template.manage`), mirroring
 * `AiPromptTemplatesService` (Milestone 14) exactly, including the
 * "at most one current version" partial-unique-index guarantee.
 */
@Injectable()
export class NotificationTemplatesService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(eventType?: string) {
    return this.admin.notificationTemplate.findMany({
      where: eventType ? { eventType } : undefined,
      include: { versions: { orderBy: { versionNumber: 'desc' } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getByIdOrThrow(id: string) {
    const template = await this.admin.notificationTemplate.findUnique({
      where: { id },
      include: { versions: { orderBy: { versionNumber: 'desc' } } },
    });
    if (!template) throw new NotFoundException('Notification template not found.');
    return template;
  }

  async create(actorUserId: string, dto: CreateNotificationTemplateDto) {
    const language = dto.language ?? 'en';
    const existing = await this.admin.notificationTemplate.findUnique({
      where: {
        eventType_channel_language: { eventType: dto.eventType, channel: dto.channel, language },
      },
    });
    if (existing) {
      throw new ConflictException(
        `A template for event "${dto.eventType}" / channel "${dto.channel}" / language "${language}" already exists.`,
      );
    }

    const template = await this.admin.notificationTemplate.create({
      data: { eventType: dto.eventType, channel: dto.channel, language },
    });

    await this.audit.record({
      actorUserId,
      action: 'notification_template.create',
      targetType: 'notification_template',
      targetId: template.id,
      metadata: { eventType: dto.eventType, channel: dto.channel, language },
    });
    return template;
  }

  async addVersion(
    actorUserId: string,
    templateId: string,
    dto: CreateNotificationTemplateVersionDto,
  ) {
    const template = await this.getByIdOrThrow(templateId);
    const nextVersionNumber = (template.versions[0]?.versionNumber ?? 0) + 1;

    const version = await this.admin.notificationTemplateVersion.create({
      data: {
        templateId,
        versionNumber: nextVersionNumber,
        status: NotificationTemplateStatus.draft,
        subjectTemplate: dto.subjectTemplate,
        bodyTemplate: dto.bodyTemplate,
        variables: dto.variables as never,
        changeSummary: dto.changeSummary,
        createdByUserId: actorUserId,
      },
    });

    await this.audit.record({
      actorUserId,
      action: 'notification_template.add_version',
      targetType: 'notification_template_version',
      targetId: version.id,
      metadata: { templateId, versionNumber: nextVersionNumber },
    });
    return version;
  }

  async activateVersion(actorUserId: string, templateId: string, versionId: string) {
    const version = await this.admin.notificationTemplateVersion.findFirst({
      where: { id: versionId, templateId },
    });
    if (!version) throw new NotFoundException('Notification template version not found.');
    if (version.status === NotificationTemplateStatus.archived) {
      throw new ConflictException('Cannot activate an archived version.');
    }

    await this.admin.$transaction(async (tx) => {
      await tx.notificationTemplateVersion.updateMany({
        where: { templateId, isCurrent: true },
        data: { isCurrent: false },
      });
      await tx.notificationTemplateVersion.update({
        where: { id: versionId },
        data: { isCurrent: true, status: NotificationTemplateStatus.active },
      });
    });

    await this.audit.record({
      actorUserId,
      action: 'notification_template.activate_version',
      targetType: 'notification_template_version',
      targetId: versionId,
      metadata: { templateId },
    });
    return this.getByIdOrThrow(templateId);
  }

  /** Resolved by `NotificationsService` before rendering — `null` is a normal, handled outcome (a generic fallback body is used), never an error. */
  async resolveCurrentVersion(eventType: string, channel: NotificationChannel, language = 'en') {
    return this.admin.notificationTemplateVersion.findFirst({
      where: { isCurrent: true, template: { eventType, channel, language } },
      include: { template: true },
    });
  }
}
