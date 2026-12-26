import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { QueueModule } from '../../queue/queue.module';
import { AcademiesAdminController } from './academies-admin.controller';
import { AcademiesAdminService } from './academies-admin.service';
import { AcademyApplicationController } from './academy-application.controller';
import { AuditQueryController } from './audit-query.controller';
import { AuditQueryService } from './audit-query.service';
import { BulkImportController } from './bulk-import.controller';
import { BulkImportService } from './bulk-import.service';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { RolesCatalogueController } from './roles-catalogue.controller';
import { UsersAdminController } from './users-admin.controller';
import { UsersAdminService } from './users-admin.service';

/**
 * Milestone 04 — Platform Administration and User Management. Imports
 * `IdentityModule` for `UsersService`/`RoleAssignmentService` (reused, not
 * reimplemented — see those files' doc comments) and `QueueModule` for the
 * `bulk-user-import` queue's producer side (`BulkImportService` enqueues;
 * `BulkImportProcessor`, registered separately in the worker-only
 * `QueueWorkerModule`, consumes). `AdminPrismaService`/`AuditService` come
 * from the already-`@Global()` `PrismaModule`/`AuditModule` (Milestone 03)
 * without an explicit import here.
 */
@Module({
  imports: [IdentityModule, QueueModule, NotificationsModule, IntegrationsModule],
  controllers: [
    DashboardController,
    UsersAdminController,
    BulkImportController,
    AcademiesAdminController,
    AcademyApplicationController,
    RolesCatalogueController,
    AuditQueryController,
  ],
  providers: [
    DashboardService,
    UsersAdminService,
    BulkImportService,
    AcademiesAdminService,
    AuditQueryService,
  ],
  // Milestone 05: AcademiesModule's onboarding feature reuses
  // `setAcademyStatus`/the approval-driven Owner bootstrap rather than
  // duplicating that transition logic — see onboarding.service.ts.
  exports: [AcademiesAdminService],
})
export class PlatformAdministrationModule {}
