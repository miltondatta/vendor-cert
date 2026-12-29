import { InjectQueue } from '@nestjs/bullmq';
import { Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Queue } from 'bullmq';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { DEMO_QUEUE, DemoJobName } from './queue.constants';
import { QueueHealthService, type QueueHealthSnapshot } from './queue-health.service';

/**
 * Diagnostics-only surface for the queue foundation (Milestone 02) — proves
 * the API can enqueue a job and a worker process can complete it. Not a
 * business endpoint; no equivalent exists in API_SPECIFICATION.md and none
 * should be added here once real queues exist in later milestones.
 */
@ApiTags('diagnostics')
@Controller('_internal/demo-queue')
@RequirePermission('integration.manage')
export class QueueController {
  constructor(
    @InjectQueue(DEMO_QUEUE) private readonly demoQueue: Queue,
    private readonly queueHealth: QueueHealthService,
  ) {}

  @Post('jobs')
  @ApiOperation({ summary: 'Enqueue a demonstration job (foundation smoke test only).' })
  async enqueue(): Promise<{ jobId: string | undefined }> {
    const job = await this.demoQueue.add(DemoJobName.Ping, {
      message: 'hello from the API process',
      queuedAt: new Date().toISOString(),
    });

    return { jobId: job.id };
  }

  @Get('health')
  @ApiOperation({ summary: 'Demonstration queue depth and pause state.' })
  health(): Promise<QueueHealthSnapshot> {
    return this.queueHealth.snapshot();
  }
}
