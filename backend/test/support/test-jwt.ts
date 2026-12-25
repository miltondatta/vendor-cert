import { exportJWK, generateKeyPair, SignJWT, type JSONWebKeySet, type KeyLike } from 'jose';

export const TEST_ISSUER = 'http://test-keycloak/realms/vendor-cert-test';
export const TEST_AUDIENCE = 'vendor-cert-api-test';
const ALG = 'RS256';
const KID = 'test-key-1';

/**
 * A locally generated RSA key pair + matching JWKS, used so tests exercise
 * the real `jose` verification code path (TokenVerifierService) against a
 * real signature, without any network call to a real Keycloak instance —
 * see auth/jwks-resolver.ts's LocalJwksResolver.
 */
export async function createTestKeySet(): Promise<{
  privateKey: KeyLike;
  jwks: JSONWebKeySet;
}> {
  const { privateKey, publicKey } = await generateKeyPair(ALG, { extractable: true });
  const jwk = await exportJWK(publicKey);
  jwk.kid = KID;
  jwk.alg = ALG;
  jwk.use = 'sig';
  return { privateKey, jwks: { keys: [jwk] } };
}

export interface TestTokenClaims {
  sub: string;
  email?: string;
  email_verified?: boolean;
  given_name?: string;
  family_name?: string;
  issuer?: string;
  audience?: string;
  expiresInSeconds?: number;
  /** Issue the token already-expired, for the "expired token" test case. */
  alreadyExpired?: boolean;
}

export async function signTestToken(privateKey: KeyLike, claims: TestTokenClaims): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const exp = claims.alreadyExpired ? now - 60 : now + (claims.expiresInSeconds ?? 300);

  return new SignJWT({
    email: claims.email,
    email_verified: claims.email_verified,
    given_name: claims.given_name,
    family_name: claims.family_name,
    azp: claims.audience ?? TEST_AUDIENCE,
  })
    .setProtectedHeader({ alg: ALG, kid: KID })
    .setSubject(claims.sub)
    .setIssuedAt(now)
    .setIssuer(claims.issuer ?? TEST_ISSUER)
    .setAudience(claims.audience ?? TEST_AUDIENCE)
    .setExpirationTime(exp)
    .sign(privateKey);
}
