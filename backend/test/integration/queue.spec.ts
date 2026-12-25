import { Queue, Worker } from 'bullmq';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * Requires a reachable Redis instance (BullMQ is backed by Redis). Proves
 * the queue infrastructure — not business logic — end to end: a job
 * enqueued is picked up and completed by a worker, independent of the
 * NestJS DI wiring already exercised by the running API/worker processes.
 */
describe('BullMQ queue foundation (integration — requires a live Redis instance)', () => {
  const connection = {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: null,
  };
  const queueName = `backend-foundation-check-${Date.now()}`;

  const queue = new Queue(queueName, { connection });
  const worker = new Worker(queueName, async (job) => ({ echoed: job.data.value }), { connection });

  afterAll(async () => {
    await worker.close();
    await queue.obliterate({ force: true }).catch(() => undefined);
    await queue.close();
  });

  it('completes a job added to the queue', async () => {
    await worker.waitUntilReady();

    const job = await queue.add('check', { value: 'milestone-02' });

    const result = await new Promise((resolvePromise, reject) => {
      const timeout = setTimeout(() => reject(new Error('Job did not complete in time')), 8000);
      worker.on('completed', (completedJob) => {
        if (completedJob.id === job.id) {
          clearTimeout(timeout);
          resolvePromise(completedJob.returnvalue);
        }
      });
      worker.on('failed', (failedJob, error) => {
        if (failedJob?.id === job.id) {
          clearTimeout(timeout);
          reject(error);
        }
      });
    });

    expect(result).toEqual({ echoed: 'milestone-02' });
  });
});
