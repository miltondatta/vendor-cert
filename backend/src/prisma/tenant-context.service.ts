import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrismaService } from './tenant-prisma.service';

/**
 * The identity a tenant-scoped database operation runs as. `academyId` /
 * `corporateId` are omitted (not just undefined) whenever the caller has no
 * active context for that kind of tenant — see `withTenantContext` below
 * for why that must mean "unset", not an explicit NULL.
 */
export interface TenantContext {
  userId: string;
  academyId?: string;
  corporateId?: string;
}

/**
 * Opens every tenant-scoped database operation inside this. It sets the
 * `app.current_*` Postgres GUCs with `set_config(..., true)` — the `true`
 * is `is_local`, i.e. `SET LOCAL` — as the first statements of a real
 * transaction, then runs the callback inside that same transaction.
 *
 * This is the only correct way to set tenant context (DATABASE_DESIGN.md
 * §11.3 / SECURITY_REQUIREMENTS.md §2, §23): a session-level `SET` would
 * leak across a pooled connection being reused by a different request once
 * this one returns the connection to the pool. `SET LOCAL` is guaranteed by
 * Postgres to revert at COMMIT or ROLLBACK, which is exactly the lifetime of
 * this callback's transaction — so leakage is structurally impossible, not
 * just unlikely. Never call `SET app.current_*` (without LOCAL) anywhere.
 *
 * Any `academyId`/`corporateId` left out of `context` is simply never set
 * for this transaction, so `current_setting('app.current_academy_id', true)`
 * returns NULL inside it — which every RLS policy here treats as "no
 * context", i.e. denied, not as a wildcard.
 */
@Injectable()
export class TenantContextService {
  constructor(private readonly prisma: TenantPrismaService) {}

  async withTenantContext<T>(
    context: TenantContext,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${context.userId}, true)`;
      if (context.academyId) {
        await tx.$executeRaw`SELECT set_config('app.current_academy_id', ${context.academyId}, true)`;
      }
      if (context.corporateId) {
        await tx.$executeRaw`SELECT set_config('app.current_corporate_id', ${context.corporateId}, true)`;
      }
      return fn(tx);
    });
  }
}
