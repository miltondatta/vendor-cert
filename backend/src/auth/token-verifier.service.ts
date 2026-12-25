import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { jwtVerify, type JWTPayload } from 'jose';
import { JWKS_RESOLVER, type JwksResolver } from './jwks-resolver';

/** The claims this service trusts after successful verification. Roles are deliberately NOT read from the token — see AuthGuard. */
export interface VerifiedIdentity {
  sub: string;
  email?: string;
  emailVerified?: boolean;
  firstName?: string;
  lastName?: string;
  raw: JWTPayload;
}

/**
 * Verifies a Keycloak-issued access token as a pure OAuth2/OIDC resource
 * server: checks the signature against the realm's JWKS, and the
 * issuer/audience/expiry claims. Never issues tokens, never stores a
 * password — Keycloak remains the sole identity provider (Milestone 03 §5).
 */
@Injectable()
export class TokenVerifierService {
  private readonly issuer?: string;
  private readonly audience?: string;

  constructor(
    private readonly config: ConfigService,
    @Inject(JWKS_RESOLVER) private readonly jwksResolver: JwksResolver,
  ) {
    this.issuer = this.config.get<string>('auth.issuer');
    this.audience = this.config.get<string>('auth.audience');
  }

  async verify(token: string): Promise<VerifiedIdentity> {
    if (!this.issuer) {
      throw new UnauthorizedException('Authentication is not configured.');
    }

    let payload: JWTPayload;
    try {
      const result = await jwtVerify(token, this.jwksResolver.getKey(), {
        issuer: this.issuer,
      });
      payload = result.payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired token.');
    }

    if (!payload.sub) {
      throw new UnauthorizedException('Token is missing a subject claim.');
    }

    // Keycloak access tokens carry the client id in `azp` (authorized
    // party), not always in a standard `aud` array — accept either.
    if (this.audience) {
      const aud = payload.aud;
      const azp = (payload as { azp?: string }).azp;
      const audMatches = Array.isArray(aud) ? aud.includes(this.audience) : aud === this.audience;
      if (!audMatches && azp !== this.audience) {
        throw new UnauthorizedException('Token audience does not match this API.');
      }
    }

    const claims = payload as JWTPayload & {
      email?: string;
      email_verified?: boolean;
      given_name?: string;
      family_name?: string;
    };

    return {
      sub: payload.sub,
      email: claims.email,
      emailVerified: claims.email_verified,
      firstName: claims.given_name,
      lastName: claims.family_name,
      raw: payload,
    };
  }
}
