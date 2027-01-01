import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { IdentityModule } from '../identity/identity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { QueueModule } from '../../queue/queue.module';
import { AcademiesAdminController } from './academies-admin.controller';
import { AcademiesAdminService } from './academies-admin.service';
import { AuditQueryController } from './audit-query.controller';
import { AuditQueryService } from './audit-query.service';
import { BulkImportController } from './bulk-import.controller';
import { BulkImportService } from './bulk-import.service';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { CustomPermissionsService } from './custom-permissions.service';
import { CustomRolesService } from './custom-roles.service';
import { PermissionManagementController } from './permission-management.controller';
import { PermissionRouteScanService } from './permission-route-scan.service';
import { PlatformRolesAdminController } from './platform-roles-admin.controller';
import { PlatformRolesAdminService } from './platform-roles-admin.service';
import { RolesCatalogueController } from './roles-catalogue.controller';
import { UserProvisioningController } from './user-provisioning.controller';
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
  imports: [IdentityModule, QueueModule, NotificationsModule, IntegrationsModule, DiscoveryModule],
  controllers: [
    DashboardController,
    UserProvisioningController,
    UsersAdminController,
    BulkImportController,
    AcademiesAdminController,
    RolesCatalogueController,
    PlatformRolesAdminController,
    PermissionManagementController,
    AuditQueryController,
  ],
  providers: [
    DashboardService,
    UsersAdminService,
    PlatformRolesAdminService,
    CustomRolesService,
    PermissionRouteScanService,
    CustomPermissionsService,
    BulkImportService,
    AcademiesAdminService,
    AuditQueryService,
  ],
})
export class PlatformAdministrationModule {}
