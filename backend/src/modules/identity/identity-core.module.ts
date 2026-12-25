import { Module } from '@nestjs/common';
import { RoleAssignmentService } from './role-assignment.service';
import { UsersService } from './users.service';

/**
 * The controller-free half of `IdentityModule` (Milestone 04 addition):
 * just the two providers a non-HTTP application context can actually use.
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
  providers: [UsersService, RoleAssignmentService],
  exports: [UsersService, RoleAssignmentService],
})
export class IdentityCoreModule {}
