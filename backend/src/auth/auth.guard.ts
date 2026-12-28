import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditService } from '../modules/audit/audit.service';
import { UsersService } from '../modules/identity/users.service';
import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import type { RequestWithUser } from './request-with-user';
import { TokenVerifierService } from './token-verifier.service';

/**
 * Layer 1 of the four-layer enforcement pattern (RBAC_DESIGN.md §4):
 * verifies the Bearer JWT against Keycloak's JWKS, JIT-syncs the local
 * User row, and attaches the result to `request.user`. Deny by default —
 * every route requires this unless explicitly marked `@Public()`.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokenVerifier: TokenVerifierService,
    private readonly usersService: UsersService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractBearerToken(request.headers.authorization);
    if (!token) {
      throw new UnauthorizedException('Missing bearer token.');
    }

    let identity;
    try {
      identity = await this.tokenVerifier.verify(token);
    } catch (error) {
      await this.audit.record({
        action: 'auth.failure',
        metadata: { reason: error instanceof Error ? error.message : 'verification failed' },
      });
      throw error;
    }

    // Only identity *creation* and *failures* are audited here — auditing
    // every single authenticated request as a discrete "auth.success"
    // event would flood audit_logs without adding information beyond what
    // users.lastLoginAt already tracks (updated by syncFromVerifiedIdentity).
    const user = await this.usersService.syncFromVerifiedIdentity(identity);
    request.user = user;
    request.authorization = identity.authorization;
    request.sessionId = typeof identity.raw.sid === 'string' ? identity.raw.sid : undefined;

    return true;
  }

  private extractBearerToken(header: string | undefined): string | undefined {
    if (!header) return undefined;
    const [scheme, token] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) return undefined;
    return token;
  }
}
