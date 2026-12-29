import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import Redis from 'ioredis';

/**
 * Gives a test run its own job queues. Without this, a worker that a developer has running (same Redis, same
 * database) takes the jobs of the tests, and tests that check a job before it is handled fail at random.
 */
export default function setup() {
  config({ path: '.env' });
  config({ path: '../.env' });
  const prefix = `vcs-test-${randomUUID().slice(0, 8)}`;
  process.env.QUEUE_PREFIX = prefix;
  return async () => {
    const redis = new Redis({
      host: process.env.REDIS_HOST ?? 'localhost',
      port: Number(process.env.REDIS_PORT ?? 6379),
      password: process.env.REDIS_PASSWORD || undefined,
    });
    for await (const keys of redis.scanStream({
      match: `${prefix}:*`,
      count: 500,
    }) as AsyncIterable<string[]>) {
      if (keys.length) await redis.del(...keys);
    }
    await redis.quit();
  };
}
