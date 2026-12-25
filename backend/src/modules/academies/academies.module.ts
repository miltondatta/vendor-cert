import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { PlatformAdministrationModule } from '../platform-administration/platform-administration.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { AcademyAuditController } from './academy-audit.controller';
import { AcademyAuditService } from './academy-audit.service';
import { AcademyRolesCatalogueController } from './academy-roles-catalogue.controller';
import { AcademyRolesCatalogueService } from './academy-roles-catalogue.service';
import { MembershipController } from './membership.controller';
import { MembershipService } from './membership.service';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';
import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import { StaffController } from './staff.controller';
import { WorkspaceController } from './workspace.controller';
import { WorkspaceService } from './workspace.service';

/**
 * Milestone 05 — Academy Management and Academy Workspace Backend.
 * Replaces the Milestone 02 structural placeholder. Imports
 * `IdentityModule` for `UsersService`/`RoleAssignmentService` (membership
 * invite/add and role assignment reuse those, not reimplemented) and
 * `PlatformAdministrationModule` for `AcademiesAdminService` (onboarding's
 * self-activation reuses its existing status-transition logic — see
 * onboarding.service.ts's doc comment for the narrower precondition added
 * on top of it). `PrismaModule`/`AuthModule`/`AuditModule` are all
 * `@Global()` and need no explicit import here.
 */
@Module({
  imports: [IdentityModule, PlatformAdministrationModule, SubscriptionsModule],
  controllers: [
    ProfileController,
    WorkspaceController,
    MembershipController,
    StaffController,
    AcademyRolesCatalogueController,
    SettingsController,
    OnboardingController,
    AcademyAuditController,
  ],
  providers: [
    ProfileService,
    WorkspaceService,
    MembershipService,
    AcademyRolesCatalogueService,
    SettingsService,
    OnboardingService,
    AcademyAuditService,
  ],
})
export class AcademiesModule {}
