import { generateKeyPair } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalJwksResolver } from '../../src/auth/jwks-resolver';
import { TokenVerifierService } from '../../src/auth/token-verifier.service';
import {
  createTestKeySet,
  signTestToken,
  TEST_AUDIENCE,
  TEST_ISSUER,
  type TestTokenClaims,
} from '../support/test-jwt';

function fakeConfig(values: Record<string, unknown>) {
  return { get: (key: string) => values[key] } as never;
}

describe('TokenVerifierService (unit — local JWKS, no network)', () => {
  let privateKey: Awaited<ReturnType<typeof createTestKeySet>>['privateKey'];
  let verifier: TokenVerifierService;

  beforeAll(async () => {
    const keySet = await createTestKeySet();
    privateKey = keySet.privateKey;
    const resolver = new LocalJwksResolver(keySet.jwks);
    verifier = new TokenVerifierService(
      fakeConfig({ 'auth.issuer': TEST_ISSUER, 'auth.audience': TEST_AUDIENCE }),
      resolver,
    );
  });

  async function sign(claims: TestTokenClaims): Promise<string> {
    return signTestToken(privateKey, claims);
  }

  it('accepts a valid token and returns its claims', async () => {
    const token = await sign({ sub: 'user-1', email: 'user1@example.com', email_verified: true });
    const identity = await verifier.verify(token);
    expect(identity.sub).toBe('user-1');
    expect(identity.email).toBe('user1@example.com');
    expect(identity.emailVerified).toBe(true);
  });

  it('rejects an expired token', async () => {
    const token = await sign({ sub: 'user-1', alreadyExpired: true });
    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it('rejects a token signed with a key not in the JWKS (invalid signature)', async () => {
    const otherKeyPair = await generateKeyPair('RS256');
    const token = await signTestToken(otherKeyPair.privateKey, { sub: 'user-1' });
    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it('rejects a token with the wrong issuer', async () => {
    const token = await sign({ sub: 'user-1', issuer: 'http://attacker/realms/fake' });
    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it('rejects a token with the wrong audience/azp', async () => {
    const token = await sign({ sub: 'user-1', audience: 'some-other-client' });
    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it('rejects a token meant for another API even if this client requested it', async () => {
    const token = await sign({ sub: 'user-1', audience: 'account', azp: TEST_AUDIENCE });
    await expect(verifier.verify(token)).rejects.toThrow(/audience/);
  });

  it('rejects a malformed/garbage token', async () => {
    await expect(verifier.verify('not-a-real-jwt')).rejects.toThrow();
  });
});
