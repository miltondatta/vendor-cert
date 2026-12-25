import { Throttle } from '@nestjs/throttler';

/** Tightens the `default` throttler for privilege-sensitive writes (role assignment, logout) — Milestone 03 §15. */
export const SensitiveWrite = (): MethodDecorator & ClassDecorator =>
  Throttle({ default: { limit: 20, ttl: 60_000 } });
