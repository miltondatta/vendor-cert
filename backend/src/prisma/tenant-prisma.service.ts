import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';

/**
 * The ordinary, RLS-bound runtime connection (Postgres role `app_user`,
 * see prisma/migrations/*_identity_rbac_tenant_isolation and
 * docs/backend/DATABASE_DESIGN.md §11.5). Every tenant-scoped read/write
 * must go through this client — never through `PrismaService`, which
 * connects as the `vcp_user` superuser and unconditionally bypasses RLS.
 *
 * This client never sets `app.current_*` itself; use
 * `TenantContextService.withTenantContext` for that, so the GUC is always
 * set transaction-locally (`SET LOCAL`) and never leaks across a pooled
 * connection's reuse.
 */
@Injectable()
export class TenantPrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TenantPrismaService.name);

  constructor(config: ConfigService) {
    const url = config.get<string>('database.appUrl');
    if (!url) {
      throw new Error(
        'APP_DATABASE_URL is not set. Run `npm run db:bootstrap-roles -- --write-env` after applying the identity/RBAC migration.',
      );
    }
    super({
      datasources: { db: { url } },
      // Milestone 15 Part D hardening: Prisma's own defaults (5000ms
      // transaction timeout, 2000ms maxWait to acquire a slot) are tight
      // for a `withTenantContext` transaction under real-world latency
      // spikes (connection-pool contention, a slow query sharing the same
      // pool). This is every tenant-scoped read/write's own transaction,
      // so a too-tight timeout here is a production availability risk,
      // not just a test-flakiness nuisance.
      transactionOptions: { timeout: 10000, maxWait: 5000 },
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Tenant Prisma client connected as app_user.');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Tenant Prisma client disconnected.');
  }
}
