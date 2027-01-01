import { Throttle } from '@nestjs/throttler';

/** Tightens the `default` throttler for privilege-sensitive writes (role assignment, logout) — Milestone 03 §15. */
export const SensitiveWrite = (): MethodDecorator & ClassDecorator =>
  Throttle({ default: { limit: 20, ttl: 60_000 } });

/**
 * Like `SensitiveWrite`, but for an action a person legitimately repeats many
 * times in one sitting — deciding one field at a time on a version that can
 * hold several dozen of them — where the 20/minute ceiling would stop a
 * single ordinary review partway through.
 */
export const FieldReviewWrite = (): MethodDecorator & ClassDecorator =>
  Throttle({ default: { limit: 120, ttl: 60_000 } });
