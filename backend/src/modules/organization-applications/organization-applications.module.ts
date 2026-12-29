import { Module } from '@nestjs/common';
import { SuperAdminGuard } from '../../auth/super-admin.guard';
import { ObjectStorageService } from '../ai/object-storage.service';
import { IdentityModule } from '../identity/identity.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ApplicationDocuments } from './application-documents.service';
import { ApplicationNotifier } from './application-notifier.service';
import { ApplicationRecords } from './application-records.service';
import { ApplicationReviewController } from './application-review.controller';
import { ApplicationReviewService } from './application-review.service';
import { MyApplicationsController } from './my-applications.controller';
import { MyApplicationsService } from './my-applications.service';
import { OrganizationActivationService } from './organization-activation.service';

/** Academy and Corporate applications: applying, review, decision and activation (User Management Milestone 07). */
@Module({
  imports: [IdentityModule, NotificationsModule, IntegrationsModule],
  controllers: [MyApplicationsController, ApplicationReviewController],
  providers: [
    ApplicationRecords,
    ApplicationDocuments,
    ApplicationNotifier,
    MyApplicationsService,
    ApplicationReviewService,
    OrganizationActivationService,
    ObjectStorageService,
    SuperAdminGuard,
  ],
})
export class OrganizationApplicationsModule {}
