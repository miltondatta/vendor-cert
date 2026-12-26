import { Module } from '@nestjs/common';
import { QueueModule } from '../../queue/queue.module';
import { CandidatesModule } from '../candidates/candidates.module';
import { IdentityModule } from '../identity/identity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { CorporateAdminController } from './corporate-admin.controller';
import { CorporateApplicationController } from './corporate-application.controller';
import { CorporateCampaignsController } from './corporate-campaigns.controller';
import { CorporateCampaignsService } from './corporate-campaigns.service';
import { CorporateDepartmentsController } from './corporate-departments.controller';
import { CorporateDepartmentsService } from './corporate-departments.service';
import { CorporateEmployeesController } from './corporate-employees.controller';
import { CorporateEmployeesService } from './corporate-employees.service';
import { CorporateEntitlementAllocationsController } from './corporate-entitlement-allocations.controller';
import { CorporateEntitlementAllocationService } from './corporate-entitlement-allocation.service';
import { CorporateReportsController } from './corporate-reports.controller';
import { CorporateReportsService } from './corporate-reports.service';
import { CorporateTrainingProgressService } from './corporate-training-progress.service';
import { CorporateWorkspaceController } from './corporate-workspace.controller';
import { CorporateWorkspaceService } from './corporate-workspace.service';
import { EmployeeImportController } from './employee-import.controller';
import { EmployeeImportService } from './employee-import.service';
import { EmployeeAssignmentsController } from './employee-assignments.controller';
import { EmployeeAssignmentsService } from './employee-assignments.service';

/**
 * Milestone 13 — Corporate Management and Employee Training. Replaces
 * the Milestone 02 structural placeholder. Imports `IdentityModule` for
 * `UsersService`/`RoleAssignmentService` (employee invite/add and role
 * assignment reuse those, exactly like `AcademiesModule`/
 * `CandidatesModule` do), `SubscriptionsModule` for `EntitlementsService`
 * (the `CORPORATE_EMPLOYEES`/`CORPORATE_DEPARTMENTS` quota wrapping),
 * `CandidatesModule` for the already-exported `EnrollmentsService` (the
 * one real exam-enrollment entry point — never a second exam engine),
 * and `QueueModule` for `@InjectQueue(EMPLOYEE_IMPORT_QUEUE)` (the worker-
 * process consumer, `EmployeeImportProcessor`, is registered only in
 * `QueueWorkerModule`, same split every other queue in this codebase
 * uses). `PrismaModule`/`AuthModule`/`AuditModule` are all `@Global()`
 * and need no explicit import here.
 *
 * Milestone 15 Part A: this module's own `NotificationEventsController`/
 * `NotificationEventsService` (the honest placeholder Milestone 13 built,
 * since no notification framework existed yet) are retired in favor of
 * the new central `NotificationsModule`/`NotificationsService` — imported
 * here so `CorporateEmployeesService`/`EmployeeAssignmentsService` can
 * call it directly, the same "one notification service for every module"
 * requirement the brief states explicitly. The `/me/notifications` route
 * itself now lives in `NotificationsModule`, not here.
 */
@Module({
  imports: [
    IdentityModule,
    SubscriptionsModule,
    CandidatesModule,
    QueueModule,
    NotificationsModule,
    IntegrationsModule,
  ],
  controllers: [
    CorporateAdminController,
    CorporateApplicationController,
    CorporateWorkspaceController,
    CorporateDepartmentsController,
    CorporateEmployeesController,
    EmployeeImportController,
    CorporateEntitlementAllocationsController,
    CorporateCampaignsController,
    EmployeeAssignmentsController,
    CorporateReportsController,
  ],
  providers: [
    CorporateWorkspaceService,
    CorporateDepartmentsService,
    CorporateEmployeesService,
    EmployeeImportService,
    CorporateEntitlementAllocationService,
    CorporateCampaignsService,
    EmployeeAssignmentsService,
    CorporateTrainingProgressService,
    CorporateReportsService,
  ],
  exports: [CorporateEntitlementAllocationService],
})
export class CorporateModule {}
