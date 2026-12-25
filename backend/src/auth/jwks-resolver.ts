import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createLocalJWKSet,
  createRemoteJWKSet,
  type JSONWebKeySet,
  type JWTVerifyGetKey,
} from 'jose';

/**
 * Resolves the key set used to verify a token's signature. Production
 * fetches Keycloak's real JWKS endpoint over the network (cached and
 * auto-refreshed by `jose`'s `createRemoteJWKSet`); tests inject a
 * `LocalJwksResolver` built from a locally generated key pair instead, so
 * the verification code under test is identical in both cases — only the
 * key source differs. See TokenVerifierService.
 */
export interface JwksResolver {
  getKey(): JWTVerifyGetKey;
}

@Injectable()
export class RemoteJwksResolver implements JwksResolver {
  private readonly keySet: JWTVerifyGetKey;

  constructor(config: ConfigService) {
    const jwksUri = config.get<string>('auth.jwksUri');
    if (!jwksUri) {
      throw new Error('auth.jwksUri is not configured — set KEYCLOAK_URL and KEYCLOAK_REALM.');
    }
    this.keySet = createRemoteJWKSet(new URL(jwksUri));
  }

  getKey(): JWTVerifyGetKey {
    return this.keySet;
  }
}

/** Test-only resolver built from an in-memory JWKS (see test/support/test-jwt.ts). */
export class LocalJwksResolver implements JwksResolver {
  private readonly keySet: JWTVerifyGetKey;

  constructor(jwks: JSONWebKeySet) {
    this.keySet = createLocalJWKSet(jwks);
  }

  getKey(): JWTVerifyGetKey {
    return this.keySet;
  }
}

export const JWKS_RESOLVER = Symbol('JWKS_RESOLVER');
