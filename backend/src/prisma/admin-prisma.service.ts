import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';

/**
 * The privileged, BYPASSRLS runtime connection (Postgres role `app_admin`).
 * Reserved for legitimate cross-tenant platform operations that are
 * already gated by an application-level permission check (e.g. a Super
 * Admin assigning a platform-scope role, or writing the audit trail
 * itself) — see docs/backend/DATABASE_DESIGN.md §11.5. Never inject this
 * into ordinary tenant-scoped service code; use `TenantPrismaService`
 * there instead so RLS stays the real, enforced boundary.
 */
@Injectable()
export class AdminPrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdminPrismaService.name);

  constructor(config: ConfigService) {
    const url = config.get<string>('database.appAdminUrl');
    if (!url) {
      throw new Error(
        'APP_ADMIN_DATABASE_URL is not set. Run `npm run db:bootstrap-roles -- --write-env` after applying the identity/RBAC migration.',
      );
    }
    super({
      datasources: { db: { url } },
      // Same reasoning as TenantPrismaService — see its own comment.
      transactionOptions: { timeout: 10000, maxWait: 5000 },
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Admin Prisma client connected as app_admin (BYPASSRLS).');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Admin Prisma client disconnected.');
  }
}
