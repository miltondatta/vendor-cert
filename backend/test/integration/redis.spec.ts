import Redis from 'ioredis';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * Requires a reachable Redis instance per REDIS_HOST/REDIS_PORT
 * (repository-root .env by default — 192.168.1.143:6379 unless overridden).
 */
describe('Redis connectivity (integration — requires a live Redis instance)', () => {
  const client = new Redis({
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD || undefined,
    lazyConnect: true,
    connectTimeout: 3000,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });

  afterAll(() => {
    client.disconnect();
  });

  it('responds to PING', async () => {
    await client.connect();
    const pong = await client.ping();
    expect(pong).toBe('PONG');
  });

  it('can set and get a throwaway key', async () => {
    const key = `backend-foundation-check:${Date.now()}`;
    await client.set(key, 'ok', 'EX', 30);
    const value = await client.get(key);
    expect(value).toBe('ok');
    await client.del(key);
  });
});
