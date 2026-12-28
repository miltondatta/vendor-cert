import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AccountLifecycleService } from './account-lifecycle.service';
import { AccountSecurityService } from './account-security.service';
import { AssignmentAuthorityService } from './assignment-authority.service';
import { IDENTITY_SYNC_QUEUE } from './identity-sync.constants';
import { IdentitySyncService } from './identity-sync.service';
import { InvitationsService } from './invitations.service';
import { KeycloakProvisioningService } from './keycloak-provisioning.service';
import { RoleAssignmentService } from './role-assignment.service';
import { UserProvisioningService } from './user-provisioning.service';
import { UsersService } from './users.service';

/**
 * The controller-free half of `IdentityModule` (Milestone 04 addition):
 * just the providers a non-HTTP application context can actually use.
 * `IdentityModule`'s own controllers (`MeController`, `AuthController`, …)
 * depend on `AuthModule`'s providers (`PermissionsService`,
 * `TokenVerifierService`), which only exist in the real API process — the
 * separate worker process (`worker.ts` / `QueueWorkerModule`) has no HTTP
 * layer and never imports `AuthModule`, so importing the full
 * `IdentityModule` there fails to resolve those controllers' other
 * dependencies. `BulkImportProcessor` (Milestone 04 §14) only ever needs
 * `UsersService`/`RoleAssignmentService` themselves, so it imports this
 * module instead.
 */
@Module({
  imports: [
    // The connection itself comes from BullModule.forRootAsync in
    // QueueModule (API) or QueueWorkerModule (worker).
    BullModule.registerQueue({
      name: IDENTITY_SYNC_QUEUE,
      defaultJobOptions: {
        attempts: 10,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    }),
  ],
  providers: [
    UsersService,
    AccountLifecycleService,
    AccountSecurityService,
    RoleAssignmentService,
    AssignmentAuthorityService,
    InvitationsService,
    IdentitySyncService,
    KeycloakProvisioningService,
    UserProvisioningService,
  ],
  exports: [
    // The worker's IdentitySyncProcessor schedules its own sweep in this queue.
    BullModule,
    AssignmentAuthorityService,
    UserProvisioningService,
    UsersService,
    AccountLifecycleService,
    AccountSecurityService,
    RoleAssignmentService,
    InvitationsService,
    IdentitySyncService,
    KeycloakProvisioningService,
  ],
})
export class IdentityCoreModule {}
