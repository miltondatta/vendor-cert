import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Thin wrapper around PrismaClient so it participates in Nest's module
 * lifecycle (connects on init, disconnects on graceful shutdown).
 *
 * Tenant isolation note (DATABASE_DESIGN.md §11): this milestone does not
 * open any tenant-scoped transaction, so no `SET LOCAL app.current_academy_id`
 * call exists yet. Every future module that reads/writes a tenant-scoped
 * table MUST wrap that work in `prisma.$transaction` and set the tenant
 * GUC as the transaction's first statement — never as a session-level SET,
 * and never relying on the Nest request scope alone, because a pooled
 * connection can be reused by a different tenant's request.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    // Milestone 15 Part D hardening — see TenantPrismaService's own
    // comment: Prisma's 5000ms/2000ms interactive-transaction defaults are
    // tight under real connection-pool contention.
    super({ transactionOptions: { timeout: 10000, maxWait: 5000 } });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Prisma connected to PostgreSQL.');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Prisma disconnected from PostgreSQL.');
  }

  /** Lightweight liveness probe used by the readiness endpoint. */
  async ping(): Promise<void> {
    await this.$queryRaw`SELECT 1`;
  }
}
