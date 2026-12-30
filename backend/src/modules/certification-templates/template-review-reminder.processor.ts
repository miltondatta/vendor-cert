import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { TEMPLATE_REVIEW_REMINDER_QUEUE, TEMPLATE_REVIEW_SWEEP } from './template-review-reminder.constants';
import { TemplateReviewReminderService } from './template-review-reminder.service';

const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;

/**
 * Worker process only. Same repeatable-job shape as `IdentitySyncProcessor`:
 * one daily job, the same id every time so several workers share a single
 * schedule (`upsertJobScheduler` is itself idempotent across restarts).
 */
@Processor(TEMPLATE_REVIEW_REMINDER_QUEUE)
export class TemplateReviewReminderProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(TemplateReviewReminderProcessor.name);

  constructor(
    private readonly reminders: TemplateReviewReminderService,
    @InjectQueue(TEMPLATE_REVIEW_REMINDER_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.queue.upsertJobScheduler(
        TEMPLATE_REVIEW_SWEEP,
        { every: SWEEP_EVERY_MS },
        { name: TEMPLATE_REVIEW_SWEEP, opts: { attempts: 1, removeOnComplete: true } },
      );
    } catch {
      this.logger.error({ event: 'template_review.sweep.not_scheduled' });
    }
  }

  async process(): Promise<void> {
    await this.reminders.run();
  }
}
