import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { DEMO_QUEUE } from './queue.constants';

export interface QueueHealthSnapshot {
  name: string;
  isPaused: boolean;
  counts: Record<string, number>;
}

@Injectable()
export class QueueHealthService {
  constructor(@InjectQueue(DEMO_QUEUE) private readonly demoQueue: Queue) {}

  async snapshot(): Promise<QueueHealthSnapshot> {
    const [isPaused, counts] = await Promise.all([
      this.demoQueue.isPaused(),
      this.demoQueue.getJobCounts(),
    ]);

    return { name: this.demoQueue.name, isPaused, counts };
  }
}
