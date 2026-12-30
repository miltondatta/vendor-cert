import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import type { SourceMonitoringConfig } from '../../common/config/configuration';
import { SOURCE_MONITORING_QUEUE, SOURCE_MONITORING_SWEEP } from './source-monitoring.constants';
import { SourceMonitoringService } from './source-monitoring.service';

/**
 * Worker process only. Same repeatable-job shape as
 * `TemplateReviewReminderProcessor`/`IdentitySyncProcessor`: one job on a
 * fixed schedule, the same id every time so several workers share a single
 * schedule. The sweep interval is only how often this tick looks for a
 * source that is due — each source's own `monitoringFrequencyHours` still
 * decides whether `SourceMonitoringService.runSweep` actually checks it.
 */
@Processor(SOURCE_MONITORING_QUEUE)
export class SourceMonitoringProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(SourceMonitoringProcessor.name);

  constructor(
    private readonly monitoring: SourceMonitoringService,
    private readonly config: ConfigService,
    @InjectQueue(SOURCE_MONITORING_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    const { sweepIntervalHours } = this.config.get<SourceMonitoringConfig>('sourceMonitoring')!;
    try {
      await this.queue.upsertJobScheduler(
        SOURCE_MONITORING_SWEEP,
        { every: sweepIntervalHours * 60 * 60 * 1000 },
        { name: SOURCE_MONITORING_SWEEP, opts: { attempts: 1, removeOnComplete: true } },
      );
    } catch {
      this.logger.error({ event: 'source_monitoring.sweep.not_scheduled' });
    }
  }

  async process(): Promise<void> {
    await this.monitoring.runSweep();
  }
}
