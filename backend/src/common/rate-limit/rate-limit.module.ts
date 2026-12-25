import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule, ThrottlerStorage } from '@nestjs/throttler';
import { RedisThrottlerStorage } from './redis-throttler-storage';

/**
 * Milestone 03 §15: rate limiting, backed by the shared Redis instance so
 * limits apply across every API process, not per-process. A single named
 * throttler (`default`, a generous ceiling for ordinary traffic) applies
 * to every route; auth-sensitive routes (logout, role assignment) tighten
 * it with `@Throttle({ default: { limit, ttl } })` rather than defining a
 * second always-on throttler, which would otherwise apply its own limit
 * to every route too, not just the sensitive ones.
 * Applied globally via `ThrottlerGuard` as an `APP_GUARD` — it runs before
 * `AuthGuard` in the guard chain (registration order in this module array,
 * vs. AuthModule's), so an unauthenticated flood is throttled before token
 * verification is even attempted.
 */
@Module({
  imports: [
    ConfigModule,
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: () => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: 100 }],
      }),
    }),
  ],
  providers: [
    { provide: ThrottlerStorage, useClass: RedisThrottlerStorage },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class RateLimitModule {}
