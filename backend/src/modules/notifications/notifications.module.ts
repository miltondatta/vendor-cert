import { Module } from '@nestjs/common';
import { QueueModule } from '../../queue/queue.module';
import { NotificationPreferencesController } from './notification-preferences.controller';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationProviderRegistry } from './notification-provider-registry.service';
import { NotificationTemplatesController } from './notification-templates.controller';
import { NotificationTemplatesService } from './notification-templates.service';
import { NotificationEventsController } from './notification-events.controller';
import { NotificationsService } from './notifications.service';
import { EmailNotificationProvider } from './providers/email-notification-provider.service';
import { InAppNotificationProvider } from './providers/in-app-notification-provider.service';

/**
 * Milestone 15 Part A — real content at last; was an unimplemented
 * Milestone 02 placeholder (already wired into `app.module.ts`, so no
 * registration change was needed there). API-process side only, mirroring
 * `AiModule`'s own split: `NotificationsProcessor` (the actual
 * provider-call/job-consuming half) is registered only in
 * `QueueWorkerModule`.
 */
@Module({
  imports: [QueueModule],
  controllers: [
    NotificationEventsController,
    NotificationPreferencesController,
    NotificationTemplatesController,
  ],
  providers: [
    InAppNotificationProvider,
    EmailNotificationProvider,
    NotificationProviderRegistry,
    NotificationTemplatesService,
    NotificationPreferencesService,
    NotificationsService,
  ],
  exports: [NotificationsService, EmailNotificationProvider],
})
export class NotificationsModule {}
