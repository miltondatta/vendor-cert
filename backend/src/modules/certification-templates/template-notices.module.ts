import { Global, Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { TemplateNotifier } from './template-notifier.service';

/**
 * Global, so that `platform-governance` can report a retired exam or an
 * inactive certification without importing the template module, which imports
 * it. The worker process does not load this module: it changes no status.
 */
@Global()
@Module({
  imports: [NotificationsModule],
  providers: [TemplateNotifier],
  exports: [TemplateNotifier],
})
export class TemplateNoticesModule {}
