import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { NotificationsService } from '../notifications/notifications.service';
import { OrganizationActivationService } from '../organization-applications/organization-activation.service';
import {
  IDENTITY_SYNC_QUEUE,
  type IdentitySyncJobData,
  PROVISIONING_SWEEP,
} from './identity-sync.constants';
import { IdentitySyncService } from './identity-sync.service';
import { UserProvisioningService } from './user-provisioning.service';

const SWEEP_EVERY_MS = 60_000;

/**
 * Worker process only. Retries what IdentitySyncService could not finish (a
 * throw schedules the next attempt), and once a minute continues account
 * creations, memberships and organization activations that stopped halfway.
 * Those keep their own state in PostgreSQL.
 */
@Processor(IDENTITY_SYNC_QUEUE)
export class IdentitySyncProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(IdentitySyncProcessor.name);

  constructor(
    private readonly sync: IdentitySyncService,
    private readonly provisioning: UserProvisioningService,
    private readonly activation: OrganizationActivationService,
    private readonly notifications: NotificationsService,
    @InjectQueue(IDENTITY_SYNC_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    try {
      // Same id every time, so several workers share one schedule.
      await this.queue.upsertJobScheduler(
        PROVISIONING_SWEEP,
        { every: SWEEP_EVERY_MS },
        { name: PROVISIONING_SWEEP, opts: { attempts: 1, removeOnComplete: true } },
      );
    } catch {
      this.logger.error({ event: 'provisioning.sweep.not_scheduled' });
    }
  }

  async process(job: Job<IdentitySyncJobData>): Promise<void> {
    if (job.name === PROVISIONING_SWEEP) {
      await this.provisioning.reconcile();
      await this.sync.reconcileMemberships();
      // After the memberships: an organization opens once its Owner's is confirmed.
      await this.activation.reconcile();
      await this.notifications.requeueStranded();
    } else await this.sync.run(job.data);
  }
}
