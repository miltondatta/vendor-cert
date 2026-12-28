import { Module } from '@nestjs/common';
import { AcademyRolesController } from './academy-roles.controller';
import { AccountController } from './account.controller';
import { AuthController } from './auth.controller';
import { CorporateRolesController } from './corporate-roles.controller';
import { IdentityCoreModule } from './identity-core.module';
import { MeController } from './me.controller';
import { OwnershipController } from './ownership.controller';
import { PlatformRolesController } from './platform-roles.controller';

/**
 * Identity module (Milestone 03 — replaces the Milestone 02 structural
 * placeholder). Owns JIT identity sync, the caller's own profile/context
 * endpoints, and minimal assign/revoke/list role-assignment endpoints for
 * Platform, Academy and Corporate scope. `UsersService` is exported so
 * `AuthModule` (which imports this module) can use it from `AuthGuard`;
 * `RoleAssignmentService` is exported so Milestone 04's Platform
 * Administration module can reuse its Super-Admin/tenant-role checks for
 * bulk-import validation and processing, rather than re-implementing them;
 * `AuthGuard`/`PermissionGuard`/`TenantGuard`/`PermissionsService` are
 * available here without an explicit import because `AuthModule` is
 * `@Global()`. The providers themselves live in `IdentityCoreModule` (see
 * that file) so the separate worker process can use them without also
 * needing every controller here resolvable.
 */
@Module({
  imports: [IdentityCoreModule],
  controllers: [
    MeController,
    AccountController,
    AuthController,
    PlatformRolesController,
    AcademyRolesController,
    CorporateRolesController,
    OwnershipController,
  ],
  exports: [IdentityCoreModule],
})
export class IdentityModule {}
