import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuditModule } from '../modules/audit/audit.module';
import { IdentityModule } from '../modules/identity/identity.module';
import { AuthGuard } from './auth.guard';
import { AuthorizationShadowService } from './authorization-shadow.service';
import { JWKS_RESOLVER, RemoteJwksResolver } from './jwks-resolver';
import { KeycloakAuthorizationService } from './keycloak-authorization.service';
import { PermissionGuard } from './permission.guard';
import { PermissionResolutionService } from './permission-resolution.service';
import { PermissionsService } from './permissions.service';
import { TenantGuard } from './tenant.guard';
import { TokenVerifierService } from './token-verifier.service';

/**
 * Global: every controller in the app is protected by AuthGuard →
 * TenantGuard → PermissionGuard by default (deny-by-default), applied here
 * as `APP_GUARD` multi-providers rather than per-controller `@UseGuards`,
 * so a module simply forgetting to add guards can never leave a route
 * unauthenticated. `@Public()` is the only opt-out.
 *
 * `JWKS_RESOLVER` defaults to the real Keycloak JWKS endpoint; tests
 * override this provider with a `LocalJwksResolver` (test/support/test-jwt.ts)
 * so the exact same verification code path runs against a locally
 * generated key pair instead of the network.
 */
@Global()
@Module({
  imports: [AuditModule, IdentityModule],
  providers: [
    { provide: JWKS_RESOLVER, useClass: RemoteJwksResolver },
    TokenVerifierService,
    PermissionsService,
    PermissionResolutionService,
    KeycloakAuthorizationService,
    AuthorizationShadowService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: TenantGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
  exports: [TokenVerifierService, PermissionsService, PermissionResolutionService],
})
export class AuthModule {}
