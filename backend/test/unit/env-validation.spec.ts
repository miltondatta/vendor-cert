import { describe, expect, it } from 'vitest';
import { NodeEnv, validateEnvironment } from '../../src/common/config/env.validation';

describe('validateEnvironment', () => {
  const baseline = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
    REDIS_HOST: 'localhost',
    REDIS_PORT: '6379',
  };

  it('accepts a minimal valid configuration and applies defaults', () => {
    const result = validateEnvironment({ ...baseline });

    expect(result.NODE_ENV).toBe(NodeEnv.Development);
    expect(result.PORT).toBe(3001);
    expect(result.API_PREFIX).toBe('api/v1');
    expect(result.DATABASE_URL).toBe(baseline.DATABASE_URL);
    expect(result.REDIS_PORT).toBe(6379);
  });

  it('coerces numeric string env vars to numbers', () => {
    const result = validateEnvironment({ ...baseline, PORT: '4000' });
    expect(result.PORT).toBe(4000);
    expect(typeof result.PORT).toBe('number');
  });

  it('rejects a missing DATABASE_URL', () => {
    const { DATABASE_URL: _omit, ...rest } = baseline;
    expect(() => validateEnvironment({ ...rest })).toThrow(/DATABASE_URL/);
  });

  it('rejects a missing REDIS_HOST', () => {
    const { REDIS_HOST: _omit, ...rest } = baseline;
    expect(() => validateEnvironment({ ...rest })).toThrow(/REDIS_HOST/);
  });

  it('rejects a PORT out of range', () => {
    expect(() => validateEnvironment({ ...baseline, PORT: '70000' })).toThrow(/PORT/);
  });

  it('rejects a non-integer PORT', () => {
    expect(() => validateEnvironment({ ...baseline, PORT: 'not-a-number' })).toThrow(/PORT/);
  });

  it('refuses AUTHORIZATION_SOURCE=keycloak without the provisioning client', () => {
    const keycloak = {
      ...baseline,
      AUTHORIZATION_SOURCE: 'keycloak',
      KEYCLOAK_URL: 'http://localhost:8080',
      KEYCLOAK_REALM: 'r',
      KEYCLOAK_CLIENT_ID: 'api',
    };
    expect(() => validateEnvironment(keycloak)).toThrow(/KEYCLOAK_PROVISIONING_CLIENT_SECRET/);
    const complete = {
      ...keycloak,
      KEYCLOAK_PROVISIONING_CLIENT_ID: 'p',
      KEYCLOAK_PROVISIONING_CLIENT_SECRET: 'not-a-real-secret',
    };
    expect(validateEnvironment(complete).AUTHORIZATION_SOURCE).toBe('keycloak');
    expect(() => validateEnvironment({ ...baseline, AUTHORIZATION_SOURCE: 'other' })).toThrow();
  });

  it('rejects an invalid NODE_ENV value', () => {
    expect(() => validateEnvironment({ ...baseline, NODE_ENV: 'bogus' })).toThrow(/NODE_ENV/);
  });
});
